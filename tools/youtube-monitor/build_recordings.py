#!/usr/bin/env python3
"""Keep tools/youtube-monitor/recordings.tsv: where every recording we looked at came from.

  python3 -I tools/youtube-monitor/build_recordings.py                      # refresh status/hymns of every row
  python3 -I tools/youtube-monitor/build_recordings.py --tracks t.txt --channel "X - Topic" --publisher "X"
        [--studio-albums "Album A,Album B" --studio "Hymn CDs"]

t.txt: lines `album id|album name|video id|title` (list the albums with topic_albums.py, each with
`yt-dlp --flat-playlist --print "%(playlist_id)s|%(playlist_title)s|%(id)s|%(title)s" <playlist url>`).
New video ids are added with status `unmatched` (existing rows keep everything). Since 2026-11-23 this file is the one source of truth: the
status (`linked`, `unmatched`, `duplicate`, `not-in-database`, `other-language`, `pending-translation`, `not-a-song`, `kids-series`, `unavailable`, `new-tune`),
the hymns and the link label of a row are edited here by hand (or by the review tools) and kept by this script; the database importer
(databaseProvisioner ImportNycypcdYoutube) reads the `linked` rows. The old NycypcdYoutube.txt and *_known.tsv files are no longer read.
Columns: video id, status, hymns, link label, album, album id, channel, publisher/studio (blank when unknown), title, note,
platform (youtube / soundcloud), url, instrumental (1 or empty), language (the language the recording is sung in, English name; see guess_language:
filled once and then kept, so a hand-set value stays; blank = not known yet), priority (1 = LSM/NYCYPCD/TWGBR, 2 = Melody of Lilies, 3 = others, 5 = low-quality; filled once and kept),
editor file (the hymns for which a book's editor lists this recording in the book's text file; written by sync_editor_links.py, which
also keeps `hymns` and `priority` of the row in line with the file; see docs/EDITOR_LINKS.md), link order (a number: the position among the links of a hymn when priority and sung/instrumental tie, set once from the old
NycypcdYoutube.txt and kept; blank = after the numbered ones, in file order),
soundcloud url (Lemuel 2026-11-23: the SoundCloud track that is the same recording as this YouTube row, the same album and title; kept as it is, blank =
none found; a soundcloud row has its own url there). A track that only SoundCloud has is a row with platform soundcloud and status `unmatched`
(video id = the URL path): it is kept by this script until the database links it, and then becomes a normal linked soundcloud row.

SoundCloud links (Lemuel 2026-11-19, option "mirror"; narrowed 2026-12-13 to one row per recording): the database is the source of truth
for the soundcloud links that have no YouTube twin (the `link` table, kind soundcloud: the youth books' provisioners and links added by
hand). Every run rewrites those soundcloud rows of this file from app/src/main/assets/hymns.sqlite, so edit the database (and export it),
never those rows. Their `video id` is the URL path (`user/track`, the key of the row), status is always `linked`, channel
`SoundCloud: <user>`, title the track part of the path. A SoundCloud link that is the `soundcloud url` twin of a linked YouTube row gets
no row of its own: the YouTube row is its one row, and the importer makes the link from it (an `editor file` tag keeps a row).
"""
import argparse, collections, csv, os, re

R = os.path.dirname(os.path.abspath(__file__)) + "/"
REPO = os.path.dirname(os.path.dirname(R.rstrip("/")))
OUT = R + "recordings.tsv"
HEAD = ["video id", "status", "hymns", "link label", "album / playlist", "album id", "youtube channel", "publisher / studio", "title", "note",
        "platform", "url", "instrumental", "language", "priority", "soundcloud url", "link order", "editor file"]
DB = os.environ.get("HYMNS_DB") or REPO + "/app/src/main/assets/hymns.sqlite"


def tsv(path):
    for l in open(path, encoding="utf8"):
        if l.strip() and not l.startswith("#"):
            yield l.rstrip("\n").split("\t")


GROUP_LANGUAGE = {"E": "English", "NS": "English", "BF": "English", "CH": "English", "C": "Chinese", "CS": "Chinese", "Z": "Chinese", "ZS": "Chinese",
                  "CB": "Cebuano", "FR": "French", "FRY": "French", "S": "Spanish", "SY": "Spanish", "K": "Korean", "G": "German", "GY": "German",
                  "J": "Japanese", "I": "Indonesian", "F": "Farsi", "SK": "Slovak", "GK": "Greek", "SW": "Kiswahili", "RUS": "Russian", "BUR": "Burmese",
                  "TA": "Tamil", "UR": "Urdu", "KI": "Kikuyu", "POR": "Portuguese", "POY": "Portuguese", "POL": "Polish"}   # T (Tagalog) is left out: T10xxx are English songs
