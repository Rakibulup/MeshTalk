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
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowManager;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class MainActivity extends Activity implements MeshCore.Ui {
    private static final int REQUEST_PERMISSIONS = 1;
    private static final int REQUEST_MIC = 2;
    private static final int REQUEST_MEDIA = 4;
    private static final int REQUEST_NOTIFY = 3;
    static final String EXTRA_CALL = "call";
    private static final int REQUEST_PHOTO = 5;
    private static final int REQUEST_STORAGE = 6;
    private String waitingPhoto;

    private WebView web;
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
        onNewIntent(getIntent());

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            // Only the bundled page may run here, because it can call the native bridge.
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        settings.setMediaPlaybackRequiresUserGesture(false);
        // Also needed for confirm(). Only the bundled page can ever load, so it may use camera and mic.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            // Choosing a photo to send.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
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
        });
        web.addJavascriptInterface(new Bridge(), "Android");

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#101819"));
        root.addView(web);
        // Android 15+ draws edge to edge, so keep content clear of system bars and keyboard.
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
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
    private void savePhoto(String base64) {
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            waitingPhoto = base64;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE);
            return;
        }
        boolean saved = Gallery.save(this, base64);
        web.evaluateJavascript("window.onNative({type:'photosaved',ok:" + saved + "})", null);
    }

    /** Opened by an incoming call: show over the lock screen. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getBooleanExtra(EXTRA_CALL, false)) showOverLock(true);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.handleBack()", handled -> {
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
        core.detach(this);
        web.destroy();
        super.onDestroy();
    }

    /** Sends an event to JavaScript. */
    @Override
    public void deliver(String json) {
        web.evaluateJavascript("window.onNative(" + json + ")", null);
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

    private boolean allowed(String permission) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void reportMedia(boolean video) {
        boolean ok = allowed(Manifest.permission.RECORD_AUDIO) && (!video || allowed(Manifest.permission.CAMERA));
        web.evaluateJavascript("window.onNative({type:'media',ok:" + ok + "})", null);
    }

    private void withMicrophone(Runnable action) {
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

    /** Methods callable from JavaScript. They arrive on a background thread. */
    private class Bridge {
        @JavascriptInterface
        public void ready(String id, String name, String lang) {
            runOnUiThread(() -> {
                core.setIdentity(id, name, lang);
                core.attach(MainActivity.this);
                reportNight(getResources().getConfiguration());
                core.ready();
                core.startAuto();
                if (!requestNotifications()) askBatteryOnce();
            });
        }

        @JavascriptInterface
        public void identity(String id, String name, String lang) {
            runOnUiThread(() -> core.setIdentity(id, name, lang));
        }

        @JavascriptInterface
        public void start() {
            runOnUiThread(() -> {
                if (Radios.permitted(MainActivity.this)) {
                    startNearby();
                    requestNotifications();
                } else if (Build.VERSION.SDK_INT >= 23) {
                    pendingStart = true;
                    List<String> wanted = new ArrayList<>(Arrays.asList(Radios.permissions()));
                    if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS);
                    requestPermissions(wanted.toArray(new String[0]), REQUEST_PERMISSIONS);
                }
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> core.stop());
        }

        @JavascriptInterface
        public void endSearch() {
            runOnUiThread(() -> core.endSearch());
        }

        @JavascriptInterface
        public void connect(String endpoint) {
            runOnUiThread(() -> core.connect(endpoint));
        }

        @JavascriptInterface
        public void answer(String endpoint, boolean accept) {
            runOnUiThread(() -> core.answer(endpoint, accept));
        }

        @JavascriptInterface
        public void send(String deviceId, String messageId, String text, boolean notify) {
            runOnUiThread(() -> core.sendMessage(deviceId, messageId, text, notify));
        }

        @JavascriptInterface
        public void call(String deviceId) {
            runOnUiThread(() -> withMicrophone(() -> core.startCall(deviceId)));
        }

        @JavascriptInterface
        public void acceptCall() {
            runOnUiThread(() -> withMicrophone(() -> core.acceptCall()));
        }

        @JavascriptInterface
        public void endCall() {
            runOnUiThread(() -> core.endCall(false));
        }

        @JavascriptInterface
        public void media(boolean video) {
            runOnUiThread(() -> {
                boolean granted = allowed(Manifest.permission.RECORD_AUDIO)
                        && (!video || allowed(Manifest.permission.CAMERA));
                if (granted || Build.VERSION.SDK_INT < 23) {
                    reportMedia(video);
                    return;
                }
                pendingVideo = video;
                waitingForMedia = true;
                requestPermissions(video
                        ? new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA}
                        : new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_MEDIA);
            });
        }

        @JavascriptInterface
        public void netConfig(String url, String auth) {
            runOnUiThread(() -> core.netConfig(url, auth));
        }

        @JavascriptInterface
        public void netSend(String text) {
            runOnUiThread(() -> core.netSend(text));
        }

        @JavascriptInterface
        public void rtcSend(String deviceId, String data) {
            runOnUiThread(() -> core.sendRtc(deviceId, data));
        }

        @JavascriptInterface
        public void webCall(String state, boolean video) {
            runOnUiThread(() -> core.webCall(state, video));
        }

        @JavascriptInterface
        public void webSpeaker(boolean on, boolean video) {
            runOnUiThread(() -> core.webSpeaker(on, video));
        }

        @JavascriptInterface
        public void ring(String name) {
            runOnUiThread(() -> core.ring(name));
        }

        @JavascriptInterface
        public void notifyMessage(String title, String text) {
            runOnUiThread(() -> core.notifyMessage(title, text));
        }

        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(
                    new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }

        @JavascriptInterface
        public void relayMode(boolean on) {
            runOnUiThread(() -> core.setRelay(on));
        }

        @JavascriptInterface
        public void saveImage(String base64) {
            runOnUiThread(() -> savePhoto(base64));
        }

        @JavascriptInterface
        public void reach(String deviceId, boolean video, boolean quiet) {
            runOnUiThread(() -> core.reach(deviceId, video, quiet));
        }

        @JavascriptInterface
        public void battery() {
            runOnUiThread(() -> askBattery());
        }

        @JavascriptInterface
        public void pair(String endpoint) {
            runOnUiThread(() -> core.pair(endpoint));
        }

        /** Colours the status and navigation bars to match the page. */
        @JavascriptInterface
        public void theme(boolean dark) {
            runOnUiThread(() -> colorBars(dark));
        }

        @JavascriptInterface
        public void mute(boolean on) {
            runOnUiThread(() -> core.setMuted(on));
        }

        @JavascriptInterface
        public void auto(boolean on) {
            runOnUiThread(() -> core.setAuto(on));
        }

        @JavascriptInterface
        public void forget(String deviceId) {
            runOnUiThread(() -> core.forget(deviceId));
        }

        /** Lets a call show over the lock screen and keeps the screen awake. */
        @JavascriptInterface
        public void callScreen(boolean on) {
            runOnUiThread(() -> showOverLock(on));
        }

        @JavascriptInterface
        public void speaker(boolean on) {
            runOnUiThread(() -> core.setSpeaker(on));
        }
    }

    @SuppressWarnings("deprecation")
    private void showOverLock(boolean on) {
        int flags = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
        if (on) getWindow().addFlags(flags);
        else getWindow().clearFlags(flags);
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        reportNight(config);
    }

    private void reportNight(Configuration config) {
        boolean night = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        web.evaluateJavascript("window.onNative({type:'night',on:" + night + "})", null);
    }

    @SuppressWarnings("deprecation")
    private void colorBars(boolean dark) {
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
    private void askBattery() {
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
