package com.lemuelinchrist.android.hymns.search;

import android.database.Cursor;
import android.database.sqlite.SQLiteBlobTooBigException;
import android.database.sqlite.SQLiteDatabase;
import android.os.CancellationSignal;

import com.lemuelinchrist.android.hymns.HymnGroup;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Search tab's search over the {@code search} table ({@link com.lemuelinchrist.android.hymns.dao.SearchIndex}):
 * one result per hymn, every word (or "phrase in quotes") found somewhere in the hymn, best first. See
 * HYMNAL_SPEC.md §9.
 *
 * @since 2026-10-28
 */
public final class HymnSearch {

    /** Where a hymn matched, best first; the result list shows a line for why it matched unless it is FIRST. */
    public enum Where {FIRST, TITLE, CHORUS, SUBJECT, PEOPLE, MUSIC, LYRICS}

    public static final class Result {
        public final String id;
        public final HymnGroup group;
        public final int no;
        public final String line;
        public final Where where;
        final int score;

        Result(String id, HymnGroup group, int no, String line, Where where, int score) {
            this.id = id;
            this.group = group;
            this.no = no;
            this.line = line;
            this.where = where;
            this.score = score;
        }
    }

    /** What was typed: words and quoted phrases, in search form. */
    public static final class Query {
        public final List<String> terms;
        /** the whole query as one phrase, for ranking hymns that have the words together first */
        public final String phrase;

        Query(List<String> terms, String phrase) {
            this.terms = terms;
            this.phrase = phrase;
        }

        public boolean isEmpty() {
            return terms.isEmpty();
        }
    }

    private static final Pattern QUOTED = Pattern.compile("[\"“”„«»]([^\"“”„«»]*)[\"“”„«»]?");
    private static final Pattern HYMN_ID = Pattern.compile("^([A-Za-z]{1,3})\\s*-?\\s*(\\d+)$");
    private static final Pattern NUMBER = Pattern.compile("^#?(\\d+)$");

    private static final List<String> COLUMNS = Arrays.asList("first", "title", "chorus", "subject", "people", "music", "body");

    /** Hymns read at a time, so that each part fits well inside one 2 MB CursorWindow (a hymn is at most about 650 bytes). */
    private static final int PAGE = 1000, SMALLEST_PAGE = 50;

    private HymnSearch() {
    }

    public static Query parse(String typed) {
        List<String> terms = new ArrayList<>();
        StringBuilder rest = new StringBuilder();
        Matcher m = QUOTED.matcher(typed == null ? "" : typed);
        int last = 0;
        while (m.find()) {
            rest.append(typed, last, m.start()).append(' ');
            String phrase = SearchText.norm(m.group(1));
            if (!phrase.isEmpty() && !terms.contains(phrase)) terms.add(phrase);
            last = m.end();
        }
        if (typed != null) rest.append(typed.substring(last));
        for (String word : SearchText.norm(rest.toString()).split(" ")) {
            if (!word.isEmpty() && !terms.contains(word)) terms.add(word);
        }
        return new Query(terms, SearchText.norm(typed));
    }

