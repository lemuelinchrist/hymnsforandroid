package com.lemuelinchrist.android.hymns.utils;

import android.content.ActivityNotFoundException;
import android.content.Context;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContract;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityOptionsCompat;
import androidx.test.core.app.ApplicationProvider;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowToast;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class LaunchTest {

    @Test
    public void aPhoneWithoutAFileScreenSaysSo() {
        Context context = ApplicationProvider.getApplicationContext();
        Launch.orTell(context, new ActivityResultLauncher<String>() {
            @Override
            public void launch(String input, ActivityOptionsCompat options) {
                throw new ActivityNotFoundException();
            }

            @Override
            public void unregister() {
            }

            @NonNull
            @Override
            public ActivityResultContract<String, ?> getContract() {
                return new ActivityResultContracts.CreateDocument("text/plain");
            }
        }, "file", android.R.string.cancel);
        assertEquals(context.getString(android.R.string.cancel), ShadowToast.getTextOfLatestToast());
    }
}
