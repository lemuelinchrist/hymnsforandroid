package com.lemuelinchrist.android.hymns.style;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.widget.ImageView;
import androidx.annotation.ColorInt;
import androidx.annotation.DrawableRes;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.DrawableCompat;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;

import java.util.Locale;

/**
 * Dynamic vector icons for hymn books: composes three native Android VectorDrawable layers
 * ({@code book_icon_border}, {@code book_icon_fill}, and {@code book_glyph_<code>}) so every book icon
 * is crisp at any density and can be recoloured at runtime from a single base colour.
 */
public final class BookIcons {

    private BookIcons() {
    }

    /** Sets the book's dynamically coloured vector icon on {@code view}. */
    public static void apply(ImageView view, @Nullable HymnGroup group) {
        if (group == null) {
            view.setImageDrawable(null);
            return;
        }
        view.setImageDrawable(drawable(view.getContext(), group));
    }

    /** Sets the book icon for a book code string (current or legacy, any case) on {@code view}. */
    public static void apply(ImageView view, @Nullable String groupCode) {
        String current = HymnGroup.currentCode(groupCode);
        if (current == null) {
            view.setImageDrawable(null);
            return;
        }
        apply(view, HymnGroup.valueOf(current));
    }

    /** Builds the book's vector icon tinted with its current {@link BookColors#dayColor}. */
    public static Drawable drawable(Context context, HymnGroup group) {
        return drawable(context, group, BookColors.dayColor(context, group));
    }

    /**
     * Builds the book's vector icon in an arbitrary base colour: {@code borderColor} tints the outer rounded
     * border, {@link #fillColorFor(int)} tints the inner fill, and the white serif glyph sits on top.
     */
    public static Drawable drawable(Context context, HymnGroup group, @ColorInt int borderColor) {
        Drawable border = tinted(context, R.drawable.book_icon_border, borderColor);
        Drawable fill = tinted(context, R.drawable.book_icon_fill, fillColorFor(borderColor));
        int glyphId = glyphResId(context, group);
        Drawable glyph = glyphId != 0 ? ContextCompat.getDrawable(context, glyphId) : null;
        if (glyph != null) {
            glyph = glyph.mutate();
            return new LayerDrawable(new Drawable[]{border, fill, glyph});
        }
        return new LayerDrawable(new Drawable[]{border, fill});
    }

    /** Resource ID of the book's vector glyph ({@code R.drawable.book_glyph_<code>}), or 0 if missing. */
    @DrawableRes
    public static int glyphResId(Context context, HymnGroup group) {
        String name = "book_glyph_" + group.name().toLowerCase(Locale.ROOT);
        return context.getResources().getIdentifier(name, "drawable", context.getPackageName());
    }

    /**
     * Derives a vibrant lighter inner-fill colour from a single border colour, capping lightness at 62% so
     * uniform white letters remain crisp on every hue (including lime, orange, light blue, and grey).
     */
    @ColorInt
    public static int fillColorFor(@ColorInt int borderColor) {
        float r = ((borderColor >> 16) & 0xFF) / 255f;
        float g = ((borderColor >> 8) & 0xFF) / 255f;
        float b = (borderColor & 0xFF) / 255f;

        float max = Math.max(r, Math.max(g, b));
        float min = Math.min(r, Math.min(g, b));
        float h = 0f;
        float s = 0f;
        float l = (max + min) / 2f;

        if (max != min) {
            float d = max - min;
            s = l > 0.5f ? d / (2f - max - min) : d / (max + min);
            if (max == r) {
                h = (g - b) / d + (g < b ? 6f : 0f);
            } else if (max == g) {
                h = (b - r) / d + 2f;
            } else {
                h = (r - g) / d + 4f;
            }
            h /= 6f;
        }

        float fillL = Math.min(0.62f, Math.max(l + 0.14f, 0.40f));
        float fillS = s < 0.08f ? s : Math.min(0.90f, s * 0.96f);

        int fr, fg, fb;
        if (fillS == 0f) {
            fr = fg = fb = clampByte(fillL * 255f);
        } else {
            float q = fillL < 0.5f ? fillL * (1f + fillS) : fillL + fillS - fillL * fillS;
            float p = 2f * fillL - q;
            fr = clampByte(hueToRgb(p, q, h + 1f / 3f) * 255f);
            fg = clampByte(hueToRgb(p, q, h) * 255f);
            fb = clampByte(hueToRgb(p, q, h - 1f / 3f) * 255f);
        }
        return (0xFF << 24) | (fr << 16) | (fg << 8) | fb;
    }

    private static Drawable tinted(Context context, @DrawableRes int resId, @ColorInt int color) {
        Drawable raw = ContextCompat.getDrawable(context, resId);
        if (raw == null) {
            throw new IllegalStateException("Missing book icon drawable resource: " + resId);
        }
        Drawable wrapped = DrawableCompat.wrap(raw).mutate();
        DrawableCompat.setTint(wrapped, color);
        return wrapped;
    }

    private static float hueToRgb(float p, float q, float t) {
        if (t < 0f) t += 1f;
        if (t > 1f) t -= 1f;
        if (t < 1f / 6f) return p + (q - p) * 6f * t;
        if (t < 1f / 2f) return q;
        if (t < 2f / 3f) return p + (q - p) * (2f / 3f - t) * 6f;
        return p;
    }

    private static int clampByte(float v) {
        return Math.max(0, Math.min(255, Math.round(v)));
    }
}
