package com.lemuelinchrist.android.hymns.dao;

import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteException;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;

/**
 * The hymn database: assets/hymns.sqlite, copied to the app's database folder on the first run and after each update (its
 * user_version is the app's versionCode).
 *
 * <p>The copy is made beside the old file and only takes its place once it is complete, so a copy that fails (a full
 * phone) never leaves a broken database behind: the hymns of the last version stay until a later start can copy the new
 * ones. With no usable database at all {@link #isReady} is false, and the next start tries again.
 *
 * Created by lemuelcantos on 24/7/13.
 */
public class HymnsSqliteHelper extends SQLiteOpenHelper {

    private static final String TAG = HymnsSqliteHelper.class.getSimpleName();
    private static final String DATABASE_NAME = "hymns.sqlite";
    private static final int NONE = -1;
    private static int version = 0;
    private static HymnsSqliteHelper mInstance;

    private final Context mContext;
    private final File mFile;
    private boolean mReady;
    /** The version of the older database still in use because the new one could not be copied; {@link #NONE} normally. */
    private int mStaleVersion = NONE;
    /**
     * number of users of the database connection.
     */
    private int mOpenConnections = 0;

    synchronized static public HymnsSqliteHelper getInstance(Context context) {
        try {
            version = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionCode;
        } catch (PackageManager.NameNotFoundException e) {
            Log.e(TAG, "could not get the version number of this app", e);
        }

        if (mInstance == null) {
            mInstance = new HymnsSqliteHelper(context.getApplicationContext());
        } else if (!mInstance.mReady) {
            mInstance.prepare();
        }
        return mInstance;
    }

    /** Whether there are hymns to show. False only when there is no database and it could not be copied (a full phone). */
    public static boolean isReady(Context context) {
        return getInstance(context).mReady;
    }

    private HymnsSqliteHelper(Context context) {
        super(context, DATABASE_NAME, null, version);
        mContext = context;
        mFile = context.getDatabasePath(DATABASE_NAME);
        prepare();
    }

    /** True while the hymns are those of an older version of the app (see {@link #mStaleVersion}). */
    boolean isStale() {
        return mStaleVersion != NONE;
    }

    private void prepare() {
        int have = usableVersion(mFile);
        mReady = have == version;
        if (mReady) return;

        // broken or empty: nothing to keep, and its room may be needed
        if (have == NONE) SQLiteDatabase.deleteDatabase(mFile);
        boolean copied = copyDatabase();
        if (!copied) {
            // the search table is made again from the hymns anyway: its room may be enough
            mContext.deleteDatabase(SearchIndex.FILE);
            copied = copyDatabase();
        }
        mStaleVersion = copied ? NONE : have;
        mReady = copied || have != NONE;
        if (!copied) Log.e(TAG, "the hymns could not be copied; " + (mReady ? "using those of version " + have : "there are none"));
    }

    /** Copies the app's database beside the old one, then puts it in its place. False, with nothing changed, when it fails. */
    private boolean copyDatabase() {
        File temp = new File(mFile.getPath() + ".new");
        try {
            File folder = mFile.getParentFile();
            if (folder != null && !folder.exists() && !folder.mkdirs()) throw new IOException("no folder " + folder);
            SQLiteDatabase.deleteDatabase(temp);
            try (InputStream in = openAsset(); FileOutputStream out = new FileOutputStream(temp)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                out.getFD().sync();
            }
            try (SQLiteDatabase db = SQLiteDatabase.openDatabase(temp.getPath(), null, SQLiteDatabase.OPEN_READWRITE, broken -> { })) {
                db.setVersion(version);
            }
            if (usableVersion(temp) != version) throw new IOException("the copy is not complete");
            // the old file's journals must not be applied to the new one; the old file itself stays until the new one takes
            // its place, so a rename that fails leaves its hymns in use
            for (String journal : new String[]{"-journal", "-wal", "-shm"}) new File(mFile.getPath() + journal).delete();
            if (!rename.test(temp, mFile)) throw new IOException("could not rename " + temp);
            return true;
        } catch (IOException | SQLiteException e) {
            Log.e(TAG, "could not copy the hymns", e);
            SQLiteDatabase.deleteDatabase(temp);
            return false;
        }
    }

    /** Tests make the copy fail part of the way. */
    static java.util.function.UnaryOperator<InputStream> assetFilter = in -> in;

    /** Puts the copy in the old file's place; tests make it fail. */
    static java.util.function.BiPredicate<File, File> rename = File::renameTo;

    private InputStream openAsset() throws IOException {
        return assetFilter.apply(mContext.getAssets().open(DATABASE_NAME));
    }

    /**
     * The user_version of a hymn database this version of the app can read; {@link #NONE} when the file is missing, cut
     * short, empty or lacks a column {@link HymnsDao#get} reads (a hymn that cannot be read counts as removed, and is
     * taken out of History and Favorites).
     */
    private static int usableVersion(File file) {
        if (!file.exists() || !isWhole(file)) return NONE;
        // a handler that does nothing: Android's own deletes the file
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY, broken -> { });
             Cursor hymns = db.rawQuery("select _id, hymn_group, no, first_stanza_line, first_chorus_line, main_category, sub_category,"
                     + " meter, author, composer, time, key, tune, parent_hymn, verse, related, new_tune, title from hymns limit 1", null);
             Cursor stanzas = db.rawQuery("select parent_hymn, no, text, note, n_order from stanza limit 1", null)) {
            return hymns.moveToFirst() && stanzas.moveToFirst() ? db.getVersion() : NONE;
        } catch (SQLiteException e) {
            Log.w(TAG, "not a usable database: " + file, e);
            return NONE;
        }
    }

    /** Whether the file is as long as its header says (page size at byte 16, number of pages at byte 28). */
    private static boolean isWhole(File file) {
        try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
            in.seek(16);
            int pageSize = in.readUnsignedShort();
            in.seek(28);
            long pages = in.readInt() & 0xFFFFFFFFL;
            return pages > 0 && in.length() >= pages * (pageSize == 1 ? 65536 : pageSize);
        } catch (IOException e) {
            return false;
        }
    }

    // the file is always in place, with its tables, before it is opened here (prepare)
    @Override
    public void onCreate(SQLiteDatabase db) {
    }

    @Override
    public void onUpgrade(SQLiteDatabase database, int old_version, int new_version) {
    }

    @Override
    public void onDowngrade(SQLiteDatabase db, int oldVersion, int newVersion) {
    }

    @Override
    public synchronized void onOpen(SQLiteDatabase db) {
        super.onOpen(db);
        if (!db.isReadOnly()) {
            db.execSQL("PRAGMA foreign_keys=ON;");
            // SQLiteOpenHelper has just marked it with the new version: back to its own, so the next start copies the new hymns
            if (isStale()) db.setVersion(mStaleVersion);
        }
    }

    /** Opens the writable database and increments the reference count for {@link #close()}. */
    public synchronized SQLiteDatabase openWritable() {
        // opening it now would make an empty one
        if (!mReady) throw new SQLiteException("no hymn database: it could not be copied");
        SQLiteDatabase db = getWritableDatabase();
        mOpenConnections++;
        return db;
    }

    /**
     * implementation to avoid closing the database connection while it is in
     * use by others.
     */
    @Override
    public synchronized void close() {
        if (mOpenConnections > 0 && --mOpenConnections == 0) {
            super.close();
        }
    }
}
