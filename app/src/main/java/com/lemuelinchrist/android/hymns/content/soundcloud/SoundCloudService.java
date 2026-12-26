package com.lemuelinchrist.android.hymns.content.soundcloud;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.lemuelinchrist.android.hymns.HymnsActivity;
import com.lemuelinchrist.android.hymns.R;

/**
 * Keeps the SoundCloud recordings playing with the screen off or another app in front: Android freezes an app that is
 * not seen unless a foreground service says what it is doing, and that service shows a notification. It plays nothing
 * itself: {@link SoundCloudPlayer} (its WebView, its queue) goes on as it does on the screen, and this service only
 * follows it. The notification names the recording, SoundCloud and the artist, with Play/Pause, Next and Close; the
 * media session gives the same to the lock screen and to headphone buttons.
 * <p>
 * It starts with a recording, from the reader's tap. After a pause it stays {@link #KEEP_PAUSED_MS}, so the reader can
 * go on from the notification, then it ends (the queue stays in the app). Swiping the app away closes the player.
 */
public class SoundCloudService extends Service implements SoundCloudPlayer.Listener {
    static final String ACTION_PLAY = "com.lemuelinchrist.hymns.SOUNDCLOUD_PLAY";
    static final String ACTION_PAUSE = "com.lemuelinchrist.hymns.SOUNDCLOUD_PAUSE";
    static final String ACTION_NEXT = "com.lemuelinchrist.hymns.SOUNDCLOUD_NEXT";
    static final String ACTION_CLOSE = "com.lemuelinchrist.hymns.SOUNDCLOUD_CLOSE";
    static final String CHANNEL = "soundcloud";
    static final int NOTIFICATION = 1;
    /** How long the notification stays after a pause: the time media apps commonly keep it. */
    static final long KEEP_PAUSED_MS = 10 * 60_000;
    /** The locks end by themselves after this, and are taken again while it plays. */
    private static final long LOCK_MS = 10 * 60_000;
    private static final String TAG = "SoundCloudService";
    private static SoundCloudService running;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable end = this::end;
    private SoundCloudPlayer player;
    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private long lockedAt;
    private boolean sounding, ending;
    private String shown = "";   // what the notification says now: it is only sent again when that changes

