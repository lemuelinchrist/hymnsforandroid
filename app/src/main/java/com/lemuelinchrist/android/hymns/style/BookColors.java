package com.lemuelinchrist.android.hymns.style;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.TypedArray;
import android.graphics.Color;
import androidx.annotation.ColorInt;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.preference.PreferenceManager;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;

import java.util.Map;

/**
 * A book's colours in the current theme: defaults live in {@link HymnGroup}, optional user overrides live in default
 * {@link SharedPreferences} under {@code bookColor_<CODE>}, and how a theme uses them is in its XML (attrs.xml:
 * hymnAccentNight, hymnToolbarDim, hymnButtonBarDim, hymnBarColor, drawerHighlightShare, drawerHighlightTextDarken).
 */
public final class BookColors {

    private static final String COLOR_PREF_PREFIX = "bookColor_";

    /** A curated (day, night) colour pair for user book colour customisation. */
    public static final class Preset {
        @ColorInt public final int day;
        @ColorInt public final int night;

        public Preset(@ColorInt int day, @ColorInt int night) {
            this.day = day;
            this.night = night;
        }
    }

    /** 20 balanced presets (5 x 4 grid) with paired dark-mode colours checked for >= 4.5:1 contrast. */
    public static final Preset[] PRESETS = {
            // Blues & cyans
            new Preset(0xFF3D577A, 0xFFB0BEC5), // Slate Blue
            new Preset(0xFF3F51B5, 0xFF9FA8DA), // Indigo
            new Preset(0xFF1565C0, 0xFF64B5F6), // Royal Blue
            new Preset(0xFF03A9F4, 0xFF4FC3F7), // Sky Blue
            new Preset(0xFF00838F, 0xFF4DD0E1), // Cyan
            // Teals & greens
            new Preset(0xFF009688, 0xFF80CBC4), // Teal
            new Preset(0xFF2E7D32, 0xFF66BB6A), // Forest Green
            new Preset(0xFF33691E, 0xFF7CB342), // Leaf Green
            new Preset(0xFF669900, 0xFFA5D6A7), // Olive Green
            new Preset(0xFFAFB42B, 0xFFE6EE9C), // Lime
            // Warm hues
            new Preset(0xFFFF8800, 0xFFFFCC80), // Amber
            new Preset(0xFFFF5722, 0xFFFFAB91), // Deep Orange
            new Preset(0xFFCC0000, 0xFFEF9A9A), // Crimson
            new Preset(0xFFF44336, 0xFFE57373), // Coral Red
            new Preset(0xFFE91E63, 0xFFF48FB1), // Pink
            // Purples & neutrals
            new Preset(0xFF880E4F, 0xFFF06292), // Burgundy
            new Preset(0xFF9C27B0, 0xFFCE93D8), // Purple
            new Preset(0xFF673AB7, 0xFFB39DDB), // Deep Purple
            new Preset(0xFF795548, 0xFFBCAAA4), // Brown
            new Preset(0xFF546E7A, 0xFF90A4AE), // Blue Grey
    };

    private BookColors() {
    }

    /** SharedPreferences key for a book's custom day colour. */
    public static String colorPrefKey(HymnGroup group) {
        return COLOR_PREF_PREFIX + group.name();
    }

    /** The user's custom day colour for this book, or null when using the built-in default. */
    @Nullable
    public static Integer customDayColor(Context context, HymnGroup group) {
        SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(context);
        String key = colorPrefKey(group);
        return prefs.contains(key) ? prefs.getInt(key, group.getDayColor()) : null;
    }

    /** Saves a batch of custom book colours; null or equal to the book's default removes the override. */
    public static void saveCustomColors(Context context, Map<HymnGroup, Integer> overrides) {
        SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(context);
        SharedPreferences.Editor editor = prefs.edit();
        for (Map.Entry<HymnGroup, Integer> entry : overrides.entrySet()) {
            HymnGroup group = entry.getKey();
            Integer chosen = entry.getValue();
            String key = colorPrefKey(group);
            if (chosen == null || chosen == group.getDayColor()) {
                if (prefs.contains(key)) editor.remove(key);
            } else {
                editor.putInt(key, chosen);
            }
        }
        editor.apply();
    }

