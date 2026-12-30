package com.lemuelinchrist.android.hymns.content.soundcloud;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.WebResourceErrorCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.PlayButton;
import com.lemuelinchrist.android.hymns.content.sheetmusic.SheetPlayer;
import org.json.JSONException;
import org.json.JSONObject;

import java.net.URI;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Plays a queue of SoundCloud recordings for the SoundCloud bar ({@link SoundCloudBar}), for the whole app: the queue
 * goes on while the reader moves from hymn to hymn. A tap on a SoundCloud recording in a hymn's links card plays it
 * first, then the album's other recordings that the app links (the same album and artist in the link table) in random
 * order, or for a recording with no album the artist's others ({@link #queueFor}); every recording in it belongs to a
 * hymn of the app.
 * <p>
 * The sound is SoundCloud's own embedded player (the Widget API) in a WebView of the application
 * (assets/soundcloud/player.html), played unseen and shown in the bar's queue. One player at a time: the hymn's own
 * players (the sheet, the jukebox, the sheet music viewer) pause it ({@link #pauseIfActive()}), and a recording that
 * starts stops them. {@link SoundCloudService} runs while it plays, so it goes on with the screen off or another app in
 * front.
 * A recording takes a moment to load, so {@link #wanted} keeps whether it is still to be heard when it is ready.
 * <p>
 * The page and the app talk through a message port that only the page is given: SoundCloud's frame inside it cannot
 * call the app.
 */
public final class SoundCloudPlayer {
    /** The longest queue made of an artist's recordings (for one with no album), the tapped one included. */
    public static final int MOST_OF_AN_ARTIST = 30;
    /** How many tracks are loaded at once when playing a large SoundCloud account; the rest stay ready in the pool. */
    public static final int ACCOUNT_BATCH_SIZE = 50;
    /** When playback gets within this many tracks of the end of a batched queue, the next batch appends automatically. */
    static final int AUTO_APPEND_THRESHOLD = 3;
    private static final String ORIGIN = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String PAGE = ORIGIN + "/assets/soundcloud/player.html";
    private static final String SOUNDCLOUD = "https://soundcloud.com/";
    /** How long a recording may take to load before SoundCloud counts as out of reach. */
    private static final long LOAD_TIMEOUT_MS = 20_000;
    private static SoundCloudPlayer instance;

    /** A recording of the queue: its address, the hymns it is linked to (the one it was chosen from first), its title, who made it. */
    public static final class Track {
        public final String url;
        public final List<String> hymns;
        public final String title;
        public final String artist;

        public Track(String url, List<String> hymns, String title, String artist) {
            this.url = url;
            this.hymns = Collections.unmodifiableList(new ArrayList<>(hymns));
            this.title = title == null ? "" : title.trim();
            this.artist = artist == null ? "" : artist.trim();
        }

        public String firstHymn() {
            return hymns.isEmpty() ? "" : hymns.get(0);
        }
    }

    /** Told on the main thread whenever something the bar shows changes; the progress is told apart, often. */
    public interface Listener {
        void onSoundCloudChanged();

        void onSoundCloudProgress(float relative);
    }

    private final Context context;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<Listener> listeners = new CopyOnWriteArrayList<>();
    private WebView webview;
    private boolean ready;
    private WebMessagePort port;   // the page's, kept while the page lives
    private String pending;   // the address to load as soon as the page is ready
    private boolean wanted;   // the reader wants to hear it: false from a pause, also while it still loads
    private boolean loading;   // a recording was chosen and does not sound yet
    private long pausedAt;
    private final Runnable skip = this::next;   // after a recording that cannot be played
    private final Runnable loadTimeout = this::unreachable;

    private List<Track> queue = new ArrayList<>();
    private final List<Track> pool = new ArrayList<>();
    private int pos = -1;
    private String album = "", albumArtist = "", albumUrl = "";
    private boolean playing;
    private float progress;
    // what SoundCloud says of the recording playing: the credit line
    private String soundTitle = "", soundUrl = "", user = "", userUrl = "", artwork = "";

    private SoundCloudPlayer(Context context) {
        this.context = context.getApplicationContext();
    }

    public static synchronized SoundCloudPlayer get(Context context) {
        if (instance == null) instance = new SoundCloudPlayer(context);
        return instance;
    }

    /**
     * Pauses the recording, playing or still loading: another player of the app starts, or the headphones come out.
     */
    public static synchronized void pauseIfActive() {
        if (instance != null && (instance.playing || instance.wanted)) instance.pause();
    }

    /** The address of the SoundCloud account a recording is on ("https://soundcloud.com/name/"), else "" (a short link). */
    public static String accountOf(String url) {
        if (url == null || !url.startsWith(SOUNDCLOUD)) return "";
        int end = url.indexOf('/', SOUNDCLOUD.length());
        return end <= SOUNDCLOUD.length() ? "" : url.substring(0, end + 1);
    }

    /** An https address on this host or under it: what SoundCloud's player says is checked before the app uses it. */
    static boolean isOn(String url, String host) {
        try {
            URI uri = new URI(url);
            String h = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            return "https".equalsIgnoreCase(uri.getScheme()) && (h.equals(host) || h.endsWith("." + host));
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * The queue for a tapped recording: that recording first (with the hymn it was tapped on first), then the others
     * in random order. others: its album's recordings in the link table, or its artist's when it has no album (it can
     * be among them); most: the longest the queue gets.
     */
    public static List<Track> queueFor(String url, String hymnId, String artist, List<Track> others, int most, Random random) {
        Track first = null;
        List<Track> rest = new ArrayList<>();
        for (Track t : others) {
            if (t.url.equals(url)) first = t;
            else rest.add(t);
        }
        List<String> hymns = new ArrayList<>();
        hymns.add(hymnId);
        if (first != null) {
            for (String h : first.hymns) if (!h.equals(hymnId)) hymns.add(h);
        }
        List<Track> result = new ArrayList<>();
        result.add(new Track(url, hymns, first != null ? first.title : "", first != null ? first.artist : artist));
        Collections.shuffle(rest, random);
        result.addAll(rest.subList(0, Math.min(rest.size(), most - 1)));
        return result;
    }

    /**
     * Builds a shuffled queue from {@code tracks}. When {@code firstUrl} is given, that track goes first (with
     * {@code firstHymnId} first in its hymn list if present) and the remaining tracks follow in random order; otherwise
     * the whole list is shuffled.
     */
    public static List<Track> shuffledQueue(List<Track> tracks, @Nullable String firstUrl, @Nullable String firstHymnId, Random random) {
        if (tracks == null || tracks.isEmpty()) return new ArrayList<>();
        if (firstUrl == null || firstUrl.isEmpty()) {
            List<Track> copy = new ArrayList<>(tracks);
            Collections.shuffle(copy, random);
            return copy;
        }
        Track first = null;
        List<Track> rest = new ArrayList<>();
        for (Track t : tracks) {
            if (first == null && t.url.equals(firstUrl)) first = t;
            else rest.add(t);
        }
        List<Track> result = new ArrayList<>(tracks.size());
        if (first != null) {
            List<String> hymns = new ArrayList<>();
            if (firstHymnId != null && !firstHymnId.isEmpty()) hymns.add(firstHymnId);
            for (String h : first.hymns) if (!hymns.contains(h)) hymns.add(h);
            result.add(new Track(first.url, hymns, first.title, first.artist));
        }
        Collections.shuffle(rest, random);
        result.addAll(rest);
        return result;
    }

    /** Plays a queue from its first recording; album and artist name the queue. Returns false if empty or offline. */
    public boolean play(List<Track> tracks, String album, String artist) {
        return play(tracks, album, artist, "");
    }

    /** Plays a queue from its first recording with an optional SoundCloud playlist or account URL for the heading. */
    public boolean play(List<Track> tracks, String album, String artist, String albumUrl) {
        return playBatched(tracks, Integer.MAX_VALUE, album, artist, albumUrl);
    }

    /**
     * Plays a queue in batches: loads up to {@code batchSize} tracks immediately and keeps the remainder in the pool
     * for {@link #loadMore(int)} (and automatic append near the end of the loaded queue). Returns false if empty or offline.
     */
    public boolean playBatched(List<Track> tracks, int batchSize, String album, String artist) {
        return playBatched(tracks, batchSize, album, artist, "");
    }

    public boolean playBatched(List<Track> tracks, int batchSize, String album, String artist, String albumUrl) {
        if (tracks == null || tracks.isEmpty() || saidOffline()) return false;
        int take = Math.min(tracks.size(), Math.max(1, batchSize));
        queue = new ArrayList<>(tracks.subList(0, take));
        pool.clear();
        if (take < tracks.size()) pool.addAll(tracks.subList(take, tracks.size()));
        this.album = album == null ? "" : album;
        this.albumArtist = artist == null ? "" : artist;
        this.albumUrl = albumUrl == null ? "" : albumUrl;
        playAt(0);
        return true;
    }

    /** Moves up to {@code count} tracks from the remaining pool onto the end of the queue. Returns how many were added. */
    public int loadMore(int count) {
        if (pool.isEmpty() || count <= 0) return 0;
        int take = Math.min(count, pool.size());
        queue.addAll(pool.subList(0, take));
        pool.subList(0, take).clear();
        changed();
        return take;
    }

    public int getRemainingCount() {
        return pool.size();
    }

    public boolean hasMoreInPool() {
        return !pool.isEmpty();
    }

    public int getTotalCount() {
        return queue.size() + pool.size();
    }

    public void playAt(int index) {
        if (index < 0 || index >= queue.size()) return;
        handler.removeCallbacks(skip);
        if (saidOffline()) {   // the bar stays on the recording it has, which may still play to its end
            wanted = playing;
            loading = false;   // else the notification and the locks stay for a recording that never comes
            changed();
            return;
        }
        pos = index;
        // Near the end of a batched account queue, pull the next batch automatically so playback keeps flowing.
        if (!pool.isEmpty() && pos >= queue.size() - AUTO_APPEND_THRESHOLD) {
            int take = Math.min(ACCOUNT_BATCH_SIZE, pool.size());
            queue.addAll(pool.subList(0, take));
            pool.subList(0, take).clear();
        }
        playing = false;
        wanted = true;
        loading = true;
        handler.removeCallbacks(loadTimeout);
        handler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
        progress = 0;
        soundTitle = soundUrl = user = userUrl = artwork = "";
        String url = queue.get(index).url;
        if (webview == null) {
            pending = url;
            create();
        } else if (!ready) {
            pending = url;
        } else {
            load(url);
        }
        changed();
        tellProgress();
        SoundCloudService.start(context);
    }

    public void togglePlay() {
        if (pos < 0) return;
        if (playing) {
            pause();
        } else if (webview == null) {   // SoundCloud could not be reached: try again
            playAt(pos);
        } else {
            wanted = true;
            run("scPlay()");
            SoundCloudService.start(context);
        }
    }

    public void pause() {
        wanted = false;
        pausedAt = SystemClock.elapsedRealtime();
        handler.removeCallbacks(skip);
        if (webview != null) run("scPause()");
        if (playing || loading) {
            playing = false;
            loading = false;
            changed();
        }
    }

    /**
     * It sounds though it was paused: SoundCloud's player does not hear a pause while a recording is just starting, so
     * it is paused again. Not when it was started in SoundCloud's own player, which takes its being on the screen.
     */
    private boolean pausedAgain() {
        if (wanted || (webview.getWindowVisibility() == View.VISIBLE && SystemClock.elapsedRealtime() - pausedAt > 1500)) return false;
        run("scPause()");
        return true;
    }

    public void next() {
        if (pos < queue.size() - 1) {
            playAt(pos + 1);
        } else if (!pool.isEmpty()) {
            loadMore(ACCOUNT_BATCH_SIZE);
            if (pos < queue.size() - 1) playAt(pos + 1);
        }
    }

    public void previous() {
        if (webview != null) run("scPrev()");
    }

    /** Stops and forgets the queue: the bar goes away. */
    public void close() {
        drop();
        queue = new ArrayList<>();
        pool.clear();
        pos = -1;
        album = albumArtist = albumUrl = "";
        changed();
    }

    /** SoundCloud's player did not load: the queue stops where it is, and Play or a tap on a recording tries again. */
    private void unreachable() {
        if (pos < 0) return;
        if (wanted) Toast.makeText(context, online() ? R.string.soundcloud_unreachable : R.string.soundcloud_offline, Toast.LENGTH_LONG).show();
        drop();
        changed();
    }

    /** Lets go of the page; the queue stays. */
    private void drop() {
        handler.removeCallbacks(skip);
        handler.removeCallbacks(loadTimeout);
        if (webview != null) {
            detach();
            webview.destroy();
            webview = null;
        }
        port = null;
        ready = false;
        pending = null;
        playing = false;
        wanted = false;
        loading = false;
    }

    // ---- what the bar shows ----

    public boolean isActive() {
        return pos >= 0;
    }

    public boolean isPlaying() {
        return playing;
    }

    /** It plays, or a recording that will play is on its way. */
    public boolean isSounding() {
        return playing || loading;
    }

    public List<Track> getQueue() {
        return Collections.unmodifiableList(queue);
    }

    public int getPosition() {
        return pos;
    }

    @Nullable
    public Track getCurrent() {
        return pos >= 0 && pos < queue.size() ? queue.get(pos) : null;
    }

    public boolean hasNext() {
        return pos < queue.size() - 1 || !pool.isEmpty();
    }

    public String getAlbum() {
        return album;
    }

    public String getAlbumArtist() {
        return albumArtist;
    }

    public String getAlbumUrl() {
        return albumUrl;
    }

    public float getProgress() {
        return progress;
    }

    /** The recording's title: ours (the link table), else SoundCloud's. */
    public String getTitle() {
        Track t = getCurrent();
        return t != null && !t.title.isEmpty() ? t.title : soundTitle;
    }

    /** Who made it: as SoundCloud names them, else as the link table does. */
    public String getUser() {
        Track t = getCurrent();
        return !user.isEmpty() ? user : t != null ? t.artist : "";
    }

    public String getUserUrl() {
        Track t = getCurrent();
        return !userUrl.isEmpty() ? userUrl : t != null ? t.url : "";
    }

    public String getSoundUrl() {
        Track t = getCurrent();
        return !soundUrl.isEmpty() ? soundUrl : t != null ? t.url : "";
    }

    public String getArtwork() {
        return artwork;
    }

    public void addListener(Listener l) {
        if (!listeners.contains(l)) listeners.add(l);
    }

    public void removeListener(Listener l) {
        listeners.remove(l);
    }

    /** Shows SoundCloud's own player in the bar's queue (it is the same WebView, which goes on playing). */
    public void attach(ViewGroup parent) {
        if (webview == null || webview.getParent() == parent) return;
        detach();
        parent.addView(webview, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    public void detach() {
        if (webview != null && webview.getParent() instanceof ViewGroup) ((ViewGroup) webview.getParent()).removeView(webview);
        sizeUnseen();
    }

    /**
     * Unseen, the WebView still needs a size: SoundCloud's player draws its waveform before it plays, and on a page of
     * no size it fails ("canvas element with a width or height of 0") and never starts.
     */
    private void sizeUnseen() {
        if (webview == null || webview.getParent() != null) return;
        float density = context.getResources().getDisplayMetrics().density;
        int w = Math.round(360 * density), h = Math.round(120 * density);
        webview.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        webview.layout(0, 0, w, h);
    }

    // ---- the page ----

    private void load(String url) {
        run("scLoad(" + JSONObject.quote(url) + ")");
    }

    private void run(String js) {
        if (webview != null) webview.evaluateJavascript(js, null);
    }

    private void changed() {
        for (Listener l : listeners) l.onSoundCloudChanged();
    }

    private void tellProgress() {
        for (Listener l : listeners) l.onSoundCloudProgress(progress);
    }

    private boolean saidOffline() {
        if (online()) return false;
        Toast.makeText(context, R.string.soundcloud_offline, Toast.LENGTH_LONG).show();
        return true;
    }

    private boolean online() {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void create() {
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(context))
                .build();
        ready = false;
        webview = new WebView(context);
        webview.setBackgroundColor(0);
        webview.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            // the page itself stays; a link tapped in SoundCloud's player (the artist, the track) opens outside the app
            @Override
            public boolean shouldOverrideUrlLoading(@NonNull WebView view, @NonNull WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (isOn(url, "soundcloud.com")) SoundCloudBar.openOutside(view.getContext(), url);
                return true;
            }

            // SoundCloud's script or its player did not come (no network, or one that blocks it): no need to wait for the timeout
            @Override
            public void onReceivedError(@NonNull WebView view, @NonNull WebResourceRequest request, @NonNull WebResourceErrorCompat error) {
                Uri uri = request.getUrl();
                if (!"w.soundcloud.com".equals(uri.getHost()) || uri.getPath() == null || !uri.getPath().startsWith("/player")) return;
                handler.post(() -> {
                    if (view == webview) unreachable();
                });
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (ready || view != webview) return;
                ready = true;
                connect();
                if (pending != null) {
                    load(pending);
                    pending = null;
                }
            }

            // without this, a WebView whose process ends (short of memory, or its own crash) takes the app with it
            @Override
            public boolean onRenderProcessGone(@NonNull WebView view, @NonNull RenderProcessGoneDetail detail) {
                if (view == webview) {
                    drop();   // the queue stays: Play loads the recording again
                    changed();
                }
                return true;
            }
        });
        webview.getSettings().setJavaScriptEnabled(true);
        webview.getSettings().setAllowFileAccess(false);
        webview.getSettings().setDomStorageEnabled(true);
        webview.getSettings().setMediaPlaybackRequiresUserGesture(false);   // the tap on the link was the gesture, in the app
        sizeUnseen();
        webview.loadUrl(PAGE);
    }

    /** Gives the page its end of the message port; it tells the app {"event": …} through it (player.html). */
    private void connect() {
        WebMessagePort[] ends = webview.createWebMessageChannel();
        port = ends[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort from, WebMessage message) {
                if (from != port || pos < 0) return;   // a page let go of
                try {
                    heard(new JSONObject(message.getData()));
                } catch (JSONException ignored) {
                    // not one of the page's
                }
            }
        }, handler);
        webview.postWebMessage(new WebMessage("port", new WebMessagePort[]{ends[1]}), Uri.parse(ORIGIN));
    }

    private void heard(JSONObject message) {
        switch (message.optString("event")) {
            case "loaded":
                handler.removeCallbacks(loadTimeout);
                if (wanted) run("scPlay()");
                break;
            case "playing":
                if (pausedAgain()) return;
                wanted = true;
                playing = true;
                loading = false;
                SoundCloudService.start(context);   // started in SoundCloud's own player, after the service had ended
                // one player at a time: the hymn's own stop
                SheetPlayer.stopIfActive();
                PlayButton.stopCurrentlyPlayingButton();
                changed();
                break;
            case "paused":
                playing = false;
                changed();
                break;
            case "finished":
                playing = false;
                if (wanted && hasNext()) {
                    playAt(pos + 1);
                } else {
                    wanted = false;
                    changed();
                }
                break;
            case "failed":
                handler.removeCallbacks(loadTimeout);
                handler.removeCallbacks(skip);
                playing = false;
                if (wanted) {
                    Toast.makeText(context, online() ? R.string.soundcloud_error : R.string.soundcloud_offline, Toast.LENGTH_SHORT).show();
                    loading = wanted = hasNext() && online();   // the next one is on its way: the phone stays awake for it
                    if (loading) handler.postDelayed(skip, 1200);
                }
                changed();
                break;
            case "unreachable":
                unreachable();
                break;
            case "previous":
                if (pos > 0) playAt(pos - 1);
                break;
            case "progress":
                pausedAgain();
                progress = (float) message.optDouble("relative", 0);
                tellProgress();
                break;
            case "sound":
                soundTitle = message.optString("title");
                soundUrl = checked(message.optString("url"), "soundcloud.com");
                user = message.optString("user");
                userUrl = checked(message.optString("userUrl"), "soundcloud.com");
                artwork = checked(message.optString("artwork"), "sndcdn.com");
                changed();
                break;
            default:
        }
    }

    private static String checked(String url, String host) {
        return isOn(url, host) ? url : "";
    }
}
