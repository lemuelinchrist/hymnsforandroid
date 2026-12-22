package com.lemuelinchrist.android.hymns.settings;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.util.Log;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.CheckBox;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.ColorInt;
import androidx.appcompat.app.AlertDialog;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.HymnsSqliteHelper;
import com.lemuelinchrist.android.hymns.style.BookColors;
import com.lemuelinchrist.android.hymns.style.BookIcons;
import com.lemuelinchrist.android.hymns.utils.Texts;

import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/**
 * The "Choose the languages to show" dialog of the Settings screen (its Hymn books row, and the drawer's
 * "Languages…" link): a list of every hymn book with its icon, colour picker button, and visibility tick.
 * Hidden books are saved under "disableLanguages", and custom per-book colours under "bookColor_<CODE>".
 */
public final class HymnBooksDialog {
    /** The preference that holds the hidden books (the name predates "Hymn books"). */
    public static final String HIDDEN_KEY = "disableLanguages";

    private static final int SWATCH_COLUMNS = 5;

    private HymnBooksDialog() {
    }

    /** Shows the dialog; {@code onSave} gets the new set of hidden books after OK (custom colours are saved too). */
    public static void show(Context context, Set<String> hidden, Consumer<Set<String>> onSave) {
        final HymnGroup[] groups = HymnGroup.values();
        final boolean[] shown = new boolean[groups.length];
        final Map<HymnGroup, Integer> pendingColors = new EnumMap<>(HymnGroup.class);
        for (int i = 0; i < groups.length; i++) {
            shown[i] = !hidden.contains(groups[i].name());
            pendingColors.put(groups[i], BookColors.customDayColor(context, groups[i]));
        }

        View content = LayoutInflater.from(context).inflate(R.layout.settings_hymn_books, null);
        ListView list = content.findViewById(R.id.hymnBookList);
        final BookAdapter adapter = new BookAdapter(context, groups, shown, pendingColors, countHymns(context));
        list.setAdapter(adapter);

        new AlertDialog.Builder(context)
                .setTitle(R.string.hymn_books_title)
                .setView(content)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(android.R.string.ok, (dialog, which) -> {
                    Set<String> newHidden = new HashSet<>();
                    for (int i = 0; i < groups.length; i++) {
                        if (!shown[i]) newHidden.add(groups[i].name());
                    }
                    if (newHidden.size() == groups.length) {
                        Toast.makeText(context, R.string.hymn_books_keep_one, Toast.LENGTH_LONG).show();
                        return;
                    }
                    BookColors.saveCustomColors(context, pendingColors);
                    onSave.accept(newHidden);
                })
                .show();
    }

    /** Shows a swatch palette dialog to pick a custom colour (or reset to default) for one hymn book. */
    private static void showColorPicker(Context context, HymnGroup group, @ColorInt int currentColor,
                                        Consumer<Integer> onChoose) {
        View content = LayoutInflater.from(context).inflate(R.layout.dialog_book_color, null);
        ImageView preview = content.findViewById(R.id.bookColorPreview);
        TextView nameView = content.findViewById(R.id.bookColorName);
        TextView statusView = content.findViewById(R.id.bookColorStatus);
        LinearLayout grid = content.findViewById(R.id.bookColorGrid);

        nameView.setText(group.getNativeName(context));
        final int[] selected = {currentColor};
        final ImageView[] checks = new ImageView[BookColors.PRESETS.length];

        Runnable refreshPreview = () -> {
            preview.setImageDrawable(BookIcons.drawable(context, group, selected[0]));
            boolean isDefault = selected[0] == group.getDayColor();
            statusView.setText(isDefault ? R.string.book_color_default_status : R.string.book_color_custom_status);
            for (int i = 0; i < BookColors.PRESETS.length; i++) {
                if (checks[i] != null) {
                    checks[i].setVisibility(BookColors.PRESETS[i].day == selected[0] ? View.VISIBLE : View.INVISIBLE);
                }
            }
        };

        float density = context.getResources().getDisplayMetrics().density;
        int swatchSize = Math.round(38 * density);
        int cellPad = Math.round(5 * density);
        int strokePx = Math.max(1, Math.round(1.5f * density));
        int checkSize = Math.round(20 * density);

        int count = BookColors.PRESETS.length;
        for (int rowStart = 0; rowStart < count; rowStart += SWATCH_COLUMNS) {
            LinearLayout row = new LinearLayout(context);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_HORIZONTAL);
            for (int col = 0; col < SWATCH_COLUMNS && rowStart + col < count; col++) {
                final int idx = rowStart + col;
                final int presetDay = BookColors.PRESETS[idx].day;

                FrameLayout cell = new FrameLayout(context);
                LinearLayout.LayoutParams cellLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
                cell.setLayoutParams(cellLp);
                cell.setPadding(cellPad, cellPad, cellPad, cellPad);

                FrameLayout circle = new FrameLayout(context);
                FrameLayout.LayoutParams circleLp = new FrameLayout.LayoutParams(swatchSize, swatchSize, Gravity.CENTER);
                circle.setLayoutParams(circleLp);

                GradientDrawable bg = new GradientDrawable();
                bg.setShape(GradientDrawable.OVAL);
                bg.setColor(presetDay);
                bg.setStroke(strokePx, 0x33000000);
                circle.setBackground(bg);

                ImageView check = new ImageView(context);
                check.setLayoutParams(new FrameLayout.LayoutParams(checkSize, checkSize, Gravity.CENTER));
                check.setImageResource(R.drawable.ic_check_24dp);
                check.setColorFilter(Color.WHITE);
                check.setVisibility(View.INVISIBLE);
                checks[idx] = check;
                circle.addView(check);

                cell.addView(circle);
                cell.setOnClickListener(v -> {
                    selected[0] = presetDay;
                    refreshPreview.run();
                });
                row.addView(cell);
            }
            grid.addView(row);
        }

