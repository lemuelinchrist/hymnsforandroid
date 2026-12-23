package com.lemuelinchrist.android.hymns.dao;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.NoSpaceActivity;
import com.lemuelinchrist.android.hymns.logbook.RestoreFavoritesActivity;
import com.lemuelinchrist.android.hymns.search.SearchActivity;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.lang.reflect.Field;
import java.util.Arrays;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

/** The copy of the hymn database at the first start and after an update, when the phone is full and when it is not. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class HymnsSqliteHelperTest {
    private Context context;
    private File file;

    @Before
    public void setUp() throws Exception {
        context = ApplicationProvider.getApplicationContext();
        file = context.getDatabasePath("hymns.sqlite");
        restart();
    }

    @After
    public void tearDown() throws Exception {
        full(-1);
        HymnsSqliteHelper.rename = File::renameTo;
        restart();
    }

    /** Forgets the open database, as a new start of the app does. */
    private static void restart() throws Exception {
        Field instance = HymnsSqliteHelper.class.getDeclaredField("mInstance");
        instance.setAccessible(true);
        if (instance.get(null) != null) ((HymnsSqliteHelper) instance.get(null)).close();
        instance.set(null, null);
    }

    /** The phone is full after so many bytes; -1: it has room. */
    private static void full(long after) {
        HymnsSqliteHelper.assetFilter = after < 0 ? in -> in : in -> new FilterInputStream(in) {
            private long total;

            @Override
            public int read(byte[] b, int off, int len) throws IOException {
                int n = super.read(b, off, len);
                if ((total += n) > after) throw new IOException("No space left on device");
                return n;
            }
        };
    }

    private int hymns() {
        HymnsDao dao = new HymnsDao(context);
        dao.open();
        try {
            assertNotNull(dao.get("E1"));
            return dao.getArrayByHymnNo(HymnGroup.E).size();
        } finally {
            dao.close();
        }
    }

    private int userVersion() {
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY)) {
            return db.getVersion();
        }
    }

    private void makeOlder() throws Exception {
        assertTrue(hymns() > 1000);
        restart();
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READWRITE)) {
            db.execSQL("update hymns set author = 'OLD' where _id = 'E1'");
            db.setVersion(5);
        }
    }

    private String author() {
        HymnsDao dao = new HymnsDao(context);
        dao.open();
        try {
            return dao.get("E1").getAuthor();
        } finally {
            dao.close();
        }
    }

    @Test
    public void newInstallOnAFullPhoneWorksOnceThereIsRoom() throws Exception {
        for (long after : new long[]{0, 100_000, 9_000_000, 26_000_000}) {
            restart();
            context.deleteDatabase("hymns.sqlite");
            full(after);
            assertFalse(HymnsSqliteHelper.isReady(context));
            assertFalse("nothing half made stays", file.exists() || new File(file.getPath() + ".new").exists());
            full(-1);
            assertTrue("Try again, without a restart", HymnsSqliteHelper.isReady(context));
            assertTrue(hymns() > 1000);
        }
    }

    @Test
    public void updateOnAFullPhoneKeepsTheOldHymnsUntilThereIsRoom() throws Exception {
        makeOlder();
        full(9_000_000);
        for (int start = 0; start < 2; start++) {
            restart();
            assertTrue(HymnsSqliteHelper.isReady(context));
            assertEquals("OLD", author());
            assertTrue(hymns() > 1000);
            assertEquals("still marked as the old one", 5, userVersion());
        }
        full(-1);
        restart();
        assertNotEquals("OLD", author());
        assertNotEquals(5, userVersion());
    }

    /** A favorites file tapped in another app, and the search screen, with no hymns on a full phone: asks for space, no crash. */
    @Test
    public void otherScreensAskForSpaceWhenThereAreNoHymns() {
        context.deleteDatabase("hymns.sqlite");
        full(0);
        for (Class<? extends Activity> screen : Arrays.asList(RestoreFavoritesActivity.class, SearchActivity.class)) {
            Intent intent = new Intent(context, screen).setData(Uri.parse("content://files/favorites.txt"));
            try (ActivityController<? extends Activity> controller = Robolectric.buildActivity(screen, intent).create()) {
                assertTrue(controller.get().isFinishing());
                assertEquals(NoSpaceActivity.class.getName(),
                        shadowOf(controller.get()).getNextStartedActivity().getComponent().getClassName());
            }
        }
    }

    @Test
    public void updateThatCannotReplaceTheFileKeepsTheOldHymns() throws Exception {
        makeOlder();
        restart();
        HymnsSqliteHelper.rename = (from, to) -> false;
        assertTrue(HymnsSqliteHelper.isReady(context));
        assertEquals("OLD", author());
        assertTrue(hymns() > 1000);
        HymnsSqliteHelper.rename = File::renameTo;
        restart();
        assertNotEquals("OLD", author());
    }

    @Test
    public void updateReplacesTheOldHymns() throws Exception {
        makeOlder();
        assertNotEquals("OLD", author());
    }

    /** What v5.15.3 left behind after a failed copy: an empty database marked with the current version. */
    @Test
    public void repairsAnEmptyDatabaseOfTheSameVersion() throws Exception {
        assertTrue(hymns() > 1000);
        int version = userVersion();
        restart();
        context.deleteDatabase("hymns.sqlite");
        try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(file, null)) {
            db.setVersion(version);
        }
        assertTrue(hymns() > 1000);
    }

    @Test
    public void repairsADatabaseCutShort() throws Exception {
        assertTrue(hymns() > 1000);
        restart();
        try (RandomAccessFile raf = new RandomAccessFile(file, "rw")) {
            raf.setLength(raf.length() / 2);
        }
        assertTrue(hymns() > 1000);
    }
}
