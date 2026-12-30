package com.lemuelinchrist.android.hymns.content.soundcloud;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Tests SoundCloudCatalog (sung SoundCloud only: Albums & Accounts, search, disabled books) and batched queues. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SoundCloudCatalogTest {

    private HymnsDao dao;

    @Before
    public void open() {
        dao = new HymnsDao(ApplicationProvider.getApplicationContext());
        dao.open();
    }

    @After
    public void close() {
        dao.close();
    }

    @Test
    public void catalogContainsOnlySungSoundCloudRecordingsAndGroupsAlbumsAndAccounts() {
        SoundCloudCatalog catalog = dao.getSoundCloudCatalog(Collections.emptySet());
        assertTrue("expected many sung SoundCloud tracks", catalog.getEntries().size() > 1500);
        for (SoundCloudCatalog.Entry e : catalog.getEntries()) {
            assertFalse("must never include YouTube: " + e.url,
                    e.url.contains("youtube.com") || e.url.contains("youtu.be"));
            assertTrue("must be SoundCloud: " + e.url,
                    e.url.contains("soundcloud.com"));
        }

        List<SoundCloudCatalog.Album> albums = catalog.getAlbums(SoundCloudCatalog.SortOrder.MOST_SONGS);
        assertTrue("expected >100 albums", albums.size() > 100);
        assertEquals("100 Selected Hymns", albums.get(0).name);
        assertEquals(100, albums.get(0).trackCount());

        List<SoundCloudCatalog.Account> accounts = catalog.getAccounts(SoundCloudCatalog.SortOrder.MOST_SONGS);
        assertTrue("expected >50 accounts", accounts.size() > 50);
        assertEquals("hymnstream", accounts.get(0).handle);
        assertTrue("hymnstream has >400 tracks", accounts.get(0).trackCount() > 400);
        assertTrue("hymnstream has >30 albums", accounts.get(0).albums.size() > 30);
    }

    @Test
    public void disabledLanguagesOmitOnlyDisabledBookAccounts() {
        SoundCloudCatalog all = dao.getSoundCloudCatalog(Collections.emptySet());
        assertNotNull("liederstroeme present when GY enabled", all.getAccount("liederstroeme"));

        Set<String> disabled = new HashSet<>(Arrays.asList("GY", "SY"));
        SoundCloudCatalog filtered = dao.getSoundCloudCatalog(disabled);
        assertNull("liederstroeme omitted when GY disabled", filtered.getAccount("liederstroeme"));
        assertNotNull("English/NS accounts still present", filtered.getAccount("nycypcd"));
    }

    @Test
    public void liveSearchFindsAlbumsAccountsAndTracks() {
        SoundCloudCatalog catalog = dao.getSoundCloudCatalog(Collections.emptySet());

        SoundCloudCatalog.SearchResults sn = catalog.search("something new");
        assertFalse(sn.albums.isEmpty());
        assertTrue(sn.albums.get(0).name.toLowerCase().contains("something new"));

        SoundCloudCatalog.SearchResults acc = catalog.search("hymnstream");
        assertFalse(acc.accounts.isEmpty());
        assertEquals("hymnstream", acc.accounts.get(0).handle);

        SoundCloudCatalog.SearchResults hymn = catalog.search("NS260");
        assertFalse(hymn.tracks.isEmpty());
        assertTrue(hymn.tracks.get(0).hymns.contains("NS260"));
    }

    @Test
    public void duplicateAlbumNamesStaySeparateByOwner() {
        List<SoundCloudCatalog.Row> rows = Arrays.asList(
                new SoundCloudCatalog.Row("E1", "https://soundcloud.com/acct1/a", "Scripture Songs", "Artist A", "", "Song A", "Line A", "E"),
                new SoundCloudCatalog.Row("E2", "https://soundcloud.com/acct2/b", "Scripture Songs", "", "", "Song B", "Line B", "E")
        );
        SoundCloudCatalog catalog = SoundCloudCatalog.build(rows, Collections.emptySet());
        assertEquals(2, catalog.getAlbums(SoundCloudCatalog.SortOrder.ALPHABETICAL).size());
        assertEquals(2, catalog.getAccounts(SoundCloudCatalog.SortOrder.ALPHABETICAL).size());
    }

    @Test
    public void aLabelThatNamesATuneDoesNotSplitTheAlbum() {
        List<SoundCloudCatalog.Row> rows = Arrays.asList(
                new SoundCloudCatalog.Row("E1", "https://soundcloud.com/acct1/a", "Light", "", "Group (Sweet Hour)", "Song A", "Line A", "E"),
                new SoundCloudCatalog.Row("E2", "https://soundcloud.com/acct1/b", "Light", "", "Group", "Song B", "Line B", "E"),
                new SoundCloudCatalog.Row("E3", "https://soundcloud.com/acct1/c", "Light", "", "Group", "Song C", "Line C", "E"),
                new SoundCloudCatalog.Row("E4", "https://soundcloud.com/acct2/d", "Light", "", "Group", "Song D", "Line D", "E"));
        List<SoundCloudCatalog.Album> albums = SoundCloudCatalog.build(rows, Collections.emptySet()).getAlbums(SoundCloudCatalog.SortOrder.MOST_SONGS);
        assertEquals("one album for each account", 2, albums.size());
        assertEquals(3, albums.get(0).trackCount());
        assertEquals("Group", albums.get(0).displayArtist);
    }

    @Test
    public void onlyTheListedAccountsHaveAPicture() throws Exception {
        Set<String> allowed = new HashSet<>();
        for (String line : Files.readAllLines(new File("../tools/youtube-monitor/account_pictures.txt").toPath())) {
            if (!line.trim().isEmpty() && !line.startsWith("#")) allowed.add(line.trim());
        }
        Set<String> pictures = new HashSet<>();
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase("src/main/assets/hymns.sqlite", null, SQLiteDatabase.OPEN_READONLY);
             Cursor c = db.rawQuery("select key from soundcloud_art where kind = 'account'", null)) {
            while (c.moveToNext()) pictures.add(c.getString(0));
        }
        assertEquals(allowed, pictures);
    }

    @Test
    public void anAccountKeepsItsColor() {   // the web app's db.js accountColor gives the same ones
        List<SoundCloudCatalog.Row> rows = Arrays.asList(
                new SoundCloudCatalog.Row("E1", "https://soundcloud.com/acct1/a", "", "", "", "Song A", "Line A", "E"),
                new SoundCloudCatalog.Row("E2", "https://soundcloud.com/some-longer-handle-501143941/b", "", "", "", "Song B", "Line B", "E"));
        List<SoundCloudCatalog.Account> accounts = SoundCloudCatalog.build(rows, Collections.emptySet()).getAccounts(SoundCloudCatalog.SortOrder.ALPHABETICAL);
        assertEquals(0xFFBF5300, accounts.get(0).color());
        assertEquals(0xFF7B1FA2, accounts.get(1).color());
    }

    @Test
    public void placeholderLabelsFallBackToAccountHandle() {
        List<SoundCloudCatalog.Row> rows = Collections.singletonList(
                new SoundCloudCatalog.Row("E5", "https://soundcloud.com/someone/track", "", "", "SoundCloud 1", "Track", "Line", "E")
        );
        SoundCloudCatalog catalog = SoundCloudCatalog.build(rows, Collections.emptySet());
        assertEquals("@someone", catalog.getEntries().get(0).displayArtist);
        assertEquals("someone", catalog.getEntries().get(0).account);
    }

    @Test
    public void extractHandleParsesStandardAndShortUrls() {
        assertEquals("nycypcd", SoundCloudCatalog.extractHandle("https://soundcloud.com/nycypcd/song-1"));
        assertEquals("", SoundCloudCatalog.extractHandle("https://on.soundcloud.com/abc"));
        assertEquals("", SoundCloudCatalog.extractHandle("https://soundcloud.com/only-handle"));
    }

    @Test
    public void albumPlaylistUrlAndAccountProfileUrlAreAttached() {
        List<SoundCloudCatalog.Row> rows = Arrays.asList(
                new SoundCloudCatalog.Row("BF536", "https://soundcloud.com/hymnstream/psalm-90", "Psalms", "The Brothers & The Sisters", "", "Psalm 90", "Line", "BF"),
                new SoundCloudCatalog.Row("E1", "https://soundcloud.com/hymnstream/unlisted", "No Playlist Album", "Someone", "", "Song", "Line", "E")
        );
        java.util.Map<String, String> playlists = Collections.singletonMap(
                "hymnstream\0Psalms", "https://soundcloud.com/hymnstream/sets/psalms-the-brothers-the-sisters");
        SoundCloudCatalog catalog = SoundCloudCatalog.build(rows, Collections.emptySet(),
                Collections.emptyMap(), Collections.emptyMap(), playlists);
        SoundCloudCatalog.Album psalms = catalog.getAlbum("Psalms\u0000The Brothers & The Sisters");
        SoundCloudCatalog.Album other = catalog.getAlbum("No Playlist Album\u0000Someone");
        assertEquals("https://soundcloud.com/hymnstream/sets/psalms-the-brothers-the-sisters", psalms.playlistUrl);
        assertEquals("", other.playlistUrl);
        assertEquals("https://soundcloud.com/hymnstream", catalog.getAccount("hymnstream").profileUrl());
    }

    @Test
    public void playlistTableHasValidSoundCloudSetUrls() {
        int count = 0;
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase("src/main/assets/hymns.sqlite", null, SQLiteDatabase.OPEN_READONLY);
             Cursor c = db.rawQuery("select account, album, url from soundcloud_playlist", null)) {
            while (c.moveToNext()) {
                count++;
                String url = c.getString(2);
                assertTrue("expected SoundCloud playlist URL: " + url,
                        url != null && url.startsWith("https://soundcloud.com/") && url.contains("/sets/"));
            }
        }
        assertTrue("expected populated soundcloud_playlist table, got " + count, count >= 150);
    }
}
