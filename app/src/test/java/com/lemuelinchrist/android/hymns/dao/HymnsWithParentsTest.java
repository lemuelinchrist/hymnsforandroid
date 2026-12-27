package com.lemuelinchrist.android.hymns.dao;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.io.File;

import static org.junit.Assert.*;

// the Search tab's Authors, Tunes and Subjects lists show what each hymn's page shows, parents' values included
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class HymnsWithParentsTest {

    private SQLiteDatabase db;

    @Before
    public void open() {
        File hymns = new File("src/main/assets/hymns.sqlite");
        assertTrue("run the build first: " + hymns.getAbsolutePath(), hymns.exists());
        db = SQLiteDatabase.openDatabase(hymns.getPath(), null, SQLiteDatabase.OPEN_READONLY);
    }

    @After
    public void close() {
        db.close();
    }

    private String[] row(String id, String... columns) {
        Cursor c = db.rawQuery("select " + String.join(", ", columns) + " from " + HymnsDao.HYMNS_WITH_PARENTS
                + " where _id = ?", new String[]{id});
        try {
            assertTrue(id, c.moveToFirst());
            String[] values = new String[columns.length];
            for (int i = 0; i < values.length; i++) values[i] = c.getString(i);
            return values;
        } finally {
            c.close();
        }
    }

    private int count(String where) {
        Cursor c = db.rawQuery("select count(*) from " + HymnsDao.HYMNS_WITH_PARENTS + " where " + where, null);
        try {
            c.moveToFirst();
            return c.getInt(0);
        } finally {
            c.close();
        }
    }

    @Test
    public void aTranslationShowsItsParentsAuthorAndTune() {
        // FR1 has no author or tune of its own: its page shows those of E7
        String[] fr1 = row("FR1", "author", "tune", "first_stanza_line");
        String[] e7 = row("E7", "author", "tune");
        assertEquals(e7[0], fr1[0]);
        assertEquals(e7[1], fr1[1]);
        assertNotNull(fr1[2]);
    }

    @Test
    public void ownValuesComeFirst() {
        Cursor c = db.rawQuery("select h.author, w.author from hymns h join " + HymnsDao.HYMNS_WITH_PARENTS
                + " w on w._id = h._id where nullif(h.author, '') is not null", null);
        try {
            while (c.moveToNext()) assertEquals(c.getString(0), c.getString(1));
        } finally {
            c.close();
        }
    }

    @Test
    public void everyHymnOnceAndTranslatedBooksHaveAuthors() {
        assertEquals(count("1"), count("_id in (select _id from hymns)"));
        assertTrue(count("hymn_group = 'FR' and author is not null") > 200);
        assertTrue(count("hymn_group = 'RUS' and main_category is not null") > 500);
    }

    @Test
    public void theSubCategoryComesWithItsSubject() {
        Cursor c = db.rawQuery("select w._id from " + HymnsDao.HYMNS_WITH_PARENTS + " w join hymns h on h._id = w._id"
                + " join hymns p on p._id = h.parent_hymn where nullif(h.main_category, '') is null"
                + " and nullif(p.main_category, '') is not null"
                + " and ifnull(w.sub_category, '') != ifnull(p.sub_category, '')", null);
        try {
            assertEquals(0, c.getCount());
        } finally {
            c.close();
        }
    }

    @Test
    public void newTuneDoesNotInheritParentsTuneOrKeyOrComposer() {
        String[] bf484 = row("BF484", "author", "main_category", "tune", "key", "composer");
        String[] e383 = row("E383", "author", "main_category", "tune");
        assertEquals(e383[0], bf484[0]);
        assertEquals(e383[1], bf484[1]);
        assertNotEquals(e383[2], bf484[2]);
        // every New Tune of a hymn with another tune shows its own music or none (a key of its own may be the parent's too)
        String own = " from hymns h join hymns p on p._id = h.parent_hymn join " + HymnsDao.HYMNS_WITH_PARENTS + " v on v._id = h._id"
                + " where h.new_tune = 1 and ifnull(p.new_tune, 0) != 1";
        assertTrue("New Tunes to look at", number("select count(*)" + own) > 50);
        // since every New Tune has its sheet, one without any music is made here, in a temporary copy that stands in for the table
        db.execSQL("create temp table hymns as select * from main.hymns");
        db.execSQL("create index temp.hymns_id on hymns (_id)");
        db.execSQL("update temp.hymns set tune = null, key = null, composer = null where _id = 'BF528'");
        for (String column : new String[]{"tune", "key", "composer"}) {
            assertEquals(column + " taken from the parent", 0, number("select count(*)" + own
                    + " and ifnull(v." + column + ", '') != ifnull(h." + column + ", '')"));
            assertTrue("a parent has a " + column + " the New Tune lacks", number("select count(*)" + own
                    + " and ifnull(h." + column + ", '') = '' and ifnull(p." + column + ", '') != ''") > 0);
        }
    }

    private int number(String sql) {
        Cursor c = db.rawQuery(sql, null);
        try {
            c.moveToFirst();
            return c.getInt(0);
        } finally {
            c.close();
        }
    }
}
