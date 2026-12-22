package com.lemuelinchrist.android.hymns.utils;

import android.annotation.SuppressLint;
import android.content.Context;
import android.util.AttributeSet;
import android.util.Log;
import android.view.MotionEvent;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.viewpager.widget.ViewPager;

/**
 * A ViewPager that survives two fingers on the page: when the finger it follows is lifted, ViewPager may still ask where
 * that finger is, and Android throws "pointerIndex out of range". The event is then left to the page.
 */
public class SafeViewPager extends ViewPager {

    public SafeViewPager(@NonNull Context context) {
        super(context);
    }

    public SafeViewPager(@NonNull Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent event) {
        try {
            return super.onInterceptTouchEvent(event);
        } catch (RuntimeException e) {
            if (!isLostFinger(e)) throw e;
            Log.w("SafeViewPager", "touch ignored", e);
            return false;
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override
    public boolean onTouchEvent(MotionEvent event) {
        try {
            return super.onTouchEvent(event);
        } catch (RuntimeException e) {
            if (!isLostFinger(e)) throw e;
            Log.w("SafeViewPager", "touch ignored", e);
            return false;
        }
    }

    /** MotionEvent was asked for a finger that is no longer on the screen. */
    private static boolean isLostFinger(RuntimeException e) {
        return e instanceof IllegalArgumentException || String.valueOf(e.getMessage()).contains("pointerIndex");
    }
}
