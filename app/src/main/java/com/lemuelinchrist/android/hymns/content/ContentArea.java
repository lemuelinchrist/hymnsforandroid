package com.lemuelinchrist.android.hymns.content;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.preference.PreferenceManager;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageButton;
import androidx.cardview.widget.CardView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.widget.NestedScrollView;
import androidx.fragment.app.Fragment;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.sheetmusic.SheetMusicButton;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.logbook.HymnRecord;
import com.lemuelinchrist.android.hymns.logbook.LogBook;
import com.lemuelinchrist.android.hymns.style.BookColors;
import com.lemuelinchrist.android.hymns.utils.HymnStack;

import java.util.HashSet;

/**
 * Created by lemuelcantos on 27/7/13.
 * <p/>
 * This Custom view takes care of displaying lyrics and playing songs of that lyric.
 */
public class ContentArea extends Fragment {
    public static final String HISTORY_LOGBOOK_FILE="logBook";

    private Context context;
    private Hymn hymn;
    private static float fontSize;
    private SharedPreferences sharedPreferences;
    private LogBook historyLogBook;

    private String hymnId;
    private HashSet<OnLyricVisibleListener> onLyricVisibleLIsteners = new HashSet<>();
    private HymnStack hymnStack;
    private NestedScrollView scrollView;
    private NestedScrollView companionScrollView;

    private CardView buttonContainer;
    private PlayButton playButton;
    private SheetMusicButton sheetMusicButton;
    private FaveButton faveButton;
    private ShareButton shareButton;
    private YoutubeButton youtubeButton;
    private SimilarTuneButton similarTuneButton;
    private JukeboxCard jukebox;
    private boolean faveNeedsRefresh;

