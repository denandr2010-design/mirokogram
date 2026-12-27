package app.mirokogram;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.content.LocusIdCompat;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Notifications of the system. Belongs to the main thread */
final class Notifier {
    static final String LINK_CHANNEL = "link";
    static final String MEDIA_CHANNEL = "media";
    static final String UPDATE_CHANNEL = "updates";
    static final String REPLY_KEY = "text";
    static final int LINK_ID = 1;
    static final int MEDIA_ID = 2;

    private static final int CHAT_ID = 3;
    private static final int SUMMARY_ID = 4;
    private static final int CALL_ID = 5;
    private static final int UPDATE_ID = 6;
    private static final String GROUP = "messages";
    private static final String CALL_CHANNEL = "calls";
    private static final String SILENT_CHANNEL = "silent";
    private static final String CHAT_CATEGORY = "app.mirokogram.category.CHAT";
    private static final int MAX_MESSAGES = 8;
    private static final int AVATAR_SIZE = 192;
    private static final long CALL_TIMEOUT = 60_000;

    private record Line(long id, String text, Person sender, long time) {}

    private static final class Chat {
        final List<Line> lines = new ArrayList<>();
        JSONObject last;
        IconCompat icon;
    }

    private static final Map<String, Chat> CHATS = new LinkedHashMap<>();

    private Notifier() {}

    static void createChannels(Context context) {
        List<NotificationChannel> channels = new ArrayList<>();
        channels.add(createChannel("private", "Личные сообщения", NotificationManager.IMPORTANCE_HIGH));
        channels.add(createChannel("group", "Группы", NotificationManager.IMPORTANCE_HIGH));
        channels.add(createChannel("channel", "Каналы", NotificationManager.IMPORTANCE_DEFAULT));
        channels.add(createChannel("reaction", "Реакции", NotificationManager.IMPORTANCE_DEFAULT));
        channels.add(createChannel(SILENT_CHANNEL, "Без звука", NotificationManager.IMPORTANCE_LOW));
        NotificationChannel calls = createChannel(CALL_CHANNEL, "Звонки", NotificationManager.IMPORTANCE_HIGH);
        calls.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        calls.enableVibration(true);
        channels.add(calls);
        for (String[] quiet : new String[][] {
            {MEDIA_CHANNEL, "Музыка"}, {UPDATE_CHANNEL, "Обновления"},
        }) channels.add(createChannel(quiet[0], quiet[1], NotificationManager.IMPORTANCE_LOW));
        channels.add(createChannel(LINK_CHANNEL, "Связь в фоне", NotificationManager.IMPORTANCE_MIN));
        channels.forEach((channel) -> channel.setShowBadge(channel.getImportance() > NotificationManager.IMPORTANCE_LOW));
        context.getSystemService(NotificationManager.class).createNotificationChannels(channels);
    }

    static void showMessage(Context context, JSONObject message) {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;
        String chatId = message.optString("chatId");
        Chat chat = CHATS.computeIfAbsent(chatId, (key) -> new Chat());
        chat.last = message;
        String title = message.optString("title");
        Bitmap avatar = decode(message.optString("icon"));
        chat.icon = IconCompat.createWithAdaptiveBitmap(avatar == null ? drawLetter(title) : avatar);

        String senderName = message.optString("sender", title);
        boolean isGroup = message.optString("kind").equals("group");
        Bitmap senderAvatar = isGroup ? decode(message.optString("senderIcon")) : null;
        Person sender = new Person.Builder()
            .setName(senderName.isEmpty() ? title : senderName)
            .setKey(message.optString("senderId", chatId))
            .setIcon(isGroup ? IconCompat.createWithAdaptiveBitmap(
                senderAvatar == null ? drawLetter(senderName) : senderAvatar) : chat.icon)
            .build();
        chat.lines.add(new Line(message.optLong("messageId"), message.optString("text"), sender,
            message.optLong("time", System.currentTimeMillis())));
        if (chat.lines.size() > MAX_MESSAGES) chat.lines.remove(0);
        post(context, chatId, chat, message.optBoolean("isSilent"));
    }

    static void addOwnReply(Context context, String chatId, String text) {
        Chat chat = CHATS.get(chatId);
        if (chat == null) {
            NotificationManagerCompat.from(context).cancel(chatId, CHAT_ID);
            return;
        }
        chat.lines.add(new Line(0, text, null, System.currentTimeMillis()));
        post(context, chatId, chat, true);
    }

