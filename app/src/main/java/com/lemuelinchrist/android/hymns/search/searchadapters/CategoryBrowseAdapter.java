package com.lemuelinchrist.android.hymns.search.searchadapters;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Typeface;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;
import com.lemuelinchrist.android.hymns.search.IndexViewHolder;
import com.lemuelinchrist.android.hymns.search.SearchActivity;
import com.lemuelinchrist.android.hymns.style.BookIcons;
import com.lemuelinchrist.android.hymns.style.ScriptFont;
import com.lemuelinchrist.android.hymns.utils.Texts;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Hymn Numbers tab's By category list (HYMNAL_SPEC.md §9.1.1): a book's main categories, each folded with its number of
 * hymns; open, its sub-categories as headings and the hymns under them. As the web app's By category page
 * ({@code categories()} in tools/web/src/db.js): the categories in the order the hymns, by number, first use them; each
 * hymn's category as its page shows it (from the parent when it has none); hymns without one under "Other". Unlike the web
 * app, the sub-category comes only with the category it belongs to (as on the hymn page), and the hymns without a
 * sub-category come first.
 */
public class CategoryBrowseAdapter extends RecyclerView.Adapter<RecyclerView.ViewHolder> {

    /** A hymn of the list. */
    public static class Hymn {
        final String id, group, line;

        Hymn(String id, String group, String line) {
            this.id = id;
            this.group = group;
            this.line = line;
        }
    }

    /** A main category and its sub-categories ("" for its hymns without one), in the order the hymns first use them. */
    public static class Category {
        /** the name shown, and the key of the open folds ({@link #NONE} for the hymns without a category) */
        public final String name, key;
        final Map<String, List<Hymn>> subs = new LinkedHashMap<>();
        public int count;

        Category(String name, String key) {
            this.name = name;
            this.key = key;
        }
    }

    /** The key of the hymns without a category: not a name, so a real category called "Other" stays apart. */
    static final String NONE = "\u0000none";

    private static final int HEADER = 0, SUB = 1, HYMN = 2;

    /** A book's categories, read from the database. */
    public static List<Category> load(HymnsDao dao, HymnGroup group, String other) {
        try (Cursor c = dao.getCategoryListOf(group)) {
            return group(c, other);
        }
    }

    /** The categories of the rows of {@code HymnsDao.getCategoryListOf} (a book's hymns by number). */
    public static List<Category> group(Cursor c, String other) {
        Map<String, Category> cats = new LinkedHashMap<>();
        int id = c.getColumnIndex("_id"), grp = c.getColumnIndex("hymn_group");
        int main = c.getColumnIndex("main_category"), sub = c.getColumnIndex("sub_category");
        while (c.moveToNext()) {
            String name = text(c.getString(main));
            boolean none = name.isEmpty();
            String key = none ? NONE : name;
            Category cat = cats.get(key);
            if (cat == null) cats.put(key, cat = new Category(none ? other : name, key));
            String s = none ? "" : text(c.getString(sub));
            List<Hymn> hymns = cat.subs.get(s);
            if (hymns == null) cat.subs.put(s, hymns = new ArrayList<>());
            hymns.add(new Hymn(c.getString(id), c.getString(grp), HymnsDao.line(c, "first_stanza_line")));
            cat.count++;
        }
        return new ArrayList<>(cats.values());
    }

    /**
     * Whether a book's categories are worth a By category list: some hymns have one, and they group (at most one category for
     * every four hymns). In several books the main_category column holds each hymn's title instead (a category per hymn):
     * there the list would be a wall of categories of one hymn each.
     */
    public static boolean worthBrowsing(List<Category> categories) {
        int hymns = 0, named = 0;
        for (Category c : categories) {
            hymns += c.count;
            if (!NONE.equals(c.key)) named++;
        }
        return named > 0 && named * 4 <= hymns;
    }

    private static String text(String s) {
        return s == null || s.trim().equals("null") ? "" : s.trim();
    }

    private final Context context;
    private final HymnGroup group;
    private final List<Category> categories;
    private final Set<String> open;
    private final List<Object> rows = new ArrayList<>();

