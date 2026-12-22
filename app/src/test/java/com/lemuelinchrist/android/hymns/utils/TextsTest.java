package com.lemuelinchrist.android.hymns.utils;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.os.LocaleList;
import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.R;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.Locale;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class TextsTest {
    private final Context context = ApplicationProvider.getApplicationContext();

    /** A phone whose configuration has no language, as in the crash report: Android's own plural lookup throws. */
    private Context withoutLanguage() {
        Resources r = context.getResources();
        Resources broken = new Resources(r.getAssets(), r.getDisplayMetrics(), r.getConfiguration()) {
            @Override
            public Configuration getConfiguration() {
                Configuration c = new Configuration(super.getConfiguration());
                c.setLocales(new LocaleList());
                return c;
            }

            @Override
            public String getQuantityString(int id, int quantity, Object... args) {
                throw new NullPointerException("ULocale.getBaseName()");
            }
        };
        return new ContextWrapper(context) {
            @Override
            public Resources getResources() {
                return broken;
            }
        };
    }

    @Test
    public void pluralsWithoutALanguage() {
        assertEquals("910 hymns", Texts.quantity(context, R.plurals.hymns_count, 910, "910"));
        assertEquals("910 hymns", Texts.quantity(withoutLanguage(), R.plurals.hymns_count, 910, "910"));
    }

    @Test
    public void localeWithoutALanguage() {
        assertNull(withoutLanguage().getResources().getConfiguration().getLocales().get(0));
        assertEquals(Locale.getDefault(), Texts.locale(withoutLanguage()));
    }
}
