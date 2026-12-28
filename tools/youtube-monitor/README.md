# Recordings linked to hymns (`recordings.tsv`)

**`recordings.tsv` is the one file of the recordings that are linked to hymns** (since 2026-12-16 it holds only the rows with status
`linked`, YouTube and SoundCloud): the database import (`ImportNycypcdYoutube`), the library downloader and the other scripts read it. The status,
hymns, link label and note of a row are edited in this file by hand (or by the matching review tools) and kept by `build_recordings.py`.

Recordings that are **not** linked (not in the database, duplicates, other languages, non-songs, still undecided) are not kept in this
file any more; they are listed, one file per YouTube channel or SoundCloud account, outside this repository, and move here when they get linked.
The YouTube channel monitors (`check_channel.py`, `check_all_channels.py`, `match_titles.py`) were retired on 2026-12-16: only SoundCloud accounts
are monitored now. The link card shows the publisher (`link label`), else the album, never the channel. `label_map.tsv` maps a SoundCloud account or YouTube channel to the label its recordings show (a group or series name instead of a person's handle or name); `build_recordings.py` applies it to linked rows, keeps a hand-set label, and warns about a new SoundCloud account that has no entry. The raw name stays in `publisher / studio` and the title in `title`: the importer stores them in `link.artist` and `link.track` (not shown yet, for a Jukebox).

## recordings.tsv: where every recording came from

`recordings.tsv` has one row per linked track or video (2,705 rows, 2026-12-16): video id, status
(`linked`, `duplicate`, `not-in-database`, `other-language`, `pending-translation`, `not-a-song`, `kids-series`, `unavailable`, `new-tune` or `unmatched`), the hymns it is linked to, the link label,
the album or playlist (name and id), the YouTube channel, the publisher or studio (blank when unknown), the title and a note.
The titles of its NYCYPCD and other clean rows are also a source for the `hymns.title` column (a title is stored only when it differs from the first line; titles like `Hymn 313` are cleaned first). Until 2026-12-16 it also listed the tracks that are NOT linked, including songs not in the hymnal yet, so that they can be linked when the hymn
arrives. The database keeps the publisher (`label`), the album and the instrumental flag; this file is the record of the source (the channel). When a new channel or album is imported,
add its linked rows here by hand (the album names come from `topic_albums.py` and `yt-dlp --flat-playlist`); `build_recordings.py` then fills language, priority and the instrumental flag.
Loving the Lord - Topic: the albums that Joseph's Storehouses lists as "(by Hymn CDs)" are marked with the studio Hymn CDs.

**One file for all links (Lemuel 2026-11-19).** The last columns are `platform` (`youtube` or `soundcloud`), `url`,
`instrumental`, `language` and `priority` (`1` = LSM, NYCYPCD, or `TWGBR` / 臺灣福音書房; `2` = Melody of Lilies, Grace Notes Brothers, North Western Saints (`nwscds`); `3` = everything else; `5` = low-quality albums set by hand; `6` or more = a last resort: imported only when the hymn has no other recording (an instrumental one: no other instrumental of its tune), so it never competes with the others; filled once and kept by `build_recordings.py`, and read by `ImportNycypcdYoutube.groovy` to order each hymn's sung recordings and each tune code's instrumental recordings with lower numbers first). **One row per recording** (2026-12-13): a SoundCloud link that is the `soundcloud url` twin of a linked YouTube row has no row of its own; the YouTube row is its one row, and the importer makes the link from the twin. The other SoundCloud links (no YouTube twin) are a **mirror of the database** (the `link` table, kind `soundcloud`, written by the
youth books' provisioners or added by hand): every run of `build_recordings.py` rewrites those `soundcloud` rows from
`app/src/main/assets/hymns.sqlite`, so change a SoundCloud link in the database (and export it), never in this file (tune-keyed instrumental SoundCloud rows preserve their existing hymn ID in `recordings.tsv`). Their
`video id` is the URL path (`user/track`), status is always `linked`, channel `SoundCloud: <user>`; one track linked to several hymns is one row
with all the hymns. A row whose database `url` is empty is keyed `(no url)/<hymn>` and says so in the note (SY244 and SY247 on 2026-11-19).
**SoundCloud twins (Lemuel 2026-11-23).** The last column, `soundcloud url`, holds the SoundCloud track that is the same recording as a YouTube row (blank = none found); build_recordings.py keeps it. The rule: a track counts as the same recording only when it is in the same album (a SoundCloud set with the album's name, or a pair Lemuel confirmed, for example "Supplement Songs" = "Supplement Songs, Vol. 1 | Brothers in Dallas") and has the same title, ignoring case, punctuation, a trailing " / group", a hymn-number prefix and verse abbreviations (Matt = Matthew); inside a confirmed album a title that starts the same or has the same words in another order also counts. The same title in another album never counts: NYCYPCD records its own versions of songs. Melody of Lilies is one artist on both sites and SoundCloud only groups its singles, so there the title plus the length (YouTube runs up to 12 seconds longer) decide. A SoundCloud track with no YouTube twin is a row with `platform` soundcloud and status `unmatched` (video id = URL path, note "on SoundCloud only"): inside the album when YouTube has the album, otherwise before the database's soundcloud rows at the end of the file. Such rows stay until the database links them. Accounts matched: hymnstream (Joseph's Storehouses), livingstreamministry, nycypcd, melodyoflilies.
The scripts that read this file ignore the soundcloud rows because they look up YouTube video ids, channels and album ids
(`link_meta.py`, `update_descriptions.py`, `download_albums.py` on the media host: keep it that way).

## Piano videos (`kind` = `piano`)

Since 2026-12-28 the file also lists the piano videos (643 videos, 673 links), so that it accounts for every link of the app. The last column, `kind`,
is `piano` for them and blank for a recording. They are not recordings: the import writes them as links of kind `piano` (the "Piano videos" section),
never as sung or instrumental ones, and the caps, `priority`, `language` and `label_map.tsv` do not apply. `build_recordings.py` keeps the rows as they are.

- `link label` is the text the app shows ("1st tune", "Alt tune: 295"). When one video has another label on each of its hymns, it holds one label
  per hymn, in the order of `hymns`, separated by ` | ` (`E25 E51 E52`: `1st tune | Alt tune: 52 | As written`).
- `link order` (needed, a number) orders the videos of a hymn: a new second video of a hymn gets a higher number than the first.
- To add, change or remove one, edit its row and run `runImportNycypcdYoutube` and `:sqlite:exportSql`.

## Links the book's editor writes in the book's text file

`Video:` / `Soundcloud:` lines under a hymn in `Spanish2026.txt`, the Spanish Youth, German Youth, Portuguese and Polish files are not saved by
the Provision scripts any more: `sync_editor_links.py <book>` merges them into this file (column `editor file`, priority 1, the file wins
over the hymns of a row) and the import writes them. Spanish, German, Portuguese and Polish LSM / NYCYPCD recordings are priority 2.
Run `python3 -I tools/youtube-monitor/sync_editor_links.py spanish --dry-run` to see what a file would change. Details: `docs/EDITOR_LINKS.md`.

## Updating HymnsForAndroid descriptions and titles

`update_descriptions.py` updates the title (`<title> - <ID>`) and description (web app link, sheet music note when `app/src/main/assets/sheetMei/<ID>.mei` exists, and lyrics from `hymns.sqlite`) of `HymnsForAndroid` videos in `recordings.tsv` via the YouTube Data API v3. It needs `google-api-python-client` and `google-auth-oauthlib`, an OAuth Desktop client in `~/.config/hymnsforandroid/client_secret.json` (YouTube Data API v3 enabled) and caches its token in `~/.config/hymnsforandroid/youtube_token.json`, both outside the repo. Usage: `--video <ID> --show` (dry run), `--video <ID> --apply` (one video), `--apply` (all; unchanged videos are skipped, each update costs 50 quota units).