    static void closeMessages(Context context, String chatId, long maxId) {
        Chat chat = CHATS.get(chatId);
        if (chat != null) {
            chat.lines.removeIf((line) -> line.id() <= maxId);
            if (!chat.lines.isEmpty()) return;
            CHATS.remove(chatId);
        }
        NotificationManagerCompat.from(context).cancel(chatId, CHAT_ID);
        postSummary(context);
    }

    static void showCall(Context context, JSONObject call) {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;
        String name = call.optString("name");
        Bitmap avatar = decode(call.optString("icon"));
        Person caller = new Person.Builder().setName(name).setImportant(true)
            .setIcon(IconCompat.createWithAdaptiveBitmap(avatar == null ? drawLetter(name) : avatar)).build();
        PendingIntent open = openApp(context, "call", new Intent());
        Notification notification = new NotificationCompat.Builder(context, CALL_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setContentTitle(name)
            .setContentText(call.optBoolean("isVideo") ? "Видеозвонок" : "Звонок")
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
            .setOngoing(true)
            .setTimeoutAfter(CALL_TIMEOUT)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller,
                ActionReceiver.build(context, ActionReceiver.DECLINE, "", false),
                openApp(context, "answer", new Intent().putExtra(MainActivity.IS_ANSWER, true))))
            .build();
        // The ringtone plays until the call is over
        notification.flags |= Notification.FLAG_INSISTENT;
        notify(context, null, CALL_ID, notification);
    }

    static void closeCall(Context context) {
        NotificationManagerCompat.from(context).cancel(CALL_ID);
    }

    static void showUpdate(Context context, String title, String text) {
        notify(context, null, UPDATE_ID, new NotificationCompat.Builder(context, UPDATE_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openApp(context, "update", new Intent()))
            .setAutoCancel(true)
            .build());
    }

    static void showUpdateProgress(Context context, int percent) {
        notify(context, null, UPDATE_ID, new NotificationCompat.Builder(context, UPDATE_CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Скачиваю обновление")
            .setContentText(percent + "%")
            .setProgress(100, percent, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openApp(context, "update", new Intent()))
            .build());
    }

    static void closeUpdate(Context context) {
        NotificationManagerCompat.from(context).cancel(UPDATE_ID);
    }

    static Notification buildLink(Context context) {
        return new NotificationCompat.Builder(context, LINK_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Mirokogram на связи")
            .setContentText("Сообщения приходят, даже когда приложение закрыто")
            .setContentIntent(openApp(context, "link", new Intent()))
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .setOngoing(true)
            .setShowWhen(false)
            .build();
    }

    static PendingIntent openApp(Context context, String key, Intent intent) {
        intent.setClass(context, MainActivity.class).setAction("app.mirokogram.OPEN." + key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void post(Context context, String chatId, Chat chat, boolean isSilent) {
        JSONObject last = chat.last;
        String kind = last.optString("kind");
        boolean isGroup = kind.equals("group");
        String title = last.optString("title");

        Person self = new Person.Builder().setName("Вы").build();
        NotificationCompat.MessagingStyle style = new NotificationCompat.MessagingStyle(self)
            .setGroupConversation(isGroup)
            .setConversationTitle(isGroup ? title : null);
        chat.lines.forEach((line) -> style.addMessage(line.text(), line.time(), line.sender()));

        Intent open = buildChatIntent(chatId, last);
        String channel = isSilent ? SILENT_CHANNEL : last.optBoolean("isReaction") ? "reaction" : kind;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xff7a63f5)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentTitle(title)
            .setContentText(last.optString("text"))
            .setStyle(style)
            .setContentIntent(openApp(context, chatId, open))
            .setDeleteIntent(ActionReceiver.build(context, ActionReceiver.DISMISS, chatId, false))
            .setGroup(GROUP)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setNumber(chat.lines.size())
            .setSilent(isSilent)
            .setAutoCancel(true);

        if (last.optBoolean("canReply")) {
            RemoteInput input = new RemoteInput.Builder(REPLY_KEY).setLabel("Ответ").build();
            builder.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_notification, "Ответить",
                ActionReceiver.build(context, ActionReceiver.REPLY, chatId, true))
                .addRemoteInput(input)
                .setAllowGeneratedReplies(true)
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
                .setShowsUserInterface(false)
                .build());
        }
        if (!last.optBoolean("isHidden")) {
            builder.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_notification, "Прочитано",
                ActionReceiver.build(context, ActionReceiver.READ, chatId, false))
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ)
                .setShowsUserInterface(false)
                .build());
            addShortcut(context, chatId, chat, title, open);
            builder.setShortcutId(chatId).setLocusId(new LocusIdCompat(chatId));
        }
        notify(context, chatId, CHAT_ID, builder.build());
        postSummary(context);
    }

    // The system puts such notifications into its list of conversations and offers the chat in the share sheet
    private static void addShortcut(Context context, String chatId, Chat chat, String title, Intent open) {
        try {
            ShortcutManagerCompat.pushDynamicShortcut(context, new ShortcutInfoCompat.Builder(context, chatId)
                .setShortLabel(title.isEmpty() ? "Чат" : title)
                .setIcon(chat.icon)
                .setIntent(new Intent(open).setClass(context, MainActivity.class).setAction(MainActivity.OPEN_CHAT))
                .setLongLived(true)
                .setLocusId(new LocusIdCompat(chatId))
                .setCategories(Set.of(CHAT_CATEGORY))
                .setPerson(new Person.Builder().setName(title).setKey(chatId).setIcon(chat.icon).build())
                .build());
        } catch (RuntimeException e) {
            Log.w("Notifier", "No shortcut for a chat", e);
        }
    }

    static Intent buildChatIntent(String chatId, JSONObject message) {
        return new Intent()
            .putExtra(MainActivity.CHAT_ID, chatId)
            .putExtra(MainActivity.MESSAGE_ID, message.optLong("messageId"))
            .putExtra(MainActivity.THREAD_ID, message.optString("threadId"));
    }

    static JSONObject getLast(String chatId) {
        Chat chat = CHATS.get(chatId);
        return chat == null ? null : chat.last;
    }

    private static void postSummary(Context context) {
        if (CHATS.size() < 2) {
            NotificationManagerCompat.from(context).cancel(SUMMARY_ID);
            return;
        }
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle();
        CHATS.values().forEach((chat) -> style.addLine(
            chat.last.optString("title") + ": " + chat.last.optString("text")));
        notify(context, null, SUMMARY_ID, new NotificationCompat.Builder(context, SILENT_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xff7a63f5)
            .setStyle(style)
            .setGroup(GROUP)
            .setGroupSummary(true)
            .setContentIntent(openApp(context, "summary", new Intent()))
            .setAutoCancel(true)
            .build());
    }

    private static void notify(Context context, String tag, int id, Notification notification) {
        try {
            NotificationManagerCompat.from(context).notify(tag, id, notification);
        } catch (SecurityException e) {
            // The user has just forbidden them
        }
    }

    private static NotificationChannel createChannel(String id, String name, int importance) {
        return new NotificationChannel(id, name, importance);
    }

    static Bitmap decode(String dataUrl) {
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        try {
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            Bitmap picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            return picture == null ? null : fitAvatar(picture);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    // An adaptive picture loses a third to the mask, so the avatar stands in its middle over its own blown up copy
    private static Bitmap fitAvatar(Bitmap picture) {
        Bitmap result = Bitmap.createBitmap(AVATAR_SIZE, AVATAR_SIZE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(result);
        float inner = AVATAR_SIZE * 2f / 3;
        float scale = inner / Math.min(picture.getWidth(), picture.getHeight());
        BitmapShader shader = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        Matrix matrix = new Matrix();
        matrix.setScale(scale, scale);
        matrix.postTranslate((AVATAR_SIZE - picture.getWidth() * scale) / 2,
            (AVATAR_SIZE - picture.getHeight() * scale) / 2);
        shader.setLocalMatrix(matrix);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(shader);
        canvas.drawRect(0, 0, AVATAR_SIZE, AVATAR_SIZE, paint);
        return result;
    }

    private static Bitmap drawLetter(String name) {
        Bitmap result = Bitmap.createBitmap(AVATAR_SIZE, AVATAR_SIZE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(result);
        canvas.drawColor(Color.HSVToColor(new float[] {Math.abs(name.hashCode()) % 360, 0.55f, 0.8f}));
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.WHITE);
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setTextSize(AVATAR_SIZE * 0.34f);
        paint.setTextAlign(Paint.Align.CENTER);
        String letter = name.isEmpty() ? "?"
            : new String(Character.toChars(name.codePointAt(0))).toUpperCase();
        canvas.drawText(letter, AVATAR_SIZE / 2f, AVATAR_SIZE / 2f - (paint.ascent() + paint.descent()) / 2, paint);
        return result;
    }
}
