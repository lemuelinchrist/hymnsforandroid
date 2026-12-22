package com.lemuelinchrist.android.hymns.utils;

import android.content.Context;
import androidx.test.core.app.ApplicationProvider;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SafeTextViewTest {

    private static SafeTextView throwing(RuntimeException e) {
        Context context = ApplicationProvider.getApplicationContext();
        return new SafeTextView(context) {
            @Override
            boolean selectAtLongPress() {
                throw e;
            }
        };
    }

    @Test
    public void aLongPressAndroidFailsAtDoesNotCrash() {
        assertTrue(throwing(new IllegalStateException("Drag shadow dimensions must be positive")).performLongClick());
        assertTrue(throwing(new NullPointerException("Editor$SelectionModifierCursorController.hide()")).performLongClick());
    }

    @Test
    public void anyOtherErrorIsNotHidden() {
        assertThrows(IllegalArgumentException.class, () -> throwing(new IllegalArgumentException()).performLongClick());
    }
}
