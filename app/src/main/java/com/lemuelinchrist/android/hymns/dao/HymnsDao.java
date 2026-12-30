package com.lemuelinchrist.android.hymns.dao;

import android.content.Context;
import android.database.Cursor;
import android.database.SQLException;
import android.database.sqlite.SQLiteDatabase;
import android.util.Log;
import com.lemuelinchrist.android.hymns.HymnDrawer;
import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudCatalog;
import com.lemuelinchrist.android.hymns.content.soundcloud.SoundCloudPlayer;
import com.lemuelinchrist.android.hymns.entities.Hymn;
import com.lemuelinchrist.android.hymns.entities.HymnTune;
import com.lemuelinchrist.android.hymns.entities.Recording;
import com.lemuelinchrist.android.hymns.entities.Stanza;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Created by lemuelcantos on 24/7/13.
 */
public class HymnsDao {
    private final Context context;

    public static enum HymnFields {
        _id, hymn_group, first_stanza_line, first_chorus_line, main_category, sub_category, meter, author,
        composer, time, key, tune, no, parent_hymn, verse, related, new_tune, title
    }

    public static enum StanzaFields {
        parent_hymn, no, text, note, ID
    }

    private SQLiteDatabase database;
    private HymnsSqliteHelper dbHelper;
    private boolean opened;

    public HymnsDao(Context context) {
        this.context = context;
        dbHelper = HymnsSqliteHelper.getInstance(context);
    }

    public void open() throws SQLException {
        if (!opened) {
            database = dbHelper.openWritable();
            opened = true;
        }
    }

    public void close() {
        if (opened) {
            opened = false;
            dbHelper.close();
        }
    }

    /** What a list shows for a first line: the line, then " (New Tune)" for a New Tune (the data has no such text). */
    public static String tagged(String line, boolean newTune) {
        return newTune && line != null && !line.trim().isEmpty() ? line + " (New Tune)" : line;
    }

    /** The first line (or any line column) of a list row, with " (New Tune)" when the row's new_tune is 1. */
    public static String line(Cursor cursor, String column) {
        int tag = cursor.getColumnIndex(HymnFields.new_tune.toString());
        return tagged(cursor.getString(cursor.getColumnIndex(column)), tag >= 0 && cursor.getInt(tag) == 1);
    }

    // the first stanza and chorus lines of one book, alphabetically (the Search tab's First Lines list)
    public Cursor getFirstLinesOf(HymnGroup hymnGroup) {
        String fromClause = "(select first_stanza_line as stanza_chorus, no, _id, hymn_group, new_tune from hymns where stanza_chorus NOT NULL and stanza_chorus != '' \n" +
                "union\n" +
                "select first_chorus_line as stanza_chorus, no, _id, hymn_group, new_tune from hymns where stanza_chorus NOT NULL and stanza_chorus != '' ) ";

        String orderBy = sortKey("stanza_chorus");

        String sql = QueryBuilder.newInstance(context, fromClause)
                .showOnlyOneHymnGroup(hymnGroup.name())
                .orderBy(orderBy)
                .build();
        return database.rawQuery(sql, null);
    }

    public Cursor getByHymnNo(HymnGroup hymnGroup, String filter) {
        QueryBuilder builder = QueryBuilder.newInstance(context, "hymns");
        if (filter == null || filter.trim().isEmpty()) {
            builder.showOnlyOneHymnGroup(hymnGroup.name())
                    .orderBy("CAST(no as decimal)");
        } else {
            builder.excludeDisabledHymnGroups()
                    .addFilter("no", filter)
                    .orderByNumberThenBooks(HymnDrawer.booksByRecency(context, hymnGroup));
        }
        return database.rawQuery(builder.build(), null);
    }

    public ArrayList<String> getArrayByHymnNo(HymnGroup hymnGroup) {
        ArrayList<String> hymnArray = new ArrayList<>();
        try (Cursor cursor = getByHymnNo(hymnGroup, null)) {
            int col = cursor.getColumnIndex(HymnFields.no.toString());
            while (cursor.moveToNext()) {
                hymnArray.add(cursor.getString(col).trim());
            }
        }
        return hymnArray;
    }

    // sorts a line or a name by its first letter: leading spaces and quote marks don't count
    private static String sortKey(String column) {
        return "lower(trim(" + column + ", ' \"''\u201c\u201d\u2018\u2019\u00ab\u00bb\u201e\u00bf\u00a1'))";
    }

    // the hymns as their pages show them: a column a hymn leaves empty comes from its parent, grandparent... (see get)
    static final String HYMNS_WITH_PARENTS = hymnsWithParents(4);

