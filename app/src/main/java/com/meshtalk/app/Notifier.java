package com.meshtalk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

/** Builds every notification the app shows. */
class Notifier {
    static final int ONGOING = 1;
    private static final int MESSAGE = 2;
    private static final int CALL = 3;

    private static final String CHANNEL_ONGOING = "ongoing";
    private static final String CHANNEL_MESSAGES = "messages";
    private static final String CHANNEL_CALLS = "calls";

    private final Context context;
    private final NotificationManager manager;
    private long lastMessage;

    Notifier(Context context) {
        this.context = context;
        this.manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL_ONGOING, "Connection", NotificationManager.IMPORTANCE_LOW));
            manager.createNotificationChannel(new NotificationChannel(
                    CHANNEL_MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH));
            NotificationChannel calls = new NotificationChannel(
                    CHANNEL_CALLS, "Calls", NotificationManager.IMPORTANCE_HIGH);
            calls.setSound(sound(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
            calls.enableVibration(true);
            manager.createNotificationChannel(calls);
        }
    }

    private static Uri sound(int type) {
        return RingtoneManager.getDefaultUri(type);
    }

    private PendingIntent openApp() {
        return openApp(false);
    }

    private PendingIntent openApp(boolean call) {
        return PendingIntent.getActivity(context, call ? 2 : 0,
                new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        .putExtra(MainActivity.EXTRA_CALL, call),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    private Notification.Builder builder(String channel, String title, String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, channel)
                : new Notification.Builder(context);
        return builder.setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(openApp());
    }

    Notification ongoing() {
        PendingIntent stop = PendingIntent.getService(context, 1,
                new Intent(context, MeshService.class).setAction(MeshService.ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return builder(CHANNEL_ONGOING, "MeshTalk", "সংযোগ চালু আছে · Connection is on")
                .setOngoing(true)
                .addAction(R.drawable.ic_stat, "Stop", stop)
                .build();
    }

    @SuppressWarnings("deprecation")
    void message(String title, String text) {
        // A push and the connection may both report the same message: sound only once.
        long now = System.currentTimeMillis();
        boolean again = now - lastMessage < 4000;
        lastMessage = now;
        manager.notify(MESSAGE, builder(CHANNEL_MESSAGES, title, text)
                .setOnlyAlertOnce(again)
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .build());
    }

    @SuppressWarnings("deprecation")
    void call(String title, String text) {
        Notification notification = builder(CHANNEL_CALLS, title, text)
                .setPriority(Notification.PRIORITY_MAX)
                .setSound(sound(RingtoneManager.TYPE_RINGTONE))
                .setVibrate(new long[]{0, 800, 800, 800})
                .setContentIntent(openApp(true))
                .setFullScreenIntent(openApp(true), true) // full call screen, also when locked
                .build();
        notification.flags |= Notification.FLAG_INSISTENT; // keep ringing
        manager.notify(CALL, notification);
    }

    void clearMessages() {
        manager.cancel(MESSAGE);
    }

    void clearCall() {
        manager.cancel(CALL);
    }
}
