package com.lemuelinchrist.android.hymns.logbook;

import android.net.Uri;
import android.os.Bundle;
import androidx.appcompat.app.AppCompatActivity;
import com.lemuelinchrist.android.hymns.NoSpaceActivity;

/**
 * Opens a favorites backup file that was tapped in another app (email, chat, Drive, Files) and asks whether to add
 * its hymns to the favorites, or a chord edits file (ChordEditsBackup) and asks whether to import it. It has no screen
 * of its own, only those classes' dialogs.
 */
public class RestoreFavoritesActivity extends AppCompatActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (NoSpaceActivity.showInstead(this)) return;
        FavoritesBackup favoritesBackup = new FavoritesBackup(this, added -> finish());
        ChordEditsBackup chordEditsBackup = new ChordEditsBackup(this, this::finish);

        Uri uri = getIntent().getData();
        if (uri == null) finish();
        else if (!chordEditsBackup.importOpenedFile(uri)) favoritesBackup.restoreOpenedFile(uri);
    }
}