    private static String hymnsWithParents(int generations) {
        StringBuilder sql = new StringBuilder("(select h._id, h.hymn_group, h.no, h.first_stanza_line,"
                + " h.first_chorus_line, h.new_tune");
        for (String column : new String[]{"author", "main_category"}) {
            sql.append(", coalesce(nullif(h.").append(column).append(", '')");
            for (int g = 1; g <= generations; g++) {
                sql.append(", nullif(p").append(g).append(".").append(column).append(", '')");
            }
            sql.append(") as ").append(column);
        }
        // a New Tune of a hymn with another tune keeps its own music: no composer, key or tune from the parent
        for (String column : new String[]{"composer", "key", "tune"}) {
            sql.append(", coalesce(nullif(h.").append(column).append(", '')");
            StringBuilder crossed = new StringBuilder();
            for (int g = 1; g <= generations; g++) {
                String child = g == 1 ? "h" : "p" + (g - 1);
                String p = "p" + g;
                if (crossed.length() > 0) crossed.append(" or ");
                crossed.append("(").append(p).append("._id is not null and ifnull(").append(child)
                        .append(".new_tune, 0) = 1 and ifnull(").append(p).append(".new_tune, 0) != 1)");
                sql.append(", case when not (").append(crossed).append(") then nullif(")
                        .append(p).append(".").append(column).append(", '') end");
            }
            sql.append(") as ").append(column);
        }
        // the sub-category comes with the subject it belongs to
        sql.append(", case when nullif(h.main_category, '') is not null then h.sub_category");
        for (int g = 1; g <= generations; g++) {
            String p = "p" + g;
            sql.append(" when nullif(").append(p).append(".main_category, '') is not null then ").append(p)
                    .append(".sub_category");
        }
        sql.append(" end as sub_category from hymns h");
        for (int g = 1; g <= generations; g++) {
            String child = g == 1 ? "h" : "p" + (g - 1);
            sql.append(" left join hymns p").append(g).append(" on p").append(g).append("._id = ").append(child)
                    .append(".parent_hymn");
        }
        return sql.append(") ").toString();
    }

    // the hymns of one book that have an author or composer, by name (the Search tab's Authors list)
    public Cursor getAuthorsOf(HymnGroup hymnGroup) {
        String sql = QueryBuilder.newInstance(context, HYMNS_WITH_PARENTS)
                .showOnlyOneHymnGroup(hymnGroup.name())
                .addCondition("(ifnull(author, '') != '' OR ifnull(composer, '') != '')")
                // by the name shown: hymns with no author are listed as "Unknown", by composer
                .orderBy("ifnull(nullif(" + sortKey("author") + ", ''), 'unknown') COLLATE LOCALIZED, "
                        + sortKey("composer"))
                .build();
        return database.rawQuery(sql, null);
    }

    // the hymns of one book that have a key or tune, by tune (the Search tab's Tunes list)
    public Cursor getTunesOf(HymnGroup hymnGroup) {
        String sql = QueryBuilder.newInstance(context, HYMNS_WITH_PARENTS)
                .excludeNullOnColumn("key")
                .excludeNullOnColumn("tune")
                .showOnlyOneHymnGroup(hymnGroup.name())
                .orderBy("tune")
                .build();
        return database.rawQuery(sql, null);
    }

    // the hymns of one book that have a subject (the Search tab's Subjects list)
    public Cursor getSubjectsOf(HymnGroup hymnGroup) {
        String sql = QueryBuilder.newInstance(context, HYMNS_WITH_PARENTS)
                .excludeNullOnColumn("main_category")
                .showOnlyOneHymnGroup(hymnGroup.name())
                .build();
        return database.rawQuery(sql, null);
    }

    // every hymn of one book by number, with its subject as its page shows it (the Hymn Numbers tab's By category list)
    public Cursor getCategoryListOf(HymnGroup hymnGroup) {
        return database.rawQuery(CATEGORY_LIST, new String[]{hymnGroup.name()});
    }

    static final String CATEGORY_LIST = "select _id, hymn_group, no, first_stanza_line, new_tune, main_category, sub_category from "
            + HYMNS_WITH_PARENTS + " where hymn_group = ? order by CAST(no as decimal)";

    private Cursor getByKeyOrTune(String filter) {
        String sql = QueryBuilder.newInstance(context, "hymns")
                .excludeNullOnColumn("key")
                .excludeNullOnColumn("tune")
                .excludeDisabledHymnGroups()
                .addFilter("first_stanza_line", filter)
                .addStricterFilter("key", filter)
                .addStricterFilter("tune", filter)
                .orderBy("tune")
                .build();
        return database.rawQuery(sql, null);
    }

    /** The links of one kind ("piano") of a hymn, in order, from the link table: {label, url}. Not its parent's. */
    public ArrayList<String[]> getLinks(String hymnId, String kind) {
        ArrayList<String[]> links = new ArrayList<>();
        try (Cursor cursor = database.rawQuery("select label, url from link where hymn_id = ? and kind = ? order by n_order",
                new String[]{hymnId, kind})) {
            while (cursor.moveToNext()) {
                links.add(new String[]{cursor.getString(0), cursor.getString(1)});
            }
            return links;
        } catch (Exception e) {
            return links;
        }
    }

