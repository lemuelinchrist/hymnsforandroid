package com.lemuelinchrist.android.hymns.search.fragments;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.Nullable;
import androidx.preference.PreferenceManager;

import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudBar;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudCatalog;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudPlayer;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.search.SearchActivity;
import com.lemuelinchrist.android.hymns.search.TabFragment;
import com.lemuelinchrist.android.hymns.search.searchadapters.RecordingsAdapter;
import com.lemuelinchrist.android.hymns.utils.Texts;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The Recordings tab in {@link SearchActivity}: browse and search sung SoundCloud recordings by Albums and SoundCloud
 * Accounts (never YouTube, never instrumentals). Tapping an album or account drills down into its tracks/albums;
 * albums load completely (shuffled by default), and large accounts load in shuffled batches of 50 with Load more.
 */
public class RecordingsTabFragment extends TabFragment implements RecordingsAdapter.Listener {

    private enum Mode {
        ALBUMS,
        ACCOUNTS
    }

    private static final String STATE_MODE = "rec_mode";
    private static final String STATE_SORT = "rec_sort";
    private static final String STATE_STACK_TYPES = "rec_stack_types";
    private static final String STATE_STACK_IDS = "rec_stack_ids";
    private static final String TYPE_ALBUM = "album";
    private static final String TYPE_ACCOUNT = "account";
    private static final long SEARCH_DELAY_MS = 80;

    private static final class DrillTarget {
        final String type; // TYPE_ALBUM or TYPE_ACCOUNT
        final String id;   // album key or account handle

        DrillTarget(String type, String id) {
            this.type = type;
            this.id = id;
        }
    }

    private final ExecutorService loader = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable renderSearchLater = this::render;

    private View bar;
    private LinearLayout choices;
    private TextView status;
    private View drillHeader;
    private TextView drillTitle, drillSub, drillShuffle, drillInOrder;

