package com.meshtalk.app;

import android.content.Context;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONException;
import org.json.JSONObject;

/** Tells the server where to push. Does nothing in a build without google-services.json. */
final class Push {
    private Push() {
    }

    static void register(Context context, NetClient net) {
        if (FirebaseApp.getApps(context).isEmpty()) return;
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> {
            try {
                net.send(new JSONObject().put("t", "fcm").put("token", token).toString());
            } catch (JSONException ignored) {
            }
        });
    }
}