    /**
     * Sung YouTube and SoundCloud recordings of a hymn itself (not its parent's), in {@code n_order} (SoundCloud before YouTube on ties).
     * The link table has the publisher in {@code label}, the album in {@code album} and {@code instrumental} (NULL/0 for sung).
     */
    public ArrayList<Recording> getRecordings(String hymnId) {
        ArrayList<Recording> recordings = new ArrayList<>();
        try (Cursor cursor = database.rawQuery("select kind, label, album, instrumental, url, artist from link where hymn_id = ?"
                + " and kind in ('youtube', 'soundcloud') and ifnull(instrumental, 0) = 0 order by n_order, kind", new String[]{hymnId})) {
            while (cursor.moveToNext()) {
                recordings.add(new Recording(cursor.getString(0), cursor.getString(1), cursor.getString(2),
                        cursor.getInt(3) == 1, cursor.getString(4), cursor.getString(5)));
            }
        } catch (Exception e) {
            // none then
        }
        return recordings;
    }

    /**
     * The SoundCloud recordings of an album (the same album and artist in the link table), for the SoundCloud bar's
     * queue (SoundCloudPlayer.queueFor). Empty for a recording with no album.
     */
    public ArrayList<SoundCloudPlayer.Track> getAlbumTracks(String album, String artist) {
        if (album == null || album.trim().isEmpty()) return new ArrayList<>();
        return soundCloudTracks("l.album = ? and ifnull(l.artist, '') = ?", album.trim(), artist == null ? "" : artist.trim());
    }

    /**
     * Everything the app links of the artist of a recording with no album, in an album or not: the recordings with the
     * same artist name, or, when the link names no artist (most links a book's editor chose), those of the same
     * SoundCloud account. The name goes first because one account can hold many singers' recordings (hymnstream).
     */
    public ArrayList<SoundCloudPlayer.Track> getArtistTracks(String url, String artist) {
        if (artist != null && !artist.trim().isEmpty()) return soundCloudTracks("l.artist = ?", artist.trim());
        String account = SoundCloudPlayer.accountOf(url);
        if (account.isEmpty()) return new ArrayList<>();
        return soundCloudTracks("substr(l.url, 1, length(?1)) = ?1", account);
    }

    /**
     * Sung SoundCloud recordings, each once with every hymn it is linked to, in hymn order. One the link table has no
     * title for is named after its hymn.
     */
    private ArrayList<SoundCloudPlayer.Track> soundCloudTracks(String where, String... args) {
        ArrayList<SoundCloudPlayer.Track> tracks = new ArrayList<>();
        LinkedHashMap<String, List<String>> hymns = new LinkedHashMap<>();
        Map<String, String[]> about = new HashMap<>();
        try (Cursor cursor = database.rawQuery("select l.hymn_id, l.url, coalesce(nullif(trim(l.track), ''),"
                + " nullif(trim(h.title), ''), h.first_stanza_line), l.artist from link l left join hymns h on h._id = l.hymn_id"
                + " where l.kind = 'soundcloud' and ifnull(l.instrumental, 0) = 0 and " + where + " order by l.hymn_id", args)) {
            while (cursor.moveToNext()) {
                String url = cursor.getString(1) == null ? "" : cursor.getString(1).trim();
                if (url.isEmpty()) continue;
                List<String> ids = hymns.get(url);
                if (ids == null) {
                    ids = new ArrayList<>();
                    hymns.put(url, ids);
                    about.put(url, new String[]{cursor.getString(2), cursor.getString(3)});
                }
                if (!ids.contains(cursor.getString(0))) ids.add(cursor.getString(0));
            }
        } catch (Exception e) {
            // none then
        }
        for (Map.Entry<String, List<String>> e : hymns.entrySet()) {
            String[] a = about.get(e.getKey());
            tracks.add(new SoundCloudPlayer.Track(e.getKey(), e.getValue(), a[0], a[1]));
        }
        return tracks;
    }

