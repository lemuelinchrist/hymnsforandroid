package com.lemuelinchrist.android.hymns;

import android.os.Bundle;
import android.os.Parcel;
import android.widget.TextView;
import androidx.viewpager.widget.ViewPager;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;

import static org.junit.Assert.*;

/** What Android keeps of the hymn screen when the app is left must stay far below its 1 MB limit, however many hymns were read. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class HymnsActivityStateTest {

    private static int size(Bundle bundle) {
        Parcel parcel = Parcel.obtain();
        parcel.writeBundle(bundle);
        int size = parcel.dataSize();
        parcel.recycle();
        return size;
    }

    @Test
    public void savedStateStaysSmall() {
        ActivityController<HymnsActivity> screen = Robolectric.buildActivity(HymnsActivity.class).setup();
        ShadowLooper.idleMainLooper();
        ViewPager pager = screen.get().findViewById(R.id.hymn_fragment_viewpager);
        for (int page = 1; page <= 60; page++) {
            pager.setCurrentItem(page, false);
            ShadowLooper.idleMainLooper();
        }
        assertNotNull("the words are shown", pager.findViewById(R.id.leftColumnTextView));
        assertTrue(((TextView) pager.findViewById(R.id.leftColumnTextView)).length() > 0);

        Bundle state = new Bundle();
        screen.saveInstanceState(state);
        System.out.println("saved state after 60 hymns: " + size(state) + " bytes");
        assertTrue("saved state: " + size(state), size(state) < 100_000);

        screen.pause().stop().destroy();
        // Android makes the screen again from it
        ActivityController<HymnsActivity> again = Robolectric.buildActivity(HymnsActivity.class).setup(state);
        ShadowLooper.idleMainLooper();
        TextView words = again.get().findViewById(R.id.hymn_fragment_viewpager).findViewById(R.id.leftColumnTextView);
        assertTrue("a hymn is shown again", words != null && words.length() > 0);
    }
}
