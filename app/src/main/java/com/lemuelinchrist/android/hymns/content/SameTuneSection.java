package com.lemuelinchrist.android.hymns.content;

import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.preference.PreferenceManager;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.fragment.app.Fragment;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.HymnSwitcher;
import com.lemuelinchrist.android.hymns.HymnsActivity;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.entities.HymnTune;
import com.lemuelinchrist.android.hymns.style.BookColors;
import com.lemuelinchrist.android.hymns.style.ScriptFont;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The "ALSO SUNG TO THIS TUNE" / "TUNES FOR THIS HYMN" card on the hymn page (mirroring the web app's sameTuneNode):
 * - Single-tune hymns: lists other hymn families that share the exact same tune code, hiding itself when empty.
 * - Multi-tune hymns: shows one grouped section per tune with inline Play and Sheet buttons, followed by any
 *   other hymn families sharing that tune's code.
 * Folds into its header row via {@link CardFold}.
 */
public class SameTuneSection extends ContentComponent<View> {
    public interface TuneActions {
        void onPlayTune(String sheetId);
        void onOpenSheet(String sheetId);
    }

    private final LinearLayout list;
    private final TextView titleView;
    private final float size;
    private final Set<String> disabledLanguages;
    private TuneActions tuneActions;

    public SameTuneSection(Hymn hymn, Fragment parentFragment, View card, float lyricSize) {
        super(hymn, parentFragment, card);
        this.list = card.findViewById(R.id.sameTuneList);
        this.titleView = card.findViewById(R.id.sameTuneTitle);
        this.size = Math.max(13f, lyricSize - 2f);
        SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(context);
        this.disabledLanguages = prefs.getStringSet("disableLanguages", new HashSet<>());
        if (hymn != null) {
            CardFold.attach(context, hymn.getHymnGroup(),
                    card.findViewById(R.id.sameTuneHeader),
                    card.findViewById(R.id.sameTuneFold),
                    list, CardFold.SAME_TUNE);
        }
    }

    public void setTuneActions(TuneActions tuneActions) {
        this.tuneActions = tuneActions;
    }

    public void display() {
        if (hymn == null) {
            view.setVisibility(View.GONE);
            return;
        }
        List<HymnTune> allTunes = hymn.getAllTunes();
        if (allTunes.size() > 1) {
            displayMultiTune(allTunes);
            return;
        }
        List<Hymn> others;
        HymnsDao dao = new HymnsDao(context);
        try {
            dao.open();
            others = dao.getSameTuneHymns(hymn, disabledLanguages);
        } finally {
            dao.close();
        }
        if (others.isEmpty()) {
            view.setVisibility(View.GONE);
            return;
        }
        view.setVisibility(View.VISIBLE);
        if (titleView != null) {
            titleView.setText(context.getString(R.string.sameTuneCard) + "  " + others.size());
        }
        list.removeAllViews();
        LayoutInflater inflater = LayoutInflater.from(context);
        float radius = 6f * context.getResources().getDisplayMetrics().density;
        for (final Hymn other : others) {
            list.addView(makeHymnRow(inflater, other, radius));
        }
    }

    private void displayMultiTune(List<HymnTune> tunes) {
        view.setVisibility(View.VISIBLE);
        if (titleView != null) {
            titleView.setText(context.getString(R.string.tunesForHymnCard) + "  " + tunes.size());
        }
        list.removeAllViews();
        LayoutInflater inflater = LayoutInflater.from(context);
        float density = context.getResources().getDisplayMetrics().density;
        float radius = 6f * density;
        int accent = BookColors.accent(context, hymn.getHymnGroup());
        int cardBg = BookColors.color(context, R.attr.hymnCardBackground);
        int textCol = BookColors.color(context, R.attr.hymnText);
        int mutedCol = BookColors.color(context, R.attr.hymnTextMuted);
        int dividerCol = withAlpha(mutedCol, 0x26);
        int pillStroke = withAlpha(mutedCol, 0x38);
        int accentSoft = withAlpha(accent, 0x1A);

        List<HymnTune> playable = hymn.getPlayableTunes();
        HymnsDao dao = new HymnsDao(context);
        try {
            dao.open();
            for (int i = 0; i < tunes.size(); i++) {
                final HymnTune t = tunes.get(i);
                if (i > 0) {
                    View divider = new View(context);
                    LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1)));
                    dlp.topMargin = dp(10);
                    dlp.bottomMargin = dp(8);
                    divider.setLayoutParams(dlp);
                    divider.setBackgroundColor(dividerCol);
                    list.addView(divider);
                }

                // Group header row: tune label (+ optional printed name) on left, Play & Sheet pills on right
                LinearLayout head = new LinearLayout(context);
                head.setOrientation(LinearLayout.HORIZONTAL);
                head.setGravity(Gravity.CENTER_VERTICAL);
                LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                hlp.topMargin = i == 0 ? dp(2) : 0;
                hlp.bottomMargin = dp(4);
                head.setLayoutParams(hlp);

                LinearLayout titleWrap = new LinearLayout(context);
                titleWrap.setOrientation(LinearLayout.VERTICAL);
                titleWrap.setLayoutParams(new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                TextView labelView = new TextView(context);
                // a New Tune that is a hymn of the app (BF404), or the hymn a New Tune was made for: its label opens that hymn's words
                final String toOpen = t.hymnToOpen();
                final boolean opensHymn = toOpen != null;
                labelView.setText(opensHymn ? tuneLabel(t) + "  ›" : tuneLabel(t));
                labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
                labelView.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
                labelView.setTextColor(t.isMain() || opensHymn ? accent : textCol);
                if (opensHymn) {
                    labelView.setOnClickListener(v -> {
                        HymnSwitcher switcher = HymnsActivity.getHymnSwitcher();
                        if (switcher != null) switcher.switchToHymnFromTop(toOpen);
                    });
                }
                labelView.setSingleLine(true);
                labelView.setEllipsize(TextUtils.TruncateAt.END);
                titleWrap.addView(labelView);
                head.addView(titleWrap);

                if (tuneActions != null && playable.contains(t)) {
                    TextView playBtn = makeActionPill("▶ " + context.getString(R.string.tune_play),
                            accent, accentSoft, withAlpha(accent, 0x44));
                    LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                    plp.setMarginStart(dp(8));
                    playBtn.setLayoutParams(plp);
                    playBtn.setOnClickListener(v -> tuneActions.onPlayTune(t.sheet));
                    head.addView(playBtn);
                }
                if (tuneActions != null) {
                    TextView sheetBtn = makeActionPill(context.getString(R.string.tune_sheet),
                            textCol, cardBg, pillStroke);
                    LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                    slp.setMarginStart(dp(6));
                    sheetBtn.setLayoutParams(slp);
                    sheetBtn.setOnClickListener(v -> tuneActions.onOpenSheet(t.sheet));
                    head.addView(sheetBtn);
                }
                list.addView(head);

                List<Hymn> others = dao.getSameTuneHymnsForCode(hymn, t.tune, disabledLanguages);
                for (final Hymn other : others) {
                    list.addView(makeHymnRow(inflater, other, radius));
                }
            }
        } finally {
            dao.close();
        }
    }

    private View makeHymnRow(LayoutInflater inflater, final Hymn other, float radius) {
        View row = inflater.inflate(R.layout.same_tune_row, list, false);
        TextView badge = row.findViewById(R.id.sameTuneBadge);
        HymnGroup group = other.getHymnGroup();
        badge.setText(group.name() + " " + other.getNo());
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(radius);
        bg.setColor(BookColors.buttonBar(context, group));
        badge.setBackground(bg);

        TextView lineView = row.findViewById(R.id.sameTuneLine);
        String line = other.getFirstStanzaLine();
        if (line == null || line.trim().isEmpty()) line = other.getFirstChorusLine();
        if (line == null) line = "";
        lineView.setText(HymnsDao.tagged(line, other.isNewTune()));
        lineView.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        ScriptFont.apply(lineView, group);

        row.setOnClickListener(v -> {
            HymnSwitcher switcher = HymnsActivity.getHymnSwitcher();
            if (switcher != null) switcher.switchToRelatedHymn(other.getHymnId());
        });
        return row;
    }

    private TextView makeActionPill(String label, int fg, int fill, int stroke) {
        TextView tv = new TextView(context);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        tv.setTextColor(fg);
        tv.setGravity(Gravity.CENTER);
        tv.setSingleLine(true);
        tv.setMinHeight(dp(30));
        tv.setPadding(dp(11), dp(4), dp(11), dp(4));
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.RECTANGLE);
        bg.setCornerRadius(dp(999));
        bg.setColor(fill);
        bg.setStroke(dp(1), stroke);
        GradientDrawable mask = new GradientDrawable();
        mask.setShape(GradientDrawable.RECTANGLE);
        mask.setCornerRadius(dp(999));
        mask.setColor(Color.WHITE);
        tv.setBackground(new RippleDrawable(ColorStateList.valueOf(withAlpha(fg, 0x26)), bg, mask));
        return tv;
    }

    private String tuneLabel(HymnTune t) {
        if (t == null) return context.getString(R.string.tune_main);
        if (t.isNewTune()) return context.getString(R.string.tune_new_id, t.sheet);
        if (t.isOriginal()) return context.getString(R.string.tune_original_id, t.name);
        if (t.isThisTune()) return context.getString(R.string.tune_this_id, t.sheet);
        if (t.name != null) {
            String name = "Printed hymnal".equals(t.name) ? context.getString(R.string.tune_printed_hymnal) : t.name;
            return t.isAlternate() ? context.getString(R.string.tune_alternate_named, name) : name;
        }
        if (t.isMain()) return context.getString(R.string.tune_main);
        return context.getString(R.string.tune_alternate, Math.max(1, t.ord));
    }

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, context.getResources().getDisplayMetrics()));
    }

    private static int withAlpha(int color, int alpha) {
        return (color & 0x00FFFFFF) | (alpha << 24);
    }
}
