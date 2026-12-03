package com.lemuelinchrist.hymns

/**
 * The recording links that a book's editor writes in the book's text file (`Video:` and `Soundcloud:` lines under a hymn).
 * The Provision* scripts no longer save them in the `link` table: they write them to build/editor-links/<book>.tsv
 * (hymn id, kind, url), `tools/youtube-monitor/sync_editor_links.py` merges that file into recordings.tsv, and
 * ImportNycypcdYoutube writes every link of the database from recordings.tsv. See docs/EDITOR_LINKS.md.
 */
class EditorLinks {
    static final File DIR = new File("build/editor-links")
    static final Map<String, List<List<String>>> links = [:]

    /** The kind follows the address, not the label the editor used (a SoundCloud address after `Video:` is a SoundCloud link); an empty address is skipped. */
    static void record(String book, String hymnId, String kind, String url) {
        url = url?.trim()
        if (!url) { println "WARNING: $hymnId has an empty ${kind} link, skipped"; return }
        kind = url.toLowerCase().contains("soundcloud.com") ? "soundcloud" : "youtube"
        links.get(book, []) << [hymnId, kind, url]
    }

    /** Writes the book's file, also when it has no links (a book whose editor removed them all). */
    static void write(String book) {
        DIR.mkdirs()
        File f = new File(DIR, book + ".tsv")
        f.setText((links.get(book, []).collect { it.join("\t") }.join("\n")) + (links[book] ? "\n" : ""), "UTF-8")
        println "Editor links of $book: ${links[book].size()} (${f.path})"
    }
}
