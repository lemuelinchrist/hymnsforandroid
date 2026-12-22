package com.lemuelinchrist.android.hymns.utils;

import android.content.Context;
import android.content.res.Configuration;
import android.os.LocaleList;

import java.util.Locale;

/**
 * Texts that depend on the language, safe on phones whose configuration has an empty list of languages (seen on Android
 * 15): there {@code getQuantityString} throws a NullPointerException inside Android and {@code getLocales().get(0)} is
 * null. Use these instead of the two.
 */
public final class Texts {

    private Texts() {
    }

    /** The language the texts are in; the phone's default when the configuration names none. */
    public static Locale locale(Context context) {
        LocaleList locales = context.getResources().getConfiguration().getLocales();
        Locale first = locales.isEmpty() ? null : locales.get(0);
        return first != null ? first : Locale.getDefault();
    }

    /** {@code getQuantityString}. */
    public static String quantity(Context context, int id, int count, Object... args) {
        try {
            return context.getResources().getQuantityString(id, count, args);
        } catch (NullPointerException e) {
            Configuration withLanguage = new Configuration(context.getResources().getConfiguration());
            withLanguage.setLocale(locale(context));
            return context.createConfigurationContext(withLanguage).getResources().getQuantityString(id, count, args);
        }
    }
}
