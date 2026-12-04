package com.lemuelinchrist.android.hymns.search.searchadapters;

import android.content.Context;
import android.graphics.Typeface;
import android.text.Html;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;

import androidx.core.content.ContextCompat;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.entities.Stanza;
import com.lemuelinchrist.android.hymns.search.HymnSearch;
import com.lemuelinchrist.android.hymns.search.IndexViewHolder;
import com.lemuelinchrist.android.hymns.search.SearchAdapter;
import com.lemuelinchrist.android.hymns.search.SearchText;
import com.lemuelinchrist.android.hymns.style.BookIcons;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The Search tab's results: "E123 - first line" with the matched words in bold, and, when the first line isn't what
 * matched, a second line that shows why (the chorus or stanza line, or the subject, author or tune). An optional
 * first row "Go to E123" when a hymn number or ID was typed.
 *
 * @since 2026-10-28
 */
public class SearchResultAdapter extends SearchAdapter {


    private final List<HymnSearch.Result> results;
    private final List<String> terms;
    private final String goTo;
    private final HymnsDao dao;
    private final Map<String, String> whyCache;

    public SearchResultAdapter(Context context, int layout, String goTo, List<HymnSearch.Result> results,
                               List<String> terms, HymnsDao dao) {
        this(context, layout, goTo, results, terms, dao, null);
    }

    public SearchResultAdapter(Context context, int layout, String goTo, List<HymnSearch.Result> results,
                               List<String> terms, HymnsDao dao, Map<String, String> precomputedWhy) {
        super(context, layout);
        this.goTo = goTo;
        this.results = results;
        this.terms = terms;
        this.dao = dao;
        this.whyCache = precomputedWhy != null ? precomputedWhy : new HashMap<>();
    }

    @Override
    public int getItemCount() {
        return results.size() + (goTo == null ? 0 : 1);
    }

    @Override
    protected void provisionHolder(IndexViewHolder holder, int position) {
        if (goTo != null) {
            if (position == 0) {
                holder.hymnNo = goTo;
                holder.list_item.setText(Html.fromHtml(context.getString(R.string.search_go_to, goTo)));
                setIcon(holder, goTo.replaceFirst("[0-9].*$", ""));
                return;
            }
            position--;
        }
        HymnSearch.Result r = results.get(position);
        holder.hymnNo = r.id;
        setIcon(holder, r.group.name());

        SpannableStringBuilder text = new SpannableStringBuilder();
        text.append(r.id, new StyleSpan(Typeface.BOLD), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.append(" - ");
        appendHighlighted(text, r.line);
        String why = r.where == HymnSearch.Where.FIRST ? null : whyLine(r);
        // a line that only repeats the first line adds nothing
        if (why != null && !why.isEmpty() && !SearchText.norm(why).equals(SearchText.norm(r.line))) {
            text.append("\n");
            int start = text.length();
            appendHighlighted(text, why);
            text.setSpan(new ForegroundColorSpan(ContextCompat.getColor(context, R.color.choice_off)), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            text.setSpan(new RelativeSizeSpan(0.85f), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        holder.list_item.setText(text);
    }

    private void setIcon(IndexViewHolder holder, String group) {
        BookIcons.apply(holder.imageView, group);
    }

    // the line that shows why the hymn matched, cached so scrolling never re-queries the database
    private String whyLine(HymnSearch.Result r) {
        if (whyCache.containsKey(r.id)) return whyCache.get(r.id);
        String line = computeWhyLine(context, dao, r, terms);
        whyCache.put(r.id, line);
        return line;
    }

    public static String computeWhyLine(Context context, HymnsDao dao, HymnSearch.Result r, List<String> terms) {
        if (r.where == HymnSearch.Where.FIRST || dao == null) return null;
        Hymn hymn = dao.get(r.id);
        if (hymn == null) return null;
        switch (r.where) {
            case TITLE:
                return hymn.getTitle();
            case CHORUS:
                return hymn.getFirstChorusLine();
            case SUBJECT:
                return context.getString(R.string.search_why_subject, join(" – ", hymn.getMainCategory(), hymn.getSubCategory()));
            case PEOPLE:
                return join(" · ", label(context, R.string.search_why_author, hymn.getAuthor()),
                        label(context, R.string.search_why_composer, hymn.getComposer()));
            case MUSIC:
                return join(" · ", label(context, R.string.search_why_key, hymn.getKey()),
                        label(context, R.string.search_why_tune, hymn.getTune()));
            default:
                return bestLine(hymn, r.line, terms);
        }
    }

    // the stanza line with the most of the words (the first one if several have all of them), other than the first
    // line, which the row already shows
    private static String bestLine(Hymn hymn, String shown, List<String> terms) {
        String best = null;
        int bestHits = 0;
        if (hymn.getStanzas() == null) return null;
        String skip = SearchText.norm(shown);
        for (Stanza stanza : hymn.getStanzas()) {
            if (stanza.getText() == null) continue;
            for (String line : stanza.getText().split("(?i)<br\\s*/?>|\n")) {
                String n = SearchText.norm(line);
                if (n.equals(skip)) continue;
                int hits = 0;
                for (String t : terms) if (HymnSearch.found(n, t)) hits++;
                if (hits > bestHits) {
                    bestHits = hits;
                    best = Html.fromHtml(line).toString().trim();
                    if (hits == terms.size()) return best;
                }
            }
        }
        return best;
    }

    private void appendHighlighted(SpannableStringBuilder out, String text) {
        if (text == null) return;
        int base = out.length();
        out.append(text);
        String folded = SearchText.fold(text);
        for (String term : terms) {
            if (term == null || term.isEmpty()) continue;
            boolean wholeOnly = HymnSearch.isShortWord(term);
            for (int i = folded.indexOf(term); i >= 0; i = folded.indexOf(term, i + term.length())) {
                if (wholeOnly && !wholeWordAt(folded, i, term.length())) continue;
                out.setSpan(new StyleSpan(Typeface.BOLD), base + i, base + i + term.length(),
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
        }
    }

    private static boolean wholeWordAt(String text, int start, int length) {
        int end = start + length;
        return (start == 0 || !Character.isLetterOrDigit(text.charAt(start - 1)))
                && (end == text.length() || !Character.isLetterOrDigit(text.charAt(end)));
    }

    private static String label(Context context, int label, String value) {
        return value == null || value.trim().isEmpty() ? null : context.getString(label, value.trim());
    }

    private static String join(String separator, String... parts) {
        StringBuilder out = new StringBuilder();
        for (String p : parts) {
            if (p == null || p.trim().isEmpty() || p.equals("null")) continue;
            if (out.length() > 0) out.append(separator);
            out.append(p.trim());
        }
        return out.toString();
    }
}
