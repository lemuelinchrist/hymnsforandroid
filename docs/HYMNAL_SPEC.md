# Hymns For Android: Functional & Data Specification

**Purpose.** This document describes Hymns For Android completely enough that someone can build an equivalent
hymnal on another platform (a PWA, a website, an iOS app, a custom Android app) without reading the Java code.
It covers the data (what is shipped, its format, its quirks), the business rules (how a hymn is assembled and
displayed, how search works, how navigation works), the screens, and the sheet-music subsystem.

- Describes the app as of **v5.6.0** (October 2026). Numbers (hymn counts, file counts) are from that build.
- **MUST / SHOULD / MAY** are used in the usual sense. MUST = needed to behave like the app. SHOULD = the app does it and
  users expect it. MAY = optional or platform-specific.
- Where the current app has a quirk or bug, §12 lists it. A rebuild should decide on each one deliberately rather than copy it by accident.
- Source of truth for anything not covered here: the code under `app/src/main/java/com/lemuelinchrist/android/hymns/`.
  Related docs: [`database_spec.md`](./database_spec.md), [`APP_ARCHITECTURE.md`](./APP_ARCHITECTURE.md),
  [`LANGUAGE_PROVISIONING_GUIDE.md`](./LANGUAGE_PROVISIONING_GUIDE.md), [`../tools/svg-to-lilypond/DESIGN.md`](../tools/svg-to-lilypond/DESIGN.md) §19.

---

## Contents