    @SuppressLint("ClickableViewAccessibility")
    @Override
    public View onCreateView(LayoutInflater inflater, ViewGroup container,
                             Bundle savedInstanceState) {
        this.context = getContext();
        faveNeedsRefresh = false;
        sharedPreferences = PreferenceManager.getDefaultSharedPreferences(context);

        ViewGroup rootView = (ViewGroup) inflater.inflate(
                R.layout.content_area, container, false);

        // Apply window insets to handle bottom navigation bar overlap on Android 15+
        rootView.setClipToPadding(false);
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
            Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(0, 0, 0, systemBars.bottom);
            return insets;
        });

        Log.d(this.getClass().getSimpleName(), "entering initialization of new LyricContainer!");
        fontSize = Float.parseFloat(sharedPreferences.getString("FontSize", "18f"));

        // This onTouchListener will solve the problem of the scrollView undesiringly focusing on the lyric portion
        scrollView = rootView.findViewById(R.id.jellybeanContentScrollView);
        companionScrollView = rootView.findViewById(R.id.companionScrollView);
        View twoPane = rootView.findViewById(R.id.twoPaneContainer);
        if (twoPane != null) {
            final int maxPx = Math.round(1280 * getResources().getDisplayMetrics().density);
            final int basePad = twoPane.getPaddingLeft();
            twoPane.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
                int side = Math.max(basePad, ((r - l) - maxPx) / 2);
                if (v.getPaddingLeft() != side || v.getPaddingRight() != side) {
                    v.setPadding(side, v.getPaddingTop(), side, v.getPaddingBottom());
                }
            });
        }
        scrollView.setDescendantFocusability(ViewGroup.FOCUS_BEFORE_DESCENDANTS);
        scrollView.setFocusable(true);
        scrollView.setFocusableInTouchMode(true);
        // taking focus from a touch leaves touch mode, and a focused view then gets the system's focus highlight over
        // it: a white veil over the whole page at night
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) scrollView.setDefaultFocusHighlightEnabled(false);
        scrollView.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                v.requestFocusFromTouch();
                return false;
            }
        });

        historyLogBook = new LogBook(context,HISTORY_LOGBOOK_FILE);

        //Sometimes hymnId can be null when app wakes up from a sleep several hours long. need to retrieve it from history
        if(hymnId==null) {
            HymnRecord[] records = historyLogBook.getOrderedRecordList();
            hymnId = records.length>0 ? records[0].getHymnId() : HymnGroup.firstHymn(context);
        }

        HymnsDao hymnsDao = new HymnsDao(context);
        hymnsDao.open();
        try {
            hymn = hymnsDao.get(hymnId);
            if (hymn == null) {
                // the hymn was removed from the database: forget it and show the default hymn
                Log.w(this.getClass().getSimpleName(), "hymn " + hymnId + " not found. showing the default hymn");
                LogBook.removeFromHistoryAndFavorites(context, hymnId);
                hymnId = HymnGroup.firstHymn(context);
                hymn = hymnsDao.get(hymnId);
            }
        } finally {
            hymnsDao.close();
        }
        if (hymn == null) {
            buttonContainer = rootView.findViewById(getRid("buttonContainer"));
            if (buttonContainer != null) buttonContainer.setVisibility(View.GONE);
            return rootView;
        }

        buttonContainer = rootView.findViewById(getRid("buttonContainer"));
        if(buttonContainer !=null ){
            buttonContainer.setCardBackgroundColor(BookColors.buttonBar(context, hymn.getHymnGroup()));
        }

        playButton = new PlayButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("playButton")));
        sheetMusicButton = new SheetMusicButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("sheetMusicButton")));
        faveButton = new FaveButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("faveButton")));
        shareButton = new ShareButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("shareButton")));
        youtubeButton = new YoutubeButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("youtubeButton")));
        similarTuneButton = new SimilarTuneButton(hymn,this,
                (ImageButton)rootView.findViewById(getRid("similarTuneButton")));
        jukebox = new JukeboxCard(hymn, this, rootView.findViewById(R.id.jukeboxCard));
        playButton.setJukebox(jukebox);

        LyricsArea lyricsArea = new LyricsArea(hymn,this,rootView);
        lyricsArea.setTuneActions(new SameTuneSection.TuneActions() {
            @Override
            public void onPlayTune(String sheetId) {
                jukebox.playTune(sheetId);
            }

            @Override
            public void onOpenSheet(String sheetId) {
                sheetMusicButton.launchSheetMusic(sheetId);
            }
        });

        if (hymnId != null) {
            lyricsArea.displayLyrics();
        }

        return rootView;
    }

    private int getRid(String lyricHeader) {
        return context.getResources().getIdentifier(lyricHeader, "id", context
                .getPackageName());
    }

    public static ContentArea newInstance(Context context) {
        ContentArea lyric = new ContentArea();

        lyric.setContext(context);
        return lyric;
    }

    public void addLyricVisibleListener(OnLyricVisibleListener lyricVisibleListener) {
        onLyricVisibleLIsteners.add(lyricVisibleListener);
    }

    @Override
    public void setUserVisibleHint(boolean isVisibleToUser) {
        super.setUserVisibleHint(isVisibleToUser);

        if (isVisibleToUser && hymn != null) {
            // a swiped-to page may have been made (and scrolled) in advance by the pager: open it at its top
            scrollToTop();
            onLyricVisible();
        }
    }

    private void onLyricVisible() {
        if (hymn == null) return;
        for (OnLyricVisibleListener listener : onLyricVisibleLIsteners) {
            listener.onLyricVisible(hymn.getHymnId());
        }
        log();
    }

    @Override
    public void onResume() {
        Log.d(this.getClass().getSimpleName(), "onResume called on LyricContainer with hymn: " + hymn);
        super.onResume();
        if (faveNeedsRefresh && faveButton != null) {
            faveButton.refresh();
            faveNeedsRefresh = false;
        }
        if (getUserVisibleHint()) onLyricVisible();
    }

    public void setContext(Context context) {
        this.context = context;
    }

    public void setHymn(String hymnId) {
        this.hymnId = hymnId;
    }

    public String getHymnId() {
        return this.hymnId;
    }

    public String getRelatedHymnOf(HymnGroup selectedHymnGroup) {
        return hymn == null ? null : hymn.getRelatedHymnOf(selectedHymnGroup);
    }

    public void log() {
        // No need to log default hymn number since it's the starting point anyway
        if (hymn == null || hymnId == null || historyLogBook == null) return;
        if (hymnStack != null && hymnStack.contains(hymn.getHymnId()) && (context == null || !getHymnId().equals(HymnGroup.firstHymn(context))))
            historyLogBook.log(hymn);
    }

    @Override
    public void onPause() {
        super.onPause();
        faveNeedsRefresh = true;
        if (playButton != null) playButton.stop();
    }

    /** A page that was scrolled earlier (or kept its position) opens at its top again. */
    public void scrollToTop() {
        if (scrollView != null) scrollView.scrollTo(0, 0);
        if (companionScrollView != null) companionScrollView.scrollTo(0, 0);
    }

    /** How far down the page is scrolled: 0 at the top, 1 at the end of the hymn. */
    public float getScrollFraction() {
        if (scrollView == null || scrollView.getChildCount() == 0) return 0;
        int range = scrollView.getChildAt(0).getHeight() - scrollView.getHeight();
        return range <= 0 ? 0 : Math.min(1f, Math.max(0f, scrollView.getScrollY() / (float) range));
    }

    /**
     * Scrolls to the same relative place (verse 10 of 20 of a hymn read in one language is about verse 10 of its
     * translation), and keeps it there while the page is being laid out: it may not be yet.
     */
    public void scrollToFraction(final float fraction) {
        if (scrollView == null || scrollView.getChildCount() == 0) return;
        final View content = scrollView.getChildAt(0);
        final Runnable apply = new Runnable() {
            @Override
            public void run() {
                int range = content.getHeight() - scrollView.getHeight();
                scrollView.scrollTo(0, range <= 0 ? 0 : Math.round(range * fraction));
            }
        };
        apply.run();
        final View.OnLayoutChangeListener whileLaidOut = new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                apply.run();
            }
        };
        content.addOnLayoutChangeListener(whileLaidOut);
        scrollView.postDelayed(new Runnable() {
            @Override
            public void run() {
                content.removeOnLayoutChangeListener(whileLaidOut);
            }
        }, 600);
    }

    public void setHymnStack(HymnStack hymnStack) {
        this.hymnStack=hymnStack;
    }
}