    // the headphones were pulled out: not on through the speaker
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            SoundCloudPlayer.pauseIfActive();
        }
    };

    /** A recording starts, from a tap (Android lets a service start only then, or while the app is seen). */
    static void start(Context context) {
        if (running != null) return;
        Intent intent = new Intent(context, SoundCloudService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (IllegalStateException e) {   // not allowed now: it plays while the app is seen, as without the service
            Log.w(TAG, "The service may not start now", e);
        }
    }

    public static boolean isRunning() {
        return running != null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        player = SoundCloudPlayer.get(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.soundcloud_channel), NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        session = new MediaSession(this, TAG);
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                play();
            }

            @Override
            public void onPause() {
                player.pause();
            }

            @Override
            public void onSkipToNext() {
                player.next();
            }

            @Override
            public void onStop() {
                player.close();
            }

            @Override
            public void onCustomAction(@NonNull String action, @Nullable Bundle extras) {
                if (ACTION_CLOSE.equals(action)) player.close();
            }
        }, handler);
        session.setActive(true);
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "hymns:soundcloud");
        wakeLock.setReferenceCounted(false);
        WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wifi != null) {
            wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "hymns:soundcloud");
            wifiLock.setReferenceCounted(false);
        }
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        player.addListener(this);
        toForeground();   // here already: a player closed before onStartCommand ends the service
        follow();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        toForeground();   // Android asks for it after every startForegroundService, also when it ends at once
        String action = intent == null ? null : intent.getAction();
        if (ACTION_PLAY.equals(action)) play();
        else if (ACTION_PAUSE.equals(action)) player.pause();
        else if (ACTION_NEXT.equals(action)) player.next();
        else if (ACTION_CLOSE.equals(action)) player.close();
        follow();
        return START_NOT_STICKY;   // the queue is in the app's memory: with the app gone there is nothing to play
    }

    private void play() {
        if (!player.isSounding()) player.togglePlay();
    }

    /** The app was swiped away: the music goes with it. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        player.close();
    }

    @Override
    public void onDestroy() {
        running = null;
        handler.removeCallbacks(end);
        player.removeListener(this);
        unregisterReceiver(noisy);
        unlock();
        session.release();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    // ---- following the player ----

    @Override
    public void onSoundCloudChanged() {
        follow();
    }

    @Override
    public void onSoundCloudProgress(float relative) {
        if (sounding && SystemClock.elapsedRealtime() - lockedAt > LOCK_MS / 2) lock();
    }

    private void follow() {
        if (!player.isActive()) {
            end();
            return;
        }
        boolean now = player.isSounding();
        if (now) {
            handler.removeCallbacks(end);
            ending = false;
            lock();
        } else if (!ending) {
            ending = true;
            handler.postDelayed(end, KEEP_PAUSED_MS);
            unlock();
        }
        sounding = now;
        String says = now + "\n" + player.isPlaying() + "\n" + player.hasNext() + "\n" + title() + "\n" + credit();
        if (says.equals(shown)) return;
        shown = says;
        toForeground();
    }

    private void end() {
        if (player.isSounding() && player.isActive()) return;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Between two recordings nothing sounds, and the phone would sleep before the next one has loaded. */
    private void lock() {
        lockedAt = SystemClock.elapsedRealtime();
        wakeLock.acquire(LOCK_MS);
        if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
    }

    private void unlock() {
        if (wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
    }

    // ---- the notification ----

    /** "E21 · title", as the bar has it. */
    private String title() {
        SoundCloudPlayer.Track track = player.getCurrent();
        if (track == null) return "";
        String name = player.getTitle();
        return String.join(", ", track.hymns) + (name.isEmpty() ? "" : " · " + name);
    }

    /** SoundCloud and who made the recording: they are named wherever it plays. */
    private String credit() {
        String user = player.getUser();
        return getString(R.string.soundcloud_name) + (user.isEmpty() ? "" : " · " + user);
    }

    private void toForeground() {
        boolean now = player.isSounding();
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title())
                .putString(MediaMetadata.METADATA_KEY_ARTIST, credit())
                .build());
        int state = player.isPlaying() ? PlaybackState.STATE_PLAYING : now ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED;
        session.setPlaybackState(new PlaybackState.Builder()
                .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1)
                .setActions(PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                        | (now ? PlaybackState.ACTION_PAUSE : PlaybackState.ACTION_PLAY)
                        | (player.hasNext() ? PlaybackState.ACTION_SKIP_TO_NEXT : 0))
                .addCustomAction(ACTION_CLOSE, getString(R.string.soundcloud_close), R.drawable.ic_close_24dp)
                .build());
        startForeground(NOTIFICATION, notification(now));
    }

    @SuppressWarnings("deprecation")   // the builder without a channel, for Android 7
    private Notification notification(boolean now) {
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        boolean next = player.hasNext();   // not on the last recording of the queue
        b.setSmallIcon(R.drawable.ic_set_note)
                .setContentTitle(title())
                .setContentText(credit())
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, HymnsActivity.class)
                        .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)   // as the launcher: back to where the reader was
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setShowWhen(false)
                .setOngoing(now)
                .addAction(now ? action(ACTION_PAUSE, R.drawable.ic_pause_white_48dp, R.string.soundcloud_pause)
                        : action(ACTION_PLAY, R.drawable.ic_play_arrow_white_48dp, R.string.soundcloud_play));
        if (next) b.addAction(action(ACTION_NEXT, R.drawable.ic_skip_next_24dp, R.string.soundcloud_next));
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(session.getSessionToken());
        b.addAction(action(ACTION_CLOSE, R.drawable.ic_close_24dp, R.string.soundcloud_close))
                .setStyle(next ? style.setShowActionsInCompactView(0, 1, 2) : style.setShowActionsInCompactView(0, 1));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private Notification.Action action(String action, int icon, int label) {
        Intent intent = new Intent(this, SoundCloudService.class).setAction(action);
        PendingIntent pending = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? PendingIntent.getForegroundService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE)
                : PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), getString(label), pending).build();
    }
}