    /**
     * The hymn ID that what was typed points to: a hymn ID ("NS 151", "e8") or a number in the current book ("8"),
     * or null.
     */
    public static String hymnIdOf(String typed, HymnGroup current) {
        String q = typed == null ? "" : typed.trim();
        Matcher m = HYMN_ID.matcher(q);
        if (m.matches()) {
            // the code is a book's, or one of the codes three books had before 2026-11 (MY, R, FY)
            String code = HymnGroup.currentCode(m.group(1));
            try {
                return code == null ? null : code + Integer.parseInt(m.group(2));
            } catch (NumberFormatException e) {
                return null;
            }
        }
        m = NUMBER.matcher(q);
        if (m.matches() && current != null) {
            try {
                return current.name() + Integer.parseInt(m.group(1));
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    public static boolean exists(SQLiteDatabase db, String id) {
        Cursor c = db.rawQuery("SELECT 1 FROM search WHERE id = ?", new String[]{id});
        try {
            return c.moveToFirst();
        } finally {
            c.close();
        }
    }

    /** Every hymn outside the hidden books that has all of the query's terms, best first. */
    public static List<Result> search(SQLiteDatabase db, Query query, HymnGroup current, Collection<String> hidden) {
        return search(db, query, current, hidden, null);
    }

    /** The same, finding the words only in one column ("music", "people", ...) of the search table; null: anywhere. */
    public static List<Result> search(SQLiteDatabase db, Query query, HymnGroup current, Collection<String> hidden,
                                      String column) {
        return search(db, query, current, hidden, column, null);
    }

    /** The same, cancelling early if {@code cancel} is triggered while scanning or scoring. */
    public static List<Result> search(SQLiteDatabase db, Query query, HymnGroup current, Collection<String> hidden,
                                      String column, CancellationSignal cancel) {
        List<Result> results = new ArrayList<>();
        if (query.isEmpty()) return results;
        if (cancel != null && cancel.isCanceled()) return results;

        List<String> args = new ArrayList<>();

        // Compute the lyrics rank (26 = phrase whole-word, 23 = all terms whole-word, 20 = substring/split) in SQLite
        // so the large body column never crosses the CursorWindow boundary.
        StringBuilder bodyRank = new StringBuilder("CASE ");
        if (!query.phrase.isEmpty()) {
            bodyRank.append("WHEN ");
            appendWholeWord(bodyRank, "body", query.phrase, args);
            bodyRank.append(" THEN 26 ");
        }
        boolean sameAsPhrase = query.terms.size() == 1 && query.terms.get(0).equals(query.phrase);
        if (!sameAsPhrase) {
            bodyRank.append("WHEN ");
            for (int i = 0; i < query.terms.size(); i++) {
                if (i > 0) bodyRank.append(" AND ");
                appendWholeWord(bodyRank, "body", query.terms.get(i), args);
            }
            bodyRank.append(" THEN 23 ");
        }
        bodyRank.append("ELSE 20 END");

        // Skip hidden books first so SQLite never scans their lyrics, then use instr() on the already-normalized
        // lowercase columns (and exact space-bounded whole-word checks for 1-2 char terms).
        StringBuilder where = new StringBuilder();
        if (hidden != null && !hidden.isEmpty()) {
            where.append("grp NOT IN (");
            boolean first = true;
            for (String group : hidden) {
                if (!first) where.append(", ");
                where.append("?");
                args.add(group);
                first = false;
            }
            where.append(")");
        }
        for (String term : query.terms) {
            if (where.length() > 0) where.append(" AND ");
            boolean shortWord = isShortWord(term);
            String needle = shortWord ? " " + term + " " : term;
            if (column != null) {
                if (!COLUMNS.contains(column)) throw new IllegalArgumentException(column);
                appendMatch(where, column, shortWord, needle, args);
                continue;
            }
            where.append("(");
            for (int i = 0; i < COLUMNS.size(); i++) {
                if (i > 0) where.append(" OR ");
                appendMatch(where, COLUMNS.get(i), shortWord, needle, args);
            }
            where.append(")");
        }

        String sql = "SELECT id, grp, no, line, first, chorus, subject, people, music, title, " + bodyRank
                + ", rowid FROM search WHERE (" + where + ") AND rowid > ";
        String[] values = args.toArray(new String[0]);
        // In parts: a common word finds 15,000 hymns, more than one CursorWindow holds, and on some phones filling the
        // next window fails with SQLiteBlobTooBigException. A part that still fails is read again as smaller ones.
        long last = Long.MIN_VALUE;
        int page = PAGE;
        while (true) {
            List<Result> part = new ArrayList<>();
            long partLast = last;
            int rows = 0;
            try (Cursor c = db.rawQuery(sql + last + " ORDER BY rowid LIMIT " + page, values, cancel)) {
                while (c.moveToNext()) {
                    if (cancel != null && cancel.isCanceled()) return Collections.emptyList();
                    rows++;
                    partLast = c.getLong(11);
                    Result r = result(query, c);
                    if (r != null) part.add(r);
                }
            } catch (SQLiteBlobTooBigException e) {
                if (page <= SMALLEST_PAGE) throw e;
                page = Math.max(SMALLEST_PAGE, page / 4);
                continue;
            }
            results.addAll(part);
            last = partLast;
            if (rows < page) break;
        }
        if (cancel != null && cancel.isCanceled()) return Collections.emptyList();

        Collections.sort(results, (a, b) -> {
            if (a.score != b.score) return b.score - a.score;
            if ((a.group == current) != (b.group == current)) return a.group == current ? -1 : 1;
            if (a.group != b.group) return a.group.ordinal() - b.group.ordinal();
            return a.no - b.no;
        });
        return results;
    }

    // the hymn of a row of search(), scored; null for a book this version doesn't know
    private static Result result(Query query, Cursor c) {
        HymnGroup group;
        try {
            group = HymnGroup.valueOf(c.getString(1));
        } catch (IllegalArgumentException e) {
            return null;
        }
        int[] score = score(query, c.getString(4), c.getString(5), c.getString(6), c.getString(7),
                c.getString(8), c.getString(9), c.getInt(10));
        return new Result(c.getString(0), group, c.getInt(2), c.getString(3), Where.values()[score[1]], score[0]);
    }

    private static void appendMatch(StringBuilder sql, String col, boolean shortWord, String needle, List<String> args) {
        if (shortWord) {
            sql.append("instr(' ' || ").append(col).append(" || ' ', ?) > 0");
        } else {
            sql.append("instr(").append(col).append(", ?) > 0");
        }
        args.add(needle);
    }

    private static void appendWholeWord(StringBuilder sql, String col, String term, List<String> args) {
        if (term.indexOf(' ') >= 0) {
            sql.append("instr(' ' || replace(").append(col).append(", ' | ', ' ') || ' ', ?) > 0");
        } else {
            sql.append("instr(' ' || ").append(col).append(" || ' ', ?) > 0");
        }
        args.add(" " + term + " ");
    }

    /**
     * {score, Where}: the first line starts with the words together; has them together; the title starts with them, has them together; the chorus line has them
     * together; all words in the first line, then in the chorus line; in the subject, then author/composer, then
     * key/tune; in the lyrics, the words together, then as whole words, then as parts of words.
     */
    static int[] score(Query q, String first, String chorus, String subject, String people, String music,
                       String title, int bodyRank) {
        String phrase = q.phrase;
        if (!phrase.isEmpty() && !isShortWord(phrase)) {
            if (first.startsWith(phrase)) return new int[]{100, Where.FIRST.ordinal()};
            if (first.contains(phrase)) return new int[]{90, Where.FIRST.ordinal()};
            if (title.startsWith(phrase)) return new int[]{95, Where.TITLE.ordinal()};
            if (title.contains(phrase)) return new int[]{85, Where.TITLE.ordinal()};
            if (chorus.contains(phrase)) return new int[]{80, Where.CHORUS.ordinal()};
        }
        if (hasAll(first, q.terms)) return new int[]{70, Where.FIRST.ordinal()};
        if (hasAll(title, q.terms)) return new int[]{65, Where.TITLE.ordinal()};
        if (hasAll(chorus, q.terms)) return new int[]{60, Where.CHORUS.ordinal()};
        if (hasAll(subject, q.terms)) return new int[]{50, Where.SUBJECT.ordinal()};
        if (hasAll(people, q.terms)) return new int[]{40, Where.PEOPLE.ordinal()};
        if (hasAll(music, q.terms)) return new int[]{30, Where.MUSIC.ordinal()};
        return new int[]{bodyRank, Where.LYRICS.ordinal()};
    }

    private static boolean hasAll(String text, List<String> terms) {
        if (text == null || text.isEmpty()) return false;
        for (String t : terms) if (!found(text, t)) return false;
        return true;
    }

    /**
     * A word of one or two letters in a script that puts spaces between words ("c", "o", "de") only counts as a
     * whole word: as part of a word it is in nearly every hymn ("c major" found 9,055). Longer words, phrases and
     * Chinese, Japanese, Korean or Tamil text count anywhere, as parts of words.
     */
    public static boolean isShortWord(String term) {
        if (term.length() > 2 || term.indexOf(' ') >= 0) return false;
        for (int i = 0; i < term.length(); i++) {
            char ch = term.charAt(i);
            if (Character.isDigit(ch)) continue;
            Character.UnicodeScript script = Character.UnicodeScript.of(ch);
            if (script != Character.UnicodeScript.LATIN && script != Character.UnicodeScript.GREEK
                    && script != Character.UnicodeScript.CYRILLIC) return false;
        }
        return true;
    }

    /** Whether text in search form has the term: anywhere, or as a whole word if it is a short word. */
    public static boolean found(String text, String term) {
        if (text == null) return false;
        if (!isShortWord(term)) return text.contains(term);
        return (" " + text.replace(" | ", " ") + " ").contains(" " + term + " ");
    }
}
