package app.mirokogram;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

import androidx.core.app.RemoteInput;

import org.json.JSONException;
import org.json.JSONObject;

/** Buttons of the notifications and answers of the installer */
public final class ActionReceiver extends BroadcastReceiver {
    static final String REPLY = "reply";
    static final String READ = "read";
    static final String DISMISS = "dismiss";
    static final String DECLINE = "decline";
    static final String INSTALL = "install";
    static final String MEDIA = "media:";

    static PendingIntent build(Context context, String action, String chatId, boolean isMutable) {
        JSONObject last = Notifier.getLast(chatId);
        Intent intent = new Intent(context, ActionReceiver.class).setAction(action)
            // Intents that differ only in their extras are the same one for the system
            .setData(Uri.fromParts("chat", chatId, null))
            .putExtra(MainActivity.CHAT_ID, chatId)
            .putExtra(MainActivity.THREAD_ID, last == null ? "" : last.optString("threadId"))
            .putExtra(MainActivity.MESSAGE_ID, last == null ? 0 : last.optLong("messageId"));
        int mutability = !isMutable ? PendingIntent.FLAG_IMMUTABLE
            : Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | mutability);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = String.valueOf(intent.getAction());
        String chatId = intent.getStringExtra(MainActivity.CHAT_ID);
        if (action.startsWith(MEDIA)) {
            MediaPanel.get(context).send(action.substring(MEDIA.length()), null);
            return;
        }
        switch (action) {
            case REPLY -> {
                Bundle input = RemoteInput.getResultsFromIntent(intent);
                CharSequence text = input == null ? null : input.getCharSequence(Notifier.REPLY_KEY);
                if (text == null || text.length() == 0) return;
                send(context, buildEvent("reply", intent, text.toString()));
                Notifier.addOwnReply(context, chatId, text.toString());
            }
            case READ -> {
                send(context, buildEvent("read", intent, null));
                Notifier.closeMessages(context, chatId, Long.MAX_VALUE);
            }
            case DISMISS -> Notifier.closeMessages(context, chatId, Long.MAX_VALUE);
            case DECLINE -> {
                Notifier.closeCall(context);
                send(context, buildEvent("declineCall", intent, null));
            }
            case INSTALL -> Installer.handleResult(context, intent);
            default -> { }
        }
    }

    // The page may be gone together with the process, then it starts anew and gets the event when it is ready
    private static void send(Context context, JSONObject event) {
        if (WebHost.getIsSupported(context)) WebHost.get(context).emitLater(event);
    }

    private static JSONObject buildEvent(String type, Intent intent, String text) {
        try {
            return new JSONObject().put("t", type)
                .put("chatId", intent.getStringExtra(MainActivity.CHAT_ID))
                .put("threadId", intent.getStringExtra(MainActivity.THREAD_ID))
                .put("messageId", intent.getLongExtra(MainActivity.MESSAGE_ID, 0))
                .put("text", text);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }
}
