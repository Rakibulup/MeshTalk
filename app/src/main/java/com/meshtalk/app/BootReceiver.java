package com.meshtalk.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Connects again after the phone restarts or the app is updated, without opening the app. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            MeshCore.get(context).startAuto();
        }
    }
}
