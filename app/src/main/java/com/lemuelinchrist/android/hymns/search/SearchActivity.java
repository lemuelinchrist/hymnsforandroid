package com.lemuelinchrist.android.hymns.search;

import com.lemuelinchrist.android.hymns.R;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.util.Log;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.ImageView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.ActionBar;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.widget.SearchView;
import androidx.appcompat.widget.Toolbar;
import androidx.core.graphics.Insets;
import androidx.core.view.MenuItemCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.fragment.app.Fragment;
import androidx.fragment.app.FragmentManager;
import androidx.fragment.app.FragmentPagerAdapter;
import androidx.viewpager.widget.ViewPager;
import com.google.android.material.tabs.TabLayout;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.NoSpaceActivity;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.logbook.FavoritesBackup;
import com.lemuelinchrist.android.hymns.search.fragments.*;

public class SearchActivity extends AppCompatActivity  {

    private static final int TAB_ICON_DP = 20;
    /** Intent extra: words to search for as soon as the screen opens (on the Search tab, in all books). */
    public static final String EXTRA_QUERY = "query";
    /** Intent extra, with the query: the one column of the search table ("music", "people") to look in. */
    public static final String EXTRA_COLUMN = "column";
    private HymnGroup selectedHymnGroup;
    private String startWords;
    private ActionBar actionBar;
    private SearchTabsPagerAdapter mSearchTabsPagerAdapter;
    private ViewPager mViewPager;
    private SearchView searchBar;
    private FavoritesBackup favoritesBackup;
//    private MenuItem keyboardToggleButton;


    /**
     * Called when the activity is first created.
     */
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (NoSpaceActivity.showInstead(this)) return;
        setContentView(R.layout.search_activity);

        // a restore refreshes the Favorites list. Coming back from the file picker brings the keyboard back up, so hide it.
        favoritesBackup = new FavoritesBackup(this, added -> {
            hideKeyboard();
            TabFragment favoritesTab = mSearchTabsPagerAdapter.getTab(mSearchTabsPagerAdapter.getPositionOf(FavoritesTabFragment.class));
            if (added && favoritesTab.getView() != null) favoritesTab.setSearchFilter("");
        });

        Toolbar tabBar = (Toolbar) findViewById(R.id.toolbar);
        setSupportActionBar(tabBar);

