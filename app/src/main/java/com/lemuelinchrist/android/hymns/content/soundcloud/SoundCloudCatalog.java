package com.lemuelinchrist.android.hymns.content.soundcloud;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.search.SearchText;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * In-memory catalog of all sung SoundCloud recordings linked in the database (never YouTube, never instrumentals),
 * grouped into {@link Album}s and SoundCloud {@link Account}s for browsing and live search in the Recordings tab.
 */
public final class SoundCloudCatalog {

    public enum SortOrder {
        MOST_SONGS,
        ALPHABETICAL
    }

    /** One raw row read from {@code link left join hymns} (sung SoundCloud only). */
    public static final class Row {
        public final String hymnId;
        public final String url;
        public final String album;
        public final String artist;
        public final String label;
        public final String title;
        public final String firstLine;
        public final String hymnGroup;

        public Row(String hymnId, String url, String album, String artist, String label,
                   String title, String firstLine, String hymnGroup) {
            this.hymnId = trim(hymnId);
            this.url = trim(url);
            this.album = trim(album);
            this.artist = trim(artist);
            this.label = trim(label);
            this.title = trim(title);
            this.firstLine = trim(firstLine);
            this.hymnGroup = trim(hymnGroup);
        }
    }

    /** One distinct sung SoundCloud recording, with every enabled hymn it is linked to. */
    public static final class Entry {
        public final String url;
        public final List<String> hymns;
        public final List<String> books;
        public final String title;
        public final String firstLine;
        public final String album;
        public final String rawArtist;
        public final String displayArtist;
        public final String account;
        public final String albumKey;
        final String normSearch;
        final String normTitleAndHymns;

        Entry(String url, List<String> hymns, List<String> books, String title, String firstLine,
              String album, String rawArtist, String displayArtist, String account, String albumKey) {
            this.url = url;
            this.hymns = Collections.unmodifiableList(hymns);
            this.books = Collections.unmodifiableList(books);
            this.title = title;
            this.firstLine = firstLine;
            this.album = album;
            this.rawArtist = rawArtist;
            this.displayArtist = displayArtist;
            this.account = account;
            this.albumKey = albumKey;
            String hymnStr = String.join(" ", hymns);
            this.normTitleAndHymns = SearchText.norm(hymnStr + " " + title + " " + firstLine);
            this.normSearch = SearchText.norm(hymnStr + " " + title + " " + firstLine + " "
                    + album + " " + displayArtist + " " + account);
        }

        public String firstHymn() {
            return hymns.isEmpty() ? "" : hymns.get(0);
        }

        public SoundCloudPlayer.Track toTrack() {
            return new SoundCloudPlayer.Track(url, hymns, title, displayArtist);
        }
    }

    /** A SoundCloud album: distinct by album name and owner so identically named albums stay separate. */
    public static final class Album {
        public final String key;
        public final String name;
        public final String displayArtist;
        public final String rawArtist;
        public final String account;
        public final String artworkUrl;
        public final String playlistUrl;
        public final List<Entry> entries;
        public final List<String> books;
        final String normName;
        final String normSearch;

        Album(String key, String name, String displayArtist, String rawArtist, String account,
              String artworkUrl, String playlistUrl, List<Entry> entries, List<String> books) {
            this.key = key;
            this.name = name;
            this.displayArtist = displayArtist;
            this.rawArtist = rawArtist;
            this.account = account;
            this.artworkUrl = artworkUrl == null ? "" : artworkUrl;
            this.playlistUrl = playlistUrl == null ? "" : playlistUrl;
            this.entries = Collections.unmodifiableList(entries);
            this.books = Collections.unmodifiableList(books);
            this.normName = SearchText.norm(name);
            this.normSearch = SearchText.norm(name + " " + displayArtist + " " + account);
        }

        public int trackCount() {
            return entries.size();
        }

        public List<SoundCloudPlayer.Track> toTracks() {
            List<SoundCloudPlayer.Track> out = new ArrayList<>(entries.size());
            for (Entry e : entries) out.add(e.toTrack());
            return out;
        }
    }

    /** White shows well on each of these, in light and dark. */
    private static final int[] ACCOUNT_COLORS = {
            0xFFC62828, 0xFFAD1457, 0xFF7B1FA2, 0xFF512DA8, 0xFF303F9F, 0xFF1565C0,
            0xFF00758A, 0xFF00796B, 0xFF2E7D32, 0xFF827717, 0xFFBF5300, 0xFF6D4C41};

