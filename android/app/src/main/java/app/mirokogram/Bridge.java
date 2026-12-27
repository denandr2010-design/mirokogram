package app.mirokogram;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.webkit.WebView;

import androidx.core.app.NotificationManagerCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;

import org.json.JSONException;
import org.json.JSONObject;

/** What the page may ask of the phone. Only the page itself gets here: frames of mini apps and plugins do not */
final class Bridge implements WebViewCompat.WebMessageListener {
    private static final String TAG = "Bridge";

    private final Context context;
    private final WebHost host;
    private final FileSaver saver;

    Bridge(Context context, WebHost host) {
        this.context = context;
        this.host = host;
        saver = new FileSaver(context, host);
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message, Uri origin, boolean isMainFrame,
        JavaScriptReplyProxy page) {
        if (!isMainFrame) return;
        if (message.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) {
            saver.write(message.getArrayBuffer());
            return;
        }
        try {
            JSONObject request = new JSONObject(message.getData());
            String type = request.getString("t");
            if (type.equals("hello")) host.connect(page);
            else handle(type, request);
        } catch (JSONException e) {
            Log.w(TAG, "Can't read a message", e);
        }
    }

    private void handle(String type, JSONObject request) throws JSONException {
        MainActivity activity = host.getActivity();
        switch (type) {
            case "shown" -> {
                if (activity != null) activity.hideSplash();
            }
            case "ready" -> {
                Prefs.get(context).edit()
                    .putBoolean(Prefs.IS_AUTHORIZED, request.getBoolean("isAuthorized")).apply();
                WebFiles.get(context).confirm();
                LinkService.refresh(context);
                Updates.get(context).start();
            }
            case "theme" -> {
                int color = Color.parseColor(request.getString("color"));
                boolean isDark = request.getBoolean("isDark");
                Prefs.get(context).edit()
                    .putInt(Prefs.BACKGROUND, color).putBoolean(Prefs.IS_DARK, isDark).apply();
                host.setBackground(color);
                if (activity != null) activity.applyTheme(color, isDark);
            }
            case "keyboardMode" -> {
                if (activity != null) activity.setIsKeyboardOverlay(request.getBoolean("isOverlay"));
            }
            case "keepScreenOn" -> {
                if (activity != null) activity.setIsScreenKept(request.getBoolean("isOn"));
            }
            case "openUrl" -> host.openOutside(Uri.parse(request.getString("url")));

            case "file" -> saver.start(request);
            case "fileText" -> saver.writeText(request.getString("data"));
            case "fileEnd" -> saver.finish(request.optBoolean("isFailed"));
            case "shareText" -> FileSaver.share(context, activity, null, null, request.getString("text"));

            case "message" -> Notifier.showMessage(context, request);
            case "closeMessages" -> Notifier.closeMessages(
                context, request.getString("chatId"), request.optLong("maxId", Long.MAX_VALUE));
            case "call" -> Notifier.showCall(context, request);
            case "callEnd" -> Notifier.closeCall(context);
            case "talking" -> LinkService.setIsTalking(context, request.getBoolean("isTalking"));
            case "media" -> MediaPanel.get(context).update(request);
            case "mediaEnd" -> MediaPanel.get(context).close();

            case "status" -> reply(request, buildStatus());
            case "setLink" -> {
                Prefs.get(context).edit().putBoolean(Prefs.IS_LINK_ON, request.getBoolean("isOn")).apply();
                LinkService.refresh(context);
                reply(request, buildStatus());
            }
            case "askNotifications" -> askNotifications(activity, request);
            case "askBattery" -> {
                if (activity != null) activity.askBattery();
            }
            case "openNotificationSettings" -> {
                if (activity != null) {
                    activity.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName()));
                }
            }
            case "clipboard" -> reply(request, readClipboard());

            case "checkUpdate" -> Updates.get(context).check(request.optBoolean("isManual"));
            case "applyUpdate" -> Updates.get(context).apply();
            default -> Log.w(TAG, "Unknown request " + type);
        }
    }

    private void askNotifications(MainActivity activity, JSONObject request) {
        if (activity == null) {
            reply(request, false);
            return;
        }
        activity.askNotifications((isGranted) -> reply(request, isGranted));
    }

    private JSONObject buildStatus() throws JSONException {
        PowerManager power = context.getSystemService(PowerManager.class);
        return new JSONObject()
            .put("hasNotifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
            .put("isBatteryFree", power.isIgnoringBatteryOptimizations(context.getPackageName()))
            .put("isLinkOn", Prefs.get(context).getBoolean(Prefs.IS_LINK_ON, true))
            .put("build", WebFiles.get(context).getCurrent().build);
    }

    private String readClipboard() {
        ClipData clip = context.getSystemService(ClipboardManager.class).getPrimaryClip();
        if (clip == null || clip.getItemCount() == 0) return "";
        CharSequence text = clip.getItemAt(0).coerceToText(context);
        return text == null ? "" : text.toString();
    }

    private void reply(JSONObject request, Object value) {
        try {
            host.emit(new JSONObject().put("t", "result").put("id", request.optInt("id")).put("value", value));
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }
}
