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

    private static String title(HymnsActivity screen) {
        return String.valueOf(screen.getSupportActionBar().getTitle());
    }

    /** Android closed the app on a hymn swiped to, which is not in History. */
    @Test
    public void opensAgainOnTheHymnSwipedTo() {
        ActivityController<HymnsActivity> screen = Robolectric.buildActivity(HymnsActivity.class).setup();
        ShadowLooper.idleMainLooper();
        screen.get().openHymnFromSoundCloud("NS157");
        ShadowLooper.idleMainLooper();
        ViewPager pager = screen.get().findViewById(R.id.hymn_fragment_viewpager);
        pager.setCurrentItem(pager.getCurrentItem() + 3, false);
        ShadowLooper.idleMainLooper();
        String swipedTo = title(screen.get());
        assertTrue(swipedTo, swipedTo.startsWith("NS") && !swipedTo.equals("NS157"));

        Bundle state = new Bundle();
        screen.pause().stop().saveInstanceState(state).destroy();
        ActivityController<HymnsActivity> again = Robolectric.buildActivity(HymnsActivity.class).setup(state);
        ShadowLooper.idleMainLooper();
        assertEquals(swipedTo, title(again.get()));
        // no page of before is left behind: the hymn and its neighbours
        assertTrue(again.get().getSupportFragmentManager().getFragments().size() <= 3);
        // Back goes where it went before
        again.get().getOnBackPressedDispatcher().onBackPressed();
        ShadowLooper.idleMainLooper();
        assertNotEquals(swipedTo, title(again.get()));
    }

    /** Android closed the app while Search was open: the hymn chosen there opens, and Back returns to the one before. */
    @Test
    public void aHymnChosenInSearchOpensThoughTheScreenWasClosed() {
        ActivityController<HymnsActivity> screen = Robolectric.buildActivity(HymnsActivity.class).setup();
        ShadowLooper.idleMainLooper();
        ViewPager pager = screen.get().findViewById(R.id.hymn_fragment_viewpager);
        pager.setCurrentItem(40, false);
        ShadowLooper.idleMainLooper();
        String before = title(screen.get());
        Bundle state = new Bundle();
        screen.pause().stop().saveInstanceState(state).destroy();

        // the result comes before the screen resumes
        ActivityController<HymnsActivity> again = Robolectric.buildActivity(HymnsActivity.class).create(state).start().restoreInstanceState(state).postCreate(state);
        again.get().openHymnFromSoundCloud("NS46");
        again.resume().visible();
        ShadowLooper.idleMainLooper();
        assertEquals("NS46", title(again.get()));
        again.get().getOnBackPressedDispatcher().onBackPressed();
        ShadowLooper.idleMainLooper();
        assertEquals(before, title(again.get()));
    }
}
