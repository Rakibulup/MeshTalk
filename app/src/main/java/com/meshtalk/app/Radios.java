package com.meshtalk.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.ArrayList;
import java.util.List;

/** What is needed before the app may search without asking the user anything. */
final class Radios {
    private Radios() {
    }

    static String[] permissions() {
        List<String> list = new ArrayList<>();
        list.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        list.add(Manifest.permission.ACCESS_FINE_LOCATION);
        if (Build.VERSION.SDK_INT >= 31) {
            list.add(Manifest.permission.BLUETOOTH_SCAN);
            list.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            list.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        if (Build.VERSION.SDK_INT >= 33) list.add(Manifest.permission.NEARBY_WIFI_DEVICES);
        return list.toArray(new String[0]);
    }

    static boolean permitted(Context context) {
        if (Build.VERSION.SDK_INT < 23) return true;
        for (String permission : permissions()) {
            if (context.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    static boolean ready(Context context) {
        BluetoothAdapter bluetooth = BluetoothAdapter.getDefaultAdapter();
        return permitted(context) && bluetooth != null && bluetooth.isEnabled();
    }
}