ENGLISH_CHANNELS = ("Joseph's Storehouses", "Melody of Lilies", "Living Stream Ministry - Topic", "Loving the Lord - Topic", "Hymn Singing", "HymnsForAndroid")


def guess_language(r):
    """Chinese when the title or album has Chinese characters or the channel is Taiwan Gospel Book Room's; else the language of the
    first linked hymn's book; else English for the channels that only sing English; else blank (NYCYPCD and SoundCloud sing many)."""
    import re
    if re.search(r"[\u4e00-\u9fff]", r[8] + r[4]) or "Taiwan Gospel" in r[6] or "臺灣福音書房" in r[6] or "召會詩歌" in r[6]: return "Chinese"
    for h in r[2].split():
        g = re.match(r"[A-Z]+", h)
        if g and g.group(0) in GROUP_LANGUAGE: return GROUP_LANGUAGE[g.group(0)]
    if r[6] in ENGLISH_CHANNELS: return "English"
    return ""


PRIORITY_1_SOURCES = {
    "NYCYPCD",
    "Living Stream Ministry - Topic", "Living Stream Ministry", "LSM", "SoundCloud: livingstreamministry",
    "Taiwan Gospel Book Room - Topic", "臺灣福音書房 (official channel)", "Taiwan Gospel Book Room", "臺灣福音書房", "TWGBR",
}


def default_priority(r):
    """1 = LSM / NYCYPCD / Taiwan Gospel Book Room, 2 = Melody of Lilies, 3 = everything else."""
    sources = {r[3].strip(), r[6].strip(), r[7].strip()}
    if sources & PRIORITY_1_SOURCES:
        return "1"
    if "Melody of Lilies" in sources:
        return "2"
    return "3"


EDITOR_LANGUAGES = {"Spanish", "German", "Portuguese", "Polish"}


def apply_editor_priority(r):
    """The editor's rule (2026-12-03): a recording a book's editor lists (column `editor file`) is priority 1; for the books that have an editor
    (Spanish, German, Portuguese, Polish) the LSM / NYCYPCD recordings that were priority 1 are priority 2, so the editor's come first."""
    if r[17].strip():
        r[14] = "1"
    elif r[13] in EDITOR_LANGUAGES and r[14] == "1":
        r[14] = "2"


UNLINKED_INSTRUMENTAL_ALBUMS = {
    "Instrumental Hymns",
    "Instrumental Hymns (by Zack Miner)",
    "Sweet Feast of Love Divine - Instrumental",
    "Sweet Feast Of Love Divine (by Hymn CDs)",
    "Hymns of Praise 2",
    "Acoustic Hymns (by Andy Nguyen)",
}
UNLINKED_INSTRUMENTAL_VIDEOS = {"BCV2sRBFNPo", "fQpMHjyqY3o", "hODiKfKvUUI"}


def is_unlinked_instrumental(r):
    """True when an unlinked recording's album, title, or note shows it is instrumental."""
    album, title, note = r[4].strip(), r[8].strip(), r[9].strip()
    if r[0] in UNLINKED_INSTRUMENTAL_VIDEOS:
        return True
    if album in UNLINKED_INSTRUMENTAL_ALBUMS or album.startswith("讚美詩集"):
        return True
    if re.search(r"\((?:instrumental\.?|instr\.?)\)|^instrumental$", title, re.I):
        return True
    if re.search(r"\binstrumental\b|\binstr\.", note, re.I):
        return True
    return False


def sc_key(url):
    """A SoundCloud url without scheme, query and trailing slash, to compare two spellings of one track."""
    return re.sub(r"^https?://(www\.)?soundcloud\.com/", "", url or "").split("?")[0].strip("/").lower()


