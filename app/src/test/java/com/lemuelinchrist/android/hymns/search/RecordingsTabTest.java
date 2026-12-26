package com.lemuelinchrist.android.hymns.search;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.view.View;
import android.widget.TextView;
import androidx.appcompat.widget.SearchView;
import androidx.recyclerview.widget.RecyclerView;
import androidx.test.core.app.ApplicationProvider;
import androidx.viewpager.widget.ViewPager;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudCatalog;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudPlayer;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.search.fragments.RecordingsTabFragment;
import com.lemuelinchrist.android.hymns.search.searchadapters.RecordingsAdapter;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;
import org.robolectric.shadows.ShadowNetworkCapabilities;

import java.util.HashSet;
import java.util.concurrent.TimeUnit;

/** The Recordings tab: searching while an album is open, Back, and words typed while the list still loads. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class RecordingsTabTest {
    private SearchActivity screen;
    private RecordingsTabFragment tab;
    private SoundCloudCatalog catalog;

    @Before
    public void open() {
        Context context = ApplicationProvider.getApplicationContext();
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkCapabilities online = ShadowNetworkCapabilities.newInstance();
        Shadows.shadowOf(online).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        Shadows.shadowOf(cm).setNetworkCapabilities(cm.getActiveNetwork(), online);

        HymnsDao dao = new HymnsDao(context);
        dao.open();
        catalog = dao.getSoundCloudCatalog(new HashSet<>());
        dao.close();

        screen = Robolectric.buildActivity(SearchActivity.class).setup().get();
        ShadowLooper.idleMainLooper();
        ViewPager pager = screen.findViewById(R.id.viewpager);
        pager.setCurrentItem(3, false);
        tab = (RecordingsTabFragment) pager.getAdapter().instantiateItem(pager, 3);
    }

    @After
    public void close() {
        SoundCloudPlayer.get(screen).close();
    }

    private int rows() {
        ShadowLooper.idleMainLooper(500, TimeUnit.MILLISECONDS);
        return ((RecyclerView) tab.getView().findViewById(R.id.indexView)).getAdapter().getItemCount();
    }

    /** Waits for the list, which a background thread reads. */
    private void waitForList() throws InterruptedException {
        for (int i = 0; i < 100 && rows() == 0; i++) Thread.sleep(100);
        assertTrue("the list is there", rows() > 0);
    }

    private void type(String words) {
        ((SearchView) screen.findViewById(R.id.searchHymns)).setQuery(words, false);
    }

    /** A recording of another album than this one, and its title. */
    private SoundCloudCatalog.Entry outside(SoundCloudCatalog.Album album) {
        for (SoundCloudCatalog.Entry e : catalog.getEntries()) if (!e.albumKey.isEmpty() && !e.albumKey.equals(album.key)) return e;
        throw new AssertionError("no other album");
    }

    @Test
    public void coversAreOnlyAskedForOnceTheTabIsSeen() throws InterruptedException {
        SearchActivity other = Robolectric.buildActivity(SearchActivity.class).setup().get();
        ViewPager pager = other.findViewById(R.id.viewpager);
        pager.setCurrentItem(2, false);   // Favorites: the pager makes the Recordings tab beside it
        ShadowLooper.idleMainLooper();
        RecordingsTabFragment beside = (RecordingsTabFragment) pager.getAdapter().instantiateItem(pager, 3);
        RecyclerView list = beside.getView().findViewById(R.id.indexView);
        assertFalse(((RecordingsAdapter) list.getAdapter()).loadsPictures());
        pager.setCurrentItem(3, false);
        ShadowLooper.idleMainLooper();
        assertTrue(((RecordingsAdapter) list.getAdapter()).loadsPictures());
    }

    @Test
    public void aRecordingFoundWhileAnAlbumIsOpenPlays() throws Exception {
        waitForList();
        SoundCloudCatalog.Album open = catalog.getAlbums(SoundCloudCatalog.SortOrder.MOST_SONGS).get(0);
        SoundCloudCatalog.Entry wanted = outside(open);
        tab.onOpenAlbum(open);
        type(wanted.title);
        assertTrue(rows() > 0);
        tab.onPlayTrack(wanted);
        SoundCloudPlayer player = SoundCloudPlayer.get(screen);
        assertNotNull(player.getCurrent());
        assertEquals(wanted.url, player.getCurrent().url);
        assertEquals("then its own album", wanted.album, player.getAlbum());
    }

    @Test
    public void aRecordingOfTheOpenAlbumPlaysTheAlbum() throws Exception {
        waitForList();
        SoundCloudCatalog.Album open = catalog.getAlbums(SoundCloudCatalog.SortOrder.MOST_SONGS).get(0);
        tab.onOpenAlbum(open);
        SoundCloudCatalog.Entry third = open.entries.get(2);
        tab.onPlayTrack(third);
        SoundCloudPlayer player = SoundCloudPlayer.get(screen);
        assertEquals(third.url, player.getCurrent().url);
        assertEquals(open.name, player.getAlbum());
        assertEquals(open.trackCount(), player.getTotalCount());
    }

    @Test
    public void backLeavesTheSearchThenTheAlbumThenTheTab() throws Exception {
        waitForList();
        int all = rows();
        SoundCloudCatalog.Album open = catalog.getAlbums(SoundCloudCatalog.SortOrder.MOST_SONGS).get(0);
        tab.onOpenAlbum(open);
        type("grace");
        View header = tab.getView().findViewById(R.id.recordingDrillTitle);
        rows();
        assertFalse("search results", header.isShown());

        assertTrue(tab.popBack());
        assertEquals("the album again", open.trackCount(), rows());
        assertTrue(header.isShown());
        assertEquals(open.name, ((TextView) header).getText().toString());
        assertEquals("the box is empty", "", ((SearchView) screen.findViewById(R.id.searchHymns)).getQuery().toString());

        assertTrue(tab.popBack());
        assertEquals("all albums again", all, rows());
        assertFalse("nothing left: Back closes the screen", tab.popBack());
    }

    /** The list was read, and words are typed before the screen has taken it. */
    @Test
    public void wordsTypedJustAsTheListArrivesDoNotLoseIt() throws Exception {
        Thread.sleep(5000);   // the main thread is not run meanwhile: the list waits in its queue
        tab.setSearchFilter("grace");
        assertTrue("found", rows() > 0);
    }
}
