package com.meshtalk.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

/** Thin wrapper around Nearby Connections. All callbacks arrive on the main thread. */
class NearbyManager {
    interface Listener {
        void onSearchStarted();
        void onSearchEnded();
        void onError(String code, String detail);
        void onFound(String endpoint, String name);
        void onLost(String endpoint);
        void onRequest(String endpoint, String name, String code);
        void onConnected(String endpoint);
        void onConnectFailed(String endpoint);
        void onDisconnected(String endpoint);
        void onBytes(String endpoint, byte[] bytes);
        void onStream(String endpoint, Payload payload);
    }

    private static final String SERVICE_ID = "com.meshtalk.app.NEARBY";
    private static final Strategy STRATEGY = Strategy.P2P_CLUSTER;

    private final ConnectionsClient client;
    private final Listener listener;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::endSearch;
    private String localName = "";
    private boolean searching;
    private boolean advertising;

    NearbyManager(Context context, Listener listener) {
        this.client = Nearby.getConnectionsClient(context);
        this.listener = listener;
    }

    boolean isSearching() {
        return searching;
    }

    /** Makes this phone findable. Stays on until stop(). */
    void advertise(String name) {
        if (advertising && name.equals(localName)) return;
        if (advertising) client.stopAdvertising();
        localName = name;
        advertising = true;
        client.startAdvertising(name, SERVICE_ID, lifecycle,
                        new AdvertisingOptions.Builder().setStrategy(STRATEGY).build())
                .addOnFailureListener(e -> {
                    advertising = false;
                    listener.onError("start_failed", e.getMessage());
                });
    }

    /** Looks for other phones. This uses the most power, so it always ends by itself. */
    void discover(long millis) {
        handler.removeCallbacks(timeout);
        handler.postDelayed(timeout, millis);
        if (searching) return;
        searching = true;
        client.startDiscovery(SERVICE_ID, discovery,
                        new DiscoveryOptions.Builder().setStrategy(STRATEGY).build())
                .addOnSuccessListener(unused -> listener.onSearchStarted())
                .addOnFailureListener(e -> {
                    endSearch();
                    listener.onError("start_failed", e.getMessage());
                });
    }

    void endSearch() {
        if (!searching) return;
        searching = false;
        handler.removeCallbacks(timeout);
        client.stopDiscovery();
        listener.onSearchEnded();
    }

    void stop() {
        endSearch();
        advertising = false;
        client.stopAdvertising();
        client.stopAllEndpoints();
    }

    void disconnect(String endpoint) {
        client.disconnectFromEndpoint(endpoint);
    }

    void connect(String endpoint) {
        client.requestConnection(localName, endpoint, lifecycle)
                .addOnFailureListener(e -> listener.onConnectFailed(endpoint));
    }

    void answer(String endpoint, boolean accept) {
        if (accept) {
            client.acceptConnection(endpoint, payloads)
                    .addOnFailureListener(e -> listener.onConnectFailed(endpoint));
        } else {
            client.rejectConnection(endpoint);
        }
    }

    void send(String endpoint, Payload payload) {
        client.sendPayload(endpoint, payload);
    }

    private final EndpointDiscoveryCallback discovery = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(String endpoint, DiscoveredEndpointInfo info) {
            listener.onFound(endpoint, info.getEndpointName());
        }

        @Override
        public void onEndpointLost(String endpoint) {
            listener.onLost(endpoint);
        }
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(String endpoint, ConnectionInfo info) {
            // Both users compare this code before accepting.
            listener.onRequest(endpoint, info.getEndpointName(), info.getAuthenticationDigits());
        }

        @Override
        public void onConnectionResult(String endpoint, ConnectionResolution result) {
            if (result.getStatus().isSuccess()) listener.onConnected(endpoint);
            else listener.onConnectFailed(endpoint);
        }

        @Override
        public void onDisconnected(String endpoint) {
            listener.onDisconnected(endpoint);
        }
    };

    private final PayloadCallback payloads = new PayloadCallback() {
        @Override
        public void onPayloadReceived(String endpoint, Payload payload) {
            if (payload.getType() == Payload.Type.STREAM) {
                listener.onStream(endpoint, payload);
            } else if (payload.getType() == Payload.Type.BYTES) {
                byte[] bytes = payload.asBytes();
                if (bytes != null) listener.onBytes(endpoint, bytes);
            }
        }

        @Override
        public void onPayloadTransferUpdate(String endpoint, PayloadTransferUpdate update) {
            // Nothing to show: messages arrive whole and call audio is continuous.
        }
    };
}
