package com.meshtalk.app;

import android.os.Handler;
import android.os.Looper;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** Wakes the app when Android has closed it or cut its connection. The push carries no message text. */
public class PushService extends FirebaseMessagingService {
    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        String kind = data.get("kind");
        String name = data.get("name");
        long number;
        try {
            number = Long.parseLong(String.valueOf(data.get("n")));
        } catch (NumberFormatException e) {
            return;
        }
        new Handler(Looper.getMainLooper()).post(() -> MeshCore.get(this).pushed(kind, name, number));
    }

    @Override
    public void onNewToken(String token) {
        // Reconnecting sends the new token to the server.
        new Handler(Looper.getMainLooper()).post(() -> MeshCore.get(this).reconnectServer());
    }
}
