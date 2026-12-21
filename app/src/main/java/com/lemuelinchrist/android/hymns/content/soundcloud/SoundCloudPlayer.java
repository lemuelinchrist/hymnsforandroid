package com.lemuelinchrist.android.hymns.content.soundcloud;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.PlayButton;
import com.lemuelinchrist.android.hymns.content.sheetmusic.SheetPlayer;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Plays a queue of SoundCloud recordings for the SoundCloud bar ({@link SoundCloudBar}), for the whole app: the queue
 * goes on while the reader moves from hymn to hymn. A tap on a SoundCloud recording in a hymn's links card plays it
 * first, then the album's other recordings that the app links (the same album and artist in the link table) in random
 * order ({@link #queueFor}); every recording in it belongs to a hymn of the app.
 * <p>
 * The sound is SoundCloud's own embedded player (the Widget API) in a WebView of the application
 * (assets/soundcloud/player.html), played unseen and shown in the bar's queue. One player at a time: the hymn's own
 * players (the sheet, the jukebox, the sheet music viewer) pause it ({@link #pauseIfActive()}), and a recording that
 * starts stops them. It pauses when the app goes to the background (HymnsApplication): there is no media service yet.
 */
public final class SoundCloudPlayer {
    private static final String PAGE = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + "/assets/soundcloud/player.html";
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
    private String pending;   // the address to load as soon as the page is ready

    private List<Track> queue = new ArrayList<>();
    private int pos = -1;
    private String album = "", albumArtist = "";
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

    /** Pauses the recording, if one plays: another player of the app starts, or the app goes to the background. */
    public static synchronized void pauseIfActive() {
        if (instance != null && instance.playing) instance.pause();
    }

    /**
     * The queue for a tapped recording: that recording first (with the hymn it was tapped on first), then the album's
     * other recordings in random order. album: the album's recordings in the link table; empty when it has no album.
     */
    public static List<Track> queueFor(String url, String hymnId, String artist, List<Track> album, Random random) {
        Track first = null;
        List<Track> rest = new ArrayList<>();
        for (Track t : album) {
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
        result.addAll(rest);
        return result;
    }

    /** Plays a queue from its first recording; album and artist name the queue. Call it on the main thread, from a tap. */
    public void play(List<Track> tracks, String album, String artist) {
        if (tracks.isEmpty()) return;
        if (!online()) {
            Toast.makeText(context, R.string.soundcloud_offline, Toast.LENGTH_LONG).show();
            return;
        }
        queue = new ArrayList<>(tracks);
        this.album = album == null ? "" : album;
        this.albumArtist = artist == null ? "" : artist;
        playAt(0);
    }

    public void playAt(int index) {
        if (index < 0 || index >= queue.size()) return;
        pos = index;
        playing = false;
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
    }

    public void togglePlay() {
        if (webview == null || pos < 0) return;
        run(playing ? "scPause()" : "scPlay()");
    }

    public void pause() {
        if (webview != null) run("scPause()");
    }

    public void next() {
        if (pos < queue.size() - 1) playAt(pos + 1);
    }

    public void previous() {
        if (webview != null) run("scPrev()");
    }

    /** Stops and forgets the queue: the bar goes away. */
    public void close() {
        if (webview != null) {
            detach();
            webview.destroy();
            webview = null;
        }
        ready = false;
        pending = null;
        queue = new ArrayList<>();
        pos = -1;
        playing = false;
        changed();
    }

    // ---- what the bar shows ----

    public boolean isActive() {
        return pos >= 0;
    }

    public boolean isPlaying() {
        return playing;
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
        return pos < queue.size() - 1;
    }

    public String getAlbum() {
        return album;
    }

    public String getAlbumArtist() {
        return albumArtist;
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
        if (webview == null) return;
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
        webview.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY),
                android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY));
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

    private boolean online() {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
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
                SoundCloudBar.openOutside(view.getContext(), request.getUrl().toString());
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                ready = true;
                if (pending != null) {
                    load(pending);
                    pending = null;
                }
            }
        });
        webview.getSettings().setJavaScriptEnabled(true);
        webview.getSettings().setAllowFileAccess(false);
        webview.getSettings().setDomStorageEnabled(true);
        webview.getSettings().setMediaPlaybackRequiresUserGesture(false);   // the tap on the link was the gesture, in the app
        webview.addJavascriptInterface(new Bridge(), "HymnsSoundCloud");
        sizeUnseen();
        webview.loadUrl(PAGE);
    }

    /** What player.html tells the app. It is called on the page's own thread. */
    private class Bridge {
        @JavascriptInterface
        public void playing() {
            handler.post(() -> {
                if (pos < 0) return;
                playing = true;
                // one player at a time: the hymn's own stop
                SheetPlayer.stopIfActive();
                PlayButton.stopCurrentlyPlayingButton();
                changed();
            });
        }

        @JavascriptInterface
        public void paused() {
            handler.post(() -> {
                playing = false;
                changed();
            });
        }

        @JavascriptInterface
        public void finished() {
            handler.post(() -> {
                playing = false;
                if (hasNext()) playAt(pos + 1);
                else changed();
            });
        }

        @JavascriptInterface
        public void failed() {
            handler.post(() -> {
                if (pos < 0) return;
                Toast.makeText(context, online() ? R.string.soundcloud_error : R.string.soundcloud_offline, Toast.LENGTH_SHORT).show();
                playing = false;
                changed();
                if (hasNext() && online()) handler.postDelayed(SoundCloudPlayer.this::next, 1200);
            });
        }

        @JavascriptInterface
        public void previous() {
            handler.post(() -> {
                if (pos > 0) playAt(pos - 1);
            });
        }

        @JavascriptInterface
        public void progress(final float relative) {
            handler.post(() -> {
                progress = relative;
                tellProgress();
            });
        }

        @JavascriptInterface
        public void sound(final String json) {
            handler.post(() -> {
                try {
                    JSONObject o = new JSONObject(json);
                    soundTitle = o.optString("title");
                    soundUrl = o.optString("url");
                    user = o.optString("user");
                    userUrl = o.optString("userUrl");
                    artwork = o.optString("artwork");
                    changed();
                } catch (Exception ignored) {
                    // the bar keeps what the link table says
                }
            });
        }
    }
}
