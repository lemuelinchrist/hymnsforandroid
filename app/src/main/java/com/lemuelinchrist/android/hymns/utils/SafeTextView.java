package com.lemuelinchrist.android.hymns.utils;

import android.content.Context;
import android.util.AttributeSet;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.widget.AppCompatTextView;

/**
 * A text that can be selected, and survives a long press: on some phones Android's own text selection throws on one
 * ("Drag shadow dimensions must be positive", or a selection handle that is null). Nothing is selected then.
 */
public class SafeTextView extends AppCompatTextView {

    public SafeTextView(@NonNull Context context) {
        super(context);
    }

    public SafeTextView(@NonNull Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
    }

    @Override
    public boolean performLongClick() {
        try {
            return selectAtLongPress();
        } catch (IllegalStateException | NullPointerException e) {
            Log.w("SafeTextView", "long press ignored", e);
            return true;
        }
    }

    /** Android's own long press. */
    boolean selectAtLongPress() {
        return super.performLongClick();
    }
}
