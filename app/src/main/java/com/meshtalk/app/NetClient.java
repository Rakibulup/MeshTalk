package com.meshtalk.app;

import android.os.Handler;
import android.os.Looper;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Keeps one WebSocket to the user's server and reconnects when it drops.
 * It only carries text; encryption happens in the page. Main thread only.
 */
class NetClient {
    interface Listener {
        void onNetState(boolean open);
        void onNetMessage(String text);
    }

    private final OkHttpClient client = new OkHttpClient.Builder()
            .pingInterval(40, TimeUnit.SECONDS)
            .build();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Listener listener;
    private final Runnable retry = this::open;

    private WebSocket socket;
    private String url;
    private String auth;
    private long delay = 2000;

    NetClient(Listener listener) {
        this.listener = listener;
    }

    boolean isStarted() {
        return url != null;
    }

    /** Opens the connection, replacing any old one, so the server resends waiting mail. */
    void start(String serverUrl, String authMessage) {
        stop();
        url = serverUrl;
        auth = authMessage;
        open();
    }

    void stop() {
        handler.removeCallbacks(retry);
        url = null;
        if (socket != null) {
            WebSocket old = socket;
            socket = null;
            old.close(1000, null);
            listener.onNetState(false);
        }
    }

    /** The network is back: do not wait for the retry timer. */
    void retryNow() {
        if (url == null || socket != null) return;
        handler.removeCallbacks(retry);
        delay = 2000;
        open();
    }

    void send(String text) {
        if (socket != null) socket.send(text);
    }

    private void open() {
        if (url == null) return;
        Request request;
        try {
            request = new Request.Builder().url(url).build();
        } catch (IllegalArgumentException e) {
            url = null;
            return;
        }
        socket = client.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket webSocket, Response response) {
                handler.post(() -> {
                    if (webSocket != socket) return;
                    delay = 2000;
                    webSocket.send(auth);
                });
            }

            @Override
            public void onMessage(WebSocket webSocket, String text) {
                handler.post(() -> {
                    if (webSocket == socket) listener.onNetMessage(text);
                });
            }

            @Override
            public void onClosing(WebSocket webSocket, int code, String reason) {
                webSocket.close(1000, null);
                // 1008: refused by the server, 4000: replaced by a newer connection
                handler.post(() -> lost(webSocket, code != 1008 && code != 4000));
            }

            @Override
            public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                handler.post(() -> lost(webSocket, true));
            }
        });
    }

    private void lost(WebSocket webSocket, boolean tryAgain) {
        if (webSocket != socket) return;
        socket = null;
        listener.onNetState(false);
        if (!tryAgain) return;
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, delay);
        delay = Math.min(delay * 2, 60_000);
    }
}