    /**
     * All sung SoundCloud recordings in the database (never YouTube, never instrumentals), grouped into albums and
     * SoundCloud accounts for the Recordings tab. Recordings linked only to disabled hymn books are omitted.
     */
    public SoundCloudCatalog getSoundCloudCatalog(Set<String> disabledLanguages) {
        ArrayList<SoundCloudCatalog.Row> rows = new ArrayList<>();
        try (Cursor cursor = database.rawQuery(
                "select l.hymn_id, l.url, l.album, l.artist, l.label,"
                        + " coalesce(nullif(trim(l.track), ''), nullif(trim(h.title), ''), h.first_stanza_line),"
                        + " h.first_stanza_line, h.hymn_group"
                        + " from link l left join hymns h on h._id = l.hymn_id"
                        + " where l.kind = 'soundcloud' and ifnull(l.instrumental, 0) = 0"
                        + " order by l.hymn_id, l.id", null)) {
            while (cursor.moveToNext()) {
                rows.add(new SoundCloudCatalog.Row(
                        cursor.getString(0), cursor.getString(1), cursor.getString(2), cursor.getString(3),
                        cursor.getString(4), cursor.getString(5), cursor.getString(6), cursor.getString(7)));
            }
        } catch (Exception e) {
            // none then
        }
        java.util.HashMap<String, String> albumArt = new java.util.HashMap<>();
        java.util.HashMap<String, String> accountArt = new java.util.HashMap<>();
        try (Cursor cursor = database.rawQuery("select kind, key, url from soundcloud_art", null)) {
            while (cursor.moveToNext()) {
                String kind = cursor.getString(0);
                String key = cursor.getString(1);
                String url = cursor.getString(2);
                if ("album".equals(kind)) albumArt.put(key, url);
                else if ("account".equals(kind)) accountArt.put(key, url);
            }
        } catch (Exception e) {
            // older DB without soundcloud_art
        }
        java.util.HashMap<String, String> albumPlaylists = new java.util.HashMap<>();
        try (Cursor cursor = database.rawQuery("select account, album, url from soundcloud_playlist", null)) {
            while (cursor.moveToNext()) {
                String account = cursor.getString(0);
                String album = cursor.getString(1);
                String url = cursor.getString(2);
                if (account != null && album != null && url != null) {
                    albumPlaylists.put(account.toLowerCase(java.util.Locale.ROOT) + "\0" + album, url);
                }
            }
        } catch (Exception e) {
            // older DB without soundcloud_playlist
        }
        return SoundCloudCatalog.build(rows, disabledLanguages, albumArt, accountArt, albumPlaylists);
    }

    /** The SoundCloud playlist (/sets/) URL of a linked album, or "" when none is known. */
    public String getAlbumPlaylistUrl(String accountOrUrl, String album) {
        if (album == null || album.trim().isEmpty() || accountOrUrl == null || accountOrUrl.trim().isEmpty()) return "";
        String raw = accountOrUrl.trim();
        String account = raw.contains("://") ? SoundCloudCatalog.extractHandle(raw)
                : (raw.startsWith("@") ? raw.substring(1) : raw);
        account = account.toLowerCase(java.util.Locale.ROOT);
        if (account.isEmpty()) return "";
        try (Cursor cursor = database.rawQuery(
                "select url from soundcloud_playlist where account = ? and album = ?",
                new String[]{account, album.trim()})) {
            if (cursor.moveToFirst()) {
                String url = cursor.getString(0);
                return url == null ? "" : url.trim();
            }
        } catch (Exception e) {
            // older DB without soundcloud_playlist
        }
        return "";
    }

    /**
     * Universal instrumental recordings for a tune code (in {@code n_order}, SoundCloud before YouTube on ties).
     * Instrumental links are keyed by trimmed tune code in {@code link.hymn_id}, shared across all languages.
     */
    public ArrayList<Recording> getInstrumentals(String tune) {
        ArrayList<Recording> instrumentals = new ArrayList<>();
        if (tune == null) return instrumentals;
        String t = tune.trim();
        if (t.isEmpty() || "0".equals(t)) return instrumentals;
        try (Cursor cursor = database.rawQuery("select kind, label, album, instrumental, url, artist from link where hymn_id = ?"
                + " and kind in ('youtube', 'soundcloud') and instrumental = 1 order by n_order, kind", new String[]{t})) {
            while (cursor.moveToNext()) {
                instrumentals.add(new Recording(cursor.getString(0), cursor.getString(1), cursor.getString(2),
                        cursor.getInt(3) == 1, cursor.getString(4), cursor.getString(5)));
            }
        } catch (Exception e) {
            // none then
        }
        return instrumentals;
    }

    /** The ids of the New Tunes of a hymn (the hymns that have it as parent and are marked new_tune), in number order. */
    public ArrayList<String> getNewTunes(String hymnId) {
        ArrayList<String> ids = new ArrayList<>();
        try (Cursor cursor = database.rawQuery("select _id from hymns where parent_hymn = ? and new_tune = 1 and hymn_group = 'BF'"
                + " order by cast(no as integer)", new String[]{hymnId})) {
            while (cursor.moveToNext()) ids.add(cursor.getString(0));
        } catch (Exception e) {
            // none then
        }
        return ids;
    }

    /**
     * The links of one kind of a hymn, else those of its parent (a translation shows its parent's piano videos). A New Tune
     * never takes its parent's: they play the parent's tune ({@link #startsOwnTune}).
     */
    public ArrayList<String[]> getLinksOrParent(String hymnId, String parentId, String kind) {
        ArrayList<String[]> links = getLinks(hymnId, kind);
        return links.isEmpty() && !startsOwnTune(hymnId) ? getLinks(parentId, kind) : links;
    }

