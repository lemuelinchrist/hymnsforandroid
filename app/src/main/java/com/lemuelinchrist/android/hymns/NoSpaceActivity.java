package com.lemuelinchrist.android.hymns;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import com.lemuelinchrist.android.hymns.dao.HymnsSqliteHelper;

/**
 * Shown instead of the hymns when the hymn database could not be copied because the phone is full, and there is no older
 * one to use ({@link HymnsSqliteHelper#isReady}): asks to free some space and try again.
 */
public class NoSpaceActivity extends AppCompatActivity {
    /**
     * For the screens another app can open (or Android opens again): with no hymns, closes the screen, shows this one and
     * returns true.
     */
    public static boolean showInstead(Activity activity) {
        if (HymnsSqliteHelper.isReady(activity)) return false;
        activity.startActivity(new Intent(activity, NoSpaceActivity.class));
        activity.finish();
        return true;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ask();
    }

    private void ask() {
        new AlertDialog.Builder(this, R.style.FavoritesDialog)
                .setTitle(R.string.no_space_title)
                .setMessage(R.string.no_space_body)
                .setPositiveButton(R.string.try_again, (dialog, which) -> {
                    if (!HymnsSqliteHelper.isReady(this)) {
                        ask();
                        return;
                    }
                    startActivity(new Intent(this, HymnsActivity.class));
                    finish();
                })
                .setNegativeButton(R.string.close, (dialog, which) -> finish())
                .setOnCancelListener(dialog -> finish())
                .show();
    }
}
