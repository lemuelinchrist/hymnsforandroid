package com.lemuelinchrist.android.hymns.content.soundcloud;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.method.LinkMovementMethod;
import android.text.style.ClickableSpan;
import android.text.style.ForegroundColorSpan;
import android.text.style.ImageSpan;
import android.text.style.StyleSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.ColorUtils;
import com.google.android.material.bottomsheet.BottomSheetBehavior;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.HymnsActivity;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.style.BookColors;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The SoundCloud bar at the bottom of the hymn screen (layout soundcloud_bar), while {@link SoundCloudPlayer} has a
 * queue. It shows the hymn and title of the recording playing (the hymn number in its book's colour), and always the
 * credit: SoundCloud's mark, which opens the track, and the artist, which opens their page, so the people who made the
 * recording are named and linked. A tap on the title opens the queue: the album, SoundCloud's own player, and every
 * recording with its hymn (a tap plays it; its number opens the hymn).
 */
public class SoundCloudBar implements SoundCloudPlayer.Listener {
    /** The widest the bar and its queue get, in dp: on a wide screen they are centred. */
    public static final int MAX_WIDTH_DP = 660;

    /** On a screen narrower than this, in dp, the credit line has a row of its own under the buttons, so it is not cut. */
    private static final int CREDIT_ROW_BELOW_DP = 560;
    /** The narrowest screen, in dp, that shows the artwork. */
    private static final int ARTWORK_FROM_DP = 360;

    private static final int SOUNDCLOUD_ORANGE = 0xFFFF5500;
    private static final ExecutorService ARTWORK = Executors.newSingleThreadExecutor();

    /** Told the room the bar takes at the bottom of the screen (0 when it is gone), so the page and buttons stay clear of it. */
    public interface Room {
        void onSoundCloudBarHeight(int px);
    }

    private final HymnsActivity activity;
    private final SoundCloudPlayer player;
    private final Room room;
    private final View bar;
    private final ProgressBar progress;
    private final ImageView art;
    private final TextView title, credit;
    private final ImageButton previous, play, next, close;
    private final ImageView chevron;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private BottomSheetDialog queueDialog;
    private LinearLayout queueList;
    private TextView queueName, queueCount;
    private FrameLayout queueWidget;
    private String artShown;
    private int lastHeight = -1;

    public SoundCloudBar(HymnsActivity activity, View bar, Room room) {
        this.activity = activity;
        this.player = SoundCloudPlayer.get(activity);
        this.room = room;
        this.bar = bar;
        progress = bar.findViewById(R.id.soundcloudProgress);
        art = bar.findViewById(R.id.soundcloudArt);
        title = bar.findViewById(R.id.soundcloudTitle);
        credit = bar.findViewById(R.id.soundcloudCredit);
        chevron = bar.findViewById(R.id.soundcloudChevron);
        previous = bar.findViewById(R.id.soundcloudPrevious);
        play = bar.findViewById(R.id.soundcloudPlay);
        next = bar.findViewById(R.id.soundcloudNext);
        close = bar.findViewById(R.id.soundcloudClose);

        int text = BookColors.color(activity, R.attr.hymnText);
        bar.getBackground().mutate().setTint(BookColors.color(activity, R.attr.hymnCardBackground));
        bar.setClipToOutline(true);   // the progress edge follows the rounded corners
        for (ImageView v : new ImageView[]{previous, next, close, chevron}) v.setImageTintList(ColorStateList.valueOf(text));
        art.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dp(6));
            }
        });
        art.setClipToOutline(true);
        credit.setMovementMethod(LinkMovementMethod.getInstance());

        bar.findViewById(R.id.soundcloudOpenQueue).setOnClickListener(v -> openQueue());
        art.setOnClickListener(v -> openQueue());
        previous.setOnClickListener(v -> player.previous());
        play.setOnClickListener(v -> player.togglePlay());
        next.setOnClickListener(v -> player.next());
        close.setOnClickListener(v -> player.close());
        placeCredit(activity.getResources().getConfiguration().screenWidthDp);
        bar.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> tellRoom());

        player.addListener(this);
        onSoundCloudChanged();
        onSoundCloudProgress(player.getProgress());
    }

    /**
     * Plays a recording tapped in a hymn's links card, then in random order the rest of its album (the same album and
     * artist in the link table), or for a recording with no album the artist's other recordings, 30 in all at most.
     */
    public static void playRecording(Context context, String url, String hymnId, String album, String artist) {
        boolean hasAlbum = album != null && !album.trim().isEmpty();
        List<SoundCloudPlayer.Track> others;
        String headUrl = "";
        HymnsDao dao = new HymnsDao(context);
        try {
            dao.open();
            others = hasAlbum ? dao.getAlbumTracks(album, artist) : dao.getArtistTracks(url, artist);
            if (hasAlbum) headUrl = dao.getAlbumPlaylistUrl(url, album);
        } finally {
            dao.close();
        }
        int most = hasAlbum ? Integer.MAX_VALUE : SoundCloudPlayer.MOST_OF_AN_ARTIST;
        List<SoundCloudPlayer.Track> queue = SoundCloudPlayer.queueFor(url, hymnId, artist, others, most, new Random());
        if (!hasAlbum) {
            String account = SoundCloudPlayer.accountOf(url);
            if (!account.isEmpty() && allUnderAccount(queue, account)) {
                headUrl = account.substring(0, account.length() - 1);
            }
        }
        SoundCloudPlayer.get(context).play(queue, album, artist, headUrl);
    }

    private static boolean allUnderAccount(List<SoundCloudPlayer.Track> tracks, String accountPrefix) {
        for (SoundCloudPlayer.Track t : tracks) {
            if (t.url == null || !t.url.startsWith(accountPrefix)) return false;
        }
        return !tracks.isEmpty();
    }

    /**
     * Plays an entire SoundCloud album from the Recordings tab (shuffled by default, or in order), optionally starting
     * from a tapped track. Returns the first hymn ID to open, or null if offline or empty.
     */
    public static String playAlbum(Context context, List<SoundCloudPlayer.Track> tracks, String album, String artist,
                                   String startUrl, String startHymnId, boolean shuffle) {
        return playAlbum(context, tracks, album, artist, "", startUrl, startHymnId, shuffle);
    }

    public static String playAlbum(Context context, List<SoundCloudPlayer.Track> tracks, String album, String artist,
                                   String playlistUrl, String startUrl, String startHymnId, boolean shuffle) {
        if (tracks == null || tracks.isEmpty()) return null;
        List<SoundCloudPlayer.Track> queue;
        if (shuffle) {
            queue = SoundCloudPlayer.shuffledQueue(tracks, startUrl, startHymnId, new Random());
        } else {
            queue = new ArrayList<>(tracks);
        }
        if (queue.isEmpty()) return null;
        if (!SoundCloudPlayer.get(context).play(queue, album, artist, playlistUrl)) return null;
        return queue.get(0).firstHymn();
    }

    /**
     * Plays a SoundCloud account's tracks in shuffled batches of {@link SoundCloudPlayer#ACCOUNT_BATCH_SIZE} (50),
     * keeping the remaining tracks ready to load on demand or automatically near the end of the queue.
     * Returns the first hymn ID to open, or null if offline or empty.
     */
    public static String playAccount(Context context, List<SoundCloudPlayer.Track> tracks, String accountTitle,
                                     String startUrl, String startHymnId) {
        return playAccount(context, tracks, accountTitle, "", startUrl, startHymnId);
    }

    public static String playAccount(Context context, List<SoundCloudPlayer.Track> tracks, String accountTitle,
                                     String accountUrl, String startUrl, String startHymnId) {
        if (tracks == null || tracks.isEmpty()) return null;
        List<SoundCloudPlayer.Track> shuffled = SoundCloudPlayer.shuffledQueue(tracks, startUrl, startHymnId, new Random());
        if (shuffled.isEmpty()) return null;
        if (!SoundCloudPlayer.get(context).playBatched(shuffled, SoundCloudPlayer.ACCOUNT_BATCH_SIZE, "", accountTitle, accountUrl)) {
            return null;
        }
        return shuffled.get(0).firstHymn();
    }

    /** Makes a heading open a SoundCloud playlist or account page when a URL is known, or plain unclickable text otherwise. */
    public static void bindExternalTitle(TextView view, CharSequence title, String url) {
        Context context = view.getContext();
        view.setText(title == null ? "" : title);
        int padV = Math.round(4 * context.getResources().getDisplayMetrics().density);
        view.setPadding(view.getPaddingLeft(), padV, view.getPaddingRight(), padV);
        if (url != null && !url.isEmpty() && title != null && title.length() > 0) {
            Drawable ic = ContextCompat.getDrawable(context, R.drawable.ic_open_in_new_16dp);
            if (ic != null) {
                ic = ic.mutate();
                ic.setTint(ColorUtils.setAlphaComponent(view.getCurrentTextColor(), 150));
                int size = Math.round(view.getTextSize() * 0.85f);
                ic.setBounds(0, 0, size, size);
            }
            view.setCompoundDrawablesRelative(null, null, ic, null);
            view.setCompoundDrawablePadding(Math.round(5 * context.getResources().getDisplayMetrics().density));
            TypedValue tv = new TypedValue();
            if (context.getTheme().resolveAttribute(android.R.attr.selectableItemBackground, tv, true)) {
                view.setBackgroundResource(tv.resourceId);
            }
            view.setClickable(true);
            view.setFocusable(true);
            view.setContentDescription(context.getString(R.string.soundcloud_open_external, title));
            view.setOnClickListener(v -> openOutside(context, url));
        } else {
            view.setCompoundDrawablesRelative(null, null, null, null);
            view.setBackground(null);
            view.setClickable(false);
            view.setFocusable(false);
            view.setContentDescription(null);
            view.setOnClickListener(null);
        }
    }

    /** A web address outside the app (the track or the artist on SoundCloud). */
    public static void openOutside(Context context, String url) {
        if (url == null || url.isEmpty()) return;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
        }
    }

    /** The screen goes: the queue closes and the bar stops listening (the player goes on). */
    public void release() {
        player.removeListener(this);
        if (queueDialog != null) queueDialog.dismiss();
    }

    @Override
    public void onSoundCloudChanged() {
        SoundCloudPlayer.Track track = player.getCurrent();
        if (track == null) {
            bar.setVisibility(View.GONE);
            if (queueDialog != null) queueDialog.dismiss();
            tellRoom();
            return;
        }
        bar.setVisibility(View.VISIBLE);
        HymnGroup group = groupOf(track.firstHymn());

        SpannableStringBuilder t = new SpannableStringBuilder();
        t.append(String.join(", ", track.hymns));
        if (group != null) t.setSpan(new ForegroundColorSpan(BookColors.accent(activity, group)), 0, t.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        String name = player.getTitle();
        if (!name.isEmpty()) t.append(" · ").append(name);
        title.setText(t);

        credit.setText(creditLine());

        play.setImageResource(player.isPlaying() ? R.drawable.ic_pause_white_48dp : R.drawable.ic_play_arrow_white_48dp);
        play.setContentDescription(activity.getString(player.isPlaying() ? R.string.soundcloud_pause : R.string.soundcloud_play));
        int color = group != null ? BookColors.buttonBar(activity, group) : BookColors.color(activity, R.attr.hymnTextMuted);
        play.getBackground().mutate().setTint(color);
        progress.setProgressTintList(ColorStateList.valueOf(group != null ? BookColors.accent(activity, group) : color));
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(ColorUtils.setAlphaComponent(color, 50)));
        next.setEnabled(player.hasNext());
        next.setAlpha(player.hasNext() ? 1f : 0.35f);

        showArtwork(player.getArtwork());
        if (queueDialog != null && queueDialog.isShowing()) fillQueue();
    }

    @Override
    public void onSoundCloudProgress(float relative) {
        progress.setProgress(Math.round(relative * 1000));
    }

    /** The credit line: under the title on a wide screen, across the whole bar under the buttons on a phone held upright. */
    public void placeCredit(int screenWidthDp) {
        boolean ownRow = screenWidthDp < CREDIT_ROW_BELOW_DP;
        LinearLayout to = ownRow ? (LinearLayout) bar : (LinearLayout) bar.findViewById(R.id.soundcloudText);
        if (credit.getParent() == to) return;
        ((ViewGroup) credit.getParent()).removeView(credit);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        if (ownRow) lp.setMargins(dp(8), 0, dp(12), dp(8));
        to.addView(credit, lp);
    }

    /** SoundCloud's mark in its orange (the track) · the artist (their page). */
    private CharSequence creditLine() {
        SpannableStringBuilder s = new SpannableStringBuilder();
        Drawable cloud = ContextCompat.getDrawable(activity, R.drawable.ic_set_soundcloud);
        if (cloud != null) {
            cloud = cloud.mutate();
            cloud.setTint(SOUNDCLOUD_ORANGE);
            int size = Math.round(credit.getTextSize() * 1.25f);
            cloud.setBounds(0, 0, size, size);
            s.append("\u00A0");
            s.setSpan(new ImageSpan(cloud, ImageSpan.ALIGN_BOTTOM), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            s.append("\u00A0");
        }
        int start = s.length();
        s.append(activity.getString(R.string.soundcloud_name));
        s.setSpan(link(player.getSoundUrl(), SOUNDCLOUD_ORANGE), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        s.setSpan(new StyleSpan(Typeface.BOLD), start, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        String user = player.getUser();
        if (!user.isEmpty()) {
            s.append(" · ");
            int from = s.length();
            s.append(user);
            s.setSpan(link(player.getUserUrl(), credit.getCurrentTextColor()), from, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return s;
    }

    private ClickableSpan link(final String url, final int color) {
        return new ClickableSpan() {
            @Override
            public void onClick(@NonNull View widget) {
                openOutside(activity, url);
            }

            @Override
            public void updateDrawState(@NonNull TextPaint ds) {
                ds.setColor(color);
                ds.setUnderlineText(false);
            }
        };
    }

    // ---- the queue ----

    private void openQueue() {
        if (player.getCurrent() == null) return;
        if (queueDialog != null && queueDialog.isShowing()) return;
        View content = LayoutInflater.from(activity).inflate(R.layout.soundcloud_queue, null, false);
        queueList = content.findViewById(R.id.soundcloudList);
        queueName = content.findViewById(R.id.soundcloudAlbum);
        queueCount = content.findViewById(R.id.soundcloudAlbumCount);
        queueWidget = content.findViewById(R.id.soundcloudWidget);

        queueDialog = new BottomSheetDialog(activity);
        queueDialog.setContentView(content);
        // Open in full: the default first height is the window's height less 9/16 of its width, a strip on a tablet
        // held sideways. A swipe down closes it. As wide as the bar at most.
        BottomSheetBehavior<FrameLayout> behavior = queueDialog.getBehavior();
        behavior.setSkipCollapsed(true);
        behavior.setState(BottomSheetBehavior.STATE_EXPANDED);
        behavior.setMaxWidth(dp(MAX_WIDTH_DP));
        if (queueDialog.getWindow() != null) {
            View sheet = queueDialog.findViewById(com.google.android.material.R.id.design_bottom_sheet);
            if (sheet != null) sheet.setBackgroundColor(BookColors.color(activity, R.attr.hymnCardBackground));
        }
        queueDialog.setOnDismissListener(d -> {
            player.detach();
            queueDialog = null;
            queueList = null;
            queueName = queueCount = null;
            queueWidget = null;
        });
        fillQueue();
        queueDialog.show();
    }

    private void fillQueue() {
        if (queueList == null) return;
        player.attach(queueWidget);   // a player made again (SoundCloud could not be reached before) is shown too
        queueList.removeAllViews();
        List<SoundCloudPlayer.Track> queue = player.getQueue();
        // the album and who made it, or for an artist's/account's recordings the artist/account
        String album = player.getAlbum(), artist = player.getAlbumArtist();
        String heading = !album.isEmpty() ? album : !artist.isEmpty() ? artist : player.getUser();
        String albumUrl = player.getAlbumUrl();
        if (albumUrl.isEmpty() && album.isEmpty()) {
            String u = player.getUserUrl();
            if (u.equals(player.getSoundUrl())) {
                String acc = SoundCloudPlayer.accountOf(u);
                u = acc.isEmpty() ? "" : acc.substring(0, acc.length() - 1);
            }
            albumUrl = u;
        }
        CharSequence titleText = heading.isEmpty() ? activity.getString(R.string.soundcloud_queue) : heading;
        bindExternalTitle(queueName, titleText, heading.isEmpty() ? "" : albumUrl);
        int loaded = queue.size();
        int total = player.getTotalCount();
        String countText = player.hasMoreInPool()
                ? activity.getString(R.string.soundcloud_loaded_of_total, loaded, total)
                : String.valueOf(loaded);
        queueCount.setText(album.isEmpty() || artist.isEmpty() ? countText
                : activity.getString(R.string.soundcloud_album_count_text, artist, countText));
        int now = player.getPosition();
        int text = BookColors.color(activity, R.attr.hymnText);
        for (int i = 0; i < queue.size(); i++) {
            final int index = i;
            SoundCloudPlayer.Track t = queue.get(i);
            HymnGroup group = groupOf(t.firstHymn());
            LinearLayout row = new LinearLayout(activity);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(6), dp(4), dp(6), dp(4));
            row.setMinimumHeight(dp(48));
            if (i == now && group != null) {
                android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
                bg.setCornerRadius(dp(10));
                bg.setColor(ColorUtils.setAlphaComponent(BookColors.accent(activity, group), 36));
                row.setBackground(bg);
            }

            TextView pill = new TextView(activity);
            pill.setText(t.firstHymn());
            pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            pill.setTypeface(Typeface.DEFAULT_BOLD);
            pill.setTextColor(Color.WHITE);
            pill.setGravity(Gravity.CENTER);
            pill.setMinWidth(dp(68));   // four digits (NS1072) too, so the titles line up
            pill.setPadding(dp(8), dp(5), dp(8), dp(5));
            pill.setBackgroundResource(R.drawable.soundcloud_pill_bg);
            if (group != null) pill.getBackground().mutate().setTint(BookColors.buttonBar(activity, group));
            pill.setContentDescription(activity.getString(R.string.soundcloud_open_hymn, t.firstHymn()));
            pill.setOnClickListener(v -> {
                if (queueDialog != null) queueDialog.dismiss();
                activity.openHymnFromSoundCloud(t.firstHymn());
            });

            TextView name = new TextView(activity);
            name.setText(t.title.isEmpty() ? t.url : t.title);
            name.setSingleLine(true);
            name.setEllipsize(android.text.TextUtils.TruncateAt.END);
            name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
            name.setTextColor(text);
            if (i == now) name.setTypeface(Typeface.DEFAULT_BOLD);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
            lp.leftMargin = dp(12);
            name.setLayoutParams(lp);
            name.setPadding(0, dp(10), 0, dp(10));

            row.addView(pill);
            row.addView(name);
            row.setOnClickListener(v -> player.playAt(index));
            queueList.addView(row);
        }
        int remaining = player.getRemainingCount();
        if (remaining > 0) {
            int nextBatch = Math.min(SoundCloudPlayer.ACCOUNT_BATCH_SIZE, remaining);
            TextView more = new TextView(activity);
            more.setText(activity.getString(R.string.soundcloud_load_more, nextBatch, remaining));
            more.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
            more.setTypeface(Typeface.DEFAULT_BOLD);
            HymnGroup curGroup = player.getCurrent() != null ? groupOf(player.getCurrent().firstHymn()) : null;
            int accent = curGroup != null ? BookColors.accent(activity, curGroup) : ContextCompat.getColor(activity, R.color.choice_on);
            more.setTextColor(accent);
            more.setGravity(Gravity.CENTER);
            more.setMinHeight(dp(44));
            more.setBackgroundResource(R.drawable.link_more_bg);
            LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            mlp.topMargin = dp(8);
            mlp.bottomMargin = dp(4);
            more.setLayoutParams(mlp);
            more.setOnClickListener(v -> player.loadMore(SoundCloudPlayer.ACCOUNT_BATCH_SIZE));
            queueList.addView(more);
        }
    }

    // ---- helpers ----

    private void tellRoom() {
        int h = bar.getVisibility() == View.VISIBLE ? bar.getHeight() : 0;
        if (h == lastHeight) return;
        lastHeight = h;
        room.onSoundCloudBarHeight(h);
    }

    private void showArtwork(String url) {
        boolean noRoom = activity.getResources().getConfiguration().screenWidthDp < ARTWORK_FROM_DP;   // the hymn number needs it
        if (url == null || url.isEmpty() || noRoom) {
            art.setVisibility(View.GONE);
            artShown = null;
            return;
        }
        if (url.equals(artShown)) return;
        artShown = url;
        ARTWORK.execute(() -> {
            Bitmap bitmap = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) {
                    bitmap = BitmapFactory.decodeStream(in);
                } finally {
                    c.disconnect();
                }
            } catch (Exception ignored) {
                // no artwork then
            }
            final Bitmap b = bitmap;
            handler.post(() -> {
                if (!url.equals(artShown)) return;
                if (b == null) {
                    art.setVisibility(View.GONE);
                } else {
                    art.setImageBitmap(b);
                    art.setVisibility(View.VISIBLE);
                }
            });
        });
    }

    private static HymnGroup groupOf(String hymnId) {
        try {
            return HymnGroup.getHymnGroupFromID(hymnId);
        } catch (Exception e) {
            return null;
        }
    }

    private int dp(int dp) {
        return Math.round(dp * activity.getResources().getDisplayMetrics().density);
    }
}