    /**
     * True for a New Tune whose parent is not one (a BF New Tune of an English hymn), or a child hymn whose own tune
     * differs from its parent's tune: its tune, sheet music, piano videos and recordings never come from the parent,
     * which has another tune. A translation of a New Tune is marked new_tune too, but its parent is the New Tune, so
     * it still borrows from it.
     */
    public boolean startsOwnTune(String hymnId) {
        try (Cursor cursor = database.rawQuery(
                "select (h.new_tune = 1 and p._id is not null and ifnull(p.new_tune, 0) != 1)"
                        + " or (p._id is not null"
                        + " and trim(ifnull(h.tune, '')) not in ('', '0')"
                        + " and trim(ifnull(p.tune, '')) not in ('', '0')"
                        + " and trim(h.tune) != trim(p.tune)"
                        + " and trim(h.tune) not like trim(p.tune) || '%'"
                        + " and trim(p.tune) not like trim(h.tune) || '%')"
                        + " from hymns h left join hymns p on p._id = h.parent_hymn where h._id = ?",
                new String[]{hymnId})) {
            return cursor.moveToFirst() && cursor.getInt(0) == 1;
        } catch (Exception e) {
            return false;
        }
    }

    /** Whether two non-empty tune codes represent different melodies (ignoring prefix-length differences). */
    private static boolean tunesDiffer(String a, String b) {
        String ta = a == null ? "" : a.trim();
        String tb = b == null ? "" : b.trim();
        if (ta.isEmpty() || ta.equals("0") || tb.isEmpty() || tb.equals("0")) return false;
        return !ta.equals(tb) && !ta.startsWith(tb) && !tb.startsWith(ta);
    }

    /** Extra tunes (alternates and New Tunes) registered directly for {@code hymnId} in {@code hymn_tunes}. */
    public ArrayList<HymnTune> getExtraTunesForHymn(String hymnId) {
        ArrayList<HymnTune> out = new ArrayList<>();
        if (isEmpty(hymnId)) return out;
        try (Cursor cursor = database.rawQuery(
                "select sheet, kind, ord, tune, name from hymn_tunes where hymn_id = ?"
                        + " order by case kind when 'alternate' then 1 else 2 end, ord, hymn_id, sheet",
                new String[]{hymnId})) {
            while (cursor.moveToNext()) {
                out.add(new HymnTune(cursor.getString(0), cursor.getString(1), cursor.getInt(2),
                        cursor.getString(3), cursor.getString(4)));
            }
        } catch (Exception e) {
            // table absent in older test schemas
        }
        return out;
    }

    /**
     * Finds the best existing sheet matching {@code hymn}'s own tune code (used when {@code ownTune} is true and the
     * hymn has no own sheet). Checks both {@code hymns.tune} and {@code hymn_tunes.tune}.
     */
    private String findSheetByTune(Hymn hymn) {
        String tune = hymn.getTune();
        if (isEmpty(tune) || "0".equals(tune)) return null;
        String grp = hymn.getGroup();
        String twinId = "Z".equals(grp) ? "C" + hymn.getNo() : ("ZS".equals(grp) ? "CS" + hymn.getNo() : null);
        boolean isChinese = "C".equals(grp) || "CS".equals(grp) || "Z".equals(grp) || "ZS".equals(grp);
        String parentId = hymn.getParentHymn();
        String bestId = null;
        int bestRank = Integer.MAX_VALUE;
        int bestNo = Integer.MAX_VALUE;
        try (Cursor cursor = database.rawQuery(
                "select _id, hymn_group, no, parent_hymn from hymns where trim(tune) = ? and _id != ?",
                new String[]{tune, hymn.getHymnId()})) {
            while (cursor.moveToNext()) {
                String cid = cursor.getString(0);
                if (!hymn.hasSheetMusic(cid)) continue;
                String cgrp = cursor.getString(1);
                String cnoStr = cursor.getString(2);
                String cparent = cursor.getString(3);
                int rank;
                if (cid.equals(twinId)) {
                    rank = 0;
                } else if ("BF".equals(cgrp) && !isEmpty(parentId) && parentId.equals(cparent)) {
                    rank = 1;
                } else if (isChinese) {
                    if ("C".equals(cgrp) || "CS".equals(cgrp)) rank = 2;
                    else if ("BF".equals(cgrp)) rank = 3;
                    else if ("E".equals(cgrp)) rank = 4;
                    else if ("NS".equals(cgrp)) rank = 5;
                    else rank = 6;
                } else {
                    if ("E".equals(cgrp)) rank = 2;
                    else if ("BF".equals(cgrp)) rank = 3;
                    else if ("NS".equals(cgrp)) rank = 4;
                    else if ("CH".equals(cgrp)) rank = 5;
                    else if ("C".equals(cgrp) || "CS".equals(cgrp)) rank = 6;
                    else rank = 7;
                }
                int cno = Integer.MAX_VALUE;
                try {
                    cno = Integer.parseInt(cnoStr);
                } catch (Exception ignored) {
                }
                if (rank < bestRank || (rank == bestRank && cno < bestNo)) {
                    bestRank = rank;
                    bestNo = cno;
                    bestId = cid;
                }
            }
        } catch (Exception e) {
            Log.e(HymnsDao.class.getName(), "Error finding sheet by tune for " + hymn.getHymnId(), e);
        }
        // Also check alternate/new tunes in hymn_tunes (e.g. a song adopting an alternate tune that no hymn uses as its main tune)
        try (Cursor cursor = database.rawQuery(
                "select sheet, kind, ord from hymn_tunes where trim(tune) = ? and hymn_id != ?"
                        + " order by case kind when 'alternate' then 1 else 2 end, ord, hymn_id, sheet",
                new String[]{tune, hymn.getHymnId()})) {
            while (cursor.moveToNext()) {
                String sheet = cursor.getString(0);
                if (!hymn.hasSheetMusic(sheet)) continue;
                int rank = 8;            // after every hymn that has this tune as its own: an alternate tune only when no hymn does
                int ord = cursor.getInt(2);
                if (rank < bestRank || (rank == bestRank && ord < bestNo)) {
                    bestRank = rank;
                    bestNo = ord;
                    bestId = sheet;
                }
            }
        } catch (Exception ignored) {
            // table absent in older test schemas
        }
        return bestId;
    }

