package com.lemuelinchrist.android.hymns.content.soundcloud;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

/** The SoundCloud bar's queue: the tapped recording first, then the rest of its album, each once. */
public class SoundCloudQueueTest {
    private static SoundCloudPlayer.Track track(String url, String... hymns) {
        return new SoundCloudPlayer.Track(url, Arrays.asList(hymns), "title " + url, "Artist");
    }

    private static List<SoundCloudPlayer.Track> album() {
        return Arrays.asList(track("a", "E12"), track("b", "E68", "C50"), track("c", "E295"), track("d", "E887"));
    }

    @Test
    public void tappedRecordingComesFirstThenTheRestOfTheAlbum() {
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("c", "E295", "Artist", album(), new Random(1));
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
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("b", "C50", "Artist", album(), new Random(1));
        assertEquals(Arrays.asList("C50", "E68"), q.get(0).hymns);
    }

    @Test
    public void aRecordingWithNoAlbumPlaysAlone() {
        List<SoundCloudPlayer.Track> q = SoundCloudPlayer.queueFor("x", "E1", "Someone", Collections.emptyList(), new Random(1));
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
            for (SoundCloudPlayer.Track t : SoundCloudPlayer.queueFor("u0", "E0", "", big, new Random(seed))) order.append(t.url).append(',');
            orders.add(order.toString());
        }
        assertTrue("five shuffles should not all be the same", orders.size() > 1);
    }
}
