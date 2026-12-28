package com.meshtalk.app;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** An answer typed into a message notification. */
public class ReplyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle typed = RemoteInput.getResultsFromIntent(intent);
        String chat = intent.getStringExtra(Notifier.EXTRA_CHAT);
        if (typed == null || chat == null) return;
        CharSequence text = typed.getCharSequence(Notifier.KEY_REPLY);
        if (text == null || text.toString().trim().isEmpty()) return;
        MeshCore.get(context).reply(chat, text.toString().trim());
        // The page encrypts and sends it. Start the page if it is not running.
        Page.ensure(context);
    }
}
