package com.meshtalk.app;

import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/** Keeps the process, and so the connections, alive while the app is not on screen. */
public class MeshService extends Service {
    static final String ACTION_STOP = "com.meshtalk.app.STOP";
    private static final String EXTRA_CALL = "call";

    static void start(Context context, boolean inCall) {
        Intent intent = new Intent(context, MeshService.class).putExtra(EXTRA_CALL, inCall);
        try {
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (RuntimeException e) {
            // Android refuses some starts from the background; the running service stays.
        }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, MeshService.class));
    }

    private BroadcastReceiver wakeUp;
    private ConnectivityManager.NetworkCallback network;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate() {
        super.onCreate();
        // Reconnect as soon as the screen is unlocked, Bluetooth is switched on or the network returns.
        wakeUp = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (BluetoothAdapter.ACTION_STATE_CHANGED.equals(intent.getAction())
                        && intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, 0) != BluetoothAdapter.STATE_ON) return;
                MeshCore.get(context).wake();
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_USER_PRESENT);
        filter.addAction(BluetoothAdapter.ACTION_STATE_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(wakeUp, filter, Context.RECEIVER_EXPORTED);
        else registerReceiver(wakeUp, filter);
        if (Build.VERSION.SDK_INT >= 24) {
            network = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network available) {
                    handler.post(() -> MeshCore.get(MeshService.this).wake());
                }
            };
            ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(network);
        }
    }

    @Override
    public void onDestroy() {
        unregisterReceiver(wakeUp);
        if (Build.VERSION.SDK_INT >= 24 && network != null) {
            ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(network);
        }
        super.onDestroy();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            MeshCore.get(this).stop();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent == null) MeshCore.get(this).startAuto(); // restarted by Android
        // With the connection goes the page that can read what arrives.
        handler.post(() -> Page.ensure(this));
        boolean inCall = intent != null && intent.getBooleanExtra(EXTRA_CALL, false);
        Notifier notifier = new Notifier(this);
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
                if (inCall && Build.VERSION.SDK_INT >= 30) {
                    type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                }
                startForeground(Notifier.ONGOING, notifier.ongoing(), type);
            } else {
                startForeground(Notifier.ONGOING, notifier.ongoing());
            }
        } catch (RuntimeException e) {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    startForeground(Notifier.ONGOING, notifier.ongoing(),
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                }
            } catch (RuntimeException again) {
                stopSelf();
            }
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
