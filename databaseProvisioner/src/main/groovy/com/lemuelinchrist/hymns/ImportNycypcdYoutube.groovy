package com.lemuelinchrist.hymns

import com.lemuelinchrist.hymns.lib.Dao
import com.lemuelinchrist.hymns.lib.beans.LinkEntity

/**
 * Imports the recordings of the hymns as link rows (the "Listen and links" card).
 * Source: tools/youtube-monitor/recordings.tsv (one file for every recording we know; since 2026-11-23 it replaces NycypcdYoutube.txt): the rows with
 * platform youtube and status linked, one entry per hymn of the `hymns` column. When {@link #PREFER_SOUNDCLOUD} is true (the default),
 * rows that have a `soundcloud url` twin are imported as kind `soundcloud` with that URL, and rows without one fall back to kind `youtube`.
 * A row of platform `soundcloud` is imported with its own URL when it has an `editor file` value or a publisher or album that is not a hand-added "SoundCloud N" label (a SoundCloud-only artist).
 * Flip {@link #PREFER_SOUNDCLOUD} to false (or pass `--youtube`) to import all rows as YouTube links instead.
 * A row with a value in the `editor file` column (a link the book's editor wrote in the book's text file, merged by
 * tools/youtube-monitor/sync_editor_links.py; docs/EDITOR_LINKS.md) is imported too, on either platform, even without publisher and album.
 * `link label` is the publisher (who made the recording), `album / playlist`
 * the album without a trailing "(by ...)", `instrumental` = 1, `priority` and `link order` decide the order. Label and album may be empty, never the
 * YouTube channel; a row with neither is skipped (it is a link added by hand in the database, which the import never deletes). Sung recordings are
 * stored under the hymn id; instrumental recordings are resolved to the hymn's trimmed tune code (or accept a raw tune code directly) and capped at
 * one per tune code (the single highest-priority match; any non-imported instrumental already on that tune counts toward the cap, while all matched
 * recordings remain preserved in recordings.tsv). Order per target key (hymn id or tune code): 1, 2, ... sorted by priority (default 3), then sung
 * before instrumental, then link order, then file order.
 * Limits (Lemuel, 2026-12-13): at most {@link #MAX_SUNG} sung recordings per hymn (the ones kept by hand count too; the first by the order above win) and one
 * instrumental per tune code (piano videos are `piano` links, not instrumental ones, and do not count). A row with priority {@link #SKIP_PRIORITY} or more
 * is imported only when its hymn has no other sung recording (an instrumental one: no other instrumental of its tune); otherwise it stays in recordings.tsv unused.
 * A row with `piano` in the `kind` column is a piano video (the "Piano videos" section), not a recording: {@link #importPiano} writes it as a link of
 * kind `piano`, always from YouTube, outside the caps, the priorities and the tune codes above.
 * It starts by deleting every piano link and every imported youtube/soundcloud row that has a publisher or an album (the rows of a book's editor have neither, and
 * hand-added "SoundCloud N" rows stay), so it can be run again.
 */
class ImportNycypcdYoutube {

    /**
     * Platform priority switch: when true, use the row's `soundcloud url` when available and fall back to YouTube;
     * when false, always import the YouTube URL. Override at runtime with `--soundcloud` or `--youtube`.
     */
    static boolean PREFER_SOUNDCLOUD = true

    /** The most sung recordings one hymn gets. */
    static final int MAX_SUNG = 5

    /** A recordings.tsv row with this priority (or a higher number) is imported only when its hymn has no other recording (sung; an instrumental one: no other instrumental of its tune). */
    static final int SKIP_PRIORITY = 6

    /** Resolves a hymn id (walking parent_hymn, stopping at own-tune boundary) or raw tune code to its trimmed tune code. */
    static String resolveTune(Dao dao, String hymnOrTune, Closure<Set<String>> lazyTunes) {
        def cur = dao.find(hymnOrTune)
        if (cur == null) {
            if (lazyTunes().contains(hymnOrTune)) return hymnOrTune
            throw new Exception("Hymn or tune '$hymnOrTune' does not exist")
        }
        for (int depth = 0; depth < 6 && cur != null; depth++) {
            String t = cur.tune?.trim()
            if (t && t != "0") return t
            if (!cur.parentHymn) break
            def parent = dao.find(cur.parentHymn)
            if (parent == null) break
            if (cur.newTune == 1 && parent.newTune != 1) break
            cur = parent
        }
        throw new Exception("Hymn '$hymnOrTune' has no tune code")
    }