    /** A SoundCloud account handle (e.g. {@code hymnstream}), with its albums and any un-albumed singles. */
    public static final class Account {
        public final String handle;
        public final String artworkUrl;
        public final List<Entry> entries;
        public final List<Album> albums;
        public final List<Entry> singles;
        public final List<String> books;
        final String normHandle;
        final String normSearch;

        Account(String handle, String artworkUrl, List<Entry> entries, List<Album> albums, List<Entry> singles, List<String> books) {
            this.handle = handle;
            this.artworkUrl = artworkUrl == null ? "" : artworkUrl;
            this.entries = Collections.unmodifiableList(entries);
            this.albums = Collections.unmodifiableList(albums);
            this.singles = Collections.unmodifiableList(singles);
            this.books = Collections.unmodifiableList(books);
            this.normHandle = SearchText.norm(handle);
            StringBuilder sb = new StringBuilder(handle);
            for (Album a : albums) sb.append(' ').append(a.name).append(' ').append(a.displayArtist);
            this.normSearch = SearchText.norm(sb.toString());
        }

        public String displayName() {
            return "@" + handle;
        }

        public String profileUrl() {
            return SC_PREFIX + handle;
        }

        /** The colour of the account's icon: always the same one for an account, and the same as in the web app (db.js accountColor). */
        public int color() {
            return ACCOUNT_COLORS[(handle.hashCode() & 0x7fffffff) % ACCOUNT_COLORS.length];
        }

        public int trackCount() {
            return entries.size();
        }

        public List<SoundCloudPlayer.Track> toTracks() {
            List<SoundCloudPlayer.Track> out = new ArrayList<>(entries.size());
            for (Entry e : entries) out.add(e.toTrack());
            return out;
        }
    }

    /** Grouped results for live typing in the Recordings tab (Albums, Accounts, and matching SoundCloud tracks). */
    public static final class SearchResults {
        public final List<Album> albums;
        public final List<Account> accounts;
        public final List<Entry> tracks;
        public final int totalTracks;

        SearchResults(List<Album> albums, List<Account> accounts, List<Entry> tracks, int totalTracks) {
            this.albums = Collections.unmodifiableList(albums);
            this.accounts = Collections.unmodifiableList(accounts);
            this.tracks = Collections.unmodifiableList(tracks);
            this.totalTracks = totalTracks;
        }

        public boolean isEmpty() {
            return albums.isEmpty() && accounts.isEmpty() && tracks.isEmpty();
        }
    }

