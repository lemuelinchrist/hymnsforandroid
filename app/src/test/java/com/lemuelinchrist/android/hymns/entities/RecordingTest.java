package com.lemuelinchrist.android.hymns.entities;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class RecordingTest {
    @Test
    public void albumWithoutPublisherShowsTheArtistBelow() {
        Recording r = new Recording("soundcloud", "", "Be Thou Supreme", false, "u", "The Green Room");
        assertEquals("Be Thou Supreme", r.title());
        assertEquals("The Green Room", r.subtitle());
    }

    @Test
    public void withoutArtistItFallsBackToThePlatform() {
        assertEquals("SoundCloud", new Recording("soundcloud", "", "Album", false, "u").subtitle());
    }

    @Test
    public void anArtistThatRepeatsTheAlbumFallsBackToThePlatform() {
        assertEquals("SoundCloud", new Recording("soundcloud", "", "Album", false, "u", "Album").subtitle());
    }

    @Test
    public void aPublisherKeepsTheAlbumOnTheSecondLine() {
        assertEquals("Album", new Recording("youtube", "NYCYPCD", "Album", false, "u", "Someone").subtitle());
        assertNull(new Recording("youtube", "", "", false, "u", "Someone").subtitle());
    }
}
