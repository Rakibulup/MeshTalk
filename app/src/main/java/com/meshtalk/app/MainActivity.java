package com.meshtalk.app;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.location.LocationManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.view.WindowManager;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class MainActivity extends Activity {
    private static final int REQUEST_PERMISSIONS = 1;
    private static final int REQUEST_MIC = 2;
    private static final int REQUEST_MEDIA = 4;
    private static final int REQUEST_NOTIFY = 3;
    static final String EXTRA_CALL = "call";
    private static final int REQUEST_PHOTO = 5;
    private static final int REQUEST_STORAGE = 6;
    private String waitingPhoto;

    private Page page;
    private MeshCore core;
    private FrameLayout root;
    private ValueCallback<Uri[]> fileChooser;
    private boolean pendingStart;
    private Runnable pendingCall;
    private boolean pendingVideo;
    private boolean waitingForMedia;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        core = MeshCore.get(this);
        Intent intent = getIntent();
        // Reopening from the list of recent apps must not jump into an old notification's chat.
        if (savedInstanceState == null && intent != null
                && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            handle(intent);
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#101819"));
        // Android 15+ draws edge to edge, so keep content clear of system bars and keyboard.
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        page = Page.ensure(this);
        if (page == null) {
            finish();
            return;
        }
        page.attach(this);
        root.addView(page.web);
        if (page.isReady()) {
            page.night(getResources().getConfiguration()); // also colours the bars again
            askPermissions();
        }
    }

    boolean chooseFile(ValueCallback<Uri[]> callback) {
        if (fileChooser != null) fileChooser.onReceiveValue(null);
        fileChooser = callback;
        try {
            startActivityForResult(Intent.createChooser(
                    new Intent(Intent.ACTION_GET_CONTENT).setType("image/*")
                            .addCategory(Intent.CATEGORY_OPENABLE), null), REQUEST_PHOTO);
        } catch (RuntimeException e) {
            fileChooser = null;
            return false;
        }
        return true;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != REQUEST_PHOTO || fileChooser == null) return;
        Uri picked = result == RESULT_OK && data != null ? data.getData() : null;
        fileChooser.onReceiveValue(picked == null ? null : new Uri[]{picked});
        fileChooser = null;
    }

    /** Copies a received photo to the gallery. */
    void savePhoto(String base64) {
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            waitingPhoto = base64;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE);
            return;
        }
        boolean saved = Gallery.save(this, base64);
        page.deliver("{\"type\":\"photosaved\",\"ok\":" + saved + "}");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null) handle(intent);
    }

    /** Opened by a notification: an incoming call shows over the lock screen, a message opens its chat. */
    private void handle(Intent intent) {
        if (intent.getBooleanExtra(EXTRA_CALL, false)) showOverLock(true);
        String chat = intent.getStringExtra(Notifier.EXTRA_CHAT);
        if (chat != null) {
            intent.removeExtra(Notifier.EXTRA_CHAT);
            core.openChat(chat);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        page.web.evaluateJavascript("window.handleBack()", handled -> {
            if ("true".equals(handled)) return;
            if (core.isRunning()) moveTaskToBack(true); // stay connected
            else finish();
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        core.setVisible(true);
        core.resume(); // reconnect paired phones
    }

    @Override
    protected void onStop() {
        core.setVisible(false);
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        if (page != null) page.detach(this); // the page itself lives on
        super.onDestroy();
    }

    private void error(String code) {
        core.onError(code, null);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == REQUEST_MEDIA && waitingForMedia) {
            waitingForMedia = false;
            reportMedia(pendingVideo);
        } else if (code == REQUEST_MIC) {
            Runnable action = pendingCall;
            pendingCall = null;
            if (action == null) return;
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                action.run();
            } else {
                error("mic");
            }
        } else if (code == REQUEST_STORAGE) {
            if (waitingPhoto != null && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
                savePhoto(waitingPhoto);
            }
            waitingPhoto = null;
        } else if (code == REQUEST_NOTIFY) {
            askBatteryOnce();
        } else if (code == REQUEST_PERMISSIONS && pendingStart) {
            pendingStart = false;
            if (Radios.permitted(this)) startNearby();
            else error("permission");
        }
    }

    /** The first time: everything the app will need for nearby phones and notices, in one go. */
    void askPermissions() {
        SharedPreferences seen = getSharedPreferences("setup", MODE_PRIVATE);
        if (Build.VERSION.SDK_INT >= 23 && !seen.getBoolean("asked", false)) {
            seen.edit().putBoolean("asked", true).apply();
            List<String> wanted = new ArrayList<>();
            for (String permission : Radios.permissions()) if (!allowed(permission)) wanted.add(permission);
            if (Build.VERSION.SDK_INT >= 33 && !allowed(Manifest.permission.POST_NOTIFICATIONS)) {
                wanted.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            if (!wanted.isEmpty()) {
                requestPermissions(wanted.toArray(new String[0]), REQUEST_NOTIFY);
                return;
            }
        }
        if (!requestNotifications()) askBatteryOnce();
    }

    /** Android's own page for the permanent "connection is on" notice, where it can be switched off. */
    void noticeSettings() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                startActivity(new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                        .putExtra(Settings.EXTRA_CHANNEL_ID, Notifier.CHANNEL_ONGOING));
            } else {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null)));
            }
        } catch (RuntimeException ignored) {
        }
    }

    void askMedia(boolean video) {
        boolean granted = allowed(Manifest.permission.RECORD_AUDIO) && (!video || allowed(Manifest.permission.CAMERA));
        if (granted || Build.VERSION.SDK_INT < 23) {
            reportMedia(video);
            return;
        }
        pendingVideo = video;
        waitingForMedia = true;
        requestPermissions(video
                ? new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA}
                : new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_MEDIA);
    }

    void startSearch() {
        if (Radios.permitted(this)) {
            startNearby();
            requestNotifications();
        } else if (Build.VERSION.SDK_INT >= 23) {
            pendingStart = true;
            List<String> wanted = new ArrayList<>(Arrays.asList(Radios.permissions()));
            if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS);
            requestPermissions(wanted.toArray(new String[0]), REQUEST_PERMISSIONS);
        }
    }

    void share(String text) {
        startActivity(Intent.createChooser(
                new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null));
    }

    private boolean allowed(String permission) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void reportMedia(boolean video) {
        boolean ok = allowed(Manifest.permission.RECORD_AUDIO) && (!video || allowed(Manifest.permission.CAMERA));
        page.deliver("{\"type\":\"media\",\"ok\":" + ok + "}");
    }

    void withMicrophone(Runnable action) {
        if (Build.VERSION.SDK_INT < 23
                || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            action.run();
        } else {
            pendingCall = action;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_MIC);
        }
    }

    /** Nearby no longer switches radios on by itself, so ask the user to do it. */
    private void startNearby() {
        BluetoothAdapter bluetooth = BluetoothAdapter.getDefaultAdapter();
        if (bluetooth != null && !bluetooth.isEnabled()) {
            error("bluetooth_off");
            startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            return;
        }
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wifi != null && !wifi.isWifiEnabled()) {
            error("wifi_off"); // only a hint: Bluetooth alone is enough for text
        }
        LocationManager location = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (location != null
                && !location.isProviderEnabled(LocationManager.GPS_PROVIDER)
                && !location.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
            error("location_off");
            startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            return;
        }
        core.start();
    }

    @SuppressWarnings("deprecation")
    void showOverLock(boolean on) {
        // the volume keys change the call's loudness while a call is on screen
        setVolumeControlStream(on ? android.media.AudioManager.STREAM_VOICE_CALL : android.media.AudioManager.USE_DEFAULT_STREAM_TYPE);
        int flags = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
        if (on) getWindow().addFlags(flags);
        else getWindow().clearFlags(flags);
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (page != null && page.isReady()) page.night(config);
    }

    @SuppressWarnings("deprecation")
    void colorBars(boolean dark) {
        // Before Android 6 the status bar icons are always white, so the bar stays dark there.
        boolean darkBar = dark || Build.VERSION.SDK_INT < 23;
        int color = Color.parseColor(darkBar ? "#101819" : "#FFFFFF");
        root.setBackgroundColor(color); // shows behind the bars on Android 15+
        Window window = getWindow();
        window.setStatusBarColor(color);
        window.setNavigationBarColor(Color.parseColor(dark || Build.VERSION.SDK_INT < 26 ? "#101819" : "#FFFFFF"));
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(dark ? 0 : light, light);
        } else if (Build.VERSION.SDK_INT >= 23) {
            int flags = 0;
            if (!dark) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    /** Returns true if the question was shown. */
    private boolean requestNotifications() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFY);
            return true;
        }
        return false;
    }

    /** Without this many phones cut the connection a few minutes after the screen goes off. */
    private void askBatteryOnce() {
        SharedPreferences prefs = getSharedPreferences("mesh", MODE_PRIVATE);
        if (prefs.getBoolean("askedBattery", false)) return;
        prefs.edit().putBoolean("askedBattery", true).apply();
        if (Build.VERSION.SDK_INT >= 23
                && !((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName())) {
            askBattery();
        }
    }

    @SuppressWarnings("BatteryLife")
    void askBattery() {
        if (Build.VERSION.SDK_INT < 23) return;
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        try {
            if (power.isIgnoringBatteryOptimizations(getPackageName())) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())));
            } else {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName())));
            }
        } catch (RuntimeException e) {
            // some phones have no such screen
        }
    }
}
