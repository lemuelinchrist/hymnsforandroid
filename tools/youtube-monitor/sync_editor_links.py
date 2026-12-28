#!/usr/bin/env python3
"""Merge the recording links a book's editor wrote in the book's text file (`Video:` / `Soundcloud:` lines under a hymn) into recordings.tsv.

  python3 -I tools/youtube-monitor/sync_editor_links.py spanish [spanish-youth german-youth POR POY POL ...] [--dry-run]

Input: databaseProvisioner/build/editor-links/<book>.tsv (hymn id, kind, url), written by the book's Provision* script (EditorLinks.groovy).
The file decides, for the recordings it lists (Lemuel 2026-12-03, docs/EDITOR_LINKS.md):
  * a link not in recordings.tsv becomes a new row (status linked, channel "Editor file (<book>)", priority 1);
  * a link already there (same YouTube video id, SoundCloud path, or the SoundCloud twin of a YouTube row) keeps its row: the row's hymns of
    this book become the hymns the file lists (a recording in another place is moved), the other books' hymns stay, it is linked, priority 1,
    and the hymns are written in the column `editor file`;
  * a hymn that was listed before and no longer is loses the tag: the row is deleted when the editor made it (no publisher, no album, channel
    "Editor file..." or "SoundCloud: ..."), else it only loses the tag (priority back to the default) and the hymn stays.
A row nobody tagged is never touched. build_recordings.py keeps the tag and the priority rule (the LSM / NYCYPCD rows of Spanish, German,
Portuguese and Polish hymns are priority 2). The import (ImportNycypcdYoutube) then writes every link of the database from recordings.tsv.
"""
import csv, os, re, sys, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__)) + "/"
sys.path.insert(0, HERE)
import build_recordings as B

REPO = os.path.dirname(os.path.dirname(HERE.rstrip("/")))
LINKS = REPO + "/databaseProvisioner/build/editor-links/"
BOOKS = {   # book -> (regex of its hymn ids, language the recordings are sung in)
    "spanish": (r"S\d+", "Spanish"), "spanish-youth": (r"SY\d+", "Spanish"), "german-youth": (r"GY\d+", "German"),
    "POR": (r"POR\d+", "Portuguese"), "POY": (r"POY\d+", "Portuguese"), "POL": (r"POL\d+", "Polish"),
}


def key_of(kind, url):
    """YouTube video id, or SoundCloud path (user/track): the key of a row of recordings.tsv."""
    url = url.strip()
    if kind == "youtube":
        u = urllib.parse.urlparse(url)
        if u.netloc.endswith("youtu.be"): return u.path.strip("/").split("/")[0]
        q = urllib.parse.parse_qs(u.query)
        if "v" in q: return q["v"][0]
        m = re.search(r"/(?:shorts|embed|live)/([\w-]{11})", u.path)
        return m.group(1) if m else ""
    return re.sub(r"^https?://(www\.|m\.)?soundcloud\.com/", "", url).split("?")[0].strip("/")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dry-run" in sys.argv
    if not args: sys.exit(__doc__)
    rows = list(csv.reader(open(B.OUT, encoding="utf8"), delimiter="\t"))
    head, data = rows[0], [r + [""] * (len(B.HEAD) - len(r)) for r in rows[1:]]
    if head != B.HEAD: head = B.HEAD
    by_key = {r[0]: r for r in data}
    by_twin = {}
    for r in data:
        if r[10] == "youtube" and r[15]:
            by_twin[key_of("soundcloud", r[15])] = r
    log = []
    for book in args:
        if book not in BOOKS: sys.exit("unknown book " + book + ": " + ", ".join(BOOKS))
        rx, lang = BOOKS[book]
        mine = re.compile(rx + "$")
        f = LINKS + book + ".tsv"
        if not os.path.exists(f): sys.exit("missing " + f + ": run the book's Provision script first")
        listed = {}      # key -> [kind, url, set of hymns]
        for l in open(f, encoding="utf8"):
            if not l.strip(): continue
            h, kind, url = l.rstrip("\n").split("\t")
            k = key_of(kind, url)
            if not k: log.append("%s: cannot read the link %s of %s, skipped" % (book, url, h)); continue
            listed.setdefault((kind, k), [kind, url, set()])[2].add(h)
        seen = set()
        for (kind, k), (_, url, hymns) in listed.items():
            r = by_key.get(k) or (by_twin.get(k) if kind == "soundcloud" else None)
            if r is not None and r[18] == "piano":
                log.append("%s: %s is a piano video in recordings.tsv, not a recording: skipped (%s)" % (book, k, " ".join(sorted(hymns)))); continue
            if r is None:
                r = [k, "linked", " ".join(sorted(hymns)), "", "", "", "Editor file (%s)" % book, "", "", "from the %s file" % book,
                     kind, ("https://www.youtube.com/watch?v=" + k) if kind == "youtube" else url, "", lang, "1",
                     url if kind == "soundcloud" else "", "", " ".join(sorted(hymns)), ""]
                data.append(r); by_key[k] = r
                log.append("%s: new %s row for %s" % (book, kind, " ".join(sorted(hymns))))
            else:
                old = [h for h in r[2].split() if mine.match(h)]
                if set(old) != hymns:
                    log.append("%s: %s was %s, now %s" % (book, k, " ".join(old) or "(no %s hymn)" % book, " ".join(sorted(hymns))))
                other = [h for h in r[2].split() if not mine.match(h)]
                r[2] = " ".join(other + sorted(hymns))
                if r[1] != "linked": log.append("%s: %s was %s, now linked" % (book, k, r[1] or "(no status)")); r[1] = "linked"
                tag = [h for h in r[17].split() if not mine.match(h)] + sorted(hymns)
                r[17] = " ".join(tag)
            r[14] = "1"
            seen.add(id(r))
        # hymns listed before and now gone
        for r in list(data):
            was = [h for h in r[17].split() if mine.match(h)]
            if not was: continue
            now = [h for (kind, k), (_, _, hs) in listed.items() if by_key.get(k) is r or by_twin.get(k) is r for h in hs]
            gone = [h for h in was if h not in now]
            if not gone: continue
            r[17] = " ".join([h for h in r[17].split() if h not in gone])
            by_editor = not r[3].strip() and not r[4].strip() and (r[6].startswith("Editor file") or r[6].startswith("SoundCloud:"))
            if by_editor:
                r[2] = " ".join(h for h in r[2].split() if h not in gone)
                if not r[2].strip():
                    data.remove(r); by_key.pop(r[0], None)
                    log.append("%s: removed the row of %s (%s)" % (book, r[0], " ".join(gone)))
                    continue
                log.append("%s: %s no longer lists %s" % (book, r[0], " ".join(gone)))
            else:
                log.append("%s: %s (%s) is no longer listed for %s; the recording stays" % (book, r[0], r[6], " ".join(gone)))
            if not r[17].strip():
                r[14] = B.default_priority(r)
                B.apply_editor_priority(r)
    for r in data:
        B.apply_editor_priority(r)
    print("\n".join(log) if log else "no change")
    if dry: print("(dry run, nothing written)"); return
    out = csv.writer(open(B.OUT, "w", newline="", encoding="utf8"), delimiter="\t", lineterminator="\n")
    out.writerow(B.HEAD)
    for r in data: out.writerow(r)


if __name__ == "__main__":
    main()