    /**
     * The nearest hymn above this one (its parent, the parent's parent, ...) that has sung YouTube or SoundCloud links of its
     * own, or null. A hymn with no such links of its own shows that hymn's. The search stops at a New Tune
     * ({@link #startsOwnTune}): the hymns above it sing another tune.
     */
    public String getLinkedAncestor(String parentId) {
        String id = parentId;
        for (int depth = 0; depth < 5 && id != null && !id.isEmpty(); depth++) {
            try (Cursor cursor = database.rawQuery(
                    "select 1 from link where hymn_id = ? and kind in ('youtube', 'soundcloud') and ifnull(instrumental, 0) = 0 limit 1",
                    new String[]{id})) {
                if (cursor.moveToFirst()) return id;
            }
            if (startsOwnTune(id)) return null;
            try (Cursor cursor = database.rawQuery("select parent_hymn from hymns where _id = ?", new String[]{id})) {
                id = cursor.moveToFirst() ? cursor.getString(0) : null;
            }
        }
        return null;
    }

    public List<Hymn> getHymnsWithSimilarTune(Hymn targetHymn) {
        ArrayList<Hymn> hymns = new ArrayList<>();
        if(targetHymn.getTune()==null || targetHymn.getTune().isEmpty()) {
            return hymns;
        }
        try (Cursor cursor = getByKeyOrTune(targetHymn.getTune())) {
            int idCol = cursor.getColumnIndex("_id");
            while (cursor.moveToNext()) {
                String hymnId = cursor.getString(idCol);
                Hymn hymn = get(hymnId);
                if (hymn == null) continue;
                // only the current Hymn Group and non Big Hymns can be added to list
                if(!hymn.getHymnGroup().isBigHymnLanguage() || hymn.getHymnGroup().equals(targetHymn.getHymnGroup())) {
                    if(!hymns.contains(hymn)) {
                        hymns.add(hymn);
                    }
                } else {
                    String relatedHymnId = hymn.getRelatedHymnOf(targetHymn.getHymnGroup());
                    if(relatedHymnId!=null) {
                        Hymn related = get(relatedHymnId);
                        if (related != null) hymn = related;
                    }
                    if(!hymns.contains(hymn)) {
                        hymns.add(hymn);
                    }
                }
            }
        }
        hymns.remove(targetHymn);
        return hymns;
    }

    /**
     * Other hymns sung to the exact same tune (matching the web app's "Also sung to this tune"):
     * one entry per hymn family (excluding the current hymn's own family), preferring the version in
     * {@code targetHymn}'s hymnal when available, otherwise an enabled hymnal, sorted with the current
     * hymnal first, then book order and hymn number.
     */
    public List<Hymn> getSameTuneHymns(Hymn targetHymn, Set<String> disabledLanguages) {
        if (targetHymn == null) return new ArrayList<>();
        return getSameTuneHymnsForCode(targetHymn, targetHymn.getTune(), disabledLanguages);
    }

