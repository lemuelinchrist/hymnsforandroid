package com.lemuelinchrist.android.hymns.dao;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudPlayer;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** The recordings the SoundCloud bar's queue is made of, from the link table: an album's, or an artist's. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SoundCloudTracksTest {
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
    public void anArtistNamedInTheLinkGivesTheirRecordings() {
        List<SoundCloudPlayer.Track> tracks = dao.getArtistTracks("https://soundcloud.com/singtothelordnet/any", "SingtotheLord");
        assertTrue("SingtotheLord: " + tracks.size(), tracks.size() > 30);
        for (SoundCloudPlayer.Track t : tracks) assertEquals("SingtotheLord", t.artist);
    }

    @Test
    public void withNoArtistTheAccountDecides() {
        List<SoundCloudPlayer.Track> tracks = dao.getArtistTracks("https://soundcloud.com/liederstroeme/any", null);
        assertTrue("liederstroeme: " + tracks.size(), tracks.size() > 10);
        Set<String> urls = new HashSet<>();
        for (SoundCloudPlayer.Track t : tracks) {
            assertTrue(t.url, t.url.startsWith("https://soundcloud.com/liederstroeme/"));
            assertTrue("each once: " + t.url, urls.add(t.url));
            assertFalse("named after its hymn: " + t.url, t.title.isEmpty());
        }
    }

    @Test
    public void aShortLinkWithNoArtistHasNoOthers() {
        assertTrue(dao.getArtistTracks("https://on.soundcloud.com/abc", "").isEmpty());
        assertTrue(dao.getAlbumTracks("", "Living Stream Ministry").isEmpty());
    }
}