    /**
     * Writes the piano videos: one link per hymn of the row. `link label` is the text shown ("1st tune"); when it differs per hymn it has one label
     * for each hymn, in the order of `hymns`, separated by " | ". A hymn's videos are ordered by `link order`.
     */
    static int importPiano(Dao dao, List<String> lines) {
        def header = lines[0].split("\t", -1).toList()
        int cKind = header.indexOf("kind")
        if (cKind < 0) throw new Exception("recordings.tsv has no column kind")
        def cell = { String[] c, String name -> c[header.indexOf(name)].trim() }
        def rows = lines.drop(1).findAll { it.trim() }.collect { it.split("\t", -1) }
                .findAll { it.length > cKind && it[cKind].trim() == "piano" && cell(it, "status") == "linked" }
        if (rows.isEmpty()) throw new Exception("recordings.tsv has no piano videos: nothing deleted")
        def links = []
        def order = [:]
        rows.sort { a, b -> cell(a, "link order").toInteger() <=> cell(b, "link order").toInteger() }.each { c ->
            def hymns = cell(c, "hymns").split("\\s+").toList()
            def labels = cell(c, "link label").split(" \\| ", -1).toList()
            if (labels.size() != 1 && labels.size() != hymns.size()) throw new Exception("Piano video ${cell(c, "video id")}: ${labels.size()} labels for ${hymns.size()} hymns")
            hymns.eachWithIndex { String h, int i ->
                if (dao.find(h) == null) throw new Exception("Hymn $h does not exist")
                int n = (order[h] ?: 0) + 1
                order[h] = n
                LinkEntity link = new LinkEntity()
                link.setHymnId(h)
                link.setKind("piano")
                link.setLabel(labels.size() == 1 ? labels[0] : labels[i])
                link.setUrl("https://www.youtube.com/watch?v=" + cell(c, "video id"))
                link.setOrder(n)
                links << link
            }
        }
        dao.deletePianoLinks()
        links.each { dao.save(it) }
        return links.size()
    }

