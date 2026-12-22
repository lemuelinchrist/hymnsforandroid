package com.lemuelinchrist.android.hymns.utils;

import android.content.Context;
import android.view.MotionEvent;
import androidx.test.core.app.ApplicationProvider;
import androidx.viewpager.widget.ViewPager;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SafeViewPagerTest {

    private static MotionEvent event(int action, int pointerId) {
        MotionEvent.PointerProperties p = new MotionEvent.PointerProperties();
        p.id = pointerId;
        MotionEvent.PointerCoords c = new MotionEvent.PointerCoords();
        c.x = c.y = 100;
        return MotionEvent.obtain(0, 10, action, 1, new MotionEvent.PointerProperties[]{p}, new MotionEvent.PointerCoords[]{c},
                0, 0, 1, 1, 0, 0, 0, 0);
    }

    /** The pager follows finger 0; the next move only has finger 1. */
    private static boolean loseTheFinger(ViewPager pager) {
        pager.onInterceptTouchEvent(event(MotionEvent.ACTION_DOWN, 0));
        return pager.onInterceptTouchEvent(event(MotionEvent.ACTION_MOVE, 1));
    }

    @Test
    public void aLostFingerDoesNotCrash() {
        Context context = ApplicationProvider.getApplicationContext();
        // an IllegalArgumentException on a phone, an IllegalStateException in Robolectric
        RuntimeException e = assertThrows("ViewPager itself does this", RuntimeException.class, () -> loseTheFinger(new ViewPager(context)));
        assertTrue(e.toString(), e.getMessage().contains("pointerIndex out of range"));
        assertFalse(loseTheFinger(new SafeViewPager(context)));
    }
}
