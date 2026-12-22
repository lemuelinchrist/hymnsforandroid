package com.lemuelinchrist.android.hymns.logbook;

import android.content.Context;
import android.util.AtomicFile;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;

/**
 * Created by lemuelcantos on 7/12/14.
 */
public final class InternalStorage{

    private InternalStorage() {}

    /** The old file stays until the new one is complete: the app can be closed, or the phone full, halfway through. */
    public static void writeObject(Context context, String key, Object object) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ObjectOutputStream oos = new ObjectOutputStream(bytes)) {
            oos.writeObject(object);
        }
        AtomicFile file = new AtomicFile(context.getFileStreamPath(key));
        FileOutputStream fos = file.startWrite();
        try {
            fos.write(bytes.toByteArray());
            file.finishWrite(fos);
        } catch (IOException e) {
            file.failWrite(fos);
            throw e;
        }
    }

    public static Object readObject(Context context, String key) throws IOException,
            ClassNotFoundException {
        try (FileInputStream fis = new AtomicFile(context.getFileStreamPath(key)).openRead();
             ObjectInputStream ois = new ObjectInputStream(fis)) {
            return ois.readObject();
        }
    }
}