    static void main(String[] args) {
        boolean preferSoundCloud = PREFER_SOUNDCLOUD
        if (args?.contains("--youtube")) preferSoundCloud = false
        else if (args?.contains("--soundcloud")) preferSoundCloud = true
        println "Platform priority: ${preferSoundCloud ? 'SoundCloud (fallback YouTube)' : 'YouTube'}"

        Dao dao = new Dao()
        dao.deleteImportedRecordings()

        Set<String> allTunesCache = null
        Closure<Set<String>> lazyTunes = {
            if (allTunesCache == null) {
                allTunesCache = new HashSet<>()
                dao.findAll("h.tune is not null and h.tune <> ''").each { h ->
                    String t = h.tune?.trim()
                    if (t && t != "0") allTunesCache.add(t)
                }
            }
            return allTunesCache
        }

        def priorities = [:]
        def recFile = [new File("../tools/youtube-monitor/recordings.tsv"), new File("tools/youtube-monitor/recordings.tsv")].find { it.exists() }
        if (recFile != null) {
            def recLines = recFile.readLines("UTF-8")
            if (!recLines.isEmpty()) {
                def header = recLines[0].split("\t", -1).toList()
                int vidCol = header.indexOf("video id")
                int prioCol = header.indexOf("priority")
                if (vidCol >= 0 && prioCol >= 0) {
                    recLines.drop(1).each { l ->
                        if (!l.trim()) return
                        def cols = l.split("\t", -1)
                        if (cols.length > Math.max(vidCol, prioCol)) {
                            String pStr = cols[prioCol].trim()
                            if (pStr.isInteger()) priorities[cols[vidCol].trim()] = pStr.toInteger()
                        }
                    }
                }
            }
        }

        def entries = []
        int idx = 0
        def addEntry = { String hymnId, String vid, String scUrl, String label, String album, boolean inst, int prio, boolean scOnly, String artist, String track ->
            String targetKey
            if (inst) {
                targetKey = resolveTune(dao, hymnId, lazyTunes)
            } else {
                if (dao.find(hymnId) == null) throw new Exception("Hymn $hymnId does not exist")
                targetKey = hymnId
            }
            entries << [targetKey: targetKey, vid: vid, scUrl: scUrl, scOnly: scOnly, artist: artist, track: track, parts: [hymnId, vid, label, album, inst ? "instrumental" : ""] as String[], prio: prio, inst: inst ? 1 : 0, idx: idx++]
        }
        if (recFile == null) throw new Exception("recordings.tsv not found")
        def lines = recFile.readLines("UTF-8")
        def header = lines[0].split("\t", -1).toList()
        def col = { String n -> int i = header.indexOf(n); if (i < 0) throw new Exception("recordings.tsv has no column $n"); i }
        int cVid = col("video id"), cStatus = col("status"), cHymns = col("hymns"), cLabel = col("link label"), cAlbum = col("album / playlist"),
            cPlat = col("platform"), cInst = col("instrumental"), cSc = header.indexOf("soundcloud url"), cOrd = header.indexOf("link order"),
            cUrl = header.indexOf("url"), cEd = header.indexOf("editor file"), cPub = header.indexOf("publisher / studio"), cTitle = header.indexOf("title"), cKind = header.indexOf("kind")
        println "Piano videos saved: ${importPiano(dao, lines)}"
        int skipped = 0, heldBack = 0
        lines.drop(1).each { l ->
            if (!l.trim()) return
            def c = l.split("\t", -1)
            if (cKind >= 0 && c.length > cKind && c[cKind].trim() == "piano") return      // a piano video, not a recording: importPiano
            // a row the book's editor lists (column `editor file`) is imported on either platform, with or without publisher and album
            boolean editor = cEd >= 0 && c.length > cEd && c[cEd].trim()
            String label = c[cLabel].trim()
            String album = c[cAlbum].replaceAll('\\s*\\(by [^)]*\\)\\s*$', "").trim()
            // a SoundCloud-only row with a real publisher or album (not the hand-added "SoundCloud N" label) is imported too: the cleanup above deletes
            // exactly such links, so without this they would be lost on the next import
            boolean scPublished = c[cPlat] == "soundcloud" && (label || album) && !label.startsWith("SoundCloud ")
            if (c[cStatus] != "linked" || !(c[cPlat] == "youtube" || (c[cPlat] == "soundcloud" && (editor || scPublished)))) return
            if (album == "videos") album = ""     // the channel's "all videos" list is not an album
            if (!label && !album && !editor) { skipped++; println "Skipped ${c[cVid]} (no label and no album: a link added by hand)"; return }
            String vid = c[cVid].trim()
            String scUrl = cSc >= 0 && c.length > cSc ? c[cSc].trim() : ""
            if (c[cPlat] == "soundcloud") scUrl = c[cUrl].trim()      // an editor's SoundCloud row: its own url
            boolean inst = c[cInst].trim() == "1"
            String ord = cOrd >= 0 && c.length > cOrd ? c[cOrd].trim() : ""
            String artist = cPub >= 0 && c.length > cPub ? c[cPub].trim() : ""
            String track = cTitle >= 0 && c.length > cTitle ? c[cTitle].trim() : ""
            int before = idx
            c[cHymns].trim().split('\\s+').each { h -> addEntry(h, vid, scUrl, label, album, inst, priorities.containsKey(vid) ? priorities[vid] : 3, c[cPlat] == "soundcloud", artist, track) }
            // rows with a link order sort by it; the others come after them, in file order
            entries.eachWithIndex { e, i -> if (i >= entries.size() - (idx - before)) e.idx = (ord.isInteger() ? ord.toInteger() : 1000000 + before) * 100 + (i - (entries.size() - (idx - before))) }
        }

        entries.sort { a, b ->
            (a.prio <=> b.prio) ?: (a.inst <=> b.inst) ?: (a.idx <=> b.idx)
        }

        def order = [:]
        Set<String> seenInstTune = new HashSet<>(dao.existingInstrumentalTunes())
        Map<String, Integer> sungCount = new HashMap<>(dao.existingSungLinkCounts())
        int overCap = 0
        int saved = 0, scSaved = 0, ytSaved = 0
        // Priority 6 or more (Lemuel 2026-12-16): imported only when the hymn (for an instrumental one: the tune) has no other recording of the same kind,
        // sung or instrumental. The rows are sorted last, so by then every other recording is placed; the state is read once, when the first of them comes.
        Set<String> hadSung = null, hadInst = null
        entries.each { e ->
            boolean lowest = e.prio >= SKIP_PRIORITY
            if (lowest && hadSung == null) {
                hadSung = sungCount.findAll { it.value > 0 }.keySet() as Set<String>
                hadInst = new HashSet<>(seenInstTune)
            }
            if (lowest && (e.inst == 1 ? hadInst.contains(e.targetKey) : hadSung.contains(e.targetKey))) { heldBack++; return }
            if (e.inst == 1 && !seenInstTune.add(e.targetKey)) return
            if (e.inst == 0) {
                int have = sungCount.get(e.targetKey) ?: 0
                if (have >= MAX_SUNG) { overCap++; return }
                sungCount.put(e.targetKey, have + 1)
            }
            def parts = e.parts
            int n = (order[e.targetKey] ?: 0) + 1
            order[e.targetKey] = n
            boolean useSoundCloud = e.scOnly || (preferSoundCloud && e.scUrl)
            LinkEntity link = new LinkEntity()
            link.setHymnId(e.targetKey)
            link.setKind(useSoundCloud ? "soundcloud" : "youtube")
            link.setLabel(parts.length > 2 && parts[2].trim() ? parts[2].trim() : null)
            link.setAlbum(parts.length > 3 && parts[3].trim() ? parts[3].trim() : null)
            link.setArtist(e.artist ? e.artist : null)
            link.setTrack(e.track ? e.track : null)
            link.setInstrumental(e.inst == 1 ? 1 : null)
            link.setUrl(useSoundCloud ? e.scUrl : "https://www.youtube.com/watch?v=" + e.vid)
            link.setOrder(n)
            dao.save(link)
            saved++
            if (useSoundCloud) scSaved++ else ytSaved++
        }
        println "Held back: $heldBack with priority $SKIP_PRIORITY or more (the hymn has other recordings), $overCap sung recordings over the cap of $MAX_SUNG per hymn"
        println "Recordings saved: $saved ($scSaved SoundCloud, $ytSaved YouTube) for ${order.size()} targets"
        dao.clearFreedLinkIds()   // every link is written again; the ids of the deleted ones are not needed any more
    }
}