    /** @param open the keys of the open categories: kept by the caller, so the folds stay as they were while the tab lives */
    public CategoryBrowseAdapter(Context context, HymnGroup group, List<Category> categories, Set<String> open) {
        this.context = context;
        this.group = group;
        this.categories = categories;
        this.open = open;
        build();
    }

    public HymnGroup group() {
        return group;
    }

    private void build() {
        rows.clear();
        for (Category cat : categories) {
            rows.add(cat);
            if (!open.contains(cat.key)) continue;
            // the hymns without a sub-category first, without a heading: after one they would look like its hymns
            List<Hymn> none = cat.subs.get("");
            if (none != null) rows.addAll(none);
            for (Map.Entry<String, List<Hymn>> sub : cat.subs.entrySet()) {
                if (sub.getKey().isEmpty()) continue;
                rows.add(sub.getKey());
                rows.addAll(sub.getValue());
            }
        }
    }

    private void toggle(Category cat) {
        if (!open.remove(cat.key)) open.add(cat.key);
        build();
        notifyDataSetChanged();
    }

    @Override
    public int getItemViewType(int position) {
        Object row = rows.get(position);
        return row instanceof Category ? HEADER : row instanceof String ? SUB : HYMN;
    }

    @Override
    public int getItemCount() {
        return rows.size();
    }

    @NonNull
    @Override
    public RecyclerView.ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        LayoutInflater inflater = LayoutInflater.from(context);
        if (viewType == HEADER) return new HeaderHolder(inflater.inflate(R.layout.category_header_row, parent, false));
        if (viewType == SUB) return new SubHolder(inflater.inflate(R.layout.category_sub_row, parent, false));
        return new IndexViewHolder(inflater.inflate(R.layout.recyclerview_hymn_list, parent, false));
    }

    @Override
    public void onBindViewHolder(@NonNull RecyclerView.ViewHolder holder, int position) {
        Object row = rows.get(position);
        if (holder instanceof HeaderHolder) {
            Category cat = (Category) row;
            HeaderHolder h = (HeaderHolder) holder;
            boolean isOpen = open.contains(cat.key);
            h.name.setText(cat.name);
            bold(h.name);
            h.count.setText(String.valueOf(cat.count));
            h.chevron.setRotation(isOpen ? 0 : -90);
            h.itemView.setContentDescription(Texts.quantity(context, 
                    isOpen ? R.plurals.browse_category_open : R.plurals.browse_category_closed, cat.count, cat.name, cat.count));
            h.itemView.setOnClickListener(v -> toggle(cat));
        } else if (holder instanceof SubHolder) {
            TextView name = ((SubHolder) holder).name;
            name.setText((String) row);
            bold(name);
        } else {
            Hymn hymn = (Hymn) row;
            IndexViewHolder h = (IndexViewHolder) holder;
            h.hymnNo = hymn.id;
            h.list_item.setText(hymn.id + " - " + (hymn.line == null ? "" : hymn.line));
            BookIcons.apply(h.imageView, hymn.group);
            ScriptFont.apply(h.list_item, hymn.id);
            h.itemView.setOnClickListener(v -> ((SearchActivity) context).createIntentAndExit(hymn.id));
        }
    }

    // the book's font (Nastaliq for Urdu), bold as the layouts have it: ScriptFont sets a plain typeface
    private void bold(TextView view) {
        ScriptFont.apply(view, group);
        view.setTypeface(view.getTypeface(), Typeface.BOLD);
    }

    static class HeaderHolder extends RecyclerView.ViewHolder {
        final TextView name, count;
        final ImageView chevron;

        HeaderHolder(View view) {
            super(view);
            name = view.findViewById(R.id.categoryName);
            count = view.findViewById(R.id.categoryCount);
            chevron = view.findViewById(R.id.categoryChevron);
        }
    }

    static class SubHolder extends RecyclerView.ViewHolder {
        final TextView name;

        SubHolder(View view) {
            super(view);
            name = view.findViewById(R.id.subCategoryName);
        }
    }
}
