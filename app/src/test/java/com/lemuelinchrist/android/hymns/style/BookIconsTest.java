package com.lemuelinchrist.android.hymns.style;

import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.widget.ImageView;
import androidx.core.graphics.ColorUtils;
import androidx.test.core.app.ApplicationProvider;
import com.lemuelinchrist.android.hymns.HymnGroup;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class BookIconsTest {

    private Context context;

    @Before
    public void setUp() {
        context = ApplicationProvider.getApplicationContext();
    }

    @Test
    public void everyBookHasGlyphDrawableAndSquareThreeLayerIcon() {
        for (HymnGroup group : HymnGroup.values()) {
            assertNotEquals("Missing book_glyph_" + group.name().toLowerCase() + ".xml",
                    0, BookIcons.glyphResId(context, group));

            Drawable drawable = BookIcons.drawable(context, group);
            assertTrue(group.name() + " icon should be a LayerDrawable", drawable instanceof LayerDrawable);
            LayerDrawable layers = (LayerDrawable) drawable;
            assertEquals(group.name() + " should have border, fill, and glyph layers", 3, layers.getNumberOfLayers());
            assertTrue(group.name() + " intrinsic width must be positive", layers.getIntrinsicWidth() > 0);
            assertEquals(group.name() + " icon must be square",
                    layers.getIntrinsicWidth(), layers.getIntrinsicHeight());
        }
    }

    @Test
    public void customColorCreatesThreeLayerDrawable() {
        Drawable englishPurple = BookIcons.drawable(context, HymnGroup.E, 0xFF9C27B0);
        Drawable greekGreen = BookIcons.drawable(context, HymnGroup.GK, 0xFF2E7D32);
        assertTrue(englishPurple instanceof LayerDrawable);
        assertTrue(greekGreen instanceof LayerDrawable);
        assertEquals(3, ((LayerDrawable) englishPurple).getNumberOfLayers());
        assertEquals(3, ((LayerDrawable) greekGreen).getNumberOfLayers());
        assertNotSame(englishPurple, greekGreen);
    }

    @Test
    public void applyHandlesCurrentLegacyLowercaseAndUnknownCodes() {
        ImageView view = new ImageView(context);

        BookIcons.apply(view, "e");
        assertNotNull(view.getDrawable());

        BookIcons.apply(view, "MY");
        assertNotNull(view.getDrawable());

        BookIcons.apply(view, "XX");
        assertNull(view.getDrawable());

        BookIcons.apply(view, (HymnGroup) null);
        assertNull(view.getDrawable());
    }

    @Test
    public void fillColorIsOpaqueBrighterAndCappedForWhiteText() {
        int[] samples = {
                0xFF3D577A, // English slate blue
                0xFF2E7D32, // Burmese green
                0xFF9C27B0, // Slovak purple
                0xFF595959, // Neutral grey
                0xFFFF8800, // Cebuano orange
                0xFFAFB42B, // Children lime
                0xFF03A9F4, // Greek light blue
                0xFFCC0000, // New Songs red
        };
        float[] borderHsl = new float[3];
        float[] fillHsl = new float[3];
        for (int border : samples) {
            int fill = BookIcons.fillColorFor(border);
            assertEquals("Fill must be fully opaque", 0xFF, Color.alpha(fill));
            ColorUtils.colorToHSL(border, borderHsl);
            ColorUtils.colorToHSL(fill, fillHsl);
            assertTrue("Fill lightness must be at least 0.39 for " + Integer.toHexString(border),
                    fillHsl[2] >= 0.39f);
            assertTrue("Fill lightness must stay <= 0.63 so white text stays readable for " + Integer.toHexString(border),
                    fillHsl[2] <= 0.63f);
            if (borderHsl[2] < 0.45f) {
                assertTrue("Dark border should get a lighter fill for " + Integer.toHexString(border),
                        fillHsl[2] > borderHsl[2]);
            }
        }
    }
}
