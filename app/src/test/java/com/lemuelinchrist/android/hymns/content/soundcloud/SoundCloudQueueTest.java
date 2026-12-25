package com.lemuelinchrist.android.hymns.content.soundcloud;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

/** The SoundCloud bar's queue: the tapped recording first, then the rest of its album or some of its artist's, each once. */
public class SoundCloudQueueTest {
    private static final int ALL = Integer.MAX_VALUE;

    private static SoundCloudPlayer.Track track(String url, String... hymns) {
        return new SoundCloudPlayer.Track(url, Arrays.asList(hymns), "title " + url, "Artist");
    }

    private static List<SoundCloudPlayer.Track> album() {
        return Arrays.asList(track("a", "E12"), track("b", "E68", "C50"), track("c", "E295"), track("d", "E887"));
    }

    @Test
    public void tappedRecordingComesFirstThenTheRestOfTheAlbum() {
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("c", "E295", "Artist", album(), ALL, new Random(1));
        assertEquals(4, q.size());
        assertEquals("c", q.get(0).url);
        assertEquals("title c", q.get(0).title);
        Set<String> rest = new HashSet<>();
        for (SoundCloudPlayer.Track t : q.subList(1, q.size())) rest.add(t.url);
        assertEquals(new HashSet<>(Arrays.asList("a", "b", "d")), rest);
    }

    @Test
    public void theHymnTappedOnIsNamedFirst() {
        // the same recording linked to an English and a Chinese hymn, tapped on the Chinese one
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("b", "C50", "Artist", album(), ALL, new Random(1));
        assertEquals(Arrays.asList("C50", "E68"), q.get(0).hymns);
    }

    @Test
    public void aRecordingWithNoOthersPlaysAlone() {
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("x", "E1", "Someone", Collections.emptyList(), ALL, new Random(1));
        assertEquals(1, q.size());
        assertEquals("x", q.get(0).url);
        assertEquals("Someone", q.get(0).artist);
        assertEquals(Collections.singletonList("E1"), q.get(0).hymns);
    }

    @Test
    public void theRestIsShuffled() {
        List<SoundCloudPlayer.Track> big = new ArrayList<>();
        for (int i = 0; i < 30; i++) big.add(track("u" + i, "E" + i));
        Set<String> orders = new HashSet<>();
        for (int seed = 0; seed < 5; seed++) {
            StringBuilder order = new StringBuilder();
            for (SoundCloudPlayer.Track t : SoundCloudPlayer.queueFor("u0", "E0", "", big, ALL, new Random(seed))) order.append(t.url).append(',');
            orders.add(order.toString());
        }
        assertTrue("five shuffles should not all be the same", orders.size() > 1);
    }

    @Test
    public void anArtistsQueueIsNoLongerThanTheMost() {
        List<SoundCloudPlayer.Track> big = new ArrayList<>();
        for (int i = 0; i < 66; i++) big.add(track("u" + i, "S" + i));
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("u40", "S40", "", big, 30, new Random(1));
        assertEquals(30, q.size());
        assertEquals("u40", q.get(0).url);
        Set<String> urls = new HashSet<>();
        for (SoundCloudPlayer.Track t : q) urls.add(t.url);
        assertEquals("each once", 30, urls.size());
    }

    @Test
    public void theAccountIsReadFromTheAddress() {
        assertEquals("https://soundcloud.com/valen_torres/", SoundCloudPlayer.accountOf("https://soundcloud.com/valen_torres/ap-3-20-22?in=x/sets/y"));
        assertEquals("", SoundCloudPlayer.accountOf("https://on.soundcloud.com/abc"));
        assertEquals("", SoundCloudPlayer.accountOf("https://soundcloud.com/someone"));
        assertEquals("", SoundCloudPlayer.accountOf(null));
    }

    @Test
    public void onlySoundCloudsOwnAddressesAreTaken() {
        assertTrue(SoundCloudPlayer.isOn("https://soundcloud.com/someone", "soundcloud.com"));
        assertTrue(SoundCloudPlayer.isOn("https://i1.sndcdn.com/a.jpg", "sndcdn.com"));
        for (String bad : new String[]{"http://soundcloud.com/a", "https://soundcloud.com.evil.org/", "https://evilsoundcloud.com/",
                "https://soundcloud.com@evil.org/", "intent://soundcloud.com/#Intent;end", "", null}) {
            assertFalse(String.valueOf(bad), SoundCloudPlayer.isOn(bad, "soundcloud.com"));
        }
    }

    @Test
    public void shuffledQueueCanStartFromAnyTrackOrShuffleAll() {
        List<SoundCloudPlayer.Track> all = new ArrayList<>();
        for (int i = 0; i < 20; i++) all.add(track("u" + i, "E" + i));

        List<SoundCloudPlayer.Track> fromTrack = SoundCloudPlayer.shuffledQueue(all, "u7", "E7", new Random(3));
        assertEquals(20, fromTrack.size());
        assertEquals("u7", fromTrack.get(0).url);

        Set<String> orders = new HashSet<>();
        for (int seed = 0; seed < 5; seed++) {
            List<SoundCloudPlayer.Track> shuf = SoundCloudPlayer.shuffledQueue(all, null, null, new Random(seed));
            assertEquals(20, shuf.size());
            StringBuilder sb = new StringBuilder();
            for (SoundCloudPlayer.Track t : shuf) sb.append(t.url).append(',');
            orders.add(sb.toString());
        }
        assertTrue("shuffles should vary", orders.size() > 1);
    }
}