    private static final Pattern PLACEHOLDER_LABEL = Pattern.compile("^soundcloud(\\s+\\d+)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern HYMN_ID_PARTS = Pattern.compile("^([A-Za-z]+)(\\d+)$");
    private static final String SC_PREFIX = "https://soundcloud.com/";
    private static final int MAX_SEARCH_TRACKS = 40;

    private final List<Entry> entries;
    private final List<Album> albums;
    private final List<Account> accounts;
    private final Map<String, Album> albumByKey;
    private final Map<String, Account> accountByHandle;

    private SoundCloudCatalog(List<Entry> entries, List<Album> albums, List<Account> accounts) {
        this.entries = Collections.unmodifiableList(entries);
        this.albums = Collections.unmodifiableList(albums);
        this.accounts = Collections.unmodifiableList(accounts);
        Map<String, Album> am = new HashMap<>();
        for (Album a : albums) am.put(a.key, a);
        this.albumByKey = Collections.unmodifiableMap(am);
        Map<String, Account> acm = new HashMap<>();
        for (Account a : accounts) acm.put(a.handle, a);
        this.accountByHandle = Collections.unmodifiableMap(acm);
    }

    /** Extracts the SoundCloud account handle ("hymnstream") from a track URL, or "" for short/other URLs. */
    public static String extractHandle(String url) {
        String prefix = SoundCloudPlayer.accountOf(url);
        if (prefix.length() <= SC_PREFIX.length() + 1) return "";
        return prefix.substring(SC_PREFIX.length(), prefix.length() - 1);
    }

    /** Builds the catalog from raw sung SoundCloud rows, omitting recordings only linked to disabled hymn books. */
    public static SoundCloudCatalog build(List<Row> rows, Set<String> disabledLanguages) {
        return build(rows, disabledLanguages, Collections.emptyMap(), Collections.emptyMap());
    }

    /** Builds the catalog with optional album/account artwork URLs keyed as in {@code soundcloud_art}. */
    public static SoundCloudCatalog build(List<Row> rows, Set<String> disabledLanguages,
                                          Map<String, String> albumArt, Map<String, String> accountArt) {
        return build(rows, disabledLanguages, albumArt, accountArt, Collections.emptyMap());
    }

    /** Builds the catalog with optional artwork URLs and playlist URLs (keyed by {@code account + "\0" + album}). */
    public static SoundCloudCatalog build(List<Row> rows, Set<String> disabledLanguages,
                                          Map<String, String> albumArt, Map<String, String> accountArt,
                                          Map<String, String> albumPlaylists) {
        if (rows == null || rows.isEmpty()) {
            return new SoundCloudCatalog(Collections.emptyList(), Collections.emptyList(), Collections.emptyList());
        }
        Map<String, String> safeAlbumArt = albumArt == null ? Collections.emptyMap() : albumArt;
        Map<String, String> safeAccountArt = accountArt == null ? Collections.emptyMap() : accountArt;
        Map<String, String> safePlaylists = albumPlaylists == null ? Collections.emptyMap() : albumPlaylists;

        // Deduplicate by URL, collecting all enabled hymns linked to each recording.
        Map<String, EntryBuilder> byUrl = new LinkedHashMap<>();
        for (Row r : rows) {
            if (r.url.isEmpty()) continue;
            if (isBookDisabled(r.hymnGroup, disabledLanguages)) continue;
            EntryBuilder eb = byUrl.get(r.url);
            if (eb == null) {
                eb = new EntryBuilder(r);
                byUrl.put(r.url, eb);
            }
            if (!r.hymnId.isEmpty() && !eb.hymns.contains(r.hymnId)) eb.hymns.add(r.hymnId);
            if (!r.hymnGroup.isEmpty()) eb.books.add(r.hymnGroup);
        }

        List<Entry> allEntries = new ArrayList<>(byUrl.size());
        Map<String, List<Entry>> albumEntries = new LinkedHashMap<>();
        Map<String, String[]> albumMeta = new HashMap<>();
        Map<String, List<Entry>> accountEntries = new LinkedHashMap<>();

        for (EntryBuilder eb : byUrl.values()) {
            Entry e = eb.build();
            allEntries.add(e);
            if (!e.album.isEmpty()) {
                List<Entry> list = albumEntries.get(e.albumKey);
                if (list == null) {
                    list = new ArrayList<>();
                    albumEntries.put(e.albumKey, list);
                    albumMeta.put(e.albumKey, new String[]{e.album, e.rawArtist, e.account});
                }
                list.add(e);
            }
            if (!e.account.isEmpty()) {
                List<Entry> list = accountEntries.get(e.account);
                if (list == null) {
                    list = new ArrayList<>();
                    accountEntries.put(e.account, list);
                }
                list.add(e);
            }
        }

        List<Album> albumList = new ArrayList<>(albumEntries.size());
        Map<String, Album> builtAlbums = new HashMap<>();
        for (Map.Entry<String, List<Entry>> me : albumEntries.entrySet()) {
            String key = me.getKey();
            List<Entry> list = me.getValue();
            list.sort(ENTRY_HYMN_ORDER);
            Set<String> books = new LinkedHashSet<>();
            for (Entry e : list) books.addAll(e.books);
            String[] meta = albumMeta.get(key);
            String shownArtist = mostCommonArtist(list);
            String artKey = meta[0] + "::" + shownArtist;
            String plKey = meta[2].toLowerCase(Locale.ROOT) + "\0" + meta[0];
            Album album = new Album(key, meta[0], shownArtist, meta[1], meta[2],
                    safeAlbumArt.get(artKey), safePlaylists.get(plKey), list, new ArrayList<>(books));
            albumList.add(album);
            builtAlbums.put(key, album);
        }

        List<Account> accountList = new ArrayList<>(accountEntries.size());
        for (Map.Entry<String, List<Entry>> me : accountEntries.entrySet()) {
            String handle = me.getKey();
            List<Entry> list = me.getValue();
            list.sort(ENTRY_HYMN_ORDER);
            Set<String> books = new LinkedHashSet<>();
            Set<String> seenAlbumKeys = new LinkedHashSet<>();
            List<Album> accAlbums = new ArrayList<>();
            List<Entry> singles = new ArrayList<>();
            for (Entry e : list) {
                books.addAll(e.books);
                if (!e.albumKey.isEmpty()) {
                    if (seenAlbumKeys.add(e.albumKey)) {
                        Album a = builtAlbums.get(e.albumKey);
                        if (a != null) accAlbums.add(a);
                    }
                } else {
                    singles.add(e);
                }
            }
            accAlbums.sort(ALBUM_MOST_SONGS);
            accountList.add(new Account(handle, safeAccountArt.get(handle), list, accAlbums, singles, new ArrayList<>(books)));
        }

        return new SoundCloudCatalog(allEntries, albumList, accountList);
    }

    /** What most of an album's recordings are labelled with; the first of equals. */
    private static String mostCommonArtist(List<Entry> entries) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Entry e : entries) counts.merge(e.displayArtist, 1, Integer::sum);
        String best = "";
        int most = 0;
        for (Map.Entry<String, Integer> c : counts.entrySet()) {
            if (c.getValue() > most) {
                best = c.getKey();
                most = c.getValue();
            }
        }
        return best;
    }

    public List<Entry> getEntries() {
        return entries;
    }

    public List<Album> getAlbums(SortOrder order) {
        List<Album> copy = new ArrayList<>(albums);
        copy.sort(order == SortOrder.ALPHABETICAL ? ALBUM_AZ : ALBUM_MOST_SONGS);
        return copy;
    }

    public List<Account> getAccounts(SortOrder order) {
        List<Account> copy = new ArrayList<>(accounts);
        copy.sort(order == SortOrder.ALPHABETICAL ? ACCOUNT_AZ : ACCOUNT_MOST_SONGS);
        return copy;
    }

    public Album getAlbum(String key) {
        return key == null ? null : albumByKey.get(key);
    }

    public Account getAccount(String handle) {
        return handle == null ? null : accountByHandle.get(handle);
    }

    /** Live search across Albums, SoundCloud Accounts, and individual sung SoundCloud recordings. */
    public SearchResults search(String query) {
        String norm = SearchText.norm(query);
        if (norm.isEmpty()) {
            return new SearchResults(Collections.emptyList(), Collections.emptyList(), Collections.emptyList(), 0);
        }
        String[] tokens = norm.split(" ");

        List<Album> matchedAlbums = new ArrayList<>();
        for (Album a : albums) {
            if (containsAll(a.normSearch, tokens)) matchedAlbums.add(a);
        }
        matchedAlbums.sort((a, b) -> {
            int sa = scoreName(a.normName, norm), sb = scoreName(b.normName, norm);
            if (sa != sb) return sb - sa;
            return ALBUM_MOST_SONGS.compare(a, b);
        });

        List<Account> matchedAccounts = new ArrayList<>();
        for (Account a : accounts) {
            if (containsAll(a.normSearch, tokens)) matchedAccounts.add(a);
        }
        matchedAccounts.sort((a, b) -> {
            int sa = scoreName(a.normHandle, norm), sb = scoreName(b.normHandle, norm);
            if (sa != sb) return sb - sa;
            return ACCOUNT_MOST_SONGS.compare(a, b);
        });

        List<Entry> matchedTracks = new ArrayList<>();
        for (Entry e : entries) {
            if (containsAll(e.normSearch, tokens)) matchedTracks.add(e);
        }
        matchedTracks.sort((a, b) -> {
            int sa = scoreName(a.normTitleAndHymns, norm), sb = scoreName(b.normTitleAndHymns, norm);
            if (sa != sb) return sb - sa;
            return ENTRY_HYMN_ORDER.compare(a, b);
        });
        int totalTracks = matchedTracks.size();
        if (matchedTracks.size() > MAX_SEARCH_TRACKS) {
            matchedTracks = new ArrayList<>(matchedTracks.subList(0, MAX_SEARCH_TRACKS));
        }

        return new SearchResults(matchedAlbums, matchedAccounts, matchedTracks, totalTracks);
    }

    private static boolean containsAll(String haystack, String[] tokens) {
        for (String t : tokens) {
            if (!t.isEmpty() && !haystack.contains(t)) return false;
        }
        return true;
    }

    private static int scoreName(String field, String phrase) {
        if (field.startsWith(phrase)) return 2;
        if (field.contains(phrase)) return 1;
        return 0;
    }

    private static boolean isBookDisabled(String groupCode, Set<String> disabledLanguages) {
        if (groupCode == null || groupCode.isEmpty() || disabledLanguages == null || disabledLanguages.isEmpty()) {
            return false;
        }
        try {
            HymnGroup g = HymnGroup.valueOf(groupCode);
            return disabledLanguages.contains(g.name()) || disabledLanguages.contains(g.languageBook().name());
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static String cleanLabel(String label) {
        if (label == null || label.isEmpty()) return "";
        return PLACEHOLDER_LABEL.matcher(label).matches() ? "" : label;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static final class EntryBuilder {
        final String url;
        final List<String> hymns = new ArrayList<>();
        final Set<String> books = new LinkedHashSet<>();
        final String title;
        final String firstLine;
        final String album;
        final String rawArtist;
        final String label;
        final String account;

        EntryBuilder(Row r) {
            this.url = r.url;
            this.title = r.title.isEmpty() ? r.hymnId : r.title;
            this.firstLine = r.firstLine;
            this.album = r.album;
            this.rawArtist = r.artist;
            this.label = cleanLabel(r.label);
            this.account = extractHandle(r.url);
        }

        Entry build() {
            hymns.sort(HYMN_ID_ORDER);
            String displayArtist = !rawArtist.isEmpty() ? rawArtist
                    : !label.isEmpty() ? label
                    : !account.isEmpty() ? "@" + account : "";
            // by the artist, else the account: a label may name a tune ("Loving the Lord (Sweet Hour)") and would split the album
            String owner = !rawArtist.isEmpty() ? rawArtist : "@" + account;
            String albumKey = album.isEmpty() ? "" : (album + "\u0000" + owner);
            return new Entry(url, new ArrayList<>(hymns), new ArrayList<>(books),
                    title, firstLine, album, rawArtist, displayArtist, account, albumKey);
        }
    }

    private static final Comparator<String> HYMN_ID_ORDER = (a, b) -> {
        Matcher ma = HYMN_ID_PARTS.matcher(a);
        Matcher mb = HYMN_ID_PARTS.matcher(b);
        if (ma.matches() && mb.matches()) {
            int g = ma.group(1).compareTo(mb.group(1));
            if (g != 0) return g;
            try {
                return Integer.compare(Integer.parseInt(ma.group(2)), Integer.parseInt(mb.group(2)));
            } catch (NumberFormatException ignored) {
            }
        }
        return a.compareTo(b);
    };

    private static final Comparator<Entry> ENTRY_HYMN_ORDER = (a, b) -> {
        int c = HYMN_ID_ORDER.compare(a.firstHymn(), b.firstHymn());
        if (c != 0) return c;
        return a.title.compareToIgnoreCase(b.title);
    };

    private static final Comparator<Album> ALBUM_MOST_SONGS = (a, b) -> {
        int c = Integer.compare(b.trackCount(), a.trackCount());
        if (c != 0) return c;
        return a.name.toLowerCase(Locale.ROOT).compareTo(b.name.toLowerCase(Locale.ROOT));
    };

    private static final Comparator<Album> ALBUM_AZ = (a, b) -> {
        int c = a.name.toLowerCase(Locale.ROOT).compareTo(b.name.toLowerCase(Locale.ROOT));
        if (c != 0) return c;
        return a.displayArtist.toLowerCase(Locale.ROOT).compareTo(b.displayArtist.toLowerCase(Locale.ROOT));
    };

    private static final Comparator<Account> ACCOUNT_MOST_SONGS = (a, b) -> {
        int c = Integer.compare(b.trackCount(), a.trackCount());
        if (c != 0) return c;
        return a.handle.toLowerCase(Locale.ROOT).compareTo(b.handle.toLowerCase(Locale.ROOT));
    };

    private static final Comparator<Account> ACCOUNT_AZ =
            (a, b) -> a.handle.toLowerCase(Locale.ROOT).compareTo(b.handle.toLowerCase(Locale.ROOT));
}