        refreshPreview.run();

        new AlertDialog.Builder(context)
                .setTitle(R.string.book_color_title)
                .setView(content)
                .setNeutralButton(R.string.book_color_reset, (d, w) -> onChoose.accept(null))
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(android.R.string.ok, (d, w) ->
                        onChoose.accept(selected[0] == group.getDayColor() ? null : selected[0]))
                .show();
    }

    /** Number of hymns in each book, for the second line of each row. Empty if the database can't be read. */
    public static Map<String, Integer> countHymns(Context context) {
        Map<String, Integer> counts = new HashMap<>();
        HymnsSqliteHelper helper = HymnsSqliteHelper.getInstance(context);
        try (Cursor cursor = helper.openWritable()
                .rawQuery("select hymn_group, count(*) from hymns group by hymn_group", null)) {
            while (cursor.moveToNext()) counts.put(cursor.getString(0), cursor.getInt(1));
        } catch (Exception e) {
            Log.w(HymnBooksDialog.class.getSimpleName(), "Could not count hymns per book", e);
        } finally {
            helper.close();
        }
        return counts;
    }

    private static class BookAdapter extends ArrayAdapter<HymnGroup> {
        private final boolean[] shown;
        private final Map<HymnGroup, Integer> pendingColors;
        private final Map<String, Integer> counts;

        BookAdapter(Context context, HymnGroup[] groups, boolean[] shown,
                    Map<HymnGroup, Integer> pendingColors, Map<String, Integer> counts) {
            super(context, R.layout.settings_hymn_book_row, groups);
            this.shown = shown;
            this.pendingColors = pendingColors;
            this.counts = counts;
        }

        @Override
        public View getView(int position, View row, ViewGroup parent) {
            if (row == null) {
                row = LayoutInflater.from(getContext()).inflate(R.layout.settings_hymn_book_row, parent, false);
            }
            HymnGroup group = getItem(position);
            Context context = getContext();
            Integer custom = pendingColors.get(group);
            int effectiveColor = custom != null ? custom : group.getDayColor();

            ImageView icon = row.findViewById(R.id.hymnBookIcon);
            icon.setImageDrawable(BookIcons.drawable(context, group, effectiveColor));

            View.OnClickListener pickColor = v -> showColorPicker(context, group, effectiveColor, chosen -> {
                pendingColors.put(group, chosen);
                notifyDataSetChanged();
            });
            icon.setOnClickListener(pickColor);
            ImageButton colorBtn = row.findViewById(R.id.hymnBookColorBtn);
            colorBtn.setOnClickListener(pickColor);

            ((TextView) row.findViewById(R.id.hymnBookName)).setText(group.getNativeName(context));
            TextView count = row.findViewById(R.id.hymnBookCount);
            Integer hymns = counts.get(group.name());
            String subtitle = group.getSubtitle(context, hymns == null ? null
                    : Texts.quantity(context, R.plurals.hymns_count, hymns,
                    String.format(java.util.Locale.getDefault(), "%,d", hymns)));
            count.setVisibility(subtitle == null ? View.GONE : View.VISIBLE);
            count.setText(subtitle);
            ((CheckBox) row.findViewById(R.id.hymnBookShown)).setChecked(shown[position]);
            // The row itself takes the tap (not the ListView's item click, which never fired on some phones)
            row.setOnClickListener(v -> {
                shown[position] = !shown[position];
                notifyDataSetChanged();
            });
            return row;
        }
    }
}
