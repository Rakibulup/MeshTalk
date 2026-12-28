package com.meshtalk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Builds every notification the app shows. */
class Notifier {
    static final int ONGOING = 1;
    private static final int MESSAGE = 2;
    private static final int CALL = 3;

    static final String EXTRA_CHAT = "chat";
    static final String KEY_REPLY = "reply";

    private static final String CHANNEL_ONGOING = "ongoing";
    private static final String CHANNEL_MESSAGES = "messages";
    private static final String CHANNEL_CALLS = "calls";
    private static final int TEAL = 0xFF12B8A6;

    /** What one chat's notification is showing. */
    private static class Thread_ {
        String title;
        Bitmap photo;
        final List<String> texts = new ArrayList<>();
        final List<Long> times = new ArrayList<>();
        final List<Boolean> mine = new ArrayList<>();

        void add(String text, boolean own) {
            texts.add(text);
            times.add(System.currentTimeMillis());
            mine.add(own);
            if (texts.size() > 6) {
                texts.remove(0);
                times.remove(0);
                mine.remove(0);
            }
        }
    }

    private static final Map<String, Thread_> threads = new HashMap<>();
    private static long lastMessage;

    private final Context context;
    private final NotificationManager manager;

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

    /** Opens the app on this conversation. The address keeps one chat's intent apart from another's. */
    private PendingIntent openChat(String chat) {
        return PendingIntent.getActivity(context, 3,
                new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        .setData(Uri.parse("meshtalk://chat/" + Uri.encode(chat)))
                        .putExtra(EXTRA_CHAT, chat),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    private Notification.Builder builder(String channel, String title, String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, channel)
                : new Notification.Builder(context);
        return builder.setSmallIcon(R.drawable.ic_stat)
                .setColor(TEAL)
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

    private static boolean soundedJustNow() {
        // A push and the connection may both report the same message: sound only once.
        long now = System.currentTimeMillis();
        boolean again = now - lastMessage < 4000;
        lastMessage = now;
        return again;
    }

    /** A notice without the message itself, used while the page cannot read it. */
    @SuppressWarnings("deprecation")
    void message(String title, String text) {
        manager.notify(MESSAGE, builder(CHANNEL_MESSAGES, title, text)
                .setOnlyAlertOnce(soundedJustNow())
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .build());
    }

    /** A message in one conversation, with a box to answer it. */
    void chat(String chat, String title, String text, String photo, boolean bangla) {
        Thread_ thread = threads.get(chat);
        if (thread == null) threads.put(chat, thread = new Thread_());
        thread.title = title;
        thread.photo = decode(photo);
        thread.add(text, false);
        manager.cancel(MESSAGE); // the plain "new message" notice, if any
        show(chat, thread, soundedJustNow(), bangla);
    }

    /** Puts the answer into the notification; Android waits for this before clearing its spinner. */
    void replied(String chat, String text, boolean bangla) {
        Thread_ thread = threads.get(chat);
        if (thread == null) {
            thread = new Thread_();
            thread.title = "MeshTalk";
            threads.put(chat, thread);
        }
        thread.add(text, true);
        show(chat, thread, true, bangla);
    }

    private static Bitmap decode(String photo) {
        if (photo == null || photo.isEmpty()) return null;
        try {
            byte[] bytes = Base64.decode(photo, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    @SuppressWarnings("deprecation")
    private void show(String chat, Thread_ thread, boolean quiet, boolean bangla) {
        String you = bangla ? "আপনি" : "You";
        int last = thread.texts.size() - 1;
        Notification.Builder builder = builder(CHANNEL_MESSAGES, thread.title, thread.texts.get(last))
                .setContentIntent(openChat(chat))
                .setOnlyAlertOnce(quiet)
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setCategory(Notification.CATEGORY_MESSAGE);
        if (!quiet) builder.setDefaults(Notification.DEFAULT_ALL);
        if (thread.photo != null) builder.setLargeIcon(thread.photo);

        if (Build.VERSION.SDK_INT >= 24) {
            Notification.MessagingStyle style = new Notification.MessagingStyle(you);
            for (int i = 0; i <= last; i++) {
                style.addMessage(thread.texts.get(i), thread.times.get(i), thread.mine.get(i) ? null : thread.title);
            }
            builder.setStyle(style);
        } else {
            StringBuilder all = new StringBuilder();
            for (int i = 0; i <= last; i++) {
                if (i > 0) all.append('\n');
                if (thread.mine.get(i)) all.append(you).append(": ");
                all.append(thread.texts.get(i));
            }
            builder.setStyle(new Notification.BigTextStyle().bigText(all));
        }

        // The answer is written into this intent by Android, so it has to be changeable.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent answer = PendingIntent.getBroadcast(context, 4,
                new Intent(context, ReplyReceiver.class)
                        .setData(Uri.parse("meshtalk://reply/" + Uri.encode(chat)))
                        .putExtra(EXTRA_CHAT, chat),
                flags);
        RemoteInput input = new RemoteInput.Builder(KEY_REPLY)
                .setLabel(bangla ? "উত্তর লিখুন..." : "Write a reply...")
                .build();
        builder.addAction(new Notification.Action.Builder(R.drawable.ic_stat, bangla ? "উত্তর দিন" : "Reply", answer)
                .addRemoteInput(input)
                .build());
        manager.notify(chat, MESSAGE, builder.build());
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

    void clearChat(String chat) {
        threads.remove(chat);
        manager.cancel(chat, MESSAGE);
    }

    void clearCall() {
        manager.cancel(CALL);
    }
}
