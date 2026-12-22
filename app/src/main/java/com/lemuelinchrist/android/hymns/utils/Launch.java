package com.lemuelinchrist.android.hymns.utils;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.annotation.StringRes;

/** Opens the phone's own screens (choosing a file, or where to save one), which some phones do not have. */
public final class Launch {

    private Launch() {
    }

    /** Launches it, or says why not when no app on the phone can do it. */
    public static <I> void orTell(Context context, ActivityResultLauncher<I> launcher, I input, @StringRes int missing) {
        try {
            launcher.launch(input);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(context, missing, Toast.LENGTH_LONG).show();
        }
    }
}
