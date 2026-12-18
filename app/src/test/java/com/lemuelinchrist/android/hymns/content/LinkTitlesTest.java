package com.lemuelinchrist.android.hymns.content;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.assertEquals;

public class LinkTitlesTest {
    @Test
    public void sameTitlesGetNumbersInOrder() {
        assertEquals(Arrays.asList("Saints' Singing 1", "NYCYPCD", "Saints' Singing 2"),
                LinkTitles.numbered(Arrays.asList("Saints' Singing", "NYCYPCD", "Saints' Singing")));
    }

    @Test
    public void aloneStaysAsItIs() {
        assertEquals(Arrays.asList("A", "B"), LinkTitles.numbered(Arrays.asList("A", "B")));
        assertEquals(Collections.emptyList(), LinkTitles.numbered(Collections.emptyList()));
    }
}