        // Apply window insets for edge-to-edge display on Android 15+
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.viewpager), (v, insets) -> {
            Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());

            // Bottom padding for the ViewPager is removed to prevent sliding artifacts.
            // Side padding is kept for safe area.
            v.setPadding(systemBars.left, 0, systemBars.right, 0);

            return insets;
        });

        ViewCompat.setOnApplyWindowInsetsListener(tabBar, (v, insets) -> {
            Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());

            // Top padding for the Toolbar so it stays below status bar icons
            v.setPadding(0, systemBars.top, 0, 0);

            return insets;
        });

        // get selected hymn group
        Bundle extras = getIntent().getExtras();
        selectedHymnGroup = extras == null ? null : (HymnGroup) extras.get("selectedHymnGroup");
        if (selectedHymnGroup == null) selectedHymnGroup = HymnGroup.getDefaultHymnGroup();
        setTitle(getString(R.string.search_index_title, selectedHymnGroup.getNativeName(this)));


        actionBar = getSupportActionBar();
        actionBar.setDisplayShowHomeEnabled(false);
        actionBar.setDisplayShowTitleEnabled(false);
        actionBar.setDisplayHomeAsUpEnabled(true);

        mSearchTabsPagerAdapter = new SearchTabsPagerAdapter(getSupportFragmentManager());

        mViewPager = findViewById(R.id.viewpager);
        mViewPager.setAdapter(mSearchTabsPagerAdapter);

        TabLayout tabLayout = (TabLayout) findViewById(R.id.tabs);
        tabLayout.setupWithViewPager(mViewPager);
        // Set Icons
        for(int position = 0; position < mSearchTabsPagerAdapter.getCount(); position++) {
            TabLayout.Tab tab = tabLayout.getTabAt(position);
            tab.setIcon(mSearchTabsPagerAdapter.getTab(position).getIcon());
            setIconSize(tab.view, Math.round(TAB_ICON_DP * getResources().getDisplayMetrics().density));
        }


        mViewPager.addOnPageChangeListener(new ViewPager.SimpleOnPageChangeListener() {
            @Override
            public void onPageSelected(int position) {

                Log.d(this.getClass().getName(), "Page position changed. new position is: " + position);

                // clear focus when the history or favorites tab is selected because they have no search
                // the options menu (with the search bar) may not have been created yet
                if (searchBar == null) return;

                TabFragment currentTabFragment = mSearchTabsPagerAdapter.getTab(position);
                if (currentTabFragment instanceof HistoryTabFragment || currentTabFragment instanceof FavoritesTabFragment) {
                    Log.d(this.getClass().getName(), "position is HistoryTabFragment or FavoritesTabFragment. clear focus of search bar");
                    // it's the only way to defocus the search bar
                    searchBar.setFocusable(false);
                    searchBar.setFocusable(true);
                    searchBar.setFocusableInTouchMode(true);
                    // their lists can't be searched, so don't show the Search tab's words
                    searchBar.setQuery("", false);
                    hideKeyboard();
                    return;
                }

                searchBar.setInputType(currentTabFragment.getInputType());
                searchBar.setQueryHint(getString(hintFor(currentTabFragment)));

                Log.d(this.getClass().getName(), "trying to clear text. Hope it wont throw error.");
                searchBar.setQuery(currentTabFragment.getSavedQuery(), false);

            }
        });


        TabFragment.setSelectedHymnGroup(selectedHymnGroup);

        // opened from a link in the hymn's details: the Search tab, already searching those words in all books
        String words = extras == null ? null : extras.getString(EXTRA_QUERY);
        if (words != null && savedInstanceState == null) {
            int position = mSearchTabsPagerAdapter.getPositionOf(SearchTabFragment.class);
            mViewPager.setCurrentItem(position, false);
            SearchTabFragment searchTab = (SearchTabFragment) mSearchTabsPagerAdapter.getTab(position);
            searchTab.setSavedQuery(words);
            searchTab.showAllBooks();
            searchTab.onlyIn(extras.getString(EXTRA_COLUMN), words);
            startWords = words;
        }

        // Back pops drill-down inside the Recordings tab before closing the search screen
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (popRecordingsDrillDown()) return;
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        });
    }


    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        int id = item.getItemId();
        if (id == android.R.id.home) {
            if (popRecordingsDrillDown()) return true;
            setResult(RESULT_CANCELED, null);
            finish();
        } else if (id == R.id.searchHymns) {
            // do nothing
        } else {
            return super.onOptionsItemSelected(item);
        }
        return super.onOptionsItemSelected(item);
    }

    private boolean popRecordingsDrillDown() {
        TabFragment current = mSearchTabsPagerAdapter == null ? null : getCurrentTab();
        return current instanceof RecordingsTabFragment && ((RecordingsTabFragment) current).popBack();
    }

    /** Clears the search box and hides the keyboard (used when drilling into an item from search results). */
    public void clearSearchQuery() {
        if (searchBar != null) {
            searchBar.setQuery("", false);
            searchBar.clearFocus();
        }
        hideKeyboard();
    }


    /** Hymn Numbers takes numbers; Recordings searches albums and accounts; Search searches hymns. */
    private static int hintFor(TabFragment tab) {
        if (tab instanceof HymnNumberTabFragment) return R.string.search_hint_number;
        if (tab instanceof RecordingsTabFragment) return R.string.search_hint_recordings;
        return R.string.search_hint_text;
    }

    @Override
    public boolean onCreateOptionsMenu(final Menu menu) {
        MenuInflater inflater = getMenuInflater();
        inflater.inflate(R.menu.search_menu, menu);

        /** Get the action view of the menu item whose id is search */
        MenuItem item = menu.findItem(R.id.searchHymns);

//        keyboardToggleButton = menu.findItem(R.id.index_keyboard_toggle);

        /** Get the edit text from the action view */
        searchBar = (SearchView) MenuItemCompat.getActionView(item);
        searchBar.setQueryHint(getString(hintFor(getCurrentTab())));
        // the restored tab may not be Hymn Numbers, so ask it for its keyboard
        searchBar.setInputType(getCurrentTab().getInputType());
        searchBar.onActionViewExpanded();

        /** Setting an action listener */
        if (startWords != null) {
            searchBar.setQuery(startWords, false);
            startWords = null;
        }
        searchBar.setOnQueryTextListener(new SearchView.OnQueryTextListener() {
            @Override
            public boolean onQueryTextSubmit(String query) {
                Log.d(this.getClass().getSimpleName(), "Submitted text in the index search");

                if (searchBar.getInputType()==InputType.TYPE_CLASS_PHONE) {
                    String trimmed = query == null ? "" : query.trim();
                    if (trimmed.matches("\\d+")) {
                        createIntentAndExit(selectedHymnGroup + trimmed);
                        return true;
                    }
                    hideKeyboard();
                    return true;
                }
                // a hymn number or ID typed in the Search tab opens that hymn
                TabFragment currentTab = getCurrentTab();
                if (currentTab instanceof SearchTabFragment && ((SearchTabFragment) currentTab).submit(query)) {
                    return true;
                }

                filterListAndSaveQuery( query);
                hideKeyboard();
                return true;
            }

            @Override
            public boolean onQueryTextChange(String newText) {
                // ignore empty callback on non-searchable tabs (Favorites / History)
                if (newText.isEmpty() && !getCurrentTab().canBeSearched()) return false;

                filterListAndSaveQuery(newText);
                return true;
            }
        });


        searchBar.setOnFocusChangeListener(new View.OnFocusChangeListener() {
            @Override
            public void onFocusChange(View v, boolean hasFocus) {
                if (hasFocus) goToSearchTabIfNotSearchable();
            }
        });
        // the box may still have focus on Favorites or History, and then a tap on it changes no focus
        View searchText = searchBar.findViewById(androidx.appcompat.R.id.search_src_text);
        if (searchText != null) searchText.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_UP) goToSearchTabIfNotSearchable();
            return false;
        });



        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE| WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        searchBar.clearFocus();
        searchBar.requestFocus();
        showKeyboard();


        return true;
    }

    /** TabLayout has no attribute for the size of a tab's icon (24 dp). */
    private static void setIconSize(ViewGroup tab, int size) {
        for (int i = 0; i < tab.getChildCount(); i++) {
            View child = tab.getChildAt(i);
            if (!(child instanceof ImageView)) continue;
            ViewGroup.LayoutParams params = child.getLayoutParams();
            params.width = params.height = size;
            child.setLayoutParams(params);
        }
    }

    private void goToSearchTabIfNotSearchable() {
        if (getCurrentTab().canBeSearched()) return;
        mViewPager.setCurrentItem(mSearchTabsPagerAdapter.getPositionOf(SearchTabFragment.class));
        searchBar.setQuery(getCurrentTab().getSavedQuery(), false);
        showKeyboard();
    }

    public void createIntentAndExit(String hymnId) {
        Intent data = new Intent();
        data.setData(Uri.parse(hymnId));

        setResult(RESULT_OK, data);
        finish();
    }

    private void showKeyboard() {
        if (searchBar == null) return;
        Log.d(this.getClass().getName(), "Showing Keyboard");
        InputMethodManager imm = (InputMethodManager)
                getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) imm.showSoftInput(searchBar, InputMethodManager.SHOW_IMPLICIT);
    }

    private void hideKeyboard() {
        if (searchBar == null || searchBar.getWindowToken() == null) return;
        Log.d(this.getClass().getName(), "Hiding Keyboard");
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(searchBar.getWindowToken(), 0);
    }

    @Override
    public void onPause() {
        hideKeyboard();
        super.onPause();

    }

    public FavoritesBackup getFavoritesBackup() {
        return favoritesBackup;
    }

    private TabFragment getCurrentTab() {
        return mSearchTabsPagerAdapter.getTab(mViewPager.getCurrentItem());
    }

    private void filterListAndSaveQuery(String query) {
        TabFragment currentTabFragment = getCurrentTab();
        currentTabFragment.setSavedQuery(query);
        // the list only exists once the tab's view has been created
        if (currentTabFragment.getView() != null) currentTabFragment.setSearchFilter(query);
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (mSearchTabsPagerAdapter != null) mSearchTabsPagerAdapter.cleanUpAll();
    }



    /**
     * A {@link FragmentPagerAdapter} that returns a fragment corresponding to one of the primary
     * sections of the app.
     */
    public class SearchTabsPagerAdapter extends FragmentPagerAdapter {
        // indexed by position (getSearchTabIndex)
        private final TabFragment[] tabs = new TabFragment[5];

        public SearchTabsPagerAdapter(FragmentManager fm) {
            super(fm);

            for (TabFragment tab : new TabFragment[]{new HymnNumberTabFragment(), new SearchTabFragment(),
                    new FavoritesTabFragment(), new HistoryTabFragment(), new RecordingsTabFragment()}) {
                tabs[tab.getSearchTabIndex()] = tab;
            }
        }

        // When Android recreates the activity (dark mode switch, font size change, app restored after being
        // killed...), it restores the tabs that were shown before and doesn't call getItem() for them. Keep the
        // tab actually shown, otherwise searching would go to a tab that has no view.
        @Override
        public Object instantiateItem(ViewGroup container, int position) {
            TabFragment tab = (TabFragment) super.instantiateItem(container, position);
            tabs[position] = tab;
            return tab;
        }

        public TabFragment getTab(int position) {
            return tabs[position];
        }

        public void cleanUpAll() {
            for (TabFragment tab : tabs) {
                if (tab != null) tab.cleanUp();
            }
        }

        public int getPositionOf(Class<? extends TabFragment> tabClass) {
            for (int position = 0; position < tabs.length; position++) {
                if (tabClass.isInstance(tabs[position])) return position;
            }
            return 0;
        }

        @Override
        public Fragment getItem(int position) {
            return tabs[position];
        }

        @Override
        public int getCount() {

            return tabs.length;
        }

        @Override
        public CharSequence getPageTitle(int position) {
            return getString(tabs[position].getTabName());
        }



    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        Log.i(this.getClass().getName(), "config changed");
    }

}