def soundcloud_rows(old_hymns=None):
    """The database's soundcloud links as rows of this file (empty list when there is no database)."""
    if not os.path.exists(DB): return []
    import sqlite3, re
    out = []
    old_hymns = old_hymns or {}
    for hymn, label, album, url, inst in sqlite3.connect(DB).execute(
            "select hymn_id, label, album, url, instrumental from link where kind='soundcloud' order by hymn_id, n_order"):
        path = re.sub(r"^https?://(www\.)?soundcloud\.com/", "", url).split("?")[0].strip("/")
        note = ""
        if not path: path, note = "(no url)/" + hymn, "the database row has an empty url"
        if inst == 1 and path in old_hymns and old_hymns[path]:
            hymn = old_hymns[path]
        user = path.split("/")[0]
        title = path.split("/")[-1].replace("-", " ")
        out.append([path, "linked", hymn, label or "", album or "", "", "SoundCloud: " + user, "", title, note, "soundcloud", url, "1" if inst else "", "", "", url, "", ""])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tracks"); ap.add_argument("--channel"); ap.add_argument("--publisher", default="")
    ap.add_argument("--studio-albums", default=""); ap.add_argument("--studio", default="")
    a = ap.parse_args()
    rows = collections.OrderedDict(); old_lang = {}; old_prio = {}; old_inst = {}; old_hymns = {}; old_order = {}; old_editor = {}
    if os.path.exists(OUT):
        for p in list(csv.reader(open(OUT, encoding="utf8"), delimiter="\t"))[1:]:
            p += [""] * (len(HEAD) - len(p)); old_lang[p[0]] = p[13]; old_prio[p[0]] = p[14]; old_inst[p[0]] = p[12]; old_hymns[p[0]] = p[2]; old_order[p[0]] = p[16]; old_editor[p[0]] = p[17]
            if p[10] != "soundcloud" or p[1] != "linked":      # the linked soundcloud rows are rebuilt from the database below; the others (unmatched, duplicate...) are kept
                rows[p[0]] = p
    if a.tracks:
        studio = {x.strip().lower() for x in a.studio_albums.split(",") if x.strip()}
        for l in open(a.tracks, encoding="utf8"):
            aid, al, v, t = l.rstrip("\n").split("|", 3)
            if v not in rows:
                pub = a.studio if al.lower() in studio else a.publisher
                rows[v] = [v, "", "", "", al, aid, a.channel, pub, t, "", "youtube", "", "", "", "", "", "", ""]
    for v, r in rows.items():
        if r[10] == "soundcloud": continue      # unmatched soundcloud rows: kept as they are
        if not r[1]: r[1] = "unmatched"         # a new row; status, hymns, link label and note of the others are the file's own
        note_inst = r[9].strip().lower() == "instrumental"
        if note_inst:
            r[9] = ""
        is_inst = r[12] == "1" or note_inst or (r[1] != "linked" and is_unlinked_instrumental(r))
        r[10], r[11], r[12] = "youtube", "https://www.youtube.com/watch?v=" + v, "1" if is_inst else ""
    # one row per recording (Lemuel 2026-12-13): a database soundcloud link whose track is already the `soundcloud url` twin of a linked
    # YouTube row is that row's own link (the importer makes it from the twin), so it gets no row of its own; only an editor's tag keeps one
    twins = {sc_key(r[15]) for r in rows.values() if r[10] != "soundcloud" and r[1] == "linked" and r[15]}
    sc = [r for r in soundcloud_rows(old_hymns) if sc_key(r[11]) not in twins or old_editor.get(r[0])]
    for r in sc:
        if r[0] in rows and rows[r[0]][10] == "soundcloud" and rows[r[0]][1] == "linked":      # the same track linked to several hymns
            rows[r[0]][2] = " ".join(sorted(set(rows[r[0]][2].split() + [r[2]])))
        else: rows[r[0]] = r
    for v, r in rows.items():
        r[13] = old_lang.get(v) or r[13] or guess_language(r)
        r[14] = old_prio.get(v) or r[14] or default_priority(r)
        r[16] = old_order.get(v) or r[16]
        r[17] = old_editor.get(v) or r[17]       # the soundcloud rows are rebuilt from the database: the editor's tag is kept by key
        apply_editor_priority(r)
    out = csv.writer(open(OUT, "w", newline="", encoding="utf8"), delimiter="\t", lineterminator="\n")
    out.writerow(HEAD)
    for r in rows.values():
        out.writerow(r)
    print(len(rows), "rows;", dict(collections.Counter(r[1] for r in rows.values())), "; soundcloud:", len(sc))


if __name__ == "__main__":
    main()
