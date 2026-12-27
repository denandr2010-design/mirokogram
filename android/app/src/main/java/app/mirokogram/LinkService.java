package app.mirokogram;

import android.Manifest;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Tells the system that the app is at work while its screen is closed: it waits for messages, plays music or holds a
 * call. The work itself is done by the page in `WebHost`.
 */
public final class LinkService extends Service {
    private static final String TAG = "LinkService";

    private static LinkService instance;
    private static boolean isTalking;

    static void refresh(Context context) {
        if (!getIsNeeded(context)) {
            context.stopService(new Intent(context, LinkService.class));
            return;
        }
        if (instance != null) {
            instance.show();
            return;
        }
        try {
            ContextCompat.startForegroundService(context, new Intent(context, LinkService.class));
        } catch (RuntimeException e) {
            // Since Android 12 only an open app may start it, so it waits for the next time
            Log.w(TAG, "Not now", e);
        }
    }

    static void setIsTalking(Context context, boolean value) {
        isTalking = value;
        refresh(context);
    }

    private static boolean getIsNeeded(Context context) {
        return getIsLinkNeeded(context) || isTalking || MediaPanel.getIsActive();
    }

    private static boolean getIsLinkNeeded(Context context) {
        SharedPreferences prefs = Prefs.get(context);
        return prefs.getBoolean(Prefs.IS_LINK_ON, true) && prefs.getBoolean(Prefs.IS_AUTHORIZED, false)
            && WebHost.getIsSupported(context);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        show();
        if (!getIsNeeded(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        WebHost.get(this);
        Updates.get(this).start();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void show() {
        boolean isMedia = MediaPanel.getIsActive();
        Notification notification = isMedia ? MediaPanel.get(this).buildNotification() : Notifier.buildLink(this);
        int types = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && isMedia) {
            types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && isTalking && getHasMicrophone()) {
            types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && (types == 0 || getIsLinkNeeded(this))) {
            types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
        }
        try {
            ServiceCompat.startForeground(this, isMedia ? Notifier.MEDIA_ID : Notifier.LINK_ID, notification, types);
        } catch (RuntimeException e) {
            Log.w(TAG, "The system doesn't let it work", e);
            stopSelf();
        }
    }

    private boolean getHasMicrophone() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }
}
