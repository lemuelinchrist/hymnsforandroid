package com.lemuelinchrist.android.hymns.dao;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import com.lemuelinchrist.android.hymns.search.searchadapters.CategoryBrowseAdapter;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.io.File;
import java.util.List;

import static org.junit.Assert.*;

// the Hymn Numbers tab's By category list (HYMNAL_SPEC.md §9.1.1), on the real database
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class CategoryListTest {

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

    private List<CategoryBrowseAdapter.Category> categoriesOf(String group) {
        try (Cursor c = db.rawQuery(HymnsDao.CATEGORY_LIST, new String[]{group})) {
            return CategoryBrowseAdapter.group(c, "Other");
        }
    }

    private int hymnsIn(String group) {
        try (Cursor c = db.rawQuery("select count(*) from hymns where hymn_group = ?", new String[]{group})) {
            c.moveToFirst();
            return c.getInt(0);
        }
    }

    private CategoryBrowseAdapter.Category named(List<CategoryBrowseAdapter.Category> cats, String name) {
        for (CategoryBrowseAdapter.Category c : cats) if (c.name.equals(name)) return c;
        return null;
    }

    @Test
    public void everyHymnOfTheBookOnce() {
        for (String group : new String[]{"E", "C", "FRY", "BF"}) {
            int n = 0;
            for (CategoryBrowseAdapter.Category c : categoriesOf(group)) n += c.count;
            assertEquals(group, hymnsIn(group), n);
        }
    }

    @Test
    public void inTheOrderTheHymnsFirstUseThem() {
        // E1 is in the first category, as hymn 1 comes first
        try (Cursor c = db.rawQuery("select main_category from hymns where _id = 'E1'", null)) {
            c.moveToFirst();
            assertEquals(c.getString(0), categoriesOf("E").get(0).name);
        }
    }

    @Test
    public void aTranslationTakesItsParentsCategory() {
        // FRY (French youth) has no category of its own: 166 of its hymns show their parents'; the other 10 are under Other
        try (Cursor c = db.rawQuery("select count(*) from hymns where hymn_group = 'FRY' and nullif(main_category, '') is not null", null)) {
            c.moveToFirst();
            assertEquals(0, c.getInt(0));
        }
        List<CategoryBrowseAdapter.Category> fry = categoriesOf("FRY");
        assertTrue(CategoryBrowseAdapter.worthBrowsing(fry));
        CategoryBrowseAdapter.Category other = named(fry, "Other");
        assertNotNull(other);
        try (Cursor c = db.rawQuery("select count(*) from hymns where hymn_group = 'FRY' and parent_hymn is null", null)) {
            c.moveToFirst();
            assertEquals(c.getInt(0), other.count);
        }
    }

    @Test
    public void c379IsUnderExperienceOfChrist() {
        List<CategoryBrowseAdapter.Category> c = categoriesOf("C");
        assertNull(named(c, "經基督督"));
        assertNotNull(named(c, "經歷基督"));
    }

    @Test
    public void booksWhoseCategoriesAreTitlesHaveNoList() {
        // these books keep each hymn's title in main_category: a category per hymn
        for (String group : new String[]{"POR", "K", "RUS", "SY", "TA"}) {
            assertFalse(group, CategoryBrowseAdapter.worthBrowsing(categoriesOf(group)));
        }
        for (String group : new String[]{"E", "C", "NS", "BF", "Z", "T"}) {
            assertTrue(group, CategoryBrowseAdapter.worthBrowsing(categoriesOf(group)));
        }
    }
}
