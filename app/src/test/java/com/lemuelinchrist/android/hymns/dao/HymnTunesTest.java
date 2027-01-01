package com.lemuelinchrist.android.hymns.dao;

import android.content.Context;
import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.entities.HymnTune;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class HymnTunesTest {
    private HymnsDao dao;

    @Before
    public void setUp() {
        Context context = ApplicationProvider.getApplicationContext();
        dao = new HymnsDao(context);
        dao.open();
    }

    @After
    public void tearDown() {
        if (dao != null) dao.close();
    }

    @Test
    public void e1340HasMainAndPrintedAlternate() {
        Hymn e1340 = dao.get("E1340");
        assertNotNull(e1340);
        List<HymnTune> tunes = e1340.getAllTunes();
        assertTrue("E1340 should have at least 2 tunes", tunes.size() >= 2);
        assertEquals("E1340", tunes.get(0).sheet);
        assertTrue(tunes.get(0).isMain());
        assertEquals("E1340_a1", tunes.get(1).sheet);
        assertTrue(tunes.get(1).isAlternate());
        assertEquals(1, tunes.get(1).ord);
        assertEquals("Printed hymnal", tunes.get(1).name);
        assertTrue(e1340.hasMultipleTunes());
    }

    @Test
    public void translationInheritsParentExtraTunes() {
        Hymn cs25 = dao.get("CS25");
        assertNotNull(cs25);
        List<HymnTune> tunes = cs25.getAllTunes();
        assertTrue("CS25 should inherit E1340_a1 from parent E1340", tunes.size() >= 2);
        assertEquals("E1340", tunes.get(0).sheet);
        assertEquals("E1340_a1", tunes.get(1).sheet);
    }

    @Test
    public void e1057ListsNewTunesFromHymnTunesTable() {
        Hymn e1057 = dao.get("E1057");
        assertNotNull(e1057);
        List<HymnTune> tunes = e1057.getAllTunes();
        assertEquals(3, tunes.size());
        assertEquals("E1057", tunes.get(0).sheet);
        assertEquals("BF345", tunes.get(1).sheet);
        assertTrue(tunes.get(1).isNewTune());
        assertEquals(1, tunes.get(1).ord);
        assertEquals("BF545", tunes.get(2).sheet);
        assertTrue(tunes.get(2).isNewTune());
        assertEquals(2, tunes.get(2).ord);
    }

    @Test
    public void newTuneListsTheOtherTunesOfItsWords() {
        Hymn bf345 = dao.get("BF345");
        assertNotNull(bf345);
        assertTrue(bf345.hasOwnTune());
        assertTrue("not inherited as its own extra tunes", bf345.getExtraTunes().isEmpty());
        List<HymnTune> tunes = bf345.getAllTunes();
        assertEquals(3, tunes.size());
        assertEquals("BF345", tunes.get(0).sheet);
        assertTrue(tunes.get(0).isThisTune());
        assertNull(tunes.get(0).hymnToOpen());
        assertEquals("E1057", tunes.get(1).sheet);
        assertTrue(tunes.get(1).isOriginal());
        assertEquals("E1057", tunes.get(1).hymnToOpen());
        assertEquals("BF545", tunes.get(2).sheet);
        assertEquals("BF545", tunes.get(2).hymnToOpen());
        assertEquals("Play starts with this tune", "BF345", bf345.getPlayableTunes().get(0).sheet);
    }

    @Test
    public void originalHymnKeepsMainTune() {
        HymnTune main = dao.get("E1057").getAllTunes().get(0);
        assertTrue(main.isMain());
        assertFalse(main.isThisTune());
    }

    @Test
    public void chordsOnlyNewTuneNeverPlaysTheOriginalTune() {
        Hymn real = dao.get("BF528");
        Hymn bf528 = new Hymn(ApplicationProvider.<Context>getApplicationContext()) {   // as if it had only chords (no such New Tune is left)
            @Override
            protected String readSheetHead(String id) {
                return "BF528".equals(id) ? "<identifier type=\"kind\">chords</identifier>" : super.readSheetHead(id);
            }
        };
        bf528.setHymnId("BF528");
        bf528.setOwnTune(true);
        bf528.setFamilyTunes(real.getFamilyTunes());
        assertTrue(bf528.hasMultipleTunes());
        assertNull(bf528.getSheetToPlay());
        assertTrue(bf528.getPlayableTunes().isEmpty());
    }

    @Test
    public void translationOfANewTuneHasOnlyThatTune() {
        Hymn sk643 = dao.get("SK643");   // its parent is BF34, a New Tune of an English hymn
        assertTrue(dao.get("BF34").hasMultipleTunes());
        assertEquals(1, sk643.getAllTunes().size());
        assertEquals("BF34", sk643.getAllTunes().get(0).sheet);
    }

    @Test
    public void singleTuneHymnHasOneTune() {
        Hymn e8 = dao.get("E8");
        assertNotNull(e8);
        assertFalse(e8.hasMultipleTunes());
        assertEquals(1, e8.getAllTunes().size());
    }

    // translated books have tunes but no key: the list must not depend on the key (S, POR, RUS, ...)
    @Test
    public void sameTuneIsFoundWithOnlyATranslatedBookEnabled() {
        for (HymnGroup only : new HymnGroup[]{HymnGroup.S, HymnGroup.POR, HymnGroup.RUS}) {
            Set<String> disabled = new HashSet<>();
            for (HymnGroup g : HymnGroup.values()) if (g != only) disabled.add(g.name());
            int found = 0;
            for (int no = 1; no <= 100; no++) {
                Hymn hymn = dao.get(only.name() + no);
                if (hymn == null) continue;
                List<Hymn> same = dao.getSameTuneHymns(hymn, disabled);
                if (!same.isEmpty()) found++;
                assertFalse(hymn.getHymnId() + " lists itself", same.contains(hymn));
                for (Hymn other : same) assertEquals(hymn.getHymnId(), only, other.getHymnGroup());
            }
            assertTrue(only + ": only " + found + " of the first 100 hymns have others", found > 20);
        }
    }
}
