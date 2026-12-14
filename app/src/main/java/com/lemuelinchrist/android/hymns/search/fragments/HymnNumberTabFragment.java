package com.lemuelinchrist.android.hymns.search.fragments;

import android.os.Bundle;
import android.os.Parcelable;
import android.text.InputType;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.search.TabFragment;
import com.lemuelinchrist.android.hymns.search.searchadapters.CategoryBrowseAdapter;
import com.lemuelinchrist.android.hymns.search.searchadapters.HymnNumberAdapter;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Hymn Numbers tab: typing a number lists that number in every enabled book. With an empty box it lists the current
 * book, By number (as always) or By category (the main categories folded, with sub-categories and hymns under them, as
 * the web app's By category page), chosen in a row above the list; books whose categories do not group (a category per
 * hymn) have no row. See HYMNAL_SPEC.md §9.1.1.
 */
public class HymnNumberTabFragment extends TabFragment {

    private static final String BY_CATEGORY = "byCategory", OPEN = "openCategories", OPEN_GROUP = "openGroup";

    /** Each book's categories, read once: the database only changes with an update of the app. */
    private static final Map<HymnGroup, List<CategoryBrowseAdapter.Category>> CATEGORIES = new EnumMap<>(HymnGroup.class);
    private static String cachedOther;

    private View bar;
    private LinearLayout choices;
    /** By category chosen; kept while the search screen is open (and when Android makes it again), so emptying the box comes back to it. */
    private boolean byCategory;
    /** the book whose categories {@link #open} are about */
    private HymnGroup openGroup;
    private final Set<String> open = new HashSet<>();
    /** where the By category list was scrolled to when typing replaced it */
    private Parcelable categoryScroll;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            byCategory = savedInstanceState.getBoolean(BY_CATEGORY);
            ArrayList<String> keys = savedInstanceState.getStringArrayList(OPEN);
            if (keys != null) open.addAll(keys);
            String group = savedInstanceState.getString(OPEN_GROUP);
            if (group != null) {
                try {
                    openGroup = HymnGroup.valueOf(group);
                } catch (IllegalArgumentException e) {
                    open.clear();
                }
            }
        }
    }

    @Override
    public void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean(BY_CATEGORY, byCategory);
        outState.putStringArrayList(OPEN, new ArrayList<>(open));
        if (openGroup != null) outState.putString(OPEN_GROUP, openGroup.name());
    }

    @Override
    public View onCreateView(LayoutInflater inflater, ViewGroup container, Bundle savedInstanceState) {
        LinearLayout root = new LinearLayout(container.getContext());
        root.setOrientation(LinearLayout.VERTICAL);
        bar = inflater.inflate(R.layout.search_tab_bar, root, false);
        choices = bar.findViewById(R.id.searchChoices);
        root.addView(bar);

        View list = super.onCreateView(inflater, container, savedInstanceState);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        return root;
    }

    public void setSearchFilter(String filter) {
        String typed = filter == null ? "" : filter;
        // the meetings' number lookup: a typed number always lists by number, in every enabled book
        if (selectedHymnGroup == null || !typed.trim().isEmpty()) {
            if (bar != null) bar.setVisibility(View.GONE);
            if (mRecyclerView != null && mRecyclerView.getAdapter() instanceof CategoryBrowseAdapter
                    && mRecyclerView.getLayoutManager() != null) {
                categoryScroll = mRecyclerView.getLayoutManager().onSaveInstanceState();
            }
            setAdapter(new HymnNumberAdapter(container.getContext(),
                    dao.getByHymnNo(selectedHymnGroup, typed), R.layout.recyclerview_hymn_list));
            return;
        }
        showBook();
    }

    // an empty box: the current book, By number or By category
    private void showBook() {
        List<CategoryBrowseAdapter.Category> categories = categoriesOf(selectedHymnGroup);
        boolean offer = CategoryBrowseAdapter.worthBrowsing(categories);
        boolean showCategories = byCategory && offer;
        if (bar != null) {
            bar.setVisibility(offer ? View.VISIBLE : View.GONE);
            choices.removeAllViews();
            if (offer) {
                addChoice(choices, getString(R.string.browse_by_number), !showCategories, v -> choose(false));
                addChoice(choices, getString(R.string.browse_by_category), showCategories, v -> choose(true));
            }
        }
        if (!showCategories) {
            setAdapter(new HymnNumberAdapter(container.getContext(),
                    dao.getByHymnNo(selectedHymnGroup, ""), R.layout.recyclerview_hymn_list));
            return;
        }
        if (openGroup != selectedHymnGroup) {
            openGroup = selectedHymnGroup;
            open.clear();
            // a book with only a few categories opens them all, as the web app does
            if (categories.size() <= 3) for (CategoryBrowseAdapter.Category c : categories) open.add(c.key);
        }
        // the box emptied again (back from typing or from another tab): keep the list as it was, where it was scrolled to
        if (mRecyclerView != null && mRecyclerView.getAdapter() instanceof CategoryBrowseAdapter
                && ((CategoryBrowseAdapter) mRecyclerView.getAdapter()).group() == selectedHymnGroup) return;
        setAdapter(new CategoryBrowseAdapter(container.getContext(), selectedHymnGroup, categories, open));
        if (categoryScroll != null && mRecyclerView != null && mRecyclerView.getLayoutManager() != null) {
            mRecyclerView.getLayoutManager().onRestoreInstanceState(categoryScroll);
        }
        categoryScroll = null;
    }

    private List<CategoryBrowseAdapter.Category> categoriesOf(HymnGroup group) {
        String other = getString(R.string.browse_other_category);
        // the app's language changed: "Other" is in the cached lists
        if (!other.equals(cachedOther)) {
            CATEGORIES.clear();
            cachedOther = other;
        }
        List<CategoryBrowseAdapter.Category> categories = CATEGORIES.get(group);
        if (categories == null) {
            categories = CategoryBrowseAdapter.load(dao, group, other);
            CATEGORIES.put(group, categories);
        }
        return categories;
    }

    private void choose(boolean category) {
        if (byCategory == category) return;
        byCategory = category;
        categoryScroll = null;
        showBook();
        if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
    }

    @Override
    public boolean canBeSearched() {
        return true;
    }

    @Override
    public int getSearchTabIndex() {
        return 0;
    }

    @Override
    public int getTabName() {
        return R.string.tab_hymn_numbers;
    }

    @Override
    public int getInputType() {
        return InputType.TYPE_CLASS_PHONE;
    }

    @Override
    public int getIcon() {
        return R.drawable.ic_dialpad_tab;
    }
}
