package com.meshtalk.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The one web page of the app. It holds the keys and the chats, so it belongs to the process and not
 * to the screen: it keeps reading and answering messages after the screen has been closed.
 * There is never more than one. Main thread only.
 */
final class Page implements MeshCore.Ui {
    private static Page instance;

    /** Returns null if the phone cannot make a web view just now (it is being updated, say). */
    static Page ensure(Context context) {
        if (instance == null) {
            try {
                new Page(context.getApplicationContext());
            } catch (RuntimeException e) {
                instance = null;
            }
        }
        return instance;
    }

    private final Context app;
    private final MutableContextWrapper wrapper;
    private final MeshCore core;
    private final Handler handler = new Handler(Looper.getMainLooper());
    final WebView web;
    private MainActivity screen;   // null while no screen is open
    private boolean ready;

    @SuppressLint("SetJavaScriptEnabled")
    private Page(Context context) {
        app = context;
        wrapper = new MutableContextWrapper(context);
        core = MeshCore.get(context);
        web = new WebView(wrapper);
        instance = this;
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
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

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                MainActivity open = screen;
                core.detach(Page.this);
                if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
                web.destroy();
                instance = null;
                if (open != null) open.recreate();
                return true;
            }
        });
        // Only the bundled page can ever load, so it may use camera and mic.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                handler.post(() -> request.grant(request.getResources()));
            }

            // Choosing a photo to send.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return screen != null && screen.chooseFile(callback);
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/index.html");
    }

    void attach(MainActivity activity) {
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        wrapper.setBaseContext(activity);
        screen = activity;
    }

    void detach(MainActivity activity) {
        if (screen != activity) return;
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        screen = null;
        wrapper.setBaseContext(app);
    }

    boolean isReady() {
        return ready;
    }

    /** Sends an event to JavaScript. */
    @Override
    public void deliver(String json) {
        web.evaluateJavascript("window.onNative(" + json + ")", null);
    }

    void night(Configuration config) {
        boolean night = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        deliver("{\"type\":\"night\",\"on\":" + night + "}");
    }

    private boolean allowed(String permission) {
        return Build.VERSION.SDK_INT < 23 || app.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Methods callable from JavaScript. They arrive on a background thread. */
    private class Bridge {
        private void main(Runnable action) {
            handler.post(action);
        }

        @JavascriptInterface
        public void ready(String id, String name, String lang) {
            main(() -> {
                ready = true;
                core.setIdentity(id, name, lang);
                core.attach(Page.this);
                night((screen != null ? screen : app).getResources().getConfiguration());
                core.ready();
                core.startAuto();
                if (screen != null) screen.askPermissions();
            });
        }

        @JavascriptInterface
        public void identity(String id, String name, String lang) {
            main(() -> core.setIdentity(id, name, lang));
        }

        @JavascriptInterface
        public void start() {
            main(() -> {
                if (screen != null) screen.startSearch();
                else if (Radios.permitted(app)) core.start();
            });
        }

        @JavascriptInterface
        public void stop() {
            main(core::stop);
        }

        @JavascriptInterface
        public void endSearch() {
            main(core::endSearch);
        }

        @JavascriptInterface
        public void connect(String endpoint) {
            main(() -> core.connect(endpoint));
        }

        @JavascriptInterface
        public void answer(String endpoint, boolean accept) {
            main(() -> core.answer(endpoint, accept));
        }

        @JavascriptInterface
        public void send(String deviceId, String messageId, String text, boolean notify) {
            main(() -> core.sendMessage(deviceId, messageId, text, notify));
        }

        @JavascriptInterface
        public void call(String deviceId) {
            main(() -> {
                if (screen != null) screen.withMicrophone(() -> core.startCall(deviceId));
            });
        }

        @JavascriptInterface
        public void acceptCall() {
            main(() -> {
                if (screen != null) screen.withMicrophone(core::acceptCall);
            });
        }

        @JavascriptInterface
        public void endCall() {
            main(() -> core.endCall(false));
        }

        @JavascriptInterface
        public void media(boolean video) {
            main(() -> {
                if (screen != null) screen.askMedia(video);
                else deliver("{\"type\":\"media\",\"ok\":" + (allowed(Manifest.permission.RECORD_AUDIO)
                        && (!video || allowed(Manifest.permission.CAMERA))) + "}");
            });
        }

        @JavascriptInterface
        public void netConfig(String url, String auth) {
            main(() -> core.netConfig(url, auth));
        }

        @JavascriptInterface
        public void netSend(String text) {
            main(() -> core.netSend(text));
        }

        @JavascriptInterface
        public void rtcSend(String deviceId, String data) {
            main(() -> core.sendRtc(deviceId, data));
        }

        @JavascriptInterface
        public void webCall(String state, boolean video) {
            main(() -> core.webCall(state, video));
        }

        @JavascriptInterface
        public void webSpeaker(boolean on, boolean video) {
            main(() -> core.webSpeaker(on, video));
        }

        /** Speech of a relayed call (mu-law, 8 kHz), to be played like any phone call. */
        @JavascriptInterface
        public void callSound(String base64) {
            if (base64 == null || base64.length() > 12_000) return;
            try {
                core.callSound(android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
            } catch (IllegalArgumentException ignored) {
            }
        }

        @JavascriptInterface
        public void ring(String name) {
            main(() -> core.ring(name));
        }

        @JavascriptInterface
        public void notifyMessage(String chatId, String title, String text, String photo) {
            main(() -> core.notifyMessage(chatId, title, text, photo));
        }

        @JavascriptInterface
        public void clearNotice(String chatId) {
            main(() -> core.clearNotice(chatId));
        }

        /** Web addresses open in the phone's own browser, never inside this page. */
        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null || !url.matches("(?i)https?://.+")) return;
            main(() -> {
                if (screen == null) return;
                try {
                    screen.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)));
                } catch (android.content.ActivityNotFoundException ignored) {
                }
            });
        }

        @JavascriptInterface
        public void noticeSettings() {
            main(() -> {
                if (screen != null) screen.noticeSettings();
            });
        }

        @JavascriptInterface
        public void blocked(String ids) {
            main(() -> core.setBlocked(ids));
        }

        @JavascriptInterface
        public void share(String text) {
            main(() -> {
                if (screen != null) screen.share(text);
            });
        }

        @JavascriptInterface
        public void relayMode(boolean on) {
            main(() -> core.setRelay(on));
        }

        @JavascriptInterface
        public void saveImage(String base64) {
            main(() -> {
                if (screen != null) screen.savePhoto(base64);
            });
        }

        @JavascriptInterface
        public void reach(String deviceId, boolean video, boolean quiet) {
            main(() -> core.reach(deviceId, video, quiet));
        }

        @JavascriptInterface
        public void battery() {
            main(() -> {
                if (screen != null) screen.askBattery();
            });
        }

        @JavascriptInterface
        public void pair(String endpoint) {
            main(() -> core.pair(endpoint));
        }

        /** Colours the status and navigation bars to match the page. */
        @JavascriptInterface
        public void theme(boolean dark) {
            main(() -> {
                if (screen != null) screen.colorBars(dark);
            });
        }

        @JavascriptInterface
        public void mute(boolean on) {
            main(() -> core.setMuted(on));
        }

        @JavascriptInterface
        public void auto(boolean on) {
            main(() -> core.setAuto(on));
        }

        @JavascriptInterface
        public void forget(String deviceId) {
            main(() -> core.forget(deviceId));
        }

        /** Lets a call show over the lock screen and keeps the screen awake. */
        @JavascriptInterface
        public void callScreen(boolean on) {
            main(() -> {
                if (screen != null) screen.showOverLock(on);
            });
        }

        @JavascriptInterface
        public void speaker(boolean on) {
            main(() -> core.setSpeaker(on));
        }
    }
}