1. [Product summary](#1-product-summary)
2. [Shipped assets (what a rebuild consumes)](#2-shipped-assets-what-a-rebuild-consumes)
3. [Core concepts: Hymn ID and Hymn Group (book)](#3-core-concepts-hymn-id-and-hymn-group-book)
4. [Database: schema, conventions, quirks](#4-database-schema-conventions-quirks)
5. [Assembling a hymn (business rules)](#5-assembling-a-hymn-business-rules)
6. [Displaying a hymn (lyrics page)](#6-displaying-a-hymn-lyrics-page)
7. [Hymn actions (button bar)](#7-hymn-actions-button-bar)
8. [Navigation, history and favorites](#8-navigation-history-and-favorites)
9. [Search / Index](#9-search--index)
10. [Settings](#10-settings)
11. [Sheet music subsystem](#11-sheet-music-subsystem)
12. [Known quirks and decisions to make](#12-known-quirks-and-decisions-to-make)
13. [How the data is produced (upstream pipeline)](#13-how-the-data-is-produced-upstream-pipeline)
14. [Building a PWA / website: recommended approach](#14-building-a-pwa--website-recommended-approach)
15. [Acceptance tests](#15-acceptance-tests)

---

## 1. Product summary

A fully **offline** digital hymnal for the hymns used in the Lord's recovery, in 31 books (languages and
collections). No account, no tracking. The app uses the network only for SoundCloud: the SoundCloud bar (§7.7), when the reader taps a
SoundCloud recording, and the covers in the Recordings list (§9.1.2), when that list is open; for these the Android app asks the `INTERNET` and `ACCESS_NETWORK_STATE` permissions, and to play on
with the screen off `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` and `WAKE_LOCK` (all normal
permissions: granted at install, no prompt). Everything else works without a network.

Features:

| Feature | Summary |
|---|---|
| Lyrics reader | One hymn per page; swipe left/right to the previous/next hymn of the same book. Header with category, meter, time, key, tune code, Bible verses, author, composer. Stanza numbers and choruses in the book's colour. |
| Books (languages) | 31 books, chosen from a side drawer. Switching book opens the **same hymn in the new language** when a translation is known, otherwise hymn 1 of that book. |
| Related hymns | "OTHER LANGUAGES" grid under the subject: code and number of the same hymn in other books (`CS 305`), foldable. Tap to open. |
| Search / Index | 4 tabs: Hymn Numbers, Search (one list of hymns from first lines, subjects, authors, tunes and all lyrics; browse the current book when empty), Favorites, History. |
| Favorites | Heart button; listed in the Favorites tab; back up / restore as a short text file (one "ID – first line" per hymn). |
| History | Recently opened hymns (newest first, up to 100). The app reopens the last hymn on start. |
| Play | Loops the hymn's melody (MIDI file looked up by tune code). |
| Sheet music | Engraved from MEI with Verovio at screen width; piano or guitar (capo + chords derived), transpose ±6, "chords over lyrics" mode, jianpu (numbered notation) with the staff or instead of it (§11.3.2), pinch to zoom, dark in the dark themes. Translations can show their own lyrics under the borrowed sheet. On big screens (tablets, unfolded phones) the chords of the piano sheet can be edited, kept on the device and exported/imported (§11.5). |
| YouTube (optional) | Searches YouTube for the hymn (Settings → YouTube button, off by default). The hymn's piano videos are in the links card (§6.1). |
| Similar tune (optional) | Lists other hymns sung to the same tune, preferring the current language. |
| Share | A menu: share the lyrics, share a link to the hymn in the web app, or copy the lyrics. |
| Display settings | Font size (5 steps), theme (System default / Light / Dark / Black), keep screen on, hide books you don't use (Hymn books), a QR code to share the app (§10). |

---

## 2. Shipped assets (what a rebuild consumes)

Everything the app needs at runtime is in the repository. A rebuild does **not** need hymnal.net or any server.

| Asset | Location | Format | Count / size | Used for |
|---|---|---|---|---|
| Hymn database | `app/src/main/assets/hymns.sqlite` (built from `sqlite/hymns.sql`, see §13) | SQLite 3 | 14,127 hymns, 71,090 stanzas, 674 video links; 18 MB | everything textual |
| Book list, names, colours, order | `app/src/main/java/.../HymnGroup.java` | Java enum  | 31 books | drawer, colours, ID parsing |
| Book icons | `app/src/main/res/drawable/book_icon_border.xml`, `book_icon_fill.xml`, and `book_glyph_<code>.xml` (lowercase code: `book_glyph_e.xml`, `book_glyph_cs.xml` …), composed & dynamically tinted by `style/BookIcons` | Android VectorDrawable (`36dp`, viewport 364×364) | 2 frame + 31 glyph XMLs | drawer, search list rows, the Languages (Hymn Books) dialog |
| Melodies | `app/src/main/res/raw/m<tune>.mid` | Standard MIDI | 1,459 files (one tune is an .mp3); 6.5 MB (was 2,500 files, 14.0 MB, before the NS, BF and CH files were removed on 2026-11-24) | Play button |
| Sheet music | `app/src/main/assets/sheetMei/<hymnId>.mei` | MEI 5.0 XML | 3,448 (E 1362, NS 1238, CS 293, CH 243, BF 184, C 128); 45 MB | sheet viewer |
| Translated sheet lyrics | `app/src/main/assets/sheetLyrics/<hymnId>.json` | JSON (§11.6) | 2,449 (Z 757, C 632, ZS 461, FR 239, CS 194, FRY 166): every French and French Youth hymn that has a sheet; about 10 MB | sheet viewer overlay |
| Sheet viewer (web) | `app/src/main/assets/viewer/` (Verovio, `verovio-toolkit-wasm.js`; the page is the web app's sheet code, `tools/web/src` and `tools/web/android`, copied in by `app/build.gradle`) | HTML/JS; Verovio 6.3.0 (LGPL-3.0) | 7.3 MB | **the same code as the web app** |
| UI icons | `app/src/main/res/drawable*/` | Material icons (vector/PNG) | — | buttons |

---

## 3. Core concepts: Hymn ID and Hymn Group (book)

### 3.1 Hymn ID

A string `<GROUP><NUMBER>`, e.g. `E1`, `C215`, `NS10012`, `SW36`. It is the primary key everywhere (database,
favorites, history, file names of `.mei` and `.json`).

Parsing rule (MUST match `HymnGroup.getHymnGroupFromID` / `getHymnNoFromID`):

- The group is the **leading letters** of the ID (1 to **3**, upper-cased: `E`, `CS`, `POR`); the number is the rest,
  and it starts with a digit. (Until v5.8.3 a code was at most two letters; three-letter codes came with the
  Portuguese and Polish books, so that a book can be named by its language and a language can have two books.)
- An ID whose group is unknown is invalid (skip it silently in lists).
- **Old codes**: three books were renamed in 2026-11 to the three-letter codes their contributors already use: Burmese
  `MY` is now `BUR`, Russian `R` is `RUS`, French Youth `FY` is `FRY`. An old code still resolves to the new one when a
  hymn ID is read, typed or opened from a link (`MY637` is `BUR637`), and what a device saved is migrated once:
  History and Favorites, the hidden books (Android: `CodeMigration`), the web app's stored favorites, recent hymns,
  hidden books and current book. Chord edits need nothing: they are kept per sheet, and no MY, R or FY hymn has a sheet of
  its own.

The number part is a string. It is numeric for every hymn today, but compare and sort it as `CAST(no AS decimal)`.
Numbers are **not** contiguous: `SW` uses printed page numbers (gaps), `KI` and `FRY` follow their book's page order, `TA` and `UR` use the English numbers (gaps), `NS` has a block from 10002 (Long Beach songs:
LB12 = `NS10012`), `T` goes up to 30017, `G` to 10002, `SK` to 3049.

The **default hymn** is `E1`.

### 3.2 Hymn Groups (books)

Order below is the **display order** (drawer, settings, iOS book picker). Colours: *day* = Material 500, used for the
toolbar, stanza numbers, chorus text and the button bar; *night* = Material 200, used for stanza numbers/chorus and the
"Hide" link in the dark themes (each at least 4.5:1 on the dark card; Farsi and Slovak were lightened for it in v5.8).

| # | Code | Display name | Day colour | Night colour | Text align | "Big" book¹ | Hymns |
|---|---|---|---|---|---|---|---|
| 1 | `E` | English | `#3D577A` | `#B0BEC5` | left | yes | 1362 |
| 2 | `C` | Chinese (Traditional) | `#669900` | `#A5D6A7` | left | yes | 786 |
| 3 | `CS` | Chinese Supplement (Traditional) | `#9933CC` | `#CE93D8` | left | yes | 513 |
| 4 | `Z` | Chinese (Simplified) | `#669900` | `#A5D6A7` | left | yes | 786 |
| 5 | `ZS` | Chinese Supplement (Simplified) | `#9933CC` | `#CE93D8` | left | yes | 513 |
| 6 | `CB` | Cebuano | `#FF8800` | `#FFCC80` | left | yes | 584 |
| 7 | `T` | Tagalog | `#009688` | `#80CBC4` | left | yes | 1176 |
| 8 | `FR` | French | `#E91E63` | `#F48FB1` | left | yes | 248 |
| 9 | `FRY` | French Youth | `#E91E63` | `#F48FB1` | left | yes | 176 |
| 10 | `S` | Spanish | `#3F51B5` | `#9FA8DA` | left | yes | 910 |
| 11 | `SY` | Spanish Youth | `#3F51B5` | `#9FA8DA` | left | yes | 426 |
| 12 | `K` | Korean | `#795548` | `#BCAAA4` | left | yes | 1144 |
| 13 | `G` | German | `#FF5722` | `#FFAB91` | left | yes | 482 |
| 14 | `GY` | German Youth | `#FF5722` | `#FFAB91` | left | yes | 271 |
| 15 | `J` | Japanese | `#8BC34A` | `#AED581` | left | yes | 780 |
| 16 | `I` | Indonesian | `#F44336` | `#E57373` | left | yes | 1133 |
| 17 | `BF` | Be Filled | `#0099CC` | `#90CAF9` | left | **no** | 438 |
| 18 | `NS` | New Songs | `#CC0000` | `#EF9A9A` | left | **no** | 1246 |
| 19 | `CH` | Children | `#AFB42B` | `#E6EE9C` | left | **no** | 243 |
| 20 | `F` | Farsi | `#673AB7` | `#B39DDB` | **right** (RTL) | yes | 329 |
| 21 | `SK` | Slovak | `#9C27B0` | `#CE93D8` | left | yes | 360 |
| 22 | `GK` | Greek | `#03A9F4` | `#4FC3F7` | left | yes | 124 |
| 23 | `SW` | Kiswahili | `#00838F` | `#4DD0E1` | left | yes | 101 |
| 24 | `RUS` | Russian | `#1565C0` | `#64B5F6` | left | yes | 800 |
| 25 | `BUR` | Burmese | `#2E7D32` | `#66BB6A` | left | yes | 706 |
| 26 | `TA` | Tamil | `#546E7A` | `#90A4AE` | left | yes | 305 |
| 27 | `UR` | Urdu | `#880E4F` | `#F06292` | **right** (RTL) | yes | 496 |
| 28 | `KI` | Kikuyu | `#FF6F00` | `#FFB300` | left | yes | 96 |
| 29 | `POR` | Portuguese | `#33691E` | `#7CB342` | left | yes | 1360 |
| 30 | `POY` | Portuguese Youth | `#33691E` | `#7CB342` | left | yes | 140 |
| 31 | `POL` | Polish | `#5E35B1` | `#B39DDB` | left | yes | 424 |

¹ "Big" = a language hymnal (as opposed to the BF/NS/CH song collections). Describes the book only; no feature depends on it since v5.20.

Chinese lyrics (`C`, `CS`, `Z`, `ZS`) write the second-person pronoun for God (the Lord, the Father, the Spirit) as 祢 and for a person as 你 (a sinner, a fellow believer, the singer's own soul, Satan or death, and Christ speaking to us); 祂 is God in the third person and 它 a thing. The simplified books follow the traditional ones character by character. The search form does not fold 祢 into 你.

Youth books share their language's colours by design. `I` (Indonesian) is **disabled by default** (§10).

A rebuild SHOULD keep this table as data (JSON) rather than code, so a new language is a data change. Adding a
language today = new rows in the DB + an enum entry + an icon (see `LANGUAGE_PROVISIONING_GUIDE.md`).

---

## 4. Database: schema, conventions, quirks

### 4.1 Tables

```sql
CREATE TABLE "hymns" (
  "_id" VARCHAR NOT NULL PRIMARY KEY,   -- Hymn ID, e.g. 'E1'
  "author" VARCHAR, "composer" VARCHAR,
  "first_chorus_line" VARCHAR, "first_stanza_line" VARCHAR,
  "hymn_group" VARCHAR,                 -- 'E', 'C', ...
  "key" VARCHAR, "main_category" VARCHAR, "meter" VARCHAR,
  "no" VARCHAR,                         -- number within the book, as text
  "sub_category" VARCHAR, "time" VARCHAR,
  "tune" TEXT,                          -- melody code, also the MIDI file name
  "parent_hymn" TEXT,                   -- Hymn ID this one inherits from (translation -> original)
  "verse" TEXT,                         -- Bible references, comma separated
  "related" TEXT,                       -- comma-separated Hymn IDs (same hymn in other books)
  "new_tune" INTEGER,                   -- 1 = a New Tune (hymnal.net's, or a translation of one): the header says "(New Tune)" and lists add it to the first line. NULL for all others
  "title" TEXT                          -- the hymn's title when it differs from its first line (NULL = the first line is the title); a child without one takes its parent's (§5.1); no "(New Tune)" text. Searched (§9.3), not shown on the page yet
);
CREATE TABLE "stanza" (
  "parent_hymn" TEXT NOT NULL,          -- Hymn ID the stanza belongs to (NOT the parent hymn concept)
  "no" TEXT NOT NULL,                   -- '1','2',..., 'chorus', 'note', ... (see 4.3)
  "text" TEXT,                          -- HTML-ish text, lines separated by <br/>
  "note" TEXT,                          -- optional performance note, e.g. 'Sisters sing'
  "id" INTEGER NOT NULL PRIMARY KEY,
  "n_order" INTEGER                     -- display order within the hymn
);
CREATE TABLE "link" (                   -- links of a hymn to places outside the app (piano videos, and the YouTube and SoundCloud links of the youth books)
  "id" INTEGER NOT NULL PRIMARY KEY,
  "hymn_id" TEXT NOT NULL,              -- a HYMN ID for piano / sung links (e.g. 'E8'), or a trimmed tune code for instrumental=1 links (e.g. '113355666653')
  "kind" TEXT NOT NULL,                 -- 'piano' (a piano video of the hymn's tune), 'youtube' or 'soundcloud' (a sung recording of this hymn/parent, or an instrumental of its tune)
  "label" TEXT,                         -- piano: the text shown ('1st tune', 'Alt tune: 295', 'New tune' ...); youtube/soundcloud: the PUBLISHER of the recording ('NYCYPCD', 'TWGBR', 'Hymn CDs'; empty when unknown, never the channel)
  "url" TEXT NOT NULL,                  -- the whole address, e.g. 'https://www.youtube.com/watch?v=DL6lgn78DcU'
  "n_order" INTEGER,                    -- order among the hymn's links of that kind, from 1
  "album" TEXT,                         -- youtube/soundcloud: the album or playlist the recording is from
  "instrumental" INTEGER,               -- youtube/soundcloud: 1 for an instrumental recording, else NULL
  "artist" TEXT,                        -- youtube/soundcloud: who made it as the source names them (account, artist, studio), kept even when the label shows a mapped group name; the second line of a card whose album has no label (when it differs from the album); also for a Jukebox
  "track" TEXT                          -- youtube/soundcloud: the recording's own title; not shown yet
);
CREATE INDEX stanza_parent_hymn ON stanza (parent_hymn, n_order);
CREATE INDEX link_hymn ON link (hymn_id, kind, n_order);
CREATE INDEX hymns_first_lines ON hymns (first_stanza_line, first_chorus_line);
CREATE VIEW "hymns_stanza" AS SELECT * FROM hymns INNER JOIN stanza ON hymns._id = stanza.parent_hymn;
-- SEQUENCE (SEQ_NAME, SEQ_COUNT): JPA bookkeeping of the provisioner; ignore.
```

### 4.2 Field conventions

| Field | Convention / example |
|---|---|
| `first_stanza_line` | First line of stanza 1, used as the hymn's **title** in every list. May be empty for chorus-only songs (then use `first_chorus_line`; 1 hymn, `NS802`, has neither). |
| `title` | The hymn's real title, only when it is not the first line (NS songs, hymns with a name like `It is well`); empty otherwise, and a child takes its parent's. A song's first line is its title in every list; `title` is only searched for now. Sources: the `<title type="main">` of its `sheetMei` file, the recording titles in `tools/youtube-monitor/recordings.tsv`, songbase. |
| `first_chorus_line` | First chorus line; English data has it in capitals (`ONCE FOR ALL-OH, SINNER, RECEIVE IT;`). |
| `main_category` / `sub_category` | Subject, e.g. `Blessing of the Trinity` / `His Plan`; Chinese `頌讚三一神` / `祂的計畫`. |
| `meter` | `8.5.8.3.` (English) or `8583` (Chinese), or `Peculiar Meter.` |
| `time` | `4/4`. Chinese hymns often put key+time in `key` (`降A大調4/4`) and leave `time` empty. |
| `key` | `Ab Major`, `F Minor` (English); localized in other books. |
| `tune` | Melody code made of scale-degree digits, e.g. `5553216153222`. One code has a letter (`5543321666665b`). **May have leading/trailing spaces: trim it.** `0` or empty = no tune. |
| `author`, `composer` | Free text, in hymnal.net's form where the hymn is on hymnal.net: full name and years, `Adapted from …`, `Translated by …`, several people separated by `; ` (e.g. `Gerhard Tersteegen (1697-1769); Translated by Emma Frances Shuttleworth Bevan (1827-1909)`). Empty/NULL = unknown. (Until v5.7 the printed hymnal's marks `*` = Witness Lee and `+` = Watchman Nee were stored as is.) |
| `verse` | `Genesis 12-50,` (often with a trailing comma). 781 hymns have it. |
| `related` | `SW36,GK89,K1,J1,...,` — **may have a trailing comma and empty entries; may contain IDs of hymns that don't exist** (filter them). Reciprocity is intended but not guaranteed. |
| `parent_hymn` | Usually the English (or NS/BF) original of a translation. One-way pointer. |
| Empty vs NULL | Both occur for "no value". Treat `NULL` and `''` the same everywhere. |

### 4.3 Stanza `no` values and their meaning

| `no` value | Count | Meaning / rendering |
|---|---|---|
| `1`, `2`, … `26` | ~64,000 | numbered stanza; label = the number |
| `4a`, `4b`, `6a`, `-`, `verse`, `chorusverse`, `copyright` | few | stanza with that literal label |
| `chorus` | 8,135 | chorus (exact match, lower-case). A hymn may have several (e.g. brothers/sisters alternate, E1118). |
| contains `note` (`note`, `beginning-note`, `end-note`) | 311 | an editorial note: full-width, italic, red |

### 4.4 Stanza `text` markup

- Lines are separated by `<br/>`; text usually ends with a trailing `<br/>`.
- May contain `<i>`, `<u>`, `<b>` and HTML entities. Treat it as a tiny HTML subset; when displaying on the web,
  **sanitize** (allow only `br`, `i`, `u`, `b`) rather than injecting raw HTML.
- `note` column (stanza-level, not the `note` stanza type): a cue like `Sisters sing`, shown before a chorus as `(Sisters sing)`.

---

## 5. Assembling a hymn (business rules)

### 5.1 Loading a hymn (MUST)

`get(hymnId)`:

1. Read the `hymns` row; trim `tune`.
2. Read its stanzas: `SELECT * FROM stanza WHERE parent_hymn = :id ORDER BY n_order`.
3. `isNewTune = (new_tune == 1)` — the hymn's own `new_tune` column, never inherited from the parent; shown as "(New Tune)" in the header. Every list that shows a first line (hymn numbers, first lines, favorites, history, subjects, authors, tunes, same-tune choices) and the search (its `line`, `first` and `chorus`, so typing "new tune" finds them) shows `first line + " (New Tune)"` for such a hymn; the stored first lines never contain that text, and sharing and the YouTube search use the plain line.
4. If `parent_hymn` is set, load the parent **recursively with the same rules** and fill every *empty* child field
   from it:

   | Child field empty? | Take from parent |
   |---|---|
   | author, composer, time, tune, key, meter, verse, title | same field |
   | main_category | **both** main_category and sub_category |
   | stanzas (none at all) | the parent's stanzas (33 hymns rely on this) |
   | sheet music | — (resolved separately, §11.1) |

   **Own tune:** a New Tune whose parent is not one (`new_tune` = 1 on the hymn, not on its parent: a BF New Tune of an English
   hymn), **or a child hymn whose own non-empty `tune` differs from its parent's `tune`** (ignoring prefix-length differences
   where one code starts with the other), does **not** take composer, time, tune or key from the parent, nor its sheet music
   (§11.1), piano videos or recordings in the links card: they are another tune. A translation of a New Tune has the New Tune
   as parent and borrows from it as usual.

   The child's own `no`, `first_stanza_line`, `first_chorus_line`, `hymn_group` are never inherited.
5. Related set (§5.2).

### 5.2 Related hymns (MUST)

```
related(h) = split(h.related, ',')
           ∪ split(parent.related, ',')     -- if h has a parent
           ∪ { h.parent_hymn }              -- if set
           − { h._id, '' }
```

Then, for display, drop IDs whose group is unknown or **disabled** in settings (§10), and (SHOULD) drop IDs that
don't exist in the DB. The app stores the set unordered; a rebuild SHOULD order chips by the book order of §3.2.

`relatedIn(h, group)` = the first ID in `related(h)` whose group is `group`, else none.

### 5.3 Book contents and order

The hymns of a book, in reading/swipe order: `SELECT no FROM hymns WHERE hymn_group = :g ORDER BY CAST(no AS decimal)`.

---

## 6. Displaying a hymn (lyrics page)

### 6.1 Page structure (top to bottom)

1. **Toolbar** (app bar): hamburger (opens book drawer), title = the **Hymn ID** (e.g. `E1`), Search icon, Settings icon.
   Background = the book's colour in the theme (§6.3). Hides when scrolling down, reappears when scrolling up
   and whenever a new hymn is opened.
2. **Header card** (always shown: it holds the buttons):
   - Subject line, centred (omitted when empty): **main_category** (bold), newline, sub_category, newline `(New Tune)`
     if `isNewTune`.
   - **Other languages** (since v5.7; omitted when the hymn has no related hymn in an enabled book), so a brother can
     call the hymn in several languages without scrolling:
     - A row: `OTHER LANGUAGES` (12sp, bold, letter-spaced, muted), the count in a small rounded badge, and at the right
       `Hide ▴` / `Show ▾` in the book's colour (its night colour in the dark themes). Tapping the row folds or unfolds the grid.
     - A grid of the related hymns: book **code** (muted, ~0.82× the number's size, one fixed width so the numbers line
       up) and **number** (bold), e.g. `CS 305`. No border, no colour dot. Order: the books' drawer order (the
       `HymnGroup` order), then the number. Columns: as many as fit (4 on most phones at the default size;
       2 to 8). Number size = font size − 4sp (at least 12sp). Tap = open that hymn *and remember where we came from* (§8.2).
     - Folded or not is **one setting for every hymn** (`otherLanguagesFolded`, default false = open), kept across
       restarts; pages already built next to the current one follow it at once.
     - **Back-to-hymn button** (a switch to a related hymn, by this grid or by choosing a book in the drawer when the
       hymn has a related hymn there): a round button, 60dp, on the lower right of the hymn page, above the
       navigation bar, **not there by default**. It appears when a related hymn is opened and is labelled with the
       **hymn just left** (`C45`), filled with that hymn's book colour (the same as its button bar), white bold text.
       Tapping it opens that hymn the same way, so the button now shows the hymn that was left in turn: a meeting in
       two languages goes back and forth with it. It disappears as soon as any other hymn is shown (a swipe, Search,
       Back, a similar tune). Opening a hymn goes straight to it, never through hymn 1 of its book.
       The web app has both: its other-languages section uses the same foldable `OTHER LANGUAGES` badge grid (`otherLanguagesFolded`, default open), shown inside the header card on narrow screens (`< 840 px`) and as its own card in the right Companion Rail on wide screens (`≥ 840 px`), and the back-to-hymn button is the same 60px round button on the lower
       right, shown after a grid or hymnal choice that switches language and removed by any other hymn.
     - **Where the related hymn opens:** a related hymn opens at the **same relative place** as the hymn left
       (scroll position ÷ scroll range, so verse 10 of a long hymn goes to about verse 10 of its translation, since
       the languages differ in line heights), not at its top; this holds for the back-to-hymn button and the drawer
       too. Any other hymn (Search, Back, similar tune, swipe) opens at its top. The grid itself is at the top of the
       page, so a switch from it starts from the top; the button and the drawer work from anywhere in the hymn.
   - **Button bar**: a pill (corner radius 25dp) filled with the book's day colour holding white icons:
     Favorite ♡/♥, Play ▶/❚❚, Sheet music, YouTube (conditional), Similar tune (conditional), Share. See §7.
3. **Lyrics card** (§6.2).
4. **Details card** (hidden when none of these has a value): label `DETAILS` (12sp, bold, letter-spaced, muted), then
   a two-column table at font size − 2sp, one row per item, omitted when empty, in this order: label (muted) | value
   (wraps in its own column, selectable): `Meter` · `Time` (with the key when both exist: `4/4 · Ab Major`), or `Key`
   when there is only a key · `Tune` (omit when `0`) · `Verses` · `Author` · `Composer`.
   `Verses` are links to the Bible (below). Every other value is a link (underlined, book accent colour; the time and the key are separate links) that
   opens the search screen on the Search tab, all books, with that value in the box. The search looks **only in one
   column of the `search` table** while the box still holds the link's words: `music` for meter, time, key and tune,
   `people` for author and composer (an author is searched without the dates and `v. N`). Time and meter are searched
   as a quoted phrase, since `4/4` in search form is `4 4`, a scripture reference (`Mt. 4:4`) in a subject or the
   lyrics. Editing the words searches everywhere again. (The web app does the same: the link is
   `#/search?q="4/4"&all=1&in=music`, and `in=` stays on the hymnal / all hymnals switch but not on typing.)
   (Until v5.6 these were in the header card and the related hymns were pills with book names at the bottom: the
   numbers moved up because brothers call hymns in several languages during meetings.)
   **Verses** (Bible references): the hymn's `verse` text ("Ephesians 2:5-6,18,19-22,") is shown as a list of separate
   references (`Ephesians 2:5-6, 18, 19-22`, without the trailing comma); each one that can be read is a link (underlined,
   book accent colour) to the Recovery Version text, as hymnal.net links them: `https://text.recoveryversion.bible/` +
   `<NN>_<Book>_<chapter>.htm` + `#<Abbr><chapter>-<verse>` (e.g. `66_Revelation_5.htm#Rev5-12`; the 66 books' file
   names, anchor codes and chapter counts are in `content/Scripture.java` and `tools/web/src/scripture.js`, which hold
   the same table and rules). It opens in the browser (Android: `ACTION_VIEW`; web: a new tab). Rules: the parts are
   separated by commas or semicolons; a part with no book goes on from the one before (a bare `18` after `Ephesians 2:5-6`
   is verse 2:18, and `19-22` its range; after a chapter alone, as in `Psalms 42,43`, a bare number is a chapter); a range
   links to its first verse; a chapter alone, a chapter range (`Revelation 18-21`) or a book alone link to the chapter's
   page (the first one); in a book of one chapter (Obadiah, Philemon, 2 John, 3 John, Jude) a number is a verse;
   a trailing `a`/`b` is ignored; book names are English, Portuguese or Spanish (accents and spaces ignored); anything
   else (another language's book names, a chapter the book doesn't have, a part before any book) stays plain text. Only
   the link is made: the Bible text is not copied into the app (it is copyrighted).
5. **Jukebox** (hidden when the hymn has nothing to play: no sheet to play (`Hymn.getSheetToPlay()`, §7.2), or a chords-only sheet; on phones stays hidden until Play is pressed on the lyrics and `✕` stops and hides it; on Android tablets/foldables `sw600dp+` appears by default in an idle/ready state in the right Companion Rail — collapsed on `sw600dp`, expanded on `sw600dp-w840dp`, with `✕` hidden): styled in the **Unified Bottom Dock** design shared with the sheet viewer — a 3 px/dp top progress bar, a slim 1-row mini-player bar (circular accent Play/Stop button, active style name + `♩ = <bpm> · Loop · Bar N of M` metadata — or, on multi-tune hymns, a clickable current-tune selector `Main tune ▾` with its tune label (`Main tune ▾`, `Alternate - <name> ▾`) that opens a dropdown menu to switch tunes — Loop icon toggle, Expand/Collapse chevron, and Close `✕`), and a collapsible drawer containing four segmented category tabs (`Hymn's own` | `Piano` | `Guitar` | `Melody`), a horizontal scrollable rail of style chips (attached `↻` shuffle side-buttons appear only in the sheet music viewer, keeping the lyrics Jukebox simple for singing), a `More walking` switch for `Chorale`, and a Tempo slider (`♩ = 108`, 0.5×–1.5× by twentieths; tapping the tempo resets to the hymn's own). On the web app's Lyrics tab on narrow screens (`< 840 px`) it floats as a frosted bottom dock (`.ud-dock.jukebox-dock`), while on wide screens (`≥ 840 px`) it sits inline in the right Companion Rail (`.ud-dock.jukebox-inline`, collapsed on `840–1079 px`, expanded on `≥ 1080 px`, with `✕` hidden) beside a `Lyrics | Sheet | Split` (`Split` at `≥ 1200 px`) view switcher in the header card; on Android's lyrics page (`content/JukeboxCard`) it sits as a matching inline `CardView` above the lyrics on phones and in the right Companion Rail on `sw600dp+` (where the page uses a two-pane Companion Rail layout capped at 1280 dp centered with padding: left pane holds Header, 2-column Lyrics on `sw600dp-w840dp`, and 2-column Listen & Links; right rail holds Details at top, Jukebox, Other Languages card, and the foldable "Also sung to this tune" / "Tunes for this hymn" card `SameTuneSection`). On multi-tune hymns, `SameTuneSection` / `sameTuneNode` shows **"Tunes for this hymn"** with one grouped section per tune (label + tune label + inline `Play` and `Sheet` buttons, followed by other hymn families matching that tune's `tune` code). The categories and styles (`tools/web/src/jukebox.js` `GROUPS` and `STYLES`, mirrored by `JukeboxCard.java`): **Hymn's own** (only for a sheet naming `<identifier type="hands">`), **Piano** · Plain, Chorale (+ `More walking`), Flowing, Lively, Walking, **Guitar** · Fingerpicking, Folk strum, Ballad, Backbeat strum (offered only for a sheet with four beats in the bar), Country, and **Melody** ("Melody alone") — for full technical details on how each style and mood engine works, see [`ACCOMPANIMENT_STYLES.md`](./ACCOMPANIMENT_STYLES.md). A change while playing continues seamlessly from the same bar. Loop is remembered on the device (`jukeboxLoop` / `hfw.jukebox`); tempo and active tune reset per hymn (always opening on `Main tune`). Android plays through `SheetPlayer` (§7.2) running `jukebox.js`, so both apps sound identical.
6. **Listen and links card** (below the jukebox; hidden when it has nothing to show; folds as the jukebox does): a title row `LISTEN AND LINKS` with `Hide ▴`, then sections, each with a
   heading (`RECORDINGS`, `INSTRUMENTAL`, `PIANO VIDEOS`, `NEW TUNES`, in capitals) and the number of links on its right; a section with nothing is left out.
   - **Recordings & Instrumental**: `link` rows of kind `soundcloud` and `youtube`, ordered by `n_order, kind` (imported sorted by recording priority from `recordings.tsv`, with SoundCloud preferred over YouTube when a SoundCloud twin exists, and SoundCloud before YouTube on `n_order` ties). Sung recordings (`instrumental` IS NULL/0) are keyed by `hymn_id` and shown under `RECORDINGS`; universal instrumental recordings (`instrumental` = 1) are keyed in `link.hymn_id` by the trimmed **tune code**, capped at **one per tune code** on import (keeping the single highest-priority match, while all matched instrumentals stay preserved in `recordings.tsv`), and shown in their own `INSTRUMENTAL` section right below `RECORDINGS` for every hymn across all languages sharing that tune (so a hymn with only an instrumental recording shows `INSTRUMENTAL` instead of `RECORDINGS`, never mistaken for a vocal recording). A row is a link at least 56 dp tall:
     a round icon (play for sung YouTube, SoundCloud's mark made simple, three sound bars and a cloud, for SoundCloud: the same drawing in both apps, music note for instrumental) in the book's accent colour, a first line, a second line and an arrow `↗`. The first
     line is the **publisher** (`label`: who made the recording: NYCYPCD, Living Stream Ministry, TWGBR, Hymn CDs, the group of a "Playlist (by Group)",
     ...), else the **album** (`album`: the album or playlist), else the platform (`YouTube` / `SoundCloud`); the second line is the album
     after a publisher; after an album with no publisher, the `artist` when there is one, else the platform. The YouTube channel is never shown. When two links of one list (Recordings, Instrumental, or one New Tune's recordings) have the same first line, each gets its number in list order ("Saints' Singing 1", "Saints' Singing 2"); a first line that is alone stays as it is. An instrumental recording (`instrumental` = 1) also shows an
     `Instrumental` pill badge (tinted with the book's accent colour) beside its first line so it stays visible even when a long title truncates. A tap opens the stored `url`, except on a **sung SoundCloud recording**, which plays in the app's SoundCloud bar with the rest of its album (§7.7); its arrow is `▸` instead of `↗`, and a long press (Ctrl/Cmd-click on the web) opens it on SoundCloud as before. A link with neither a publisher nor an album is one a book's
     editor chose (the Spanish and German youth books): it is always shown. A hymn with **no** sung recording of its own shows those of the nearest
     hymn above it (parent, grandparent, ... up to 5 steps, never past a New Tune whose parent has another tune, §5.1); when that hymn is in another language (`HymnGroup.getLanguage`: English for E/BF/NS/CH,
     Chinese for the four Chinese books, the youth books and supplements in their main language) each sung first line starts with the language
     (`English – NYCYPCD`) so it is not taken for a recording in the hymn's own; a hymn with any sung recording of its own gets nothing inherited. Tune-keyed instrumentals never carry a language prefix (they are language-neutral).
   - **Piano videos**: `link` rows of kind `piano` where `hymn_id` is this hymn, else its parent (never for an own-tune New Tune, §5.1) (`n_order`): the label (`1st tune`) over
     `Piano video · YouTube`. A tap opens the url with `https://www.youtube.com/watch?v=` replaced by `https://www.youtube.com/embed/` (the web
     app opens the watch address as it is).
   - **New tunes**: the hymns whose `parent_hymn` is this hymn, `hymn_group` `BF` and `new_tune` = 1, in number order. Only each tune's own
     sung recordings and its tune-keyed instrumentals are listed (first line as above, second line `BF94 · <album>`): the way into the
     New Tune's words is the "Tunes for this hymn" card, whose label `New Tune - BF94 ›` is a link that opens that hymn in the app. A New Tune
     that is not in that card (it has no sheet, so no `hymn_tunes` row) keeps a row `BF94 · New tune` / `Same words, another tune · opens in
     the app` (arrow `›`) with its recordings indented under it. A New Tune itself, or a hymn with none, has no such section.
   - **Showing more**: a section shows its first 3 links (a New Tune's row, when it has one, counts as one with its recordings) and a button `Show N more`, which
     becomes `Show fewer`; the links of a book's editor do not count and are always shown. Nothing is dropped for being the 4th: every known
     sung recording of the hymn is linked (the import no longer caps sung recordings), while instrumental recordings are capped at one (highest priority) per tune code on import (all matched instrumentals stay preserved in `recordings.tsv`); a recording of the same title in the same album twice is one
     (a re-upload; mark the later one `duplicate` in `recordings.tsv`).
   - **Wide windows**: where the window is 600 dp wide or more (an unfolded foldable, a tablet; `values-w600dp`/`w840dp` `links_columns` = 2 or 3)
     the links are cards in a grid (icon, publisher, the album on up to two lines) instead of rows, a New Tune's recordings following it.
     The web app does the same by the width of the card (a container query of 520 px), and has a last section `SEARCH` with `YouTube` and
     `SoundCloud` (a search for the hymn, as the Android YouTube button makes it), so every hymn page has the card.
   The card does not depend on the YouTube button setting. (Until v5.8.3 these were stanzas named `YouTube Link` / `SoundCloud Link`; there are none any more.)

Cards: 10dp side margins, 5dp radius, light elevation. Page and card colours: §6.3.

### 6.2 Lyrics rendering algorithm (MUST)

Inputs: the assembled hymn, the book (for colour and alignment), font size, theme.

```
chorusText = ''
for stanza in stanzas (ordered by n_order):
    if stanza.no == 'chorus':
        block = (note ? italic('(' + note + ')') coloured : '')
              + (book is RTL ? chorus text coloured, not italic : italic(chorus text) coloured)
        emit(block)
        chorusText = that chorus block            # last chorus seen
    elif 'note' in stanza.no:
        emit_full_width(italic(text) in red #D32F2F)
    else:
        emit(bold(stanza.no) coloured + newline + text)
        if hymn has exactly ONE 'chorus' stanza and chorusText != '':
            emit(chorusText)                     # repeat the chorus after each later stanza
```

Consequences worth testing:

- A single chorus is shown where it sits *and* repeated after every following stanza. Stanzas before the chorus's
  position don't get it (usually only stanza 1, which the chorus follows directly anyway).
- With 2+ chorus stanzas (E1118: brothers/sisters), each is shown only where it sits; nothing is repeated.
- "Coloured" = book day colour (Light) or night colour (Dark, Black). Body text and backgrounds: §6.3.
- Text alignment: left, except right for RTL books (`F`, `UR`).
- Font: the phone's own, except Urdu (`UR`), which is read in Nastaliq: the app bundles Noto Nastaliq Urdu (SIL Open
  Font License) and uses it for the subject, the lyrics and the Urdu rows of every hymn list. Android's own
  Arabic-script font is Naskh, the style of Arabic and Farsi, which Urdu readers find hard to read. The web app does
  the same through `:lang(ur)`.
- Font size = the setting (14/18/22/26/32 sp; default 18), applied to header and lyrics.
- Lyrics text is selectable (`utils/SafeTextView`: on some phones Android's own selection throws on a long press, which then selects nothing instead of closing the app).

**Columns.** In portrait each emitted block is one row. In landscape or on screens ≥720dp wide, blocks fill a
**two-column grid** left-to-right (stanza 1 | chorus, stanza 2 | chorus, …); full-width blocks (notes) close the
current row and take a row of their own. RTL books (`F`, `UR`) fill each row right-to-left instead (chorus | stanza 1),
so the stanza is read before its chorus. A web build SHOULD use CSS grid/columns at a similar breakpoint (with
`dir="rtl"` the grid runs right to left by itself).

### 6.3 Themes

The setting `theme` (§10) is **System default** (the default: follows the phone's dark theme), **Light**, **Dark** or
**Black**. Dark follows Material Design's dark theme: dark grey rather than black (black tires the eyes and smears on
OLED screens when scrolling), raised things (cards, drawer, dialogs) a little lighter, off-white text, the books'
lighter night colours, and the bars in a dimmed book colour. Black is the pre-v5.8 night mode, kept for reading in a
dark room on OLED phones.

| | Light | Dark | Black |
|---|---|---|---|
| Toolbar | book day colour | day colour 55 % over `#1D1F23` | black |
| Button bar (pill) | book day colour | day colour 70 % over `#1D1F23` | black |
| Page background | `#F4F6F9` (the Settings page's; cards, bars and the drawer are white on it) | `#121316` | black |
| Cards (header, lyrics, details) | white, elevated | `#1D1F23`, elevated | black, no shadow |
| Lyric text | `#4E4E4E` | `#E3E4E7` | `#CCCCCC` |
| Stanza numbers, chorus, "Hide" | book day colour | book night colour | book night colour |
| Count beside OTHER LANGUAGES | `#EEF1F4` | `#2E3137` | `#2A2A2A` |
| Other screens (drawer, search, settings, dialogs, sheet viewer) | light (drawer white) | dark grey (`#121316` page, `#1D1F23` bars, `#1F2125` drawer, `#26292E` choice bars) | as Dark |
| Status bar | translucent black `#44000000` over content | same | same |

On Android the colours are in XML, apart from the code, like CSS beside HTML: `res/values/attrs.xml` names the hymn
page's colour roles (page, card, text, muted text, badge, highlight, and how the book colours are used: night tone or
day tone, how much the bars are dimmed), `values/themes.xml` and `values-night/themes.xml` give them for Light and Dark,
the overlay `ThemeOverlay.Hymns.Black` turns Dark into Black, and the layouts use them as `?attr/...`; the other
screens use `values/colors.xml` and `values-night/colors.xml`. The book colours stay in `HymnGroup` (one place when
adding a book); `style/BookColors` is the only code that combines them with the theme. Changing the theme recreates
the open screens. On Android 12+ the app also tells the system its choice (`UiModeManager.setApplicationNightMode`):
the splash at launch is drawn by the system before the app runs, and would otherwise follow the phone's light or dark
mode.

---

## 7. Hymn actions (button bar)

Every action also logs the hymn to History (§8.3).

### 7.1 Favorite

Toggle. Filled heart when the hymn is in Favorites. Stored as in §8.4.

### 7.2 Play melody

- File: `res/raw/m<tune lower-cased>.mid` (e.g. tune `5553216153222` → `m5553216153222.mid`). 8,325 of the 8,353
  hymns with a tune had a file (2026-10). Since hymnal.net serves no MIDI any more, MIDI for newer songs is generated from our own sheet by `tools/hymn-midi` (melody as written, generated left hand; 60 files on 2026-11-12). A song transcribed from a recording (BF473) has a tune code made from its own melody: the scale degrees (1-7, relative to its key) of its first 16 notes (BF500, BF474). Translations get the tune from their parent (§5.1), so they play too.
- Plays **looped** until stopped. **Rests at the seam are laid over each other** (`loopMerge` / `applyLoopMerge` in `piano.js`; `score.loop = {lapLen, first, steady}`, played by `playScore`): when the last bar is a whole bar and ends in a rest, the first bar (a whole bar, or an upbeat) is laid over the end of the last bar on the same beats, so the loop comes back a bar (or the upbeat's length) early. Only when no sounding note of the last bar (melody, and the alto, tenor and bass when they play) meets one of the first, with a breath of half a beat between: a note that comes too close is shortened by it (it must still sound half its length); a note held for more than a bar into the last bar is cut for it (it must still sound a beat). The last bar's accompaniment goes on until the first bar's takes over. **An upbeat** is sung alone the first time; from the second round on it has its accompaniment, with its own chords (`seamBar`: the bar made of the end of one round and the upbeat of the next). Not done in a sheet with a required fermata. A sheet can have **two endings**, one played and drawn only while Loop is on, the other only while it is off (`<measure type="loop">` and `type="end"`, §11.4). Otherwise: when the sheet starts with an upbeat (a short first bar), the beats it lacks are a rest before it comes back round (none when the last bar is already short by them), so the loop keeps the bar's count (`loopGap` of `scoreOf`, used by `playScore`). The rest is not silent: the left hand (or the soft chords) goes on through it, on the first bar's chord when one starts there, else the last chord. A **fermata** (`<fermata startid>`) is held only in a sheet that asks for it with `<identifier type="requiredFermata">true</identifier>` (a hymn that cannot be listened to without its fermatas): the note and what sounds with it are held, and the music waits as long again as the note lasts (at least a quarter, at most a whole note) before it goes on (`scoreOf`); in every other sheet a fermata is only a sign on the page. Only one hymn plays at a time. Playback stops when the page changes, the app is
  paused, or the button is tapped again. Icon toggles ▶ / ❚❚.
- **What it plays** (`Hymn.getSheetToPlay()`): the hymn's sheet (its own, or its parent's when it has no tune of its own, as the sheet button picks it) when the sheet has a melody (not a chords-only sheet) and **either** it is a sheet of ours (`<identifier type="source">Hymns For Android</identifier>`: our own rendition wins over any MIDI file) **or** the hymn has no MIDI file. Otherwise the MIDI file `res/raw/m<tune>.mid`. The sheet is played by `SheetPlayer`, a WebView nobody sees (`assets/viewer/play.html`, `tools/web/android/play.js`) that runs the viewer's own player (`scoreOf` + `playScore`): a guitar's folk strum by default (the viewer's saved strum choice: this hymn's own, else the device's; Warm tone, above the sheet's capo), or the viewer's saved Both hands choice when that is on or the sheet names its piano part, this device's chord edits, the tempo the sheet names (`midi.bpm`, else 110), looped like the MIDI file. Its WebView is dropped after two minutes without playing.
- Hidden when there is neither (`Hymn.canPlay()`: no sheet to play and no melody file: no tune, tune `0`, or no `res/raw/m<tune>` file). `playHymn()` still shows "Sorry! hymn not available" if playback fails.

### 7.3 Sheet music

Resolve the sheet (§11.1). Hidden when none; otherwise open the viewer with
`id=<sheet hymn id>` and `lyrics=<this hymn id>`. (`SheetMusicActivity` still shows "Sorry! sheet music not available" if the sheet cannot be opened.)

### 7.4 YouTube and SoundCloud search (optional; Settings → YouTube Button, a switch, off by default)

When the switch is on the button is shown on every hymn; a tap opens a small menu with two choices, each with its
one-colour icon: Search YouTube (`https://www.youtube.com/results?search_query=`) and Search SoundCloud
(`https://soundcloud.com/search/sounds?q=`, opened in the user's web browser on Android so SoundCloud's App Links do not intercept it and drop the query), each followed by
the URL-encoded query below, with punctuation (`+ . ; ! ? " ' ’ : ,` and CJK marks) removed and runs of spaces collapsed to `+`. (Until v5.8.1 the setting also had a
"plays YouTube piano videos" choice; the videos are in the links card now, §6.1. An old setting of "search" becomes on,
"disabled" and "piano" become off.)

The search query:

| Book | Query | Example |
|---|---|---|
| `E` | `Hymn <no> <first_stanza_line>` | `Hymn 313 Christ the Rock the Rock eternal` |
| `NS` | `NS <no> <first_stanza_line>` | `NS 46 …` |
| every other book | `<first_stanza_line> <first_chorus_line>` | |

The web app has no button and no switch for this: the same search is the last row of the links card (`Search`: `YouTube ↗ · SoundCloud ↗`,
each opens in a new tab; the query is built the same way, and SoundCloud's is `https://soundcloud.com/search/sounds?q=`), so its card is on every hymn page.

Why the number: recordings of English hymns and New Songs are usually titled with it ("Hymn 313", "NS 46"), and
other churches' hymnals number their hymns differently, so the number finds this hymnal's recordings first. With the
lines alone, a hymn with a common first line often brought up other churches' songs first. Adding a group name to the
query was tried and dropped: when a song has no recording it brings up unrelated videos instead. The other books keep
the lines until their recordings' titles are checked.

### 7.5 Similar tune (optional; Settings → Similar tune button, default off)

Hidden when the setting is off or the hymn has no tune. On tap:

1. Find every hymn with exactly this tune code (`hymns.tune`, or a row of `hymn_tunes`), whether or not it has a key
   (translated books have none), and group them by family (parent hymn and its translations), without the current
   hymn's own family.
2. Take one hymn of each family: the one in the current hymn's book; else the family's main hymn if its book is
   enabled; else the first related hymn in an enabled book; else none. Current book first, then book order, then number.
   This is the list of the "Also sung to this tune" card.
3. If the result has one or more entries → dialog "Go to hymn with similar tune" listing `<ID> - <first stanza line>`;
   tap opens it. Otherwise toast "Sorry! No hymn with a similar tune available".

### 7.6 Share

The share icon opens a small rounded menu under the button (Android `PopupWindow`, `layout/popup_share.xml`: an icon tile and a label per action):

- **Share lyrics**: the system share sheet (`ACTION_SEND`, `text/plain`) with the lyrics as plain text.
- **Share link**: the share sheet with `<HymnID> · <first line>` and, on the next line, the hymn in the web app:
  `https://lemuelinchrist.github.io/hymnsforandroid/#/h/<HymnID>`. It opens on any phone, Android or iPhone,
  with sheet music and nothing to install; for a group about to sing together.
- **Copy lyrics**: the same text to the clipboard, toast "Lyrics copied". Kept in the menu because people paste
  lyrics into slides and notes, and Android 7–9's share sheet has no Copy entry.
  The web app has the same Share button and menu (Share lyrics and Share link use the browser's share sheet where it has one; otherwise the menu offers Copy lyrics and Copy link).

The subject (`EXTRA_SUBJECT`) is `<HymnID> · <first line>`. The lyrics text is the web app's (`lyricsText`):

```
<HymnID> · <first line>\n\n
each stanza, all markup removed: <no>\n<text>\n\n   (a chorus: its note as "(<note>)\n" if any, no number;
                                                     a note or copyright: the text alone)
```

Why a menu and not one action: lyrics with a link appended would make everyone who pastes lyrics delete the link,
and a hidden long press for the link would go unnoticed.

---

### 7.7 SoundCloud bar (playing SoundCloud recordings in the app)

A tap on a sung SoundCloud recording in the links card (§6, item 6; not an instrumental, which is keyed by tune code,
not by a hymn) plays it in the app:

- **The queue**: the tapped recording first, then the album's other SoundCloud recordings in random order. The album
  is the `link` rows of kind `soundcloud`, not instrumental, with the same `album` and the same `artist` (an album name
  alone is not enough: "Day By Day" or "Scripture Songs" exist from more than one artist). A recording linked to more
  than one hymn is in the queue once, with all its hymns, the hymn it was tapped on first. A recording with **no album**
  is followed by its artist's other recordings, in an album or not, in random order, 30 in the queue at most: the rows
  with the same `artist`, or when the row names none (most links a book's editor chose) those of the same SoundCloud
  account (`https://soundcloud.com/<account>/`). The name goes first because one account can hold many singers'
  recordings. With no others it plays alone. A row with no `track` title is named after its hymn. Only recordings the app links are in the queue, so every one of them belongs to a hymn of the app.
- **The bar**: at the bottom of the hymn screen (a rounded card 10 dp from the edges, above the navigation bar, at most
  660 dp wide, centred), over every hymn while the queue lasts: a 3 dp progress edge, the artwork (not on a screen narrower than 360 dp), the hymn number in
  its book's accent colour and the recording's title (from the `track` column, else the hymn's title or first line, else SoundCloud's), the **credit line**,
  then Previous, Play/Pause (a round button in the book's colour), Next and Close. The pages end above the bar and the
  back-to-hymn button moves up over it. Previous goes back to the start of the recording, or to the one before when
  it has played less than 3 s. When a recording ends the next one plays; after the last, the bar stays, paused.
  Close stops it and the bar goes.
- **Credit**: the credit line is always on the bar, first, so a narrow bar never cuts it (on a screen narrower than 560 dp it has a row of its own under
  the buttons, the whole width of the bar): SoundCloud's mark (the links card's icon, §6.1) and
  `SoundCloud` in SoundCloud's orange (opens the track on SoundCloud), then `·` and the artist as SoundCloud names
  them (opens their SoundCloud page). The sound itself is SoundCloud's own embedded player (the Widget API), which
  the queue shows.
- **The queue sheet**: a tap on the title (or the artwork) opens it (Android: a bottom sheet; web: a panel above the
  bar; the sheet opens in full, at most as wide as the bar, and one swipe down closes it): the album's name (clickable to open the album's SoundCloud playlist from `soundcloud_playlist` when known, with a subtle external-link icon; plain text when no playlist exists; for an account or single-account artist queue, clickable to open the SoundCloud account page; plain text when the recordings come from several accounts), its artist
  and the number of recordings (for an artist's or account's recordings: the name and the number, or `loaded / total` when batched), SoundCloud's player, then every recording as a row:
  its hymn number in a pill of the book's colour, and its title. The row playing is tinted and bold. A tap on a row
  plays it; a tap on the hymn number opens that hymn (Back returns to the hymn being read) and closes the sheet.
  When an account queue is loaded in batches of 50 (from the Search screen's Recordings tab), a **Load N more (M remaining)**
  button sits at the bottom of the queue and the next batch also appends automatically as playback nears the end.
- **One player at a time**: the hymn's own players (Play, the jukebox, the sheet music viewer's playback) pause the
  SoundCloud recording, and a SoundCloud recording that starts stops them. A pause also holds for a recording that is
  still loading (it is then ready, paused), and is said again if SoundCloud's player, just starting, did not hear it.
- **Background** (Android): the recordings play on, one after the other, with the screen off or another app in front.
  While one plays, a notification (also on the lock screen) shows the hymn number and title, `SoundCloud · <artist>`,
  Play/Pause, Next (not on the last recording of the queue) and Close; a tap on it returns to the app. Headphone
  buttons play, pause and skip to the next. After a pause, or the end of
  the queue, the notification stays 10 minutes, then goes (the bar in the app stays). Swiping the app away from the
  recent apps closes the player. Another app that plays sound, or a call, pauses it, and so does pulling out the headphones.
  Google Play asks for a declaration of the media playback service (App content, Foreground service permissions).
- **No network**: a tap, Next or the end of a recording says `SoundCloud needs an internet connection` and the bar stays
  on the recording it has. When SoundCloud's player does not load (a network that blocks it, or nothing within 20 s) it
  says `SoundCloud could not be reached. Are you online?` and the queue stops there; Play or a tap on a recording tries
  again (on the web, when its script does not load, the bar goes). A single recording that cannot be played says `This
  recording could not be played` and the next one plays after 1.2 s, unless another is chosen or it is paused meanwhile.
- **What SoundCloud's page can do** (Android): it runs in a frame of the app's page and cannot call the app (only the
  app's page is given the message port), and only `https` addresses of `soundcloud.com` (links) and `sndcdn.com`
  (artwork) are taken from it. A recording without artwork shows none: the bar never uses the uploader's profile picture.
- **Web app**: the same bar (`tools/web/src/soundcloud.js`) at the bottom of every screen of the app; it steps aside
  (and keeps playing) while the chord editor or the piano panel is open, and the floating jukebox dock, the
  back-to-hymn button and the toasts move up over it. It is not printed, and while a queue is open the page does not
  reload itself for a new build. A browser that does not let the sound start by itself (iPhone)
  opens the queue after 4 s with `Tap play on the SoundCloud player to start`.

## 8. Navigation, history and favorites

### 8.1 Reading flow

- The main screen is a horizontal pager over the hymns of **one book** in the order of §5.3. Swiping moves within
  the book; the toolbar title and colours follow the visible hymn. A swiped-to hymn opens at its top, even if its page
  was made (and scrolled) in advance, and with the toolbar showing, even if scrolling the last hymn had hidden it
  (else the new hymn's header would sit under the status bar). Android: once the pager is at rest, after it has moved
  the focus to the new page, because on Android 16 and up a page taking focus asks to be shown in full and the
  scrolling app bar hides itself for that.
- Switching to another language of the hymn being read (Other languages, drawer, the way back) keeps the reading
  place (the same fraction of the page, so the stanza being sung stays in view) and leaves a toolbar that scrolling
  had hidden hidden. A link to a hymn that is something else (a New Tune in the links card) opens it at its top with
  the toolbar showing, like any hymn.
- Opening a hymn from anywhere (search, related chip, drawer, back) switches the pager to that hymn's book if
  needed, jumps to it, scrolls it to the top and shows the toolbar.
- If the target hymn does not exist (stale history/favorite, or a typed number not in the book): go to the first
  hymn of its book and **remove the ID from History and Favorites**. If the book is unknown, show `E1`.
- On start: open the most recent History entry, else the first hymn of the book in the app's language (§10.1): `E1`
  in English, `C1` in Traditional Chinese, `Z1` in Simplified Chinese.
- When Android closed the app in the background, or makes the screen again (the theme changes), it opens on the hymn it was
  on, also one swiped to, and Back returns to the same hymns as before.

### 8.2 Back stack (MUST)

A stack of Hymn IDs, seeded with the hymn the session starts on.

- "Open and remember" (used by: search result, related chip, book drawer when a translation exists):
  push the *current* hymn, then push the *target*, then show the target. A push is ignored if it equals the top.
- Plain "open" (used by: similar-tune dialog, drawer when no translation exists): just show; the stack is unchanged.
- Swiping does not touch the stack.
- **Back**: if the drawer is open → close it. Else if the stack has more than one entry → pop the top and show the
  new top. Else → leave the app (web: do nothing / let the browser go back).

A web build SHOULD map this onto browser history (`#/E1` style URLs) so the browser Back button behaves the same.

### 8.3 History

- Records: `{hymnId, hymnGroup, firstLine, timestamp}`, one per hymn ID (re-logging updates the timestamp).
  `firstLine` = first stanza line, or first chorus line if empty.
- When a hymn is logged:
  - any button on its page is tapped (§7), or
  - its page becomes visible **and** the hymn is in the back stack (i.e. was opened deliberately, not just swiped past),
    except `E1`.
- Listed newest first, capped at 100 entries.

### 8.4 Favorites

- Same record shape as History. Toggled by the heart button. Listed newest-first (by time favorited), all of them
  (History stops at 100). The top of the Favorites tab shows "N favorites" (or "No favorites yet. Tap ♥ on a hymn to
  add it.") with **Back up** and **Restore**; Settings → Favorites opens a dialog with both.
- **Back up** text (also the file `hymns-favorites.txt`), newest first:
  ```
  My favorite hymns (Hymns For Android): 3 hymns

  To put them back: open this file with the Hymns app,
  or copy all of this text, then in the app tap Search,
  then Favorites > Restore > Paste copied text.

  E1 – Glory be to God the Father,
  C215 – ...
  ```
  Back up offers "Send (email, chat, Drive…)" (system share sheet with the file attached and the text as the body) or
  "Save as a file on this phone" (system file picker).
- **Restore**: "Open a backup file" (file picker), "Paste copied text" (clipboard), or tapping the file in another app
  (the app handles `VIEW` of `text/plain`). Reading the text: on each line, skip leading non-letters/digits (e.g. an
  email's `> `) and take the first word; a line of only letters, digits, commas and spaces is the old export format
  (`E1,C215,NS10012,`) and every item counts. Keep words that look like an ID (`[A-Za-z]{1,3}[0-9]{1,5}[A-Za-z]?`) and
  exist (as written, else upper-cased). Then ask "Add N hymns to your favorites?" (with how many are already there and how
  many are not in this version), and add them on top in the file's order. Nothing found: "No favorites found".
- The web app reads and writes the same text, so favorites move between the two.
- Android's own backup (Google backup, phone-to-phone transfer) carries the favorites; the hymn database and the
  search table made from it are left out of it (`backup_rules.xml`, `data_extraction_rules.xml`) because Google keeps at most 25 MB per app.

### 8.5 Book drawer

- Each book shows its name **in its own language**, big (Español, 中文 (繁), 補充本 (繁), 한국어, فارسی; English, Be Filled,
  New Songs, Children, Cebuano, Tagalog, Kiswahili and Kikuyu as they are), and under it, small, its name in the app's
  language and the number of hymns ("Spanish · 910 hymns"; "西班牙文 · 910 首詩歌" in Chinese). The translated name is
  left out when it would repeat the big one ("English" in English) and for a book in the app's own language (the four
  Chinese books in Chinese). The web app shows the same names: both read the `native_<code>` strings of the app's
  `res/values/strings.xml`. (Until 2026-11 the drawer showed English names for everyone.)
- A header (app icon, "Hymns"), then the list, then a fixed link at the bottom:
  - **The books**: every **enabled** book (§10) in display order, a fixed order the saints know. (v5.8 put a RECENT
    section of the latest books above it; it was taken out again on 2026-11-02 because saints are used to the old
    arrangement. The Hymn Numbers tab still lists hymns of the same number by recent use, §9.)
  - **Languages…**: opens Settings with the Languages (Hymn Books) dialog (§10, `disableLanguages`), to hide books
    never used. The setting is named with the word people look for ("Disable Languages" before v5.8, then "Hymn
    Books", which hid what it does); its summary says what it is for (`Simplify your view by hiding books you don't use (all 31 shown)`,
    then `Hiding Indonesian`, or `Hiding 5 of 28`) and the dialog is titled "Choose the languages to show".
- A row: the book's badge picture (36dp; the app's own pictures since its first versions, kept as they are even
  where their letters differ from the code: H for English, B for Cebuano, Ch for Children), the book's own name, and the
  small line (at most two lines). The current book has a rounded highlight in a tint of its
  colour, in both sections: by day 14 % of its day colour over white, its name darkened; at night 20 % of its night
  colour over the drawer, its name in the night colour (§6.3).
- The lists are made again each time the drawer starts to open.
- Selecting a book while viewing hymn H: if H is already in that book, just close. Else if `relatedIn(H, book)`
  exists → open it and remember (§8.2). Else → open `<book>1` (first hymn of the book).

---

## 9. Search / Index

Opened from the toolbar search icon. One search box shared by 5 tabs (with icons; 12 sp text and 20 dp icons, so that all five fit on a phone); each tab remembers its own query.
Tapping a result returns to the reader and opens the hymn (open and remember). Scrolling the list hides the
keyboard. Tabs that can't be searched (Favorites, History): when the search box gets focus there, jump to Search.

**The rule that must not break: number lookup in the meetings.** A hymn is called out, the saint taps Search and
types the number. So Search always opens on Hymn Numbers (never "the last tab"), with the number keypad up at once.

### 9.1 Tabs

| # | Tab | Keyboard | Empty box shows | Typing |
|---|---|---|---|---|
| 0 | **Hymn Numbers** (first, default) | number keypad | current book by number, or by category (§9.1.1) | `no` (word filter, §9.4) in all enabled books; order `CAST(no AS int)`, then the same number's books in the drawer's RECENT order (the current book, then the books of the latest hymns in History, up to 4 in all), then the other books in drawer order. **Submit** (Enter) jumps straight to `<book><typed number>`. Rows `<ID> - <first stanza line>`. |
| 1 | **Search** | text | the current book's lists (§9.2) | one list of hymns from everything (§9.3) |
| 2 | **Favorites** | none | favorites, with Back up / Restore (§8.4) | not searchable |
| 3 | **Recordings** (Android) | text | sung SoundCloud **Albums** and **Accounts** (most songs or A–Z), with drill-down into tracks/albums | live search across sung SoundCloud albums, accounts and tracks (never YouTube or instrumentals) |
| 4 | **History** | none | history | not searchable |

#### 9.1.2 Recordings (SoundCloud only — Android tab 3 & web `#/search`)

Browses and searches sung SoundCloud recordings in the `link` table (`kind = 'soundcloud'`, `ifnull(instrumental, 0) = 0`),
omitting recordings linked only to disabled hymn books (`disableLanguages` on Android, `hidden` on web). On the web app,
tapping or typing in the main topbar search bar (or tapping the merged hymnal chip inside it; the keyboard focus alone does not, so Tab can pass the box) opens the full-screen 5-tab Search & Browse screen
(`#/search`: **Hymns · Hymnals · Favorites · Recordings · History**) driven directly by the main search box (typing on
**Hymnals**, **Favorites**, or **History** redirects straight to **Hymns** search; typing on **Recordings** searches SoundCloud
albums, accounts, and tracks; `#/recordings` aliases to `#/search?tab=recordings`):

- **An album** is the recordings with the same album name and artist, or, when they name no artist, of the same account. Its row shows the artist, else the label most of its recordings have (one label may name a tune), else the `@handle`.
- **Browse (empty box):** two choices, **Albums** (default) and **Accounts** (`@handle`), plus a sort toggle (**Most songs** / **A–Z**).
- **Drill-down:** tapping an album shows its tracks (with book-coloured hymn pills) plus **Shuffle album** (default) and **In order** buttons; the album title opens its SoundCloud playlist (`soundcloud_playlist`, `database_spec.md`) when known. Tapping an account shows **Shuffle** plus its albums and any un-albumed singles (with the `@handle` title linking to its SoundCloud profile); tapping an album inside an account drills one level deeper. System Back and toolbar Up pop one drill-down level before closing the search screen (Android: from search results typed inside an album or account, the first Back clears the search and returns to it).
- **Covers:** an album row shows its SoundCloud cover and an account row its picture, but only for the accounts listed in `tools/youtube-monitor/account_pictures.txt`: a profile picture is often a photo of a person, so any other account has a white SoundCloud icon on a colour of its own (chosen from 12 by its handle, the same in both apps). The pictures are loaded from SoundCloud's picture server when the row comes on screen (addresses: the `soundcloud_art` table, `database_spec.md`; no picture is bundled). Until it is there, or with no address or no network, the row keeps its icon. Android keeps the last 160 in memory; a cover that could not be reached is tried again the next time its row is shown, one the server does not have is not asked for again until the app restarts.
- **Queueing:** tapping an album's quick-play or Shuffle loads the **entire album** shuffled and returns to the reader on the first track's hymn. Tapping a specific track inside an album loads the whole album starting from that track (rest shuffled). Tapping an account's quick-play or Shuffle shuffles all tracks in that account and loads them in **batches of 50**, keeping the rest in the player's pool (with **Load more** in the queue sheet and automatic append near the end of the batch).
- **Search (typing):** live, accent-insensitive (`SearchText.norm`) search showing grouped **Albums**, **SoundCloud Accounts**, and matching **Recordings**, from everywhere, also when typed inside an album or account. Tapping a recording found plays it first, then the rest of its own album (with no album: of its account).

Every row shows the book icon of the hymn on the left. The title bar, search box and tabs stay at the top while a
list scrolls.

Tapping the box on Favorites or History (which show an empty box) goes to the Search tab with its words.

#### 9.1.1 Hymn Numbers, empty box: By number · By category

A row of two choices above the list, **By number** (default) · **By category**, like the web app's hymnal page (§9.6).
Typing a number hides the row and lists by number as above, so the number lookup is unchanged; emptying the box comes
back to the choice made, its open categories and where it was scrolled to. The choice lasts while the search screen is
open (also when Android makes the screen again, e.g. after the system theme changes); the screen opens on By number.

- **By category:** the current book's main categories, in the order its hymns (by number) first use them, each a
  foldable row with its number of hymns on the right; all folded, except when the book has three categories or fewer
  (then all open). An open category shows its sub-categories as small headings (in the order first used) with their
  hymns under them, rows `<ID> - <first stanza line>` with the book icon; hymns without a sub-category come first
  without a heading. Tapping a hymn opens it.
- Each hymn's category is the one its page shows (from the parent, grandparent… when it has none, §5.1), and its
  sub-category is the one that comes with that category; hymns without one are listed under **Other**.
- **Only where categories group:** the row is shown only when the book's hymns have categories and there is at most one
  category for every four hymns. In some books (POR, K, RUS, SY, TA, GY, POL, POY, KI, SW, GK; CS/ZS, S and I in part) the
  category column holds each hymn's title, a category per hymn; there the tab just lists by number, as before.
- Why: the categories were only in the Search tab's Subjects list, a flat list of `main - sub` rows that readers did
  not find; the Hymn Numbers tab is where the search screen opens. Subjects stays in the Search tab.

Why one Search tab: the app used to have separate tabs for First Lines, Subjects, Authors, All Lyrics and Music, so
the user had to guess where a word was before searching. All Lyrics listed stanzas, not hymns (a hymn showed once per
matching stanza), had no exact phrase, ignored hidden books, and SQLite `LIKE` ignores case only for A–Z.

### 9.2 Search tab, empty box: the current book's lists

A row of choices above the list, **First Lines** (default) · **Subjects** · **Authors** · **Tunes**, each for the
current book only, so nothing that could be browsed before is lost:

| Choice | Lists | Row text |
|---|---|---|
| First Lines | first stanza **and** first chorus lines, merged, sorted alphabetically (case-insensitive, ignoring leading spaces and quote marks `"'“”‘’«»„¿¡`, locale collation) | `<line> - <ID>` |
| Subjects | hymns with a main category, in database order | **`<main> - <sub>`** (just `<main>` without a sub-category) / `<ID> - <first stanza line>` |
| Authors | hymns with an author or composer, by the author shown (no author = `Unknown`), then composer, leading quote marks ignored | **`<author> - <composer>`** (empty→`Unknown`) / `<ID> - <first line>` |
| Tunes | hymns with key and tune, by tune | `<key> - <ID>` / first stanza line / `Tune: <tune>` |

Subjects, Authors and Tunes use each hymn's values as its page shows them: an empty author, composer, key, tune or
subject (with its sub-category) comes from the parent, grandparent… (§5.1). Translated books mostly have none of their
own, so without this their Authors list would be empty.

### 9.3 Search tab, typing: one list of hymns

Live as you type, about 80 ms after the last key (100 ms on web), run off the main thread with in-flight query cancellation so newer keystrokes never wait behind stale scans.

- **What is searched:** a `search` table, one row per hymn, every column in **search form** (§9.5): `first` (first
  stanza line), `title` (the title, own or inherited), `chorus` (first chorus line), `subject` (main + sub category), `people` (author + composer), `music`
  (time + key + tune + meter), `body` (all its stanzas joined with ` | `), plus `id`, `grp`, `no` and `line` (the first stanza line as
  shown, else the chorus line). A hymn with a parent takes the parent's author, composer, key, tune, meter, time, title, subject and
  stanzas where it has none (§5.1), so a translation is found by what its page shows.
- **Terms:** the query in search form, split into words; text in quotes (`"…"`, `“…”`, `„…“`, `«…»`) is one term, an
  exact phrase. Duplicate terms count once. No word is dropped for being short, but a word of one or two Latin,
  Greek or Cyrillic letters or digits (`c`, `o`, `de`) only counts as a **whole word**, in the search and in the bold:
  as part of a word it is in nearly every hymn (`c major` found 9,055). Chinese, Japanese, Korean, Tamil… text has
  no spaces between words, so there short terms count anywhere.
- **A hymn matches** when every term is found, anywhere and in any order, in one of its seven columns
  (`column LIKE '%term%'`, so parts of words count). Hidden books (`disableLanguages`) are always left out.
- **One row per hymn**, best first. `phrase` = the whole query in search form (quotes removed):

  | Score | When |
  |---|---|
  | 100 | `first` starts with `phrase` |
  | 95 / 85 | `title` starts with / contains `phrase` |
  | 90 | `first` contains `phrase` |
  | 80 | `chorus` contains `phrase` |
  | 70 / 65 / 60 | every term in `first` / in `title` / in `chorus` |
  | 50 / 40 / 30 | every term in `subject` / `people` / `music` |
  | 26 | `phrase` in the stanzas as whole words |
  | 23 | every term in the stanzas as a whole word |
  | 20 | otherwise (terms as parts of words, or spread over several columns) |

  Ties: the current book first, then the drawer's book order (§3.2), then the number.
- **Books:** two choices above the list, `All books · n` and `<current book> · n` (a dot, not brackets: names like "Chinese (Traditional)" have their own). It starts on **All books** (with the current book ranked first on equal-score ties); tapping `<current book>` narrows to that book, and the user's choice is kept while typing and reset when the box is emptied. (On the web app, `all=0` selects only the current hymnal; omitting `all` or passing `all=1` shows all hymnals.)
- **Row:** `**<ID>** - <line>`, the matched terms in bold. When the hymn did not match on its first line, a second,
  smaller grey line shows why: the title, the first chorus line, `Subject: <main> – <sub>`, `Author: … · Composer: …`,
  `Key: … · Tune: …`, or the stanza line with the most of the terms (the first one with all of them) other than the
  first line. No second line when it would only repeat the first.
- **A hymn number or ID typed** (`123`, `#123`, `NS 151`, `ns151`, `e8`; a 1–3 letter book code, optional space or
  `-`, digits): if that hymn exists the list is only a first row **Go to `<ID>`** (a bare number means the current
  book), and **Enter** opens it. Otherwise the words are searched as usual and Enter just hides the keyboard.
- **The table is built on the phone**, not shipped: in the background the first time the app runs after an install or
  update (about 1.2 s in a release build on an emulator, a few seconds on a slow phone; it adds about 20 MB on the
  phone and nothing to the download). It is its own database file, `search.sqlite`, whose `user_version` is the app's
  `versionCode`, so building never locks the hymn database and an update rebuilds it. Typing before it is ready shows
  "Preparing the search… (once after each update)" and searches as soon as it is ready.
- **Results are read 1,000 hymns at a time** (a common word finds 15,000, more than Android's 2 MB cursor window holds).
  An error while searching, or a table that could not be built, shows "The search did not work this time. Please try
  again." and never closes the app.

### 9.4 Word filter (Hymn Numbers tab)

```
q = query with ' replaced by space, and ^ " & % $ @ . , ! removed, trimmed
words = q.split(' ')
keep words[0] always; keep later words only if length >= 3
column matches  <=>  every kept word w:  column LIKE '%w%'   (SQLite LIKE: case-insensitive for ASCII only)
```

### 9.5 Search form of a text (MUST be identical everywhere)

Markup and comments become spaces, `&nbsp;` and `&amp;` are word breaks; accents removed (`NFD`, drop U+0300–U+036F,
`NFC`); lower case; final sigma `ς` → `σ`; every run of characters that are not letters, marks or digits
(`[^\p{L}\p{M}\p{N}]`) becomes one space; trimmed. Marks are kept because they are the vowel signs of Tamil, Burmese
and other scripts. The Android app (`SearchText.norm`), the web app's `build.py` and `db.js` must give the same result,
so the same words find the same hymns everywhere. Known side effect: Russian `й` loses its breve and becomes `и`, so
`и` also finds `й`.

### 9.6 The web app

The web app (§14.2) searches the same way (since 2026-10-28): the same six columns with the parents' values, the same
search form, quotes, short-word rule, scores, ties and "why" line, built by `tools/web/build.py` and searched by
`search()` in `tools/web/src/db.js`. Differences: it has no browsing lists in the search (it browses hymnals by number
and category on their own page), it shows hidden books when they are the current one, and a hymn ID that does not
exist says "No hymn …" instead of searching the words. Its By category page (`categories()` in `db.js`) differs from
Android's (§9.1.1) in two ways still to be aligned: it takes a hymn's sub-category from its parent apart from the category
(so a translation with its own category can show its parent's sub-category), and it shows the page for every book,
also those whose categories are titles.

---

## 10. Settings

Stored in platform preferences (web: `localStorage`). Keys are the Android keys; keep them if you plan migration tools.

| Key | Type | Default | Values / effect |
|---|---|---|---|
| `FontSize` | string | `18f` | `14f` Small, `18f` Medium, `22f` Large, `26f` Extra Large, `32f` XXL (sp) |
| `theme` | string | `system` | `system` / `light` / `dark` / `black` (§6.3). Replaced `nightMode` (bool) in v5.8: on the first start after the update, `nightMode` on becomes `dark`, else `system` |
| `keepDisplayOn` | bool | false | keep the screen awake (web: Screen Wake Lock API) in reader and sheet viewer |
| `disableLanguages` | set of codes | `{I}` | hidden books: removed from drawer, the other-languages grid, and from search (§9) |
| `bookColor_<CODE>` | int (ARGB) | *(none = `HymnGroup` default)* | optional user-chosen day colour for a book (e.g. `bookColor_E`); overrides the book's vector icon, toolbar, button pill, drawer highlight, stanza/chorus accent, and paired dark-mode night accent (`BookColors.PRESETS`) |
| `otherLanguagesFolded` | bool | false | the other-languages grid on the hymn page is folded (§6.1); set by its Hide/Show row, not in the Settings screen |
| `youtubeSearch` | bool | false | show the YouTube button, which searches YouTube (§7.4). Replaced the string `youtubeButton` (`disabled` / `piano` / `search`) in v5.8.2 |
| `similarTune` | bool | false | show Similar Tune button (§7.5) |
| `sheetMusicType` | string | `pianoSvg` | `pianoSvg` = Piano, `guitarSvg` = Guitar: the viewer's starting mode (§11) |

**The Android Settings screen (v5.9)** is one scrolling page of cards; every choice is on the page: a switch, or a row
whose value opens a short list of choices. On a tablet or an unfolded phone the page (and the About page) is a centred column at most 640 dp wide. From the top:

1. **Text size** and **Theme**: two plain rows in one card, like App language. The row shows the current choice
   (Small to XXL; System default, Light, Dark, Black) and opens a rounded popup: Text size a five-step slider with the step's name and a sample stanza at that size (OK saves it); Theme four small pictures (System, Light, Dark, Black) with
   their names, the current one framed. (A first v5.9 draft had five "A" steps and the four pictures on the page itself;
   that looked too flashy next to the rest, so the page has rows and only the Theme popup keeps the pictures.) The web app keeps the steps and pictures on the page.
3. **Sheet music**: a two-part switch, Piano | Guitar.
4. **On the hymn page**: three switch rows: YouTube button, Similar tune button, Keep screen on.
5. **Language**: one row, **App language**, that opens a dialog: Phone's language (the default), English, 繁體中文,
   简体中文 (§10.1).
6. **Hymn books**: one row (up to three coloured book chips and a summary such as "Hiding Indonesian") that opens the
   "Choose the languages to show" dialog (every book with its icon, palette button, hymn count and a tick; at least one
   stays shown). Tapping a book's icon or palette button opens the **Book color** chooser (live preview + 20 curated
   swatches + Reset) to customise that book's colour across the entire app.
   The drawer's "Languages…" link opens Settings with that dialog already open.
7. **Your data**: **Favorites** (opens the back up / restore dialog, §8.4) and **Chord edits** (opens the chord edits
   dialog: the edited sheets, Export, Import, §11.5; its summary counts the edited sheets).
8. **Share the app**: a QR code shown on the page, with a switch **Android | iPhone and all devices**. Android points to
   the app's Google Play page; iPhone and all devices points to the web app
   (`https://lemuelinchrist.github.io/hymnsforandroid/`) and its note says how to add it to the Home Screen. Under the
   code: the address, **Copy link** and **Share link** (the system share sheet). The QR code is drawn on the phone
   (error correction level M), black on white in every theme.
9. **About** (a row that opens its own page): the app name and version, **Send feedback** (an email to the project's
   support address, `hymnsforandroid.support@gmail.com`, with the version in the subject) and **Source code** (the
   repository, `github.com/lemuelinchrist/hymnsforandroid`). The web app's About card shows the same lines. The web app has the same **Share the app** card (QR code with the Android | iPhone and all devices switch, opening on the web app; Copy link, and Share link where the browser can share), among its own cards (Display, Language, Languages (Hymn Books), Chord edits, Offline, Share, About). Its **Text size** and **Appearance** (the theme) are drawn like the Android ones, above the cards: a header with the chosen name on the right, six "A" steps (`Tiny`, `Extra Small`, `Small`, `Medium`, `Large`, `Extra Large`) and four theme pictures.

### 10.1 The app's language

The app's own texts (menus, buttons, labels, dialogs, the book names, the sheet viewer's buttons) are in English,
Traditional Chinese or Simplified Chinese; the hymns themselves are always in their book's language.

- **Choice**: Settings → Language → App language: *Phone's language* (default: the phone's language when the app has
  it, else English; Hong Kong, Macau and Taiwan get Traditional, mainland China and Singapore Simplified) or one of the
  three (English, 繁體中文, 简体中文), each written in its own language so it can be found from any language. Android keeps the choice (AppCompat
  per-app language; Android 13 and later also list it under the phone's App languages). The open screens are redrawn at once.
- **Book names**: the drawer and the books dialog show each book's own name with the translated name under it (§8.5);
  sentences and the Other languages grid's spoken names use the translated name (英文, 中文（繁體）…, Children =
  英文兒童), except **Be Filled** and **New Songs**, which keep their English names in every language. The search
  title and its book filter use the book's own name. The book codes (E, C, CS…) never change.
- **The launcher label** is 詩歌 / 诗歌 in Chinese, Hymns in English.
- **First hymn**: someone with no History starts on the first hymn of the book in their language (§8.1): C1 or Z1.
- **Spanish is not offered**: the Spanish saints' hymnbook is new, and the app should not look like a replacement for
  the printed book, so the app's own texts are not translated into Spanish (the Spanish hymns are, of course). The
  draft is kept on the branch `localization-es-ui`.
- **Not translated**: the " (New Tune)" after first lines and in the header (it is part of the search index and the
  History text), the YouTube search words (they match how recordings are titled), and the Send feedback email subject.
- A favorites backup's heading and note are written in the app's language; Restore reads only the hymn numbers, so a
  backup made in any language restores in any other.
- Android: `res/values/strings.xml` (English), `values-b+zh+Hant`, `values-b+zh+Hans`; a
  string without a translation shows in English. `StringsTranslationsTest` checks that a translation has no string
  English lacks and the same placeholders. The sheet viewer gets the language as `&lang=zh-Hant|zh-Hans` (§11.2).
- **The web app** speaks the same three languages. Settings → **Language** → *App language* is a list with the same
  choices (*Phone's language* by default: the first language of the browser's list that the app has, Traditional for
  zh-Hant/TW/HK/MO, else Simplified); the choice is kept on the device and the screen is written again at once. Its
  texts are in `tools/web/src/strings.js`, keyed by the English text (a text without a translation shows in English;
  most have the same words as the Android strings, and the Android app's sheet viewer uses these same texts). The book
  names (the big native name, the translated name and the count under it, the sentences and the labels of inherited
  links) and the book a new person starts in are the Android app's own: `build.py` reads `book_<code>`,
  `language_<code>` and `first_hymn` from `res/values-*/strings.xml`. The page title, the install hint, the keyboard
  shortcuts and the favorites text it exports are translated too; the manifest's name and the home-screen title stay
  "Hymns" (a web app manifest has one name).

Changing any setting refreshes the reader (theme, font, drawer, current page) when returning to it.

Hidden state (not user-visible settings): History, Favorites (§8), chord edits (§11.5), and the database version (§14.5).

---

## 11. Sheet music subsystem

### 11.1 Which sheet to show & multiple tunes

```
sheetId(h) = h._id              if sheetMei/<h._id>.mei exists
           = sheetId(parent)    else if parent set and h is not own-tune (§5.1)
           = bestByTune(h.tune) else if h is own-tune (§5.1) and a sheet with trim(tune) = h.tune exists
                                (checking both hymns and hymn_tunes; preferring C/CS twin for Z/ZS, then BF with
                                same parent, then C/CS for Chinese or E/BF/NS/CH for others, tie-broken by hymn number)
           = none
lyricsId  = h._id               (passed so a translation can overlay its own words)
```

- **Multiple tunes (`hymn_tunes`):** A hymn keeps its primary sheet at `sheetMei/<hymnId>.mei` (`Main tune`), and may have additional tunes in `hymn_tunes` — classic alternate tunes (`<hymnId>_a<n>.mei`), existing `BF` New Tunes (`BF<n>.mei`), or future New Tunes (`<hymnId>_n<n>.mei`). Tune labels: `Main tune`; `Alternate - <name>` (e.g. `Alternate - Printed hymnal`, `Alternate <n>` without a name, n = its order); `New Tune - <sheet>` (e.g. `New Tune - BF530`). Translations inherit their parent's extra tunes unless `ownTune` is true. A **New Tune** (`new_tune` = 1, parent not a New Tune) that has a sheet of its own lists the other tunes of its words too, worked out when the hymn is loaded (no rows of its own in `hymn_tunes`): `This tune - BF484` first (it is the one Play and the sheet button open), `Original tune - E383 ›` (the parent's sheet and tune; the label opens the parent), then the parent's other tunes. Its translations do not take this list. A New Tune whose own sheet is chords-only offers no Play for any of them, so Play never sings the original tune in its place.
- **Lyrics overlay guard:** A `sheetLyrics/<lyricsId>.json` overlay marked `alt: 1` (words fitted to an alternate tune's donor sheet) is applied only under the sheet its `parent` names. Any other overlay (a translation's own words) is applied only under the hymn's **main** sheet (the tune of kind `main`, not the sheet the viewer happened to open on, so the Sheet button of a second tune does not matter), whatever twin sheet its `parent` field names, and never under another tune of the hymn, whose notes are not the ones the words were fitted to (so switching `CS25` from `E1340` to `E1340_a1` skips the Chinese words). `tools/tune-sheets/verify.py` checks that each words file fits the sheet its hymn really shows.
- **Chord edits:** Saved per active `sheetId`; valid sheet IDs match `[A-Z]{1,3}[0-9]+(?:_[a-z][0-9]+)?`.

### 11.2 Viewer contract

The viewer (`assets/viewer/`) is the web app's sheet with its toolbar (`tools/web/src/sheetpanel.js` and the modules
it uses, listed in `tools/web/android/shared.txt`) inside a small page of its own (`tools/web/android`), copied into the
app at every build; the web app's sheet alone (`#/sheet/E8`) is the same thing. So the two apps have the same sheet
music features and cannot drift apart. Hosts open:

```
viewer/index.html?id=<sheetId>&variant=piano|guitar&theme=light|dark|black[&paper=light][&accent=#rrggbb&accentNight=#rrggbb]
  [&lyrics=<lyricsId>][&tune=m<tune>][&tunes=<json>][&lang=en|zh-Hant|zh-Hans]
```

- `tunes` (optional, URL-encoded JSON array of `{sheet, kind, ord, tune?, name?}`): when 2 or more tunes are supplied, the sheet header displays a clickable tune dropdown button in the upper-left corner (opposite the hymn ID; hidden when printing), synced with the identical clickable tune dropdown beside Play inside the Unified Bottom Dock (matching the lyrics page Jukebox). Switching tunes resets transposition (`shift = 0`), keeps the Simplify level, takes the piano and strum style saved for that sheet, stops playback in the sheet viewer (the Android Jukebox card restarts it on the new tune), and reads/writes chord edits under the active `sheet` ID (`EditsBridge` allows every sheet in `tunes`).
- `lang` is the language of the viewer's own buttons and messages (`tools/web/src/strings.js`, §10.1); English when
  missing. The sheet itself (titles, lyrics, the capo line) follows the hymn.
- `variant` is where it starts (Android's sheet setting); `theme` the app's theme; `accent`, `accentNight` the book's
  colours; `tune` the hymn's tune file in `res/raw`, served at `/res/raw/<tune>.mid`: the sheet is played at its tempo.
- The page keeps its own settings (the zoom, the staff, Both hands and its style, light paper) in the WebView's local
  storage, as the web app does.
- Chord editing (§11.5) is on every screen: on a phone the editor shows one line for the bar, one for the beats and one
  for the chords of the key, and folds the rest away (**More**) until asked for.
- The host gives the page `window.HymnsEdits`: `get(sheet)`, `put(sheet, bars)` (this device's chord edits),
  `setEditing(on)` (Back closes the editor while it is open), `saveFile(name, base64)` (Save MIDI: the host asks
  where to save the file, as a WebView does not download), `print(title)` (Print: the host prints the page as it now is
  with the system's printing and calls `window.afterPrint()` when the job is done or cancelled).

- It fetches `../sheetMei/<id>.mei` and, if `lyrics` is given and differs from `id`, `../sheetLyrics/<lyrics>.json`
  (a 404 there is fine: no overlay). **Keep this relative folder layout** (`viewer/`, `sheetMei/`, `sheetLyrics/`
  as siblings) and serve over http(s) (fetch doesn't work from `file://`).
- The page's back button navigates to `hymnsviewer://close`; the Android host intercepts that and closes. A web host
  SHOULD replace it with `history.back()`.
- The host MAY call `window.setInsets(top, right, bottom, left)` (CSS px) to keep the bar clear of a camera cutout.
  On the web, use CSS `env(safe-area-inset-*)` instead.
- Android shows it full-screen (immersive) and keeps the screen on if `keepDisplayOn`.
- Chord edits are stored by the host through `window.HymnsEdits`: `get(sheetId)` → the sheet's bars as JSON (`"{}"`
  when none), `put(sheetId, barsJson)` → true when saved (`"{}"` removes the sheet), `setEditing(bool)` (Android: Back
  then calls `window.closeEditor()` instead of closing the sheet). Without it (a plain browser) the page keeps them in
  `localStorage`. The host MAY call `window.setKeyboard(px)` with how much of the page the on-screen keyboard covers,
  so the editor stays above it. Android lets no other page load in the WebView, since they would see `HymnsEdits`.

### 11.3 Viewer behaviour

- Header: MEI main title (centred), subtitle (bold), the hymn ID at top-right (the overlay's ID when lyrics are
  swapped); verses 2+ below the music as text in columns; no credit footer (since v5.17). A
  sheet made for this app (transcribed from a recording) still names its source in its MEI head
  (`<identifier type="source">Hymns For Android</identifier>` in `pubStmt`).
- Music: Verovio renders the MEI to SVG at page width, `scale` 40, `breaks: auto`, `lyricWordSpace` 3,
  `lyricSize` 4.5, `fontTextLiberation` true, margins 20, no Verovio header/footer.
- **Chords-only sheets.** A song we have words and chords for but no notes yet (15 Be Filled songs on 2026-11-14 and 4 more on 2026-11-19,
  chords from songbase.life) has a sheet marked `<identifier type="kind">chords</identifier>` in `pubStmt`. Its MEI
  is one bar per line of the words, each word (or part of a word where a chord changes inside it) a quarter note that
  only carries the syllable and the chord; stanza numbers and "Chorus" are `<dir>` labels, stanzas without chords are
  in `<back>`. Such a sheet is always shown as chords over the words (staff hidden), one line per bar, every label in
  a box; the Staff and Edit chords buttons are hidden. Piano shows the chords at sounding pitch, Guitar the capo and
  shapes worked out from the key as for any sheet; transposing works. It has no tune code and no MIDI. Made by
  `tools/chord-sheet/make_chord_sheet.py`; when the melody is written the real sheet replaces the file.
- Tap anywhere (not on the bar) toggles a top bar with: **Back**, **Piano | Guitar**, **− key +** (transpose, ±6
  semitones; shows tonic and offset, e.g. `B♭ (+2)`), **Hide/Show staff** (`Staff` toggle under 400px, or under 500px in the dark theme where the paper button also needs room); in the dark theme also the round **paper** button (◐), which switches between dark paper and light paper (below). State resets
  each time the sheet is opened; it starts in the `sheetMusicType` variant; guitar starts with the staff hidden.
- Pinch to zoom changes `scale` (20–100) and re-lays-out (reflows, never scrolls sideways). Resize re-lays-out.
- Night mode (the app's theme is dark; the page is given `dark=1`): CSS vars switch to dark and **the music is drawn in its
  own colours**, not inverted (it was `filter: invert(0.91)`, which gave bright hairline staves on near-black). Notes,
  text and stems `#d6d6d6` on a `#1a1a1a` page; the staff `#8e8e8e` and bar and ledger lines `#b4b4b4`, so the notes
  stand out against the staff; the thin lines a little thicker (Verovio's units: staff line 13 → 17, bar line 27 → 30,
  stem 18 → 22, ledger 20). Verovio gives glyphs no fill and strokes `currentColor` through an id rule, so the page sets
  `fill` and `color` on the music svgs and the line strokes by CSS (the web app needs `!important`, having no `#music`).
  The web app does the same on `.sheet.dark`, and prints black.
- **Paper button** (dark theme only): the sheet on **light paper**, black on white with the page and bar light, instead of
  dark paper. It is the colours only, nothing is laid out again. The choice is kept and used for every sheet (Android: the
  `sheetLightPaper` preference, set through the viewer's bridge and passed back as `paper=light`; web: `sheetPaper` in
  the local store, a white page behind the sheet, the book's day colour). The button is not there in the light theme.
- **Transpose**: Verovio `transpose` option (`+2`, `-1`), then `getMEI()` and continue from that MEI. Tail chords are
  moved by the page itself by the same interval.
- **Guitar** (derived from the piano MEI, no separate source):
  - Key → capo by the tonic's pitch class: `CAPO = {C:0, C♯/D♭:1, D:0, D♯/E♭:1, E:2, F:3, F♯/G♭:4, G:0, G♯/A♭:1, A:0, A♯/B♭:3, B:4}`.
  - Capo → interval to move every chord **down**: `{0:[0,0], 1:[1 letter,1 semitone], 2:[1,2], 3:[2,3], 4:[2,4]}`.
  - Drop slash basses (`C/E` → shapes without bass) and make each chord plain: major, minor and the sevenths (`7`, `m7`, `maj7`) stay; `sus2` and `sus4` become `sus`; `add9`, `6`, `5` and augmented become the plain chord. Chords that depend on their context are left out, and the chord before simply goes on: diminished and half-diminished (`Bdim`, `F♯°7`, `Bm7♭5`; usually passing chords) and the 9, 11 and 13 chords (embellishments; `A9`, `Gmaj9`, `C13`). Then remove a chord equal to the previous one (so `E` then `E/D♯` is one `E`). The piano sheet keeps every chord as written.
  - The chords: on a sheet whose own style is Chorale (the classic hymns), the **Easy** level by default, **Medium** when chosen
    (⋯ → Simplify chords; the guitar's choice is kept apart from the piano's, Original is not offered). Easy (`simplify.js`) takes
    Medium's chords as plain triads, at most one a bar in 2/4 and at most two in 4/4 and 6/4 (the bar's first beat and its middle)
    and in 3/4 (beats 1 and 3); where the beat is long, a half note or a dotted quarter (2/2, 3/2, 4/2, 6/8, 9/8, 12/8), every beat
    may have its chord. Major, minor and seventh chords are never swapped for another; a diminished or augmented one becomes the
    nearest of I ii IV V vi. Each slot keeps the Medium chord that best holds its melody, so a
    chord written on the last beat that carries into the next bar moves to that bar's first beat; a V that goes to an I on a slot's
    first beat (or to the hymn's last chord) keeps its own beat anywhere in the hymn (on a quarter in 3/2 and 4/2; not an I V I inside one bar unless the first I has the fifth in the bass; one chord more
    than the slots at most); a 2-5-1 or 4-5-1 of the home key (a 2nd- or 4th-degree chord, V or V7, I) whose chords all
    start on a beat (in 3/2 and 4/2 the V may start on a quarter) stays whole, within the same limit and not where the I is an anticipation;
    a half cadence, a major II or II7 to a V on a slot's first beat, keeps its II the same way (after a V/5 in the same bar, `C/G G C`
    in F, the II takes the V/5's beat); in a full 4/4 bar whose only Easy chord falls on beat 3, that chord moves to beat 1 when
    beats 1 and 2 do not clash with it (rules in full: `tools/web/README.md`); every chord is on a beat and the hymn ends on its last chord. What plays stays the Medium chords.
  - Show `(Guitar: Capo N)` or `(Guitar)`; for Chinese sheets (`C…`, `CS…`) `(吉他: Capo N)` / `(吉他)`.
  - After transposing, the capo is recomputed from the new key.
- **Hide staff (chord chart)**: built from the MEI by the page: each note/rest gets a start beat (meter unit, dots,
  tuplets); each `<harm>` goes over the last note starting at or before its `tstamp`. Lines flow to screen width,
  wrapping only between words (verse 1 decides word boundaries; CJK has no word gaps). A new line starts where the
  sheet marks the end of a line of the words (`eol="1"` on the last `<syl>` of verse 1, set by
  `tools/sheet-lines/mark_lines.py`, which aligns the database's stanza 1 and first chorus with the syllables under
  the notes; a sheet it could not align well enough has no marks); a sheet without marks guesses: after a sentence
  end in verse 1 (`. ; ! ? 。 ； ！ ？`, not before 6 syllables). A new line also starts before an ending or a section label matching
  `chorus|final chorus|refrain|bridge|verse|part N|ending|副`. Other `<dir>` labels (Sisters, D.C. al Fine) become a
  small italic tag in the chord row. Repeats show as `‖:` `:‖`; endings as a boxed `1.`/`2.`. Only verse rows used by
  a line are drawn. Chords and the pressed buttons are in the hymn's book colour (the app passes the day and the night colour of the hymn
  shown, `accent` and `accentNight`; the day one on light paper, the night one on dark paper); red `#C80000` (dark:
  `#FF8A80`) only where no colour is passed.

Full algorithm: `tools/web/src/sheet.js` (no dependencies besides Verovio; the chord editor's panel is `editor.js`),
which both apps run.

#### 11.3.1 Both hands

The sheets are lead sheets. Both apps (the sheet code is shared, §11.2) can show a piano part with them (**Both hands**) and play the sheet through one **Unified Bottom Dock** (`.ud-dock.sheet-dock` in `pianopanel.js`, matching the Jukebox layout 1:1): a frosted floating mini-player at the bottom with a 3 px top progress line, a slim 1-row bar (circular accent Play/Stop button, From-start `|◀`, active style + `♩ = <bpm>` / bar summary, Loop icon toggle, Expand/Collapse chevron, and Close `✕`), and an expandable drawer holding the same segmented category tabs (`Hymn's own` | `Piano` | `Guitar` | `Melody`) on the piano sheet, organized horizontal style pills (`Plain`, `Chorale`, `Flowing ↻`, `Lively ↻`, `Walking ↻`, or Guitar styles `Folk strum ↻`, `Ballad ↻`, `Backbeat strum` (4/4 only), `Country`, `Fingerpicking ↻`), Right hand (`RH: 1 note` | `RH: 2 notes`), Chorale `More walking`, Tempo slider, and (for Guitar sheet) Guitar styles + Tone.

> **Technical Deep-Dive:** For the complete specification of every Piano and Guitar accompaniment style — pattern tokens, phrase-shuffled mood engines (`Flowing`, `Lively`, `Walking`, `Fingerpicking`, `Folk strum`), the steady `Ballad` strum, Pure Expressive SATB Chorale & passing notes, guitar capo/slash-bass voicings, per-string let-ring, dynamics, tempo-aware pacing, and audio synthesis — see [`docs/ACCOMPANIMENT_STYLES.md`](./ACCOMPANIMENT_STYLES.md).

On the piano sheet (with the staff shown), **Both hands** generates a bass-clef left hand and optional right-hand chord fills directly from the sheet as shown (after transposing and chord edits) and writes them into the MEI before Verovio renders; the sheet files themselves contain none of it. Phrase-shuffled styles (`Flowing`, `Lively`, `Walking`, `Fingerpicking`, `Folk strum`, `Ballad`) attach a narrow `↻` refresh side-button (shown only in the sheet music viewer, not in the lyrics Jukebox) to roll a new deterministic take (`seed`); tapping the main pill returns to the hymn's default take. Choices are saved per hymn on the device (`handsByHymn`); a sheet without a saved choice starts from its own `<identifier type="hands">` if present (e.g. `strike/two/half rh=1:beat`), or else the default (`Flowing`).

On the guitar sheet, there is no Both hands or Strumming switch in the toolbar: a guitar always strums or picks the chords during playback (with the staff or Chords only; nothing is added to the sheet), honoring slash basses above the guitar sheet's capo even though slash basses are hidden on screen. Its bottom dock offers the guitar styles (`Folk strum ↻`, `Ballad ↻`, `Backbeat strum` in 4/4, `Country`, `Fingerpicking ↻`), Tone (`Bright`, `Warm` default, `Mellow`, `Soft`), and Tempo, saved per hymn (`strumByHymn`); it starts on the sheet's own guitar style when the sheet names one, else on Folk strum. Legacy device-wide and Advanced storage keys (`piano`, `pianoOf`, `strum`, `strumOf`, `handsForAll`, `strumForAll`, `pianoAdvanced`) are cleared on load. The single engine is `tools/lead-sheet-editor/music.js` (read by `tools/web/src/piano.js`), so the Web app, Android app, and Lead sheet editor sound identical. A sheet written in long notes can name a strum on the beat for itself (`<identifier type="hands">guitar/folk/4</identifier>`): then Folk strum and Ballad strum quarters instead of eighths on that sheet, wherever they are picked (`ACCOMPANIMENT_STYLES.md` §5).

Both apps also **play the sheet** with multi-sampled Salamander Grand Piano audio (`vendor/piano/*.mp3`, 22 minor-3rd samples `A1`–`C7`, loaded progressively in two stages with an automatic oscillator fallback), expressive metrical/contour dynamics, clean pedal lifts, and subtle chord rolling: the web app's hymn header's Play button plays the sheet while it is shown, the tune otherwise (the Android viewer and the web app's sheet alone have a ▶ in the toolbar); the notes come from the same reading of the sheet (melody with tied notes
joined, the left hand and the added notes, or the chords softly when Both hands is off), in the order the repeats and endings
give; the tempo is the sheet's `scoreDef/@midi.bpm` (computed by `ly_to_mei.py` from the dominant sounding tempo of the hymn's MIDI file and adjusted for 2×/½× beat-unit differences; the MIDI files are gone, so a sheet written again keeps the tempo it had; or from `leadsheetData/<id>.json` `verseBpm`, or set by the lead-sheet editor), falling back to the tune's MIDI file (`parseMidi` dominant sounding tempo) or 110. A tempo that changes on the way is a `<tempo midi.bpm tstamp>` in its measure (drawn as "♩ = 146"): it is played as so many times the sheet's own tempo, so the reader's tempo and speed change every part alike, and a bar keeps its written tempo when a repeat comes back to it (`music.js` `tempoInOrder`, `tempoClock`). The elements of the notes that
sound are marked in the drawn sheet and the bar that sounds is shaded (in Chords only, the word that sounds is shaded with its chord; a held or slurred note keeps its word lit); tapping a measure or note highlights that starting measure in red (kept across Stop/Play until "From the start" or closing) and starts there, while Loop wraps back to the beginning of the sheet on subsequent passes; the page follows the music until the reader scrolls;
the tempo goes from half to one and a half times the tune's; the sheet can be saved as a MIDI file. In the sheet
toolbar (both apps) the controls used most are in front (Piano | Guitar, Chords only, Jianpu, key, Both hands, zoom, Sheet only for a music
stand; always one row: when the bar is too narrow it gives up, in this order, the zoom buttons (Smaller and Bigger go into the ⋯ menu; a two-finger pinch on the sheet changes its size on touch screens), the words of Piano | Guitar (icons) and Jianpu (into ⋯), Both hands (into ⋯), the widest buttons and the words of Chords only ("Chords"), and Chords only itself (into ⋯); it wraps only below that) and the rest (Edit chords, Original chords, original key and size, light paper, Print, Save MIDI) in a ⋯ menu. Print prints the sheet alone as shown (key, Chords only, Both hands, edited chords), black on white, laid out a page wide and cut into page-high pieces so no line of music is split between pages; the web app's hymn page has no print button of its own.

#### 11.3.2 Jianpu (numbered notation)

Both apps (the shared sheet code) can show the melody in **jianpu** (簡譜), the numbered notation of the Chinese hymnals. It is
worked out from the sheet when it is shown (`tools/web/src/jianpu.js`): nothing is stored, so a transposed sheet, the chord
level, chord edits and a corrected sheet all come through. The **Jianpu** button (into ⋯ on a narrow bar) opens a menu:

| View | What is shown |
|---|---|
| Staff (the default for everyone) | the sheet as before |
| Staff + Jianpu | the digits in a row under the chords, above the staff (Verovio leaves room for them: they are added as two rows of words above the staff, numbered after the sheet's verses; once drawn the chords move up, the digits under them, and the dots, lines, dashes and the rests' 0s are drawn in; a triplet's bracket goes under the notes) |
| Jianpu | the digits without the staff, laid out like Chords only: the chords over the digits, the words under them, a new line where a line of the words ends (after the rests and held notes that close it); a bar breaks across the screen's width only when it is wider than a line (a long bar on a phone); ties, slurs and triplets as arcs |

The choice is kept for every hymn (the `sheet` store's `jianpu`: `''`, `both` or `only`) and is in the link (`j=both`, `j=only`);
the `J` key steps through the three. A chords-only sheet has no melody and no Jianpu button; the Jianpu view has no Both hands;
Edit chords shows the staff. Playing lights the digits and shades the bar, as on the staff; Print prints the view shown.

The rules (`readJianpu`):
- Only the melody: staff 1, layer 1 (a four-voice sheet's alto, tenor and bass are left out).
- A note is its degree in the **major key of the key signature**, written `1=♭E` (the accidental before the letter) with the time
  signature in the sheet's heading; a minor tune therefore centres on 6, as the Chinese hymnals print it (C130, in G minor in
  the book, opens 6 6 7 1 7 6). A key or time signature that changes later is shown as a box (`1=C`) where it changes.
- A plain digit is a quarter note in any time signature. Eighths are underlined once, sixteenths twice, the lines joined within
  a beat (a dotted quarter in 6/8, 9/8, 12/8; a short first bar counts its beats back from the bar line). A held note is followed
  by a dash per beat (`5 -`, `5 - - -`); a dot after the digit adds half its length. A rest is `0`, once per beat it lasts.
- The octave: a dot above (higher) or below (lower); the octave of the plain digits is the one most notes of the sheet are in.
- Accidentals against the key (`♯4`, `♭7`: an F natural in G major is `♭7`), shown on every altered note; `♮` where a note goes
  back to the key's own after an altered one in the same bar. A written accidental lasts the bar, as on the staff.
- A note tied from the one before is a dash when it lasts a beat or more and starts on a beat (`5 - | - -`), else its digit again.

`node tools/web/tests/jianpu.mjs` tests the rules; with `--tunes` it compares every sheet with the `tune` column (the digits the
hymnals print). In December 2026 about 97% of the hymns with a tune and a sheet started exactly like their tune; the rest are hymns
that sing another tune than the sheet they borrow, repeated notes counted differently, and a list of sheets where one note
differs, to check against the printed hymnal.

### 11.4 MEI files: what the viewer relies on

One file per hymn, MEI 5.0, generated from LilyPond sources by `tools/svg-to-lilypond/tools/ly_to_mei.py`.

| Element | Meaning |
|---|---|
| `meiHead//title[@type='main']`, `[@type='subordinate']` | title, subtitle (category) |
| `meiHead//identifier[@type='hymn']`, `[@type='number']`, `[@type='playOrder']` | Hymn ID, printed number, and optional explicit bar playback order (1-based bar numbers/ranges, e.g. `1-16, 1-15, 17-26, 9-15`, overriding `rptstart`/`rptend` in `piano.js` `playOrder` for verse/chorus/bridge forms) |
| `scoreDef/@key.sig` (`4f`, `1s`, `0`), `@meter.count/@meter.unit`, `@midi.bpm` | key (fifths), time, quarter-note tempo |
| `measure/tempo[@tstamp][@midi.bpm]` | the quarter-note tempo from here on (a song with a faster part) |
| `measure/staff/layer/note[@xml:id]` with `verse[@n]/syl[@wordpos,@con]` and `label` | melody; lyric syllables per verse under the staff (`wordpos` i/m/t, `con="d"` dash, `"u"` extender) |
| `measure/harm[@tstamp]` | chord symbol text using `♭ ♯` (e.g. `A♭`, `C/E`) |
| `dir[@startid]` or `dir[@tstamp]` | text labels (Verse, Chorus, Bridge, Sisters, Segno, D.S., D.C. al Fine) |
| `ending[@n/@label]`, `measure/@left='rptstart'`, `@right='rptend'` | voltas and repeats |
| `measure/@type='loop'`, `@type='end'` | **two endings**, at the end of the sheet, with the same bar numbers (BF484, bar 32): the `loop` one leads back to the beginning (Am7 before the G of bar 1) and is played and drawn only while Loop is on; the `end` one closes the song on its home chord and is there only while Loop is off (and in a saved MIDI file). Nothing on the page shows that there are two. A note held into them has a tie to each. The `rptend` of the `loop` one is only a sign: the player goes round by itself, and this bar keeps its chord to its end. When the first bar is written out in full with its rests, a plain last bar goes under it; a `loop` one does so only when that first bar has no chord of its own (BF163: only the upbeat, sung over the chord that leads back), else it is played before it (BF577). While the chords are edited both are shown. `oneEnding` in `piano.js` |
| `back/div[@type='verses']/lg[@label]/l` | verses printed below the music as plain text |
| `back/div[@type='tailChords']` | chords printed after the last bar (space-separated text) |

#### 11.4.1 Native rendering alternative

A native app that doesn't want a WebView can render the same MEI with Verovio's C++ library, or reuse the viewer's
algorithms (they are small) with a different engraver. The WebView route is what the app ships and is recommended.

### 11.5 Chord edits

For a tablet on the piano: the melody and words stay, the chords get passing chords and embellishments. The same
feature, file format and rules as the web app (`tools/web/README.md`, "Chord edits"), so edits move between the two.

- **Where:** every screen, on the piano sheet with the staff shown. The toolbar's ⋯ has **Edit chords**, and
  **Original chords** (shows the sheet without this device's edits) once the sheet has edits. Choosing Guitar,
  hiding the staff or Original leaves edit mode. On a phone the panel keeps to three lines (the bar, the beats, the
  chords of the key) and folds the rest away under **More** (kept open once opened), so the sheet stays in view.
- **Editing:** a panel at the bottom. Tap a bar on the sheet (a note or chord also picks its beat); a strip shows the
  bar's beats (half beats in 4/4-type meters, plus every note's start); build the chord with buttons (root, ♭/♯,
  quality, bass) or type it (`bb7/d` is stored as `B♭7/D`); Remove chord, Undo, Original bar (under More), Done, ‹ › for the
  neighbouring bars. Changed chords are drawn red (light red `#ff8a80` in night mode); the
  selected bar is highlighted. While editing, taps pick bars instead of hiding the bar. Back closes the panel first.
- **Model:** per sheet `{"<bar>": {"was": [[beat, chord]], "chords": [[beat, chord]]}}`. A bar is the nth `<measure>`
  of the MEI (from 1), a beat its `tstamp`; `chords` replaces all of the bar's `<harm>`s; `was` is what the bar had,
  so the editor can warn "The sheet has changed since you edited bar N" when a new release changes that bar. Chords
  are stored in the original key (a chord typed while transposed is moved back), so transposing, the guitar sheet
  and the chords-over-lyrics view all use them. A bar edited back to its original chords is dropped.
- **Four-part sheets** (the sheets with `<identifier type="parts">`: nearly every English hymn) have two sets of chords, the
  Original ones named from the voices as they sound and the hand-made Medium ones (`<harm type="medium">`). Edits change the
  **Medium** set only: Edit chords switches the sheet to Medium (Original and Easy are not edited), the bar the editor shows
  and the `was` it records are the Medium chords, and an edited chord is written `type="medium-edit"` (shown as an edit,
  kept by Easy like any edited bar; the bars before it keep their Easy chords, also a V that leads into it). The Original level keeps showing the voices' own chords, unedited. Playback uses the
  Medium set, so an edit changes what plays. (Chord editing was off on these sheets from 2026-11-28 until this change.)
- **Applied** before anything else: the edited bars' `<harm>`s are replaced in the parsed MEI; new ones get
  `type="edit"` (drawn red). An edit the sheet itself now has (sent in and put into the sheets; `dim`/`°` and
  `aug`/`+` count as the same) is forgotten on the device.
- **Saved** at once, on every change, by the host. Android: `files/chord-edits.json` in the app's storage,
  `{"format": "hymns-chord-edits", "v": 1, "sheets": {"E8": {"updated": <ms>, "bars": {…}}}}`, written to a new file
  first and then swapped in; included in Android's own backup like the favorites.
- **Settings → Chord edits:** lists the edited sheets, newest first (`E8 – first line`, `N bars · date`; a tap opens
  the sheet), with **Export** (Send through the share sheet, or Save as a file; `hymns-chord-edits-<date>.json`, the
  stored file plus `"exported"`) and **Import** (a file picker; asks "Import chord edits?" listing the sheets, then
  says how many were imported and kept). A sheet replaces this device's edits of it unless it was edited later here.
  Bars and chords that are not well formed are left out. A chord edits file tapped in another app (email, Drive,
  Files) opens the same import question (`RestoreFavoritesActivity`, which also takes favorites backups).
- **Into the sheets:** an exported file sent in goes through `tools/svg-to-lilypond/tools/chord_edits.py import`
  (`tools/web/README.md`), which changes the sources and MEI files for everyone.
- **On a lead sheet with Hard chords** the edits are made on its Medium chords; an edited bar shows and plays them at Hard too.

### 11.6 Sheet lyrics overlay (`sheetLyrics/<hymnId>.json`)

The file is named with the hymn's **current** book code (`FRY18.json`, not the old `FY18.json`): the app looks the file up by the hymn ID, so a renamed book code needs its files renamed too (v5.8 renamed FY to FRY and the 104 French Youth files were left behind until v5.9; the unit test `SheetLyricsFilesTest` now guards it). The 77 French hymns whose words the code could not fit to the notes were fitted by hand (`tools/sheet-lyrics/overrides/`, v5.9), to be checked by a French speaker.

Puts a translation's own words under the borrowed (parent's) sheet without duplicating the sheet.

```json
{
  "hymn": "FR10", "parent": "E52",
  "quality": "exact | adapted",
  "adjust": {"hold": 0, "merge": 1},
  "title": "Père, pour Toi montent, dans Ta présence",
  "subtitle": "",
  "syl": { "n1": ["Pè","i"], "n2": ["re,","t"], "n3": "pour", "n9": ["mer","i","u"], "n12": 0 },
  "verses": [ {"label": "2.", "lines": ["…", "…"]} ]
}
```

Applied before rendering (`applyLyrics` in `tools/web/src/sheet.js`), for **verse 1 only** (`verse[@n='1']`):

- `syl[noteId]` is a string = whole word on that note (no `wordpos`, no `con`);
  `[text, wordpos]` = syllable with `wordpos` i/m/t (`con="d"` for i/m);
  `[text, wordpos, 'u']` = held over the next note (extender, `con="u"`);
  `0` = this note has no syllable (the previous one is held): remove its verse-1 element.
  Note IDs not in `syl` keep the original syllable.
- Chinese words (any syllable with Chinese characters) under an English sheet also turn the sheet's chorus marks into 副: the `Chorus` box and the `(C)` label before the first word (`(C)` is removed). 副 is drawn upright; other labels stay italic. A Chinese hymn with the same tune as an English one (`tools/sheet-lyrics/fit_melody.py`) uses the English sheet this way; one whose melody differs keeps a sheet of its own (four voices where the printed Chinese hymnal or a tune-mate has them, else one staff), and its simplified twin (`Z`/`ZS`) is a child of it.
- CJK text: remove the `‿` tie sign (two characters simply sit on one note).
- Replace main title with `title`, subtitle with `subtitle` (or empty).
- Replace `<back>` with a new `div[@type='verses']` built from `verses`.
- The ID shown at top-right becomes `hymn`.

Produced by `tools/sheet-lyrics/align.py` (French, Chinese); see its README.

---

## 12. Known quirks and decisions to make

Listed so a rebuild chooses on purpose. "Keep" = users rely on it; "Fix" = probably unintended.

| # | Quirk in the current app | Suggestion |
|---|---|---|
| 1 | `related` is an unordered set, so chip order is random-ish. | Fix: order by book order (§3.2). |
| 2 | `related` may list IDs that don't exist. | Fix: filter to existing IDs (the iOS build does). |
| 3 | ~~Subjects/Authors with an empty query list *all* enabled books.~~ | Done in v5.7: the Search tab's lists show the current book (§9.2). |
| 4 | ~~All Lyrics ignores disabled books.~~ | Done in v5.7: Search leaves hidden books out (§9.3). |
| 5 | Hymn Numbers' word filter ignores 1–2 letter words after the first; `LIKE` is accent- and (non-ASCII) case-sensitive. | Done for the Search tab in v5.7 (search form, §9.5); Hymn Numbers only matches digits. |
| 6 | ~~Similar Tune needs **two** other hymns before it shows a list (one match → "No Hymn with similar tune").~~ | Fixed: shows the list for ≥1. |
| 7 | ~~Similar Tune uses a prefix match on the tune code, so a longer tune starting with the same digits counts as similar.~~ | Done in v5.20: exact match, the same list as the "Also sung to this tune" card (§7.5). |
| 8 | History only records swiped-to hymns if they were opened deliberately or a button was tapped. | Keep (avoids flooding history while browsing). |
| 9 | ~~Copy keeps `<i>`/`<u>` tags in the clipboard text.~~ | Done in v5.8: Share/Copy strip all markup (§7.6). |
| 10 | ~~Stanza labels like `copyright`, `chorusverse`, `-` are shown verbatim as the stanza number.~~ | Fixed for `-` (hidden) and `copyright` (styled as a note when non-empty, skipped when blank). |
| 11 | The old `tune` table was keyed by **hymn ID**, not tune code (name was misleading). | Done in v5.8.2: it is now the `link` table (hymn_id, kind, label, url, n_order). |
| 12 | Hymn number submit jumps to `<book><number>` even if absent (falls back to the book's first hymn). | Fix: show "not found". |

---

## 13. How the data is produced (upstream pipeline)

A rebuild normally just **consumes** the outputs in §2. This section explains where they come from, so a rebuild
can stay in sync with future releases.

```
hymn text files (.txt)  ──Groovy Provision*.groovy──►  sqlite/hymns.sqlite  ──exportSql──►  sqlite/hymns.sql (git)
hymnal.net pages        ──HymnalNetExtractor───────┘                                          │
                                                                                              importSql (every app build)
                                                                                              ▼
                                                              app/src/main/assets/hymns.sqlite
hymnal.net lead-sheet SVGs ──svg-to-lilypond──► .ly (piano) ──ly_to_mei.py──► assets/sheetMei/*.mei
sheetMei + DB stanzas      ──tools/sheet-lyrics/align.py──► assets/sheetLyrics/*.json
MIDI per tune (from hymnal.net) ──► res/raw/m<tune>.mid
```

- **Git source of truth** for the DB is the text dump `sqlite/hymns.sql`. `./gradlew :sqlite:importSql` rebuilds
  `hymns.sqlite` from it and copies it into the app assets (runs before every app build). A web build pipeline can do
  the same: `sqlite3 hymns.sqlite < sqlite/hymns.sql`, then export.
- **Hymn text file format** (input to the provisioners, e.g. `databaseProvisioner/src/main/resources/Swahili.txt`):

  ```
  SW-1
  Subject: KANISA LA UTUKUFU
  Related: E1226
  Parent: E1226

  1
  Kanisa la utukufu nasi tu washirika
  ...

  Chorus:
  Halleluyah kuna mwili
  ...
  ```
  A header line `<CODE>-<no>`, optional `Subject:`, `Related:`, `Parent:` lines, then stanzas introduced by a
  number line or `Chorus:`, separated by blank lines. Each language's provisioner differs slightly; the Greek one
  is the reference.
- **Provisioning invariants** (`databaseProvisioner/.../lib/Dao.java`): saving a child with a parent copies the
  parent's `tune` into the child if empty (denormalized, so Music search and Similar Tune find translations) and
  adds the child's ID to the parent's `related`.
- **Sheet music**: hymnal.net's LilyPond-made SVGs are parsed back into LilyPond (`.ly`), then converted to MEI.
  Only piano sources are kept; guitar is derived in the viewer. Details: `tools/svg-to-lilypond/DESIGN.md`.

---

## 14. Building a PWA / website: recommended approach

### 14.1 Architecture

```
/index.html, app.js, app.css          the reader + search + settings (SPA, hash routes)
/data/books.json                      §3.2 table
/data/hymns-<BOOK>.json(.gz)          one file per book (lazy-load), §14.3
/data/search-<BOOK>.json              optional precomputed search index
/icons/<code>.png                     book icons
/midi/m<tune>.mid  (or /audio/...)    melodies (§14.4)
/viewer/   /sheetMei/   /sheetLyrics/ copied unchanged from app/src/main/assets (§11.2)
/sw.js, manifest.webmanifest          offline + install
```

Routes: `#/E1` (hymn), `#/search/<book>/<tab>?q=…`, `#/settings`, `#/sheet/<sheetId>?lyrics=<id>` (or link straight
to `viewer/index.html?...`). Browser history = back stack (§8.2).

### 14.2 Existing web builds

The repository already has a PWA built this way: **`tools/web/`** (sql.js over the shipped database, the sheet viewer
as a module, chord editing, service worker, GitHub Pages). Start there; its `README.md` and `SPEC.md` describe it.

### 14.2.1 Record format of the old single-file build (removed)

The removed lyrics-only build turned the DB into a compact JSON array, resolving parent inheritance and related sets.
Its record format (one array per hymn), still a good shape for an export, was:

```
[ id, group, no, title, stanzas | 0, parent, meta, related[], hymnalNetPath ]
  stanzas = [[no, text(with \n, only <i>/<u> kept), note?], ...]   0 = "use the parent's stanzas"
  meta    = {a: author, m: composer, k: key, t: time, n: tune, r: meter, c: main cat, s: sub cat, v: verse}  (inherited, empty keys dropped)
  related = existing IDs only, own ∪ parent's ∪ parent
```

### 14.3 Data export

Write a build script (Python, like `build.py`) that reads `hymns.sqlite` and emits, per book, the assembled hymns
(§5.1–5.2 already applied) plus the raw `parent`/`related` for navigation. Keep stanza `no` and text (`<br/>` → `\n`).
Size check: all books as one gzipped JSON is ~5 MB; per-book files keep
first load small.

### 14.4 Mapping native features to the web

| Native feature | Web equivalent |
|---|---|
| SQLite asset | JSON per book, or `sql.js` (SQLite in WASM) on the shipped `hymns.sqlite` if you want the exact SQL of §9 |
| SharedPreferences | `localStorage` (settings), `localStorage`/IndexedDB (history, favorites) |
| MIDI playback (`MediaPlayer`) | Browsers can't play `.mid` natively. Either a JS synth (e.g. `@tonejs/midi` + Tone.js, or `html-midi-player` with a small SoundFont), or pre-render each MIDI to a small audio file at build time (FluidSynth → Opus/MP3). Loop it. |
| Keep screen on | Screen Wake Lock API (`navigator.wakeLock.request('screen')`), re-request on visibility change |
| Clipboard copy / import | `navigator.clipboard.writeText` / `readText` (import: also offer a paste textarea) |
| Export favorites (share sheet) | `navigator.share({text})`, fallback to copy |
| WebView sheet viewer | iframe or direct navigation to `viewer/index.html?...` |
| Theme | System default / Light / Dark from `prefers-color-scheme` and a setting |
| Swipe between hymns | horizontal pointer/touch gestures + ←/→ keys; prefetch neighbours |
| Favorites and Settings | no bottom tab bar (it took height from the hymn): the top bar has the Settings gear (the Android app's) and, wider than a phone, a Favorites star; on phones Favorites is the home page's card, shown also when empty so its import stays reachable |
| Hymn heading (phones, tablets) | the subject (category · subcategory) is the heading, in a bigger size; the first line is left out of sight (stanza 1 shows it right below; it stays for screen readers and print). Wide screens show both |
| Lyrics / Sheet music tab strip (phones) | fixed at the top of the page (scrolls away with it, does not reappear on scrolling up); the sheet hides its own bars separately |
| Toasts / dialogs | lightweight in-page equivalents |

### 14.5 Offline and updates

- Precache only the slim core shell (`SHELL`) and `data/version.json` on install (on an app update, also refresh any
  deferred `LAZY` files the previous build already had cached so offline users keep them across updates). Pre-resolved
  ~100-hymn shards (`hymns/<hash>/<book>-<bucket>.json.gz`, hashed by shard contents covering DB, sheets, sheet lyrics,
  and tunes; ~24–57 KB) and per-book `counts` in `version.json` let shared hymn links (`#/h/...`) and Home render
  immediately without waiting for the full SQLite DB (`data/hymns-<hash>.sqlite.gz`, unpacked into IndexedDB) or heavy
  optional scripts (`LAZY`: sheet viewer/piano/Verovio/WASM/QR); word search and Browse wait inline on the background DB
  if opened early. Sheets and sheet lyrics are one pack per book, so the first sheet opened keeps its whole book. The
  rest (full DB, deferred scripts, every pack, Verovio, all tunes, ~30 MB) downloads by itself about 8 s after start once
  per build: tunes three at a time, not when `saveData` is enabled, and with `navigator.storage.persist()` asked. The
  Offline card in Settings shows the progress and `"All sheet music and tunes are on this device."`, and its button
  starts the download again (eight tunes at a time) if it stopped or a tune could not be fetched. A new build only
  fetches the files whose hash changed.
- The Android app refreshes its local DB copy whenever the app version code changes (DB file version = app
  versionCode). The web equivalent: version the data files (content hash in the name) and bump the service-worker
  cache name on each data release. History/favorites MUST survive updates; IDs removed from the data are dropped
  lazily (§8.1).
- Serve `.wasm`-containing JS and `.mei` with compression (they compress ~4×).

### 14.6 Content and attribution

The sheet viewer shows no credit footer (since v5.17); a sheet made for this app names its source in its MEI head (§11.3). Verovio is LGPL-3.0 (`viewer/VEROVIO-NOTICE.txt`) — ship
it unmodified with the notice. The app code is Apache-2.0 (`LICENSE`). Hymn texts and music have their own
copyright holders (authors marked `*` are Living Stream Ministry); anyone republishing the content publicly should
check permissions for their use.

---

## 15. Acceptance tests

Concrete checks against the shipped data. A rebuild that passes these behaves like the app.

| # | Scenario | Expected |
|---|---|---|
| 1 | Parse IDs | `E1`→(E,1); `CS330`→(CS,330); `NS10012`→(NS,10012); `C215`→(C,215) |
| 2 | Open `E1` | Title `E1`; subject **Blessing of the Trinity** / His Plan; details: `Meter: 8.5.8.3.`, `Time: 4/4 - Ab Major`, `Tune: 5553216153222`, `Author: J. F. Garland`, `Composer: Ira David Sankey (1840-1908)`; 6 numbered stanzas; toolbar `#3D577A` |
| 3 | Open `C1` | Inherits author/composer/time from `E1`; keeps its own key `降A大調4/4`, meter `8583`, categories; tune trimmed to `5553216153222`; related chips include `E1` and E1's translations (e.g. Tagalog 1, Korean 1) but not `C1` itself |
| 4 | Related on `E1`, Indonesian disabled (default) | No `I1` chip; chips for SW 36, GK 89, BUR 1, TA 1, UR 1, RUS 1, K 1, J 1, G 1, F 1, FR 216, C 1, CB 1, Z 1, SK 1, T 1, S 1, KI 24, POR 1 |
| 5 | Chorus repetition | A hymn with one chorus after stanza 1 shows: 1, chorus, 2, chorus, 3, chorus… |
| 6 | Two choruses (`E1118`) | `1`, chorus with `(Sisters sing)`, chorus with `(Brothers sing)`, `2`, `3` — no repetition |
| 7 | Note stanza (`E66` `end-note`) | Full-width italic red line "(Repeat the last two lines of each stanza)" |
| 8 | Farsi hymn | Right-aligned, chorus not italic |
| 9 | Drawer: on `E52` choose French | Opens `FR10` (E52's French translation); Back returns to `E52` |
| 10 | Drawer: on a hymn with no Kiswahili translation, choose Kiswahili | Opens first hymn of `SW`; back stack unchanged |
| 11 | Search Hymn Numbers, type `12`, submit | Opens `<current book>12` |
| 12 | Search tab, empty box, in English | First Lines: English first stanza and chorus lines A→Z, quotes ignored for sorting |
| 13 | Search `glory be to god the father` in English | `E1` first, no second line; every hymn at most once |
| 13a | Search `"ancient of days"` | Only hymns with the three words together (E3, E14, E946 in English), the stanza line shown under each |
| 13b | Search `watchman nee` from a New Songs hymn | Starts on `All books · n` (including English hymns); rows show `Author: …`; `New Songs · n` narrows to New Songs |
| 13c | Search `ns 151`, Enter | Only the row `Go to NS151`; Enter opens `NS151` |
| 13d | Search `бог` (lower case) | Finds the Russian hymns with `Бог` |
| 14 | Play on `E1` | Loops `m5553216153222.mid`; stops when swiping to `E2` |
| 15 | Sheet music on `E1`, guitar | Shows `(Guitar: Capo 1)`, chord chart (staff hidden); key label `A♭` |
| 16 | Sheet `NS576` guitar | `(Guitar: Capo 3)` (key F) |
| 17 | Sheet on `FR10` | Opens `E52`'s sheet with French verse-1 syllables, French title, French verses below, `FR10` at top-right |
| 18 | Sheet on a hymn with no own MEI and parent without MEI | "Sorry! sheet music not available" |
| 19 | Transpose `E1` +3 | Key label `B (+3)`; guitar capo recomputed (B → capo 4) |
| 20 | Piano videos link on `E8` (links card) | Opens `https://www.youtube.com/embed/DL6lgn78DcU` |
| 21 | Favorites export, then import on a fresh install | Same set of favorites |
| 22 | History contains a removed ID | Opening it goes to the book's first hymn and the ID disappears from History and Favorites |
| 23 | Theme Dark / Black / System default with the phone dark | Dark: dark grey page, lighter cards, dimmed book-colour bars, every screen dark; Black: black page and toolbar, `#CCCCCC` text; stanza numbers in night colour; sheet viewer dark |
| 24 | Landscape / wide screen | Lyrics in two columns, notes full-width |