    private RecordingsAdapter adapter;
    private SoundCloudCatalog catalog;
    private Mode mode = Mode.ALBUMS;
    private SoundCloudCatalog.SortOrder sortOrder = SoundCloudCatalog.SortOrder.MOST_SONGS;
    private final ArrayList<DrillTarget> drillStack = new ArrayList<>();
    private String filter = "";
    private boolean loading;

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            String m = savedInstanceState.getString(STATE_MODE);
            if (Mode.ACCOUNTS.name().equals(m)) mode = Mode.ACCOUNTS;
            String s = savedInstanceState.getString(STATE_SORT);
            if (SoundCloudCatalog.SortOrder.ALPHABETICAL.name().equals(s)) {
                sortOrder = SoundCloudCatalog.SortOrder.ALPHABETICAL;
            }
            ArrayList<String> types = savedInstanceState.getStringArrayList(STATE_STACK_TYPES);
            ArrayList<String> ids = savedInstanceState.getStringArrayList(STATE_STACK_IDS);
            if (types != null && ids != null && types.size() == ids.size()) {
                drillStack.clear();
                for (int i = 0; i < types.size(); i++) {
                    drillStack.add(new DrillTarget(types.get(i), ids.get(i)));
                }
            }
        }
    }

    @Override
    public void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putString(STATE_MODE, mode.name());
        outState.putString(STATE_SORT, sortOrder.name());
        ArrayList<String> types = new ArrayList<>(drillStack.size());
        ArrayList<String> ids = new ArrayList<>(drillStack.size());
        for (DrillTarget d : drillStack) {
            types.add(d.type);
            ids.add(d.id);
        }
        outState.putStringArrayList(STATE_STACK_TYPES, types);
        outState.putStringArrayList(STATE_STACK_IDS, ids);
    }

    @Override
    public View onCreateView(LayoutInflater inflater, ViewGroup container, Bundle savedInstanceState) {
        LinearLayout root = new LinearLayout(container.getContext());
        root.setOrientation(LinearLayout.VERTICAL);

        bar = inflater.inflate(R.layout.search_tab_bar, root, false);
        choices = bar.findViewById(R.id.searchChoices);
        status = bar.findViewById(R.id.searchStatus);
        root.addView(bar);

        drillHeader = inflater.inflate(R.layout.recording_drill_header, root, false);
        drillTitle = drillHeader.findViewById(R.id.recordingDrillTitle);
        drillSub = drillHeader.findViewById(R.id.recordingDrillSub);
        drillShuffle = drillHeader.findViewById(R.id.recordingDrillShuffle);
        drillInOrder = drillHeader.findViewById(R.id.recordingDrillInOrder);
        drillHeader.findViewById(R.id.recordingDrillBack).setOnClickListener(v -> popBack());
        drillHeader.setVisibility(View.GONE);
        root.addView(drillHeader);

        adapter = new RecordingsAdapter(container.getContext(), this);
        if (getUserVisibleHint()) adapter.loadPictures();
        View list = super.onCreateView(inflater, container, savedInstanceState);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setAdapter(adapter);
        return root;
    }

    /** The pager tells whether this tab is the one shown. */
    @Override
    public void setUserVisibleHint(boolean visible) {
        super.setUserVisibleHint(visible);
        if (visible && adapter != null) adapter.loadPictures();
    }

    @Override
    public void setSearchFilter(String filter) {
        String next = filter == null ? "" : filter;
        this.filter = next;
        main.removeCallbacks(renderSearchLater);   // only this one: the catalog just loaded may be waiting in the same queue
        if (catalog == null) {
            ensureCatalogLoaded();
            return;
        }
        if (next.trim().isEmpty()) {
            render();
        } else {
            main.postDelayed(renderSearchLater, SEARCH_DELAY_MS);
        }
    }

    /**
     * One step back inside the tab: from search results typed inside an album or account to that album or account, else
     * up one level of the drill-down. Returns false if already at the top level.
     */
    public boolean popBack() {
        if (drillStack.isEmpty()) return false;
        if (isSearching()) {
            leaveSearch();
            render();
            if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
            return true;
        }
        drillStack.remove(drillStack.size() - 1);
        render();
        if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
        return true;
    }

    private boolean isSearching() {
        return !filter.trim().isEmpty();
    }

    private void leaveSearch() {
        filter = "";
        setSavedQuery("");
        if (getActivity() instanceof SearchActivity) ((SearchActivity) getActivity()).clearSearchQuery();
    }

    private void ensureCatalogLoaded() {
        if (loading || getContext() == null) return;
        loading = true;
        final Context appContext = getContext().getApplicationContext();
        final Set<String> hidden = new HashSet<>(PreferenceManager.getDefaultSharedPreferences(appContext)
                .getStringSet("disableLanguages", new HashSet<>()));
        loader.execute(() -> {
            SoundCloudCatalog built = null;
            HymnsDao bgDao = new HymnsDao(appContext);
            try {
                bgDao.open();
                built = bgDao.getSoundCloudCatalog(hidden);
            } catch (RuntimeException e) {
                built = SoundCloudCatalog.build(new ArrayList<>(), hidden);
            } finally {
                bgDao.close();
            }
            final SoundCloudCatalog ready = built;
            main.post(() -> {
                loading = false;
                if (!isAdded()) return;
                catalog = ready;
                render();
            });
        });
    }

    private void render() {
        if (!isAdded() || catalog == null || adapter == null) return;
        String q = filter.trim();
        if (!q.isEmpty()) {
            renderSearch(q);
            return;
        }
        if (!drillStack.isEmpty()) {
            DrillTarget top = drillStack.get(drillStack.size() - 1);
            if (TYPE_ALBUM.equals(top.type)) {
                SoundCloudCatalog.Album album = catalog.getAlbum(top.id);
                if (album != null) {
                    renderAlbumDetail(album);
                    return;
                }
            } else if (TYPE_ACCOUNT.equals(top.type)) {
                SoundCloudCatalog.Account account = catalog.getAccount(top.id);
                if (account != null) {
                    renderAccountDetail(account);
                    return;
                }
            }
            drillStack.clear();
        }
        renderTopLevel();
    }

    private void renderTopLevel() {
        drillHeader.setVisibility(View.GONE);
        bar.setVisibility(View.VISIBLE);
        choices.removeAllViews();

        List<SoundCloudCatalog.Album> albums = catalog.getAlbums(sortOrder);
        List<SoundCloudCatalog.Account> accounts = catalog.getAccounts(sortOrder);

        addChoice(choices, getString(R.string.recordings_tab_albums, albums.size()), mode == Mode.ALBUMS, v -> {
            if (mode == Mode.ALBUMS) return;
            mode = Mode.ALBUMS;
            renderTopLevel();
            if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
        });
        addChoice(choices, getString(R.string.recordings_tab_accounts, accounts.size()), mode == Mode.ACCOUNTS, v -> {
            if (mode == Mode.ACCOUNTS) return;
            mode = Mode.ACCOUNTS;
            renderTopLevel();
            if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
        });
        addChoice(choices, getString(sortOrder == SoundCloudCatalog.SortOrder.MOST_SONGS
                ? R.string.recordings_sort_most : R.string.recordings_sort_az), false, v -> {
            sortOrder = sortOrder == SoundCloudCatalog.SortOrder.MOST_SONGS
                    ? SoundCloudCatalog.SortOrder.ALPHABETICAL
                    : SoundCloudCatalog.SortOrder.MOST_SONGS;
            renderTopLevel();
            if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
        });

        List<Object> rows = new ArrayList<>();
        if (mode == Mode.ALBUMS) {
            rows.addAll(albums);
        } else {
            rows.addAll(accounts);
        }
        if (rows.isEmpty()) {
            status.setText(R.string.recordings_empty);
            status.setVisibility(View.VISIBLE);
        } else {
            status.setVisibility(View.GONE);
        }
        adapter.setItems(rows, null);
    }

    private void renderAlbumDetail(SoundCloudCatalog.Album album) {
        bar.setVisibility(View.GONE);
        drillHeader.setVisibility(View.VISIBLE);

        SoundCloudBar.bindExternalTitle(drillTitle, album.name, album.playlistUrl);
        String songs = Texts.quantity(requireContext(), R.plurals.recordings_song_count, album.trackCount(), album.trackCount());
        drillSub.setText(album.displayArtist.isEmpty() ? songs
                : getString(R.string.recordings_meta_pair, album.displayArtist, songs));

        drillShuffle.setText(getString(R.string.recordings_shuffle_album, album.trackCount()));
        drillShuffle.setOnClickListener(v -> playAlbumAndOpen(album, null, null, true));

        drillInOrder.setVisibility(View.VISIBLE);
        drillInOrder.setOnClickListener(v -> playAlbumAndOpen(album, null, null, false));

        List<Object> rows = new ArrayList<>(album.entries.size());
        for (SoundCloudCatalog.Entry e : album.entries) {
            String sub = (!e.firstLine.isEmpty() && !e.firstLine.equalsIgnoreCase(e.title)) ? e.firstLine : null;
            rows.add(new RecordingsAdapter.TrackRow(e, sub));
        }
        adapter.setItems(rows, null);
    }

    private void renderAccountDetail(SoundCloudCatalog.Account account) {
        bar.setVisibility(View.GONE);
        drillHeader.setVisibility(View.VISIBLE);

        SoundCloudBar.bindExternalTitle(drillTitle, account.displayName(), account.profileUrl());
        String songs = Texts.quantity(requireContext(), R.plurals.recordings_song_count, account.trackCount(), account.trackCount());
        if (!account.albums.isEmpty()) {
            String albumsText = Texts.quantity(requireContext(), R.plurals.recordings_album_count, account.albums.size(), account.albums.size());
            drillSub.setText(getString(R.string.recordings_meta_pair, albumsText, songs));
        } else {
            drillSub.setText(songs);
        }

        if (account.trackCount() > SoundCloudPlayer.ACCOUNT_BATCH_SIZE) {
            drillShuffle.setText(getString(R.string.recordings_shuffle_batch,
                    SoundCloudPlayer.ACCOUNT_BATCH_SIZE, account.trackCount()));
        } else {
            drillShuffle.setText(getString(R.string.recordings_shuffle_all, account.trackCount()));
        }
        drillShuffle.setOnClickListener(v -> playAccountAndOpen(account, null, null));
        drillInOrder.setVisibility(View.GONE);

        List<Object> rows = new ArrayList<>();
        if (!account.albums.isEmpty()) {
            rows.add(new RecordingsAdapter.Section(getString(R.string.recordings_section_albums), account.albums.size()));
            rows.addAll(account.albums);
        }
        if (!account.singles.isEmpty()) {
            String heading = account.albums.isEmpty()
                    ? getString(R.string.recordings_section_recordings)
                    : getString(R.string.recordings_section_singles);
            rows.add(new RecordingsAdapter.Section(heading, account.singles.size()));
            for (SoundCloudCatalog.Entry e : account.singles) {
                String sub = (!e.firstLine.isEmpty() && !e.firstLine.equalsIgnoreCase(e.title)) ? e.firstLine : null;
                rows.add(new RecordingsAdapter.TrackRow(e, sub));
            }
        }
        adapter.setItems(rows, null);
    }

    private void renderSearch(String query) {
        drillHeader.setVisibility(View.GONE);
        SoundCloudCatalog.SearchResults res = catalog.search(query);
        if (res.isEmpty()) {
            bar.setVisibility(View.VISIBLE);
            choices.removeAllViews();
            status.setText(R.string.recordings_no_results);
            status.setVisibility(View.VISIBLE);
            adapter.setItems(new ArrayList<>(), query);
            return;
        }
        bar.setVisibility(View.GONE);
        status.setVisibility(View.GONE);

        List<Object> rows = new ArrayList<>();
        if (!res.albums.isEmpty()) {
            rows.add(new RecordingsAdapter.Section(getString(R.string.recordings_section_albums), res.albums.size()));
            rows.addAll(res.albums);
        }
        if (!res.accounts.isEmpty()) {
            rows.add(new RecordingsAdapter.Section(getString(R.string.recordings_section_accounts), res.accounts.size()));
            rows.addAll(res.accounts);
        }
        if (!res.tracks.isEmpty()) {
            rows.add(new RecordingsAdapter.Section(getString(R.string.recordings_section_recordings), res.totalTracks));
            for (SoundCloudCatalog.Entry e : res.tracks) {
                String sub = !e.album.isEmpty()
                        ? (e.displayArtist.isEmpty() ? e.album : getString(R.string.recordings_meta_pair, e.displayArtist, e.album))
                        : e.displayArtist;
                rows.add(new RecordingsAdapter.TrackRow(e, sub));
            }
        }
        adapter.setItems(rows, query);
    }

    // ---- RecordingsAdapter.Listener ----

    @Override
    public void onOpenAlbum(SoundCloudCatalog.Album album) {
        openTarget(new DrillTarget(TYPE_ALBUM, album.key));
    }

    @Override
    public void onPlayAlbum(SoundCloudCatalog.Album album) {
        playAlbumAndOpen(album, null, null, true);
    }

    @Override
    public void onOpenAccount(SoundCloudCatalog.Account account) {
        openTarget(new DrillTarget(TYPE_ACCOUNT, account.handle));
    }

    @Override
    public void onPlayAccount(SoundCloudCatalog.Account account) {
        playAccountAndOpen(account, null, null);
    }

    @Override
    public void onPlayTrack(SoundCloudCatalog.Entry entry) {
        if (catalog == null) return;
        // On the page of an album or account, the queue is that album or account. Search results come from everywhere, also
        // when typed on such a page, so there the track's own album decides.
        if (!isSearching() && !drillStack.isEmpty()) {
            DrillTarget top = drillStack.get(drillStack.size() - 1);
            if (TYPE_ALBUM.equals(top.type)) {
                SoundCloudCatalog.Album album = catalog.getAlbum(top.id);
                if (album != null) {
                    playAlbumAndOpen(album, entry.url, entry.firstHymn(), true);
                    return;
                }
            } else if (TYPE_ACCOUNT.equals(top.type)) {
                SoundCloudCatalog.Account account = catalog.getAccount(top.id);
                if (account != null) {
                    playAccountAndOpen(account, entry.url, entry.firstHymn());
                    return;
                }
            }
        }
        if (!entry.albumKey.isEmpty()) {
            SoundCloudCatalog.Album album = catalog.getAlbum(entry.albumKey);
            if (album != null) {
                playAlbumAndOpen(album, entry.url, entry.firstHymn(), true);
                return;
            }
        }
        if (!entry.account.isEmpty()) {
            SoundCloudCatalog.Account account = catalog.getAccount(entry.account);
            if (account != null) {
                playAccountAndOpen(account, entry.url, entry.firstHymn());
                return;
            }
        }
        List<SoundCloudPlayer.Track> solo = new ArrayList<>();
        solo.add(entry.toTrack());
        if (SoundCloudPlayer.get(requireContext()).play(solo, entry.album, entry.displayArtist)) {
            exitToHymn(entry.firstHymn());
        }
    }

    private void openTarget(DrillTarget target) {
        if (isSearching()) drillStack.clear();
        leaveSearch();
        drillStack.add(target);
        render();
        if (mRecyclerView != null) mRecyclerView.scrollToPosition(0);
    }

    private void playAlbumAndOpen(SoundCloudCatalog.Album album, @Nullable String startUrl,
                                  @Nullable String startHymnId, boolean shuffle) {
        if (getContext() == null) return;
        String hymnId = SoundCloudBar.playAlbum(getContext(), album.toTracks(),
                album.name, album.displayArtist, album.playlistUrl, startUrl, startHymnId, shuffle);
        if (hymnId != null && !hymnId.isEmpty()) exitToHymn(hymnId);
    }

    private void playAccountAndOpen(SoundCloudCatalog.Account account, @Nullable String startUrl,
                                    @Nullable String startHymnId) {
        if (getContext() == null) return;
        String hymnId = SoundCloudBar.playAccount(getContext(), account.toTracks(),
                account.displayName(), account.profileUrl(), startUrl, startHymnId);
        if (hymnId != null && !hymnId.isEmpty()) exitToHymn(hymnId);
    }

    private void exitToHymn(String hymnId) {
        if (getActivity() instanceof SearchActivity && hymnId != null && !hymnId.isEmpty()) {
            ((SearchActivity) getActivity()).createIntentAndExit(hymnId);
        }
    }

    @Override
    public void onDestroy() {
        loader.shutdownNow();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public int getSearchTabIndex() {
        return 3;
    }

    @Override
    public int getTabName() {
        return R.string.tab_recordings;
    }

    @Override
    public boolean canBeSearched() {
        return true;
    }

    @Override
    public int getIcon() {
        return R.drawable.ic_headphones_tab;
    }
}
