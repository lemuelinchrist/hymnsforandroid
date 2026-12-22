package com.lemuelinchrist.android.hymns.search.fragments;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.OperationCanceledException;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.preference.PreferenceManager;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.SearchIndex;
import com.lemuelinchrist.android.hymns.search.HymnSearch;
import com.lemuelinchrist.android.hymns.search.SearchActivity;
import com.lemuelinchrist.android.hymns.search.TabFragment;
import com.lemuelinchrist.android.hymns.search.searchadapters.AuthorAdapter;
import com.lemuelinchrist.android.hymns.search.searchadapters.CategoryAdapter;
import com.lemuelinchrist.android.hymns.search.searchadapters.FirstLineChorusAdapter;
import com.lemuelinchrist.android.hymns.search.searchadapters.MusicKeyAdapter;
import com.lemuelinchrist.android.hymns.search.searchadapters.SearchResultAdapter;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * One Search tab for words: with an empty box it lists the current book (First Lines, Subjects, Authors, Tunes); while
 * typing it lists the hymns that have all the words, one row per hymn, best first, in the current book or all books.
 * Replaces the First Lines, Subjects, Authors, All Lyrics and Music tabs. See HYMNAL_SPEC.md §9.
 *
 * @since 2026-10-28
 */
public class SearchTabFragment extends TabFragment {

    private enum Browse {
        FIRST_LINES(R.string.browse_first_lines), SUBJECTS(R.string.browse_subjects), AUTHORS(R.string.browse_authors),
        TUNES(R.string.browse_tunes);
        final int label;

        Browse(int label) {
            this.label = label;
        }
    }

    private static final long DELAY_MS = 80;
    private static final int PRECOMPUTE_WHY_LIMIT = 25;

    private final ExecutorService searcher = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicInteger searchCount = new AtomicInteger(0);
    private CancellationSignal activeCancel;
    private LinearLayout choices;
    private TextView status;
    private Browse browse = Browse.FIRST_LINES;
    private String filter = "";
    private Boolean allBooks;     // null until the user picks (defaults to All books); then kept while typing
    private String onlyIn;       // a column of the search table to look in, while the words are those of the link
    private String onlyInWords;
    private List<HymnSearch.Result> results = new ArrayList<>();
    private Map<String, String> whyCache = new HashMap<>();
    private HymnSearch.Query query;
    private String goTo;

    @Override
    public View onCreateView(LayoutInflater inflater, ViewGroup container, Bundle savedInstanceState) {
        LinearLayout root = new LinearLayout(container.getContext());
        root.setOrientation(LinearLayout.VERTICAL);
        View bar = inflater.inflate(R.layout.search_tab_bar, root, false);
        choices = bar.findViewById(R.id.searchChoices);
        status = bar.findViewById(R.id.searchStatus);
        root.addView(bar);

        View list = super.onCreateView(inflater, container, savedInstanceState);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        // build the search table now, so it is ready by the time the first words are typed
        SearchIndex.prepare(container.getContext(), null);
        return root;
    }

    @Override
    public void setSearchFilter(String filter) {
        String next = filter == null ? "" : filter;
        if (next.equals(this.filter) && !next.trim().isEmpty()) return;
        this.filter = next;
        if (onlyIn != null && !this.filter.equals(onlyInWords)) onlyIn = null;
        main.removeCallbacksAndMessages(null);
        searchCount.incrementAndGet();
        cancelActiveSearch();
        if (this.filter.trim().isEmpty()) {
            allBooks = null;
            showBrowse();
        } else {
            main.postDelayed(this::search, DELAY_MS);
        }
    }

    private synchronized void cancelActiveSearch() {
        if (activeCancel != null) {
            activeCancel.cancel();
            activeCancel = null;
        }
    }

    private synchronized CancellationSignal startCancelSignal() {
        if (activeCancel != null) activeCancel.cancel();
        activeCancel = new CancellationSignal();
        return activeCancel;
    }

    /** List the hymns of all books, not just the current one, whatever the words find. */
    public void showAllBooks() {
        allBooks = true;
    }

    /** Look for the words only in one column of the search table (null: anywhere) for as long as they stay as they are. */
    public void onlyIn(String column, String words) {
        onlyIn = column;
        onlyInWords = words;
    }

    /** Enter: open the hymn whose number or ID was typed. False if there is none. */
    public boolean submit(String typed) {
        String id = HymnSearch.hymnIdOf(typed, selectedHymnGroup);
        if (id == null || dao == null || dao.get(id) == null) return false;
        if (getActivity() instanceof SearchActivity) ((SearchActivity) getActivity()).createIntentAndExit(id);
        return true;
    }

    // ---- an empty box: the lists of the current book ----

