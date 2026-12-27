package app.mirokogram;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Brings the connection back after the phone or the app itself has been restarted */
public final class StartReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        LinkService.refresh(context);
    }
}
