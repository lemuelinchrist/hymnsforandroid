package com.lemuelinchrist.android.hymns.content;

import android.content.SharedPreferences;
import android.graphics.drawable.GradientDrawable;
import android.preference.PreferenceManager;
import android.util.TypedValue;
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
import com.lemuelinchrist.android.hymns.style.BookColors;
import com.lemuelinchrist.android.hymns.style.ScriptFont;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The "ALSO SUNG TO THIS TUNE" card on the hymn page (mirroring the web app's sameTuneNode):
 * lists other hymn families that share the exact same tune code, deduplicated to one entry per family,
 * each row showing a book-colored badge and the first line. Folds into its header row via {@link CardFold}.
 * Hides itself when no other hymns share the tune.
 */
public class SameTuneSection extends ContentComponent<View> {
    private final LinearLayout list;
    private final TextView titleView;
    private final float size;
    private final Set<String> disabledLanguages;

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

    public void display() {
        if (hymn == null) {
            view.setVisibility(View.GONE);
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
        float density = context.getResources().getDisplayMetrics().density;
        float radius = 6f * density;
        for (final Hymn other : others) {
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
            list.addView(row);
        }
    }
}
