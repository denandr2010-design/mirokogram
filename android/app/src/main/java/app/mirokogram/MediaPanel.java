package app.mirokogram;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.PowerManager;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Controls of the player on the lock screen, in the shade and on headphones. Belongs to the main thread */
final class MediaPanel {
    private static MediaPanel instance;

    private final Context context;
    private final PowerManager.WakeLock wakeLock;
    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            // The headphones are out
            send("pause", null);
        }
    };
    private MediaSession session;
    private boolean isPlaying;
    private String title = "";
    private String artist = "";
    private String artwork = "";
    private Bitmap cover;

    static MediaPanel get(Context context) {
        if (instance == null) instance = new MediaPanel(context.getApplicationContext());
        return instance;
    }

    static boolean getIsActive() {
        return instance != null && instance.session != null;
    }

    private MediaPanel(Context context) {
        this.context = context;
        wakeLock = context.getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mirokogram:media");
        wakeLock.setReferenceCounted(false);
    }

    void update(JSONObject media) {
        boolean isNew = session == null;
        if (isNew) open();
        title = media.optString("title", title);
        artist = media.optString("artist", artist);
        if (media.has("artwork") && !artwork.equals(media.optString("artwork"))) {
            artwork = media.optString("artwork");
            cover = decode(artwork);
        }
        long duration = (long) (media.optDouble("duration", 0) * 1000);
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration > 0 ? duration : -1);
        if (cover != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover);
        session.setMetadata(metadata.build());

        boolean wasPlaying = isPlaying;
        isPlaying = media.optBoolean("isPlaying");
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_STOP;
        if (media.optBoolean("hasNext")) actions |= PlaybackState.ACTION_SKIP_TO_NEXT;
        if (media.optBoolean("hasPrevious")) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (media.optBoolean("canSeek") && duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                (long) (media.optDouble("position", 0) * 1000), (float) media.optDouble("rate", 1))
            .build());
        session.setActive(true);

        if (isPlaying && !wasPlaying) {
            wakeLock.acquire();
            ContextCompat.registerReceiver(context, noisyReceiver,
                new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_EXPORTED);
        } else if (!isPlaying && wasPlaying) {
            rest();
        }
        LinkService.refresh(context);
    }

    void close() {
        if (session == null) return;
        if (isPlaying) rest();
        isPlaying = false;
        session.release();
        session = null;
        LinkService.refresh(context);
    }

    void send(String action, Double time) {
        WebHost host = WebHost.peek();
        if (host == null) return;
        try {
            host.emit(new JSONObject().put("t", "media").put("action", action).put("time", time));
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    Notification buildNotification() {
        PlaybackState state = session.getController().getPlaybackState();
        long actions = state == null ? 0 : state.getActions();
        Notification.Builder builder = new Notification.Builder(context, Notifier.MEDIA_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(artist)
            .setLargeIcon(cover)
            .setContentIntent(Notifier.openApp(context, "media", new Intent()))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setShowWhen(false)
            .setOngoing(isPlaying);
        List<Integer> compact = new ArrayList<>();
        if ((actions & PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0) {
            compact.add(compact.size());
            builder.addAction(buildAction(R.drawable.ic_previous, "Назад", "previoustrack"));
        }
        compact.add(compact.size());
        builder.addAction(isPlaying ? buildAction(R.drawable.ic_pause, "Пауза", "pause")
            : buildAction(R.drawable.ic_play, "Играть", "play"));
        if ((actions & PlaybackState.ACTION_SKIP_TO_NEXT) != 0) {
            compact.add(compact.size());
            builder.addAction(buildAction(R.drawable.ic_next, "Дальше", "nexttrack"));
        }
        return builder.setStyle(new Notification.MediaStyle()
            .setMediaSession(session.getSessionToken())
            .setShowActionsInCompactView(compact.stream().mapToInt(Integer::intValue).toArray())).build();
    }

    private void open() {
        session = new MediaSession(context, "Mirokogram");
        session.setSessionActivity(Notifier.openApp(context, "media", new Intent()));
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                send("play", null);
            }

            @Override
            public void onPause() {
                send("pause", null);
            }

            @Override
            public void onStop() {
                send("pause", null);
            }

            @Override
            public void onSkipToNext() {
                send("nexttrack", null);
            }

            @Override
            public void onSkipToPrevious() {
                send("previoustrack", null);
            }

            @Override
            public void onSeekTo(long position) {
                send("seekto", position / 1000d);
            }
        });
    }

    private void rest() {
        wakeLock.release();
        context.unregisterReceiver(noisyReceiver);
    }

    private Notification.Action buildAction(int icon, String label, String action) {
        Intent intent = new Intent(context, ActionReceiver.class).setAction(ActionReceiver.MEDIA + action)
            .setData(Uri.fromParts("media", action, null));
        return new Notification.Action.Builder(Icon.createWithResource(context, icon), label,
            PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)).build();
    }

    private static Bitmap decode(String dataUrl) {
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
    }
}
