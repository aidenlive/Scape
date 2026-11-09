package stream.scape.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.annotation.Nullable;

/**
 * Foreground "mediaPlayback" service. The WebView does the actual decoding;
 * this service keeps the process prioritised (and a partial wake lock held)
 * while Scape is playing, and publishes a MediaSession so headsets, the lock
 * screen and Android Auto/Bluetooth controls work.
 */
public class MediaPlaybackService extends Service {
    static final String CMD_START = "stream.scape.app.START";
    static final String CMD_UPDATE = "stream.scape.app.UPDATE";
    static final String CMD_STOP = "stream.scape.app.STOP";
    static final String CMD_ACTION = "stream.scape.app.ACTION";
    private static final String CHANNEL_ID = "scape.playback";
    private static final int NOTIFICATION_ID = 7310;

    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private String title = "Scape";
    private String artist = "";
    private String album = "";
    private boolean playing = true;

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Playback", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shows what Scape is playing");
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        session = new MediaSession(this, "Scape");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { forward("play"); }
            @Override public void onPause() { forward("pause"); }
            @Override public void onSkipToNext() { forward("next"); }
            @Override public void onSkipToPrevious() { forward("previous"); }
            @Override public void onStop() { forward("stop"); }
        });
        session.setActive(true);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "scape:playback");
        wakeLock.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String cmd = intent != null ? intent.getAction() : null;
        if (CMD_STOP.equals(cmd)) {
            stopSelfCleanly();
            return START_NOT_STICKY;
        }
        if (CMD_ACTION.equals(cmd)) {
            forward(intent.getStringExtra(ScapeMediaPlugin.EXTRA_ACTION));
            return START_NOT_STICKY;
        }
        if (intent != null) {
            title = orDefault(intent.getStringExtra("title"), "Scape");
            artist = orDefault(intent.getStringExtra("artist"), "");
            album = orDefault(intent.getStringExtra("album"), "");
            playing = intent.getBooleanExtra("playing", true);
        }
        publish();
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }
        if (playing) wakeLock.acquire(6 * 60 * 60 * 1000L);
        else if (wakeLock.isHeld()) wakeLock.release();
        return START_NOT_STICKY;
    }

    private void publish() {
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        b.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(content)
            .setOngoing(playing)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", action("previous", 1)).build())
            .addAction(playing
                ? new Notification.Action.Builder(android.R.drawable.ic_media_pause, "Pause", action("pause", 2)).build()
                : new Notification.Action.Builder(android.R.drawable.ic_media_play, "Play", action("play", 3)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", action("next", 4)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private PendingIntent action(String name, int requestCode) {
        Intent i = new Intent(this, MediaPlaybackService.class);
        i.setAction(CMD_ACTION);
        i.putExtra(ScapeMediaPlugin.EXTRA_ACTION, name);
        return PendingIntent.getService(this, requestCode, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void forward(String action) {
        if (action == null) return;
        Intent b = new Intent(ScapeMediaPlugin.ACTION_BROADCAST);
        b.setPackage(getPackageName());
        b.putExtra(ScapeMediaPlugin.EXTRA_ACTION, action);
        sendBroadcast(b);
    }

    private void stopSelfCleanly() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (session != null) session.release();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static String orDefault(String v, String d) {
        return v == null || v.isEmpty() ? d : v;
    }
}
