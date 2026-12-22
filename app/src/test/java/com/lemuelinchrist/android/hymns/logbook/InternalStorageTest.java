package com.lemuelinchrist.android.hymns.logbook;

import android.content.Context;
import androidx.test.core.app.ApplicationProvider;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.NotSerializableException;
import java.io.ObjectOutputStream;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class InternalStorageTest {

    private static final String FILE = "testStorage";
    private Context context;

    @Before
    public void setUp() {
        context = ApplicationProvider.getApplicationContext();
        context.deleteFile(FILE);
        context.deleteFile(FILE + ".new");
    }

    @Test
    public void readsWhatWasWritten() throws Exception {
        assertThrows(FileNotFoundException.class, () -> InternalStorage.readObject(context, FILE));
        InternalStorage.writeObject(context, FILE, "one");
        InternalStorage.writeObject(context, FILE, "two");
        assertEquals("two", InternalStorage.readObject(context, FILE));
    }

    /** Favorites saved by an app before v5.16.3. */
    @Test
    public void readsAFileWrittenTheOldWay() throws Exception {
        try (FileOutputStream fos = context.openFileOutput(FILE, Context.MODE_PRIVATE);
             ObjectOutputStream oos = new ObjectOutputStream(fos)) {
            oos.writeObject("old");
        }
        assertEquals("old", InternalStorage.readObject(context, FILE));
    }

    @Test
    public void aSaveThatDoesNotFinishKeepsTheOldFile() throws Exception {
        InternalStorage.writeObject(context, FILE, "kept");
        assertThrows(NotSerializableException.class, () -> InternalStorage.writeObject(context, FILE, new Object()));
        assertEquals("kept", InternalStorage.readObject(context, FILE));
        // the app was closed halfway through a save
        try (FileOutputStream half = context.openFileOutput(FILE + ".new", Context.MODE_PRIVATE)) {
            half.write(new byte[]{1, 2, 3});
        }
        assertEquals("kept", InternalStorage.readObject(context, FILE));
    }
}