    /** Other hymn families that sing the given {@code tuneCode} (either as their main tune or in {@code hymn_tunes}). */
    public List<Hymn> getSameTuneHymnsForCode(Hymn targetHymn, String tuneCode, Set<String> disabledLanguages) {
        ArrayList<Hymn> out = new ArrayList<>();
        if (targetHymn == null || tuneCode == null) return out;
        String tune = tuneCode.trim();
        if (tune.isEmpty() || "0".equals(tune)) return out;

        String myRoot = isEmpty(targetHymn.getParentHymn()) ? targetHymn.getHymnId() : targetHymn.getParentHymn();
        LinkedHashSet<String> roots = new LinkedHashSet<>();
        try (Cursor cursor = database.rawQuery(
                "select _id, parent_hymn from hymns where trim(tune) = ?", new String[]{tune})) {
            while (cursor.moveToNext()) {
                String id = cursor.getString(0);
                String parent = cursor.getString(1);
                String root = isEmpty(parent) ? id : parent;
                if (!root.equals(myRoot)) roots.add(root);
            }
        }
        try (Cursor cursor = database.rawQuery(
                "select h._id, h.parent_hymn from hymn_tunes t join hymns h on h._id = t.hymn_id where trim(t.tune) = ?",
                new String[]{tune})) {
            while (cursor.moveToNext()) {
                String id = cursor.getString(0);
                String parent = cursor.getString(1);
                String root = isEmpty(parent) ? id : parent;
                if (!root.equals(myRoot)) roots.add(root);
            }
        } catch (Exception ignored) {
            // table absent in older test schemas
        }

        HymnGroup currentGroup = targetHymn.getHymnGroup();
        for (String rootId : roots) {
            Hymn root = get(rootId);
            if (root == null) continue;
            Hymn pick = null;
            if (root.getHymnGroup() == currentGroup) {
                pick = root;
            } else {
                String inCurrent = root.getRelatedHymnOf(currentGroup);
                if (inCurrent != null) pick = get(inCurrent);
            }
            if (pick == null) {
                if (!isDisabled(root.getHymnGroup(), disabledLanguages)) {
                    pick = root;
                } else {
                    for (String relId : root.getRelated()) {
                        try {
                            HymnGroup g = HymnGroup.getHymnGroupFromID(relId);
                            if (!isDisabled(g, disabledLanguages)) {
                                pick = get(relId);
                                if (pick != null) break;
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
            if (pick != null && !pick.getHymnId().equals(targetHymn.getHymnId()) && !out.contains(pick)) {
                out.add(pick);
            }
        }

        Collections.sort(out, (a, b) -> {
            int ga = a.getHymnGroup() == currentGroup ? 0 : 1;
            int gb = b.getHymnGroup() == currentGroup ? 0 : 1;
            if (ga != gb) return ga - gb;
            int oa = a.getHymnGroup().ordinal(), ob = b.getHymnGroup().ordinal();
            if (oa != ob) return oa - ob;
            return compareHymnNo(a.getNo(), b.getNo());
        });
        return out;
    }

    private static boolean isDisabled(HymnGroup group, Set<String> disabledLanguages) {
        if (group == null || disabledLanguages == null) return false;
        return disabledLanguages.contains(group.name()) || disabledLanguages.contains(group.languageBook().name());
    }

    private static int compareHymnNo(String a, String b) {
        try {
            return Integer.compare(Integer.parseInt(a.replaceAll("\\D+", "")), Integer.parseInt(b.replaceAll("\\D+", "")));
        } catch (Exception e) {
            return (a == null ? "" : a).compareTo(b == null ? "" : b);
        }
    }

    public Hymn get(String hymnId) {
        return get(hymnId, 0);
    }

    private Hymn get(String hymnId, int depth) {
        if (hymnId == null || depth > 10) return null;
        Cursor cursor = null;
        try {
            Log.i(HymnsDao.class.getName(), "Querying Hymn:" + hymnId);

            cursor = database.rawQuery("select * from hymns where _id = ?", new String[]{hymnId});

            if (!cursor.moveToFirst()) return null;
            Hymn hymn = getHymn(cursor);

            cursor.close();

            // GET stanzas
            cursor = database.rawQuery("select * from stanza where parent_hymn = ? order by n_order",
                    new String[]{hymnId});
            Log.d(HymnsDao.class.getSimpleName(), "Stanza Retrieved from DB. No of stanzas: " + cursor.getCount());
            ArrayList<Stanza> stanzas = new ArrayList<Stanza>();
            while (cursor.moveToNext()) {

                Stanza stanza = new Stanza();
                stanza.setNo(cursor.getString(cursor.getColumnIndex(StanzaFields.no.toString())));
                stanza.setText(cursor.getString(cursor.getColumnIndex(StanzaFields.text.toString())));
                stanza.setNote(cursor.getString(cursor.getColumnIndex(StanzaFields.note.toString())));
                stanza.setParentHymn(cursor.getString(cursor.getColumnIndex(StanzaFields.parent_hymn.toString())));
                stanzas.add(stanza);

            }
            hymn.setStanzas(stanzas);
            cursor.close();

            // *** Get Parent Hymn then Merge!
            Hymn parentHymn = get(hymn.getParentHymn(), depth + 1);
            if (parentHymn != null) {
                // a New Tune or translation with a different tune keeps its own music: no composer, time, tune or key from the parent
                boolean ownTune = (hymn.isNewTune() && !parentHymn.isNewTune())
                        || tunesDiffer(hymn.getTune(), parentHymn.getTune());
                hymn.setOwnTune(ownTune);
                if (!ownTune) {
                    hymn.setAncestorSheetId(parentHymn.getRootSheetId());
                } else if (!hymn.hasOwnSheetMusic()) {
                    hymn.setTuneSheetId(findSheetByTune(hymn));
                }
                if (isEmpty(hymn.getAuthor()))
                    hymn.setAuthor(parentHymn.getAuthor());
                if (!ownTune && isEmpty(hymn.getComposer()))
                    hymn.setComposer(parentHymn.getComposer());
                if (!ownTune && isEmpty(hymn.getTime()))
                    hymn.setTime(parentHymn.getTime());
                if (!ownTune && isEmpty(hymn.getTune()))
                    hymn.setTune(parentHymn.getTune());
                if (!ownTune && isEmpty(hymn.getKey()))
                    hymn.setKey(parentHymn.getKey());
                if (isEmpty(hymn.getMainCategory())) {
                    hymn.setMainCategory(parentHymn.getMainCategory());
                    hymn.setSubCategory(parentHymn.getSubCategory());
                }
                if (isEmpty(hymn.getTitle()))
                    hymn.setTitle(parentHymn.getTitle());
                if (isEmpty(hymn.getMeter()))
                    hymn.setMeter(parentHymn.getMeter());
                if (isEmpty(hymn.getVerse()))
                    hymn.setVerse(parentHymn.getVerse());
                if (hymn.getStanzas() == null || hymn.getStanzas().isEmpty())
                    hymn.setStanzas(parentHymn.getStanzas());

                // override related no matter if the child is empty or not
                hymn.addRelated(parentHymn.getRelated());

            }
            // Extra tunes (alternates and New Tunes): own rows first, else inherited from parent when !ownTune
            ArrayList<HymnTune> ownExtras = getExtraTunesForHymn(hymnId);
            if (!ownExtras.isEmpty()) {
                hymn.setExtraTunes(ownExtras);
            } else if (parentHymn != null && !hymn.hasOwnTune() && !parentHymn.getExtraTunes().isEmpty()) {
                hymn.setExtraTunes(parentHymn.getExtraTunes());
            }
            // a New Tune with a sheet of its own also lists the other tunes of its words (web: db.js familyTunes)
            if (hymn.isNewTune() && parentHymn != null && !parentHymn.isNewTune() && hymn.hasOwnSheetMusic()) {
                ArrayList<HymnTune> family = new ArrayList<>();
                String original = parentHymn.getRootSheetId();
                if (original != null) {
                    family.add(new HymnTune(original, HymnTune.KIND_ORIGINAL, 0, parentHymn.getTune(), parentHymn.getHymnId()));
                }
                for (HymnTune t : parentHymn.getExtraTunes()) {
                    if (!hymnId.equals(t.sheet)) family.add(t);
                }
                hymn.setFamilyTunes(family);
            }

            // no sheet of its own or from a parent (or no parent at all): the sheet of another hymn with the same tune
            if (!hymn.hasOwnSheetMusic() && hymn.getRootSheetId() == null) {
                hymn.setTuneSheetId(findSheetByTune(hymn));
            }

            return hymn;
        } catch (Exception e) {
            Log.e(HymnsDao.class.getName(), "Error in dao.get()" + e.toString());
            e.printStackTrace();
        } finally {
            if (cursor != null)
                cursor.close();
        }
        return null;
    }

    private boolean isEmpty(String field) {
        return (field == null || field.equals(""));
    }

    private Hymn getHymn(Cursor cursor) {
        Hymn hymn = new Hymn(context);
        hymn.setHymnId(cursor.getString(cursor.getColumnIndex(HymnFields._id.toString())));
        hymn.setGroup(cursor.getString(cursor.getColumnIndex(HymnFields.hymn_group.toString())));
        hymn.setFirstStanzaLine(cursor.getString(cursor.getColumnIndex(HymnFields.first_stanza_line.toString())));
        hymn.setFirstChorusLine(cursor.getString(cursor.getColumnIndex(HymnFields.first_chorus_line.toString())));
        hymn.setMainCategory(cursor.getString(cursor.getColumnIndex(HymnFields.main_category.toString())));
        hymn.setSubCategory(cursor.getString(cursor.getColumnIndex(HymnFields.sub_category.toString())));
        hymn.setMeter(cursor.getString(cursor.getColumnIndex(HymnFields.meter.toString())));
        hymn.setAuthor(cursor.getString(cursor.getColumnIndex(HymnFields.author.toString())));
        hymn.setComposer(cursor.getString(cursor.getColumnIndex(HymnFields.composer.toString())));
        hymn.setTime(cursor.getString(cursor.getColumnIndex(HymnFields.time.toString())));
        hymn.setKey(cursor.getString(cursor.getColumnIndex(HymnFields.key.toString())));
        hymn.setTune(cursor.getString(cursor.getColumnIndex(HymnFields.tune.toString())));
        hymn.setNo(cursor.getString(cursor.getColumnIndex(HymnFields.no.toString())));
        hymn.setParentHymn(cursor.getString(cursor.getColumnIndex(HymnFields.parent_hymn.toString())));
        hymn.setVerse(cursor.getString(cursor.getColumnIndex(HymnFields.verse.toString())));
        hymn.addRelated(cursor.getString(cursor.getColumnIndex(HymnFields.related.toString())));
        hymn.setNewTune(cursor.getInt(cursor.getColumnIndex(HymnFields.new_tune.toString())) == 1);
        hymn.setTitle(cursor.getString(cursor.getColumnIndex(HymnFields.title.toString())));

        if (hymn.getTune() != null) hymn.setTune(hymn.getTune().trim());
        return hymn;
    }
}