    /** The book's day colour: toolbar, light-theme accent, and icon border. */
    @ColorInt
    public static int dayColor(Context context, HymnGroup group) {
        Integer custom = customDayColor(context, group);
        return custom != null ? custom : group.getDayColor();
    }

    /** The book's night colour: dark/black-theme accent. */
    @ColorInt
    public static int nightColor(Context context, HymnGroup group) {
        Integer custom = customDayColor(context, group);
        return custom != null ? nightColorFor(custom) : group.getNightColor();
    }

    /** Paired dark-mode accent for a chosen day colour: uses the preset's night colour, or a light mix fallback. */
    @ColorInt
    public static int nightColorFor(@ColorInt int dayColor) {
        for (Preset preset : PRESETS) {
            if (preset.day == dayColor) return preset.night;
        }
        for (HymnGroup group : HymnGroup.values()) {
            if (group.getDayColor() == dayColor) return group.getNightColor();
        }
        return mix(dayColor, Color.WHITE, 0.45f);
    }

    /** Stanza numbers, the chorus and "Hide": the day colour, or the lighter night colour at night. */
    public static int accent(Context context, HymnGroup group) {
        TypedArray a = context.obtainStyledAttributes(new int[]{R.attr.hymnAccentNight});
        boolean night = a.getBoolean(0, false);
        a.recycle();
        return night ? nightColor(context, group) : dayColor(context, group);
    }

    public static int toolbar(Context context, HymnGroup group) {
        return bar(context, group, R.attr.hymnToolbarDim);
    }

    /** The pill holding the hymn's buttons. */
    public static int buttonBar(Context context, HymnGroup group) {
        return bar(context, group, R.attr.hymnButtonBarDim);
    }

    /** The current book's row in the drawer: a light tint of its accent. */
    public static int drawerHighlight(Context context, HymnGroup group) {
        return mix(accent(context, group), drawerBackground(context), number(context, R.attr.drawerHighlightShare));
    }

    /** The current book's name in the drawer: its accent, a little darker by day so it reads on the tint. */
    public static int drawerHighlightText(Context context, HymnGroup group) {
        float darken = number(context, R.attr.drawerHighlightTextDarken);
        return darken == 0 ? accent(context, group) : mix(accent(context, group), Color.BLACK, 1 - darken);
    }

    private static int drawerBackground(Context context) {
        return ContextCompat.getColor(context, R.color.drawer_background);
    }

    /** A colour of the theme, e.g. R.attr.hymnHighlight. */
    public static int color(Context context, int attr) {
        TypedArray a = context.obtainStyledAttributes(new int[]{attr});
        int color = a.getColor(0, Color.TRANSPARENT);
        a.recycle();
        return color;
    }

    private static int bar(Context context, HymnGroup group, int dimAttr) {
        int override = color(context, R.attr.hymnBarColor);
        if (Color.alpha(override) != 0) return override;
        float dim = number(context, dimAttr);
        int day = dayColor(context, group);
        return dim == 0 ? day : mix(day, color(context, R.attr.hymnCardBackground), 1 - dim);
    }

    private static float number(Context context, int attr) {
        TypedArray a = context.obtainStyledAttributes(new int[]{attr});
        float value = a.getFloat(0, 0);
        a.recycle();
        return value;
    }

    /** a in the share t, b in the rest */
    private static int mix(int a, int b, float t) {
        int ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
        int br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
        int r = Math.round(ar * t + br * (1 - t));
        int g = Math.round(ag * t + bg * (1 - t));
        int bl = Math.round(ab * t + bb * (1 - t));
        return (0xFF << 24) | (r << 16) | (g << 8) | bl;
    }
}