    private void showBrowse() {
        choices.removeAllViews();
        for (Browse b : Browse.values()) {
            addChoice(getString(b.label), b == browse, v -> {
                browse = b;
                showBrowse();
            });
        }
        status.setVisibility(View.GONE);
        switch (browse) {
            case SUBJECTS:
                setAdapter(new CategoryAdapter(container.getContext(),
                        dao.getSubjectsOf(selectedHymnGroup), R.layout.recyclerview_hymn_list));
                break;
            case AUTHORS:
                setAdapter(new AuthorAdapter(container.getContext(),
                        dao.getAuthorsOf(selectedHymnGroup), R.layout.recyclerview_hymn_list));
                break;
            case TUNES:
                setAdapter(new MusicKeyAdapter(container.getContext(),
                        dao.getTunesOf(selectedHymnGroup), R.layout.recyclerview_hymn_list));
                break;
            default:
                setAdapter(new FirstLineChorusAdapter(container.getContext(),
                        dao.getFirstLinesOf(selectedHymnGroup), R.layout.recyclerview_hymn_list));
        }
    }

    // ---- typing: one list of hymns ----

    private void search() {
        if (!isAdded()) return;
        String typed = filter;
        SQLiteDatabase db = SearchIndex.get(requireContext());
        if (db == null) {
            choices.removeAllViews();
            setAdapter(null);
            showStatus(getString(R.string.search_preparing));
            SearchIndex.prepare(requireContext(), () -> {
                if (!isAdded() || !filter.equals(typed)) return;
                // not built (a full phone): say so, rather than try again and again
                if (SearchIndex.isReady()) search(); else showFailed();
            });
            return;
        }
        int count = searchCount.incrementAndGet();
        CancellationSignal cancel = startCancelSignal();
        Context ctx = requireContext();
        Set<String> hidden = PreferenceManager.getDefaultSharedPreferences(ctx)
                .getStringSet("disableLanguages", new HashSet<>());
        HymnGroup current = selectedHymnGroup;
        String column = onlyIn;
        searcher.execute(() -> {
            if (count != searchCount.get() || cancel.isCanceled()) return;
            try {
                HymnSearch.Query q = HymnSearch.parse(typed);
                String id = HymnSearch.hymnIdOf(typed, current);
                String target = id != null && HymnSearch.exists(db, id) ? id : null;
                // a hymn number or ID only goes to that hymn: "ns 151" as words would find "opens" and "sins"
                List<HymnSearch.Result> found = target != null ? new ArrayList<>()
                        : HymnSearch.search(db, q, current, hidden, column, cancel);
                if (count != searchCount.get() || cancel.isCanceled()) return;
                // Pre-compute the "why it matched" second line for the first screenful off the main thread.
                Map<String, String> precomputed = new HashMap<>();
                int limit = Math.min(found.size(), PRECOMPUTE_WHY_LIMIT);
                for (int i = 0; i < limit; i++) {
                    if (count != searchCount.get() || cancel.isCanceled()) return;
                    HymnSearch.Result r = found.get(i);
                    if (r.where != HymnSearch.Where.FIRST) {
                        precomputed.put(r.id, SearchResultAdapter.computeWhyLine(ctx, dao, r, q.terms));
                    }
                }
                main.post(() -> {
                    if (count != searchCount.get() || !isAdded()) return;
                    query = q;
                    results = found;
                    whyCache = precomputed;
                    goTo = target;
                    showResults();
                });
            } catch (OperationCanceledException ignored) {
                // superseded by a newer keystroke
            } catch (RuntimeException e) {
                // an error on this thread would close the app
                Log.e("SearchTabFragment", "search failed", e);
                main.post(() -> {
                    if (count == searchCount.get() && isAdded()) showFailed();
                });
            }
        });
    }

    private void showResults() {
        List<HymnSearch.Result> inBook = new ArrayList<>();
        for (HymnSearch.Result r : results) if (r.group == selectedHymnGroup) inBook.add(r);
        boolean all = allBooks == null || allBooks;

        choices.removeAllViews();
        addChoice(getString(R.string.search_all_books, results.size()), all, v -> {
            allBooks = true;
            showResults();
        });
        addChoice(getString(R.string.search_in_book, selectedHymnGroup.getNativeName(requireContext()), inBook.size()), !all, v -> {
            allBooks = false;
            showResults();
        });

        if (results.isEmpty() && goTo != null) choices.removeAllViews();
        List<HymnSearch.Result> shown = all ? results : inBook;
        if (shown.isEmpty() && goTo == null) showStatus(getString(R.string.search_no_hymns));
        else status.setVisibility(View.GONE);
        setAdapter(new SearchResultAdapter(container.getContext(), R.layout.recyclerview_hymn_list,
                goTo, shown, query.terms, dao, whyCache));
    }

    private void showFailed() {
        choices.removeAllViews();
        setAdapter(null);
        showStatus(getString(R.string.search_failed));
    }

    private void showStatus(String text) {
        status.setText(text);
        status.setVisibility(View.VISIBLE);
    }

    private void addChoice(String label, boolean on, View.OnClickListener onClick) {
        addChoice(choices, label, on, onClick);
    }

    @Override
    public void onDestroy() {
        cancelActiveSearch();
        searcher.shutdownNow();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public int getSearchTabIndex() {
        return 1;
    }

    @Override
    public int getTabName() {
        return R.string.tab_search;
    }

    @Override
    public boolean canBeSearched() {
        return true;
    }

    @Override
    public int getIcon() {
        return R.drawable.ic_search_white;
    }
}
