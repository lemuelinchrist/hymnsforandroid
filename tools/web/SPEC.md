# Hymns web app (PWA): Spec & Plan

A browser app that reads our `hymns.sqlite` and shows hymns, with the LilyPond-derived sheet viewer
(piano/guitar, transpose, show/hide staff) and chord editing. Since 2026-10-20 it is **the app for iPhone and iPad
users**: a PWA on GitHub Pages that installs to the home screen and works offline (§9). It does not change the
Android app; it reads the Android app's files.

- Started: 2026-10-11 as "Hymns for Web" (branch `hymnsforweb`, `svg-to-lilypond/hymnsforweb/`, served from the
  home network). Became the PWA on 2026-10-20 (branch `pwa`, folder `tools/web/`).
- How to build, run and publish it: [README.md](README.md). Decisions: §7 (2026-10-11) and §9 (2026-10-20, these win).
- What the Android app does, for parity: [`docs/HYMNAL_SPEC.md`](../../docs/HYMNAL_SPEC.md).

> Sections 1–8 are the original design. Where they talk about `serve.py` sending `.gz` files, a server storing chord
> edits, or no service worker, §9 replaces them.

---

## 1. Goals

1. Look up any hymn in any hymnal in the database (22 groups, ~15,000 hymns) by number, first line or words.
2. Read the lyrics comfortably on a phone, tablet or desktop.
3. Show the sheet music from `sheetMei/*.mei` (the output of the SVG → LilyPond → MEI pipeline) with:
   - **Piano / Guitar** toggle
   - **Transpose** up/down, showing the new key
   - **Show / hide staff** (hidden = chords over lyrics, the guitarist's view)
4. Move between translations of the same hymn in one tap (the `related` / `parent_hymn` links).
5. Run with no server code: static files only, served by any web server.

Non-goals (for now): editing the melody or lyrics, accounts, copying the Android UI. (Chord editing was added later: §8.)

---

## 2. What we reuse

| Piece | Where it is | How the web app uses it |
|---|---|---|
| Hymn database | `app/src/main/assets/hymns.sqlite` (18 MB; 6.7 MB gzipped) | Loaded as-is in the browser with **sql.js** (SQLite compiled to WebAssembly). Same tables, same SQL. |
| Sheet files | `app/src/main/assets/sheetMei/*.mei` (3,342 files, 44 MB, ~13 KB each) | Fetched one at a time when a sheet is opened. |
| Renderer | `app/src/main/assets/viewer/verovio-toolkit-wasm.js` (7.3 MB, LGPL, see `VEROVIO-NOTICE.txt`) | Same Verovio build the app uses. Loaded only when the first sheet is opened. |
| Sheet logic | was `app/src/main/assets/viewer/viewer.js`; since 2026-11-17 the app's viewer runs the web app's `sheet.js` and `sheetpanel.js` (README, "The Android app's sheet viewer") | Ported into a module: MEI loading, transposition through Verovio, the guitar version derived from the piano MEI (capo from the key, chords moved down, slash basses dropped, chords made plain (major, minor, 7, m7, maj7, sus; add, 6, 5, aug plain; dim, half-dim and 9/11/13 chords left out), repeated chords removed; DESIGN.md §10, §19), staff hiding. The rules stay the same so web and app sheets match. |
| Data rules | `HymnsDao.java`, `SheetMusicButton.java`, `HymnGroup.java` | Re-implemented in JS (§5). |

The web app keeps **no copy** of the database or the MEI files in git. A build script copies them from the app's
assets into a git-ignored `dist/` folder, so the web app always shows the same data as the latest app build.

---

## 3. UI design

The Android app is built around a drawer, a hymnal switcher and a separate search screen. On the web the most
natural entry point is **one search box that understands everything**, and wide screens can show lyrics and
sheet side by side.

### 3.1 Screens

**Home / search** (`#/`)

```
┌──────────────────────────────────────────────────────────┐
│  Hymns                                         ☾  A A   │
│                                                          │
│   ┌────────────────────────────────────────────────┐     │
│   │ 🔍  Number, first line or any words…            │     │
│   └────────────────────────────────────────────────┘     │
│   [English ▾]  E · NS · BF · CH · 中文 · CS · …           │
│                                                          │
│   Recent      E8 Praise God, from whom all blessings…    │
│               NS151 Christ is the mystery of God…        │
│   Favorites   ★ E1225  ★ C206                            │
│   Browse      by number · by category                     │
└──────────────────────────────────────────────────────────┘
```

- The query is read as:
  - `8` → hymn 8 in the current hymnal (opens straight away on Enter).
  - `E8`, `ns151`, `C 206` → that hymn in that hymnal.
  - Anything else → a search of first lines, titles, chorus lines, subjects, authors, tunes and stanza text. Results update as you type. Each
    result shows the hymnal chip in the group colour, the number, the first line and the matching snippet.
- The hymnal picker remembers the last choice. Group names and colours come from `HymnGroup.java`.
- **Browse**: a number grid (1…max, with gaps greyed out) and a category tree (`main_category` →
  `sub_category`) for the selected hymnal.

**Hymn** (`#/h/E8`, wide screen)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ‹ 7   E8 · English                                           ☆   🔍   8 ›    │
│ Blessing of the Trinity — His Praise                                          │
│ In other languages:  中文 C5 · 简 Z5 · Español S5 · Tagalog T8 · 한국어 K5 …   │
├───────────────────────────────────┬──────────────────────────────────────────┤
│  1  Praise God, from whom all     │ [Piano|Guitar]  − G Major +  [Staff ◐]   │
│     blessings flow;               │                                          │
│     Praise Him, all creatures…    │      ♩ rendered sheet (Verovio SVG)       │
│                                   │                                          │
│  2  Praise God the Father who's…  │                                          │
│                                   │                                          │
│  Thomas Ken · Genevan Psalter     │                                          │
│  8.8.8.8. · G Major · 4/4         │                                          │
└───────────────────────────────────┴──────────────────────────────────────────┘
```

- **Android Native UI & Theme Tokens**: Book-tinted top bar, cool-slate dark theme (`#121316` / `#1d1f23`, matching Android's `themes.xml`), elevated cards (`10px` radius) for every hymn section, a book-colored action pill (`Play`, `Share`, `Favorite`) in the header card, and book-colored italic chorus text (upright for CJK/RTL). Each hymnal card on Home and in the hymnal picker keeps its own book color. On phones (`≤ 720 px`), the unfocused search input uses the short `"Search"` placeholder and expands to `"Number or words"` on focus.
- **Phone (`< 840 px`)**: One column with a pill-segmented `Lyrics | Sheet music` switch below the header card; the header card includes the foldable Android-style `OTHER LANGUAGES` badge grid (`otherLanguagesFolded`).
- **Big screens (`≥ 840 px`)**: Two-pane layout with a sticky right **Companion Rail** (`Details`, single inline player slot—showing `Jukebox` in `Lyrics` mode or the sheet's Unified Dock inline in `Sheet` / `Split` modes, `Other languages`, `Also sung to this tune`) and a main pane with a `Lyrics | Sheet` (plus `Split` at `≥ 1200 px`) view switcher in the header card, Lyrics and/or Sheet Music, and `Listen and links`. `Sheet` of a tune in `Tunes for this hymn` opens `Split` from `Lyrics` mode, or `Sheet` where there is no `Split`.
- Lyrics: serif text with bold stanza numbers in the margin and book-colored chorus (`Tiny` to `Extra Large` in Settings).
- "Other languages" lists every related hymn in a foldable code + number grid (`otherLanguagesFolded`), so a translation is one tap away. Switching keeps the current tab (lyrics or sheet).
- Companion / Footer: `Details` card (author, composer, meter, key, time, tune, scripture, parent), `Jukebox` / Sheet Dock (floating bottom dock on phones and full-screen sheet view; single inline card in the right Companion Rail on `≥ 840 px`; `jukebox.js` / `pianopanel.js`), `Also sung to this tune` card, and `Listen and links` card (`foldTitle`; sections Recordings, Instrumental, Piano videos, New tunes and Search; 3 links and "Show N more" per section; 2-column tile grid when `≥ 520 px` wide). A sung SoundCloud recording in it plays in the **SoundCloud bar** (`soundcloud.js`; `docs/HYMNAL_SPEC.md` §7.7): a bar at the bottom of every screen with the album as a queue (the tapped recording first, the rest shuffled; `DB.albumTracks`, or for a recording with no album up to 30 of the artist, `DB.artistTracks`), the credit (SoundCloud and the artist, linked) always on the bar, the hymn numbers in their book's colours, and SoundCloud's embedded player in the opened queue. `player.js onStart` lets it pause when the app's own playback starts.
- A chords-only sheet (MEI marked kind `chords`, no melody yet; `tools/chord-sheet`) is always shown as chords over the words: the Staff button and Edit chords (in ⋯) are hidden.
- If there is no sheet (no MEI for the hymn or its parent), the Sheet tab is hidden and the footer says
  there is no sheet music.

**Sheet only** (`#/sheet/E8`): the sheet full-width, for a music stand or a projector. Toolbar settings are in
the URL (`?v=guitar&t=2&staff=0`), so a link opens the same view.

### 3.2 Sheet toolbar

| Control | Behaviour |
|---|---|
| Piano / Guitar | Guitar derives the capo from the key (capo shown above the music), moves chords down by the capo and drops slash basses. This is the same rule as the app. |
| − Key + | Transposes by a semitone, from −6 to +6. Verovio moves notes, key signature and chord symbols, and the label shows the new key. |
| Chords only | Hides the staff and shows chords over the lyrics, reflowed to the width; lit while on ("Chords" under 400 px). Sits right of Piano / Guitar. |
| Numbered notes | A menu: Staff, Staff + Numbered notes (the digits under the chords, above the staff), Numbered notes (the digits without the staff, chords above and words below); shown as 簡譜/简谱 in Chinese. Kept for every hymn and in the link (`j=both`, `j=only`); `J` steps through them. Into ⋯ on a narrow bar. Not on a chords-only sheet (README, "Jianpu"). |
| Both hands | A piano part made from the chords: a left hand on a second staff and, if chosen, notes of the chord under the melody. Turning it on opens a panel at the bottom that chooses how the hands play; Done tucks it down to a bar naming the style, which a tap or a drag up opens again (README, "Both hands"). Only on the piano sheet with the staff shown. |
| Zoom − / + | The sheet's size (Verovio scale 20–90), remembered. Not on a screen up to 480 px wide, where the bar is one row (Piano / Guitar as icons) and Both hands is in ⋯. |
| ⋯ | The choices used less (README, "The sheet toolbar"): Edit chords, Original chords (once there are edits; a dot on ⋯ while on), Original key and size (after a change; clicking the key label also returns to the original key), Light paper (dark theme), Save MIDI. |
| ⤢ | The sheet-only view (`#/sheet/E8`), for a music stand; there ✕ goes back to the lyrics. |

| Play (▶) | The hymn header's Play button: while the sheet is shown (its tab, or beside the lyrics) it plays the sheet as shown (key, chord edits, both hands when on) and lights up the notes; shades the bar that sounds and follows it down the page until the reader scrolls; tap a note or a bar to play from there; a row with the tempo (½ to 1½ times), All / Melody / Accompaniment and Loop (README, "Play sheet"). `Space` (the sheet or the tune, as Play), `M` (the sheet). The sheet alone has its own ▶ in the toolbar. |

Piano/guitar, the staff, jianpu, the zoom and Both hands (with its style) are remembered between hymns. Transposition is per hymn and is kept only
in the URL. (The app opens guitar sheets with the staff hidden. Here the last choice wins, since the web app
has no separate default-sheet setting.)

### 3.3 Other things

- **Keyboard**: `/` focuses search, `←` / `→` go to the previous or next hymn, `L` / `S` switch lyrics and
  sheet, `G` / `P` choose guitar or piano, `+` / `−` transpose, `H` hides the staff.
- **Dark mode**: follows the system, with a manual toggle. The sheet SVG is recoloured as the app does
  (`dark=1`).
- **Print**: a print stylesheet prints lyrics only, or the sheet only, without toolbars.
- **Recent & favorites**: kept in `localStorage`, on this browser only.

---

## 4. Architecture

```
tools/web/                (was svg-to-lilypond/hymnsforweb/ until 2026-10-20)
  SPEC.md, README.md
  build.py           dist/ from the app's assets: the DB (gzipped, with a search table), the MEI files, Verovio
  serve.py           the web server (Python standard library): sends the .gz files as they are, ETags
  src/
    index.html       the single page
    app.css
    app.js           routing (hash URLs), screens, keyboard, localStorage
    db.js            sql.js wrapper: open the DB, get a hymn (with the parent merge), search, browse
    groups.js        hymnal names, colours and order (from HymnGroup.java)
    sheet.js         the sheet (once viewer.js) as a class: new SheetView(box).show(id, {guitar, shift, staff, scale})
    sheetpanel.js    the sheet with its toolbar; the Android app's viewer runs it too (tools/web/android)
  vendor/            sql.js 1.13.0, qrcode.js 1.4.4 (the QR code in Settings → Share the app)
  tests/e2e.cjs      Playwright tests
  dist/              (git-ignored) what gets served
```

- **No framework and no bundler.** Plain ES modules, which the Android app's sheet viewer loads as they are.
- **No service worker.** On the home network the page is served over plain http from a LAN address, which
  is not a "secure context", so service workers and the Cache API are not available. Instead:
  - The database is stored in **IndexedDB** under its version (`data/version.json`), so it downloads once per
    database change. Measured on this PC: the first load is under a second, and later loads take about
    250 ms. A simulated mid-range phone (4× slower CPU, 30 Mbit/s Wi-Fi) takes 4.1 s the first time and
    0.65 s after that. On that phone a search takes about 90 ms, and transposing or switching to guitar
    about 0.3 s.
  - Verovio is prefetched in the background 1.5 s after the start, so the first sheet doesn't wait for it.
  - Everything else is revalidated with ETags (`304 Not Modified`).
- **Download size:** 12.6 MB of database (gzipped) once, and the 2.3 MB Verovio renderer when the first
  sheet is opened. Each sheet is 2–5 KB.
  - The shipped DB keeps only the index the web app uses (stanzas by hymn).
  - The `search` table (normalised text, see §5) costs about 3.5 MB of the download (0.65 MB of it for the
    subject, people and music columns, added 2026-10-28). In exchange, accents
    and case are ignored in every language.
- `sheets.json`: the IDs that have an `.mei`, so the app knows which hymns have a sheet without fetching.
- The hymn page loads the sheet only when it is shown: on a phone, only after "Sheet music" is tapped.

## 5. Data rules (ported from the app)

1. **Parent merge** (`HymnsDao.get`): a hymn with `parent_hymn` takes any empty field (author, composer, time,
   tune, key, categories, meter, verse, sheet link) from its parent. It takes the parent's stanzas when it has
   none of its own, and adds the parent's `related` to its own.
2. **Sheet lookup** (`SheetMusicButton.getRootMusicSheet`): use `<id>.mei` if it exists, otherwise the
   parent's `.mei`. So `SW10` shows `E1206`'s sheet, and `C8` shows `E11`'s. The header says
   "Sheet from E1206" when the sheet belongs to the parent.
3. **Related**: `related` is a comma-separated list of IDs (with a trailing comma). It is merged with the
   parent's list and the parent itself. Missing IDs are left out, the same way the app now handles missing
   hymn IDs.
4. **Stanza text** uses `<br/>` line breaks and `n_order` for order. Stanza `no` is a number or `chorus`.
5. **Search** works like the app's Search tab (`docs/HYMNAL_SPEC.md` §9.3). It runs `LIKE` over a `search` table
   that `build.py` fills with each hymn's first stanza line, title, first chorus line, subject, author and composer, key and
   tune, and stanzas, in a normal form: no tags, no accents, lower case, punctuation as spaces. A hymn with a parent
   takes the parent's author, composer, key, tune, title, subject and stanzas where it has none. `norm()` in `build.py`
   and `db.js` must stay identical (and `SearchText.norm` in the app).
   - "senor" finds "Señor", and Greek final sigma matches.
   - Chinese and Japanese match by substring, since there are no spaces.
   - Every word must appear somewhere in the hymn; text in quotes is an exact phrase. A word of one or two Latin,
     Greek or Cyrillic letters only counts as a whole word ("c major").
   - Sorting: the phrase at the start of the first line, in the first line, at the start of / in the title, in the chorus line; all words in
     the first line, the title, the chorus line, the subject, the author/composer, the key/tune; then the phrase or whole
     words in the stanzas, then parts of words. Ties: the current hymnal, the drawer's order, the number.
   - A result that didn't match on its first line shows why: the title, the chorus line, `Subject: …`, `Author: …`,
     `Key: … · Tune: …`, or the best stanza line.
   - It takes about 20 ms (no FTS5 in sql.js, and it isn't needed).

---

## 6. Milestones

| # | Deliverable | Status |
|---|---|---|
| M1 | `build.py`, DB loading, hymn page with lyrics and parent merge, hymnal picker, prev/next | done |
| M2 | Search box (number, ID, words) and results; browse by number and category | done |
| M3 | Sheet module ported from `viewer.js`; toolbar; side by side on wide screens, tabs on phones | done |
| M4 | Related languages, recent and favorites, dark mode, keyboard shortcuts, print | done |
| M5 | Offline | replaced by the IndexedDB cache (§4): the hymns open without the network, the server is still needed |

**Tested** with Playwright (`tests/e2e.cjs`), desktop and phone sizes, plus a run of every sheet in four modes
(piano, transposed, guitar, chord chart).

Later ideas (not planned):
- Play the tune: Verovio can make MIDI from the MEI, but it would need a small SoundFont player.
- A projector mode with one stanza per screen.

## 7. Decisions (Lemuel, 2026-10-11)

1. **Local only, private on the home network.** Not published. `serve.py` listens on all addresses by default
   so phones on the Wi-Fi can use it.
2. **Speed.** Lemuel wasn't sure about loading the whole SQLite file and didn't want it slow. So the app keeps
   the real SQLite file, but makes it fast: gzip, no indexes in the download, cached in IndexedDB, and
   measured (§4).
3. **Branch** `hymnsforweb`.
4. **Name:** Hymns for Web.
5. **Kept apart from the main project:** nothing in the main documentation or the app's code refers to this
   folder. The `dist/` ignore rule lives in this folder's own `.gitignore`.

## 8. Chord editing (Lemuel, 2026-10-12)

Use case: a tablet on the piano. The melody and words stay as they are; the chords get passing chords and
embellishments, saved on the server so every device sees them.

- **Model.** Per sheet, a list of chords for each edited bar: `{"bars": {"<bar>": {"was": [[beat, chord]], "chords": [[beat, chord]]}}}`.
  A bar is the nth `<measure>` of the sheet's MEI; a beat is the MEI `tstamp` (1 = first beat; half beats allowed).
  The list *replaces* the bar's chords (so moving and deleting are simple). `was` is the bar's original chords,
  used to warn when the sheet changes under an edit. Stored in the original key.
- **Where applied.** `SheetView.prepare()` replaces the harms in the parsed MEI before anything else, so transposing
  (Verovio), the guitar derivation and the chords-over-lyrics view work unchanged. Changed chords carry
  `type="edit"` (red in the SVG). Bars and chords get `xml:id`s in edit mode so a tap can be traced to a bar.
- **Editing only on the piano sheet with the staff shown**; guitar and chart views show the edits but leave edit mode.
- **Server.** `serve.py`: `GET /api/edits[/<sheet>]`, `PUT /api/edits/<sheet>` with the `rev` it was based on (409 when
  it moved on), atomic write, 30 versions of history, `X-Hymns: 1` required on writes (blocks cross-site writes).
  Data in `~/hymnsforweb-data/` (outside the repo and the build).
- **Hymns sharing a sheet** (SW10 -> E1206) share its edits: they belong to the sheet.
- **Deployment.** `deploy.sh` + user unit `hymnsforweb.service`, port 8765, on the `media` host. *(Removed 2026-10-20, with the
  service and its data on media: the app is now published by `.github/workflows/web-app.yml`, §9.)*
- **Later (when going multi-user):** a PIN or accounts; per-user edit sets; export the edits back into the `.ly` sources.

## 9. The PWA (Lemuel, 2026-10-20)

The iPhone version used to be a single offline HTML file with lyrics only (since removed). It became this app, published so
iPhone and iPad users install it from Safari. Decisions:

1. **Same features as the Android app, not the same look.** A better UI is welcome. Kept from Android (see
   `docs/HYMNAL_SPEC.md`): the hymnals' colours, picking a hymnal on a hymn opens its translation, the "other
   languages" row, a single chorus repeated after every stanza (a setting, on by default), Back returns where you
   came from, favorites import/export in the Android format (`E1,C215,`), hymnals that can be switched off
   (Indonesian off at first), keep the screen on, a Share button like the Android one (a small menu: Share lyrics, Share link and Copy lyrics where the browser can share; Copy lyrics and Copy link elsewhere; the link is `<ID> · <first line>` and the hymn's web app address; the C key still copies the lyrics), the curated piano videos.
   Different on purpose: one smart search box instead of eight tabs, no bottom tab bar (phones keep the
   height for the hymn: the logo goes home and stays beside Back, so home is one tap from any depth, the home page has the hymnals and Favorites, the top bar has the
   Settings gear, the Android app's gear; while the search box is in use it takes the whole bar but Back), lyrics and sheet side by side on wide screens, lyrics in two columns when there is room; a lyrics page with width to spare (tablet, or a hymn without sheet music on a desktop) puts the single lyrics column in the middle (two columns fill the width once 44.5em of the lyrics text fit); on phones the hymn number carries its book code (CS258) since the book name is left out there.
2. **Chord edits on the device + baked into the sheets.** No server: edits live in IndexedDB (`edits.js`), with
   export/import of a JSON file. Exported files are sent in and put into the `.ly`/MEI sources so every app gets
   the chords (tooling for that is a later step). The media host's `hymnsforweb` service and its data were removed.
3. **GitHub Pages** on this repository, built by `.github/workflows/web-app.yml` on each published release or by hand.
4. **Hidden from search engines** as far as possible: `noindex` on the page. (Linked from the main README since
   2026-10-20, so iPhone users find it; `noindex` still keeps it out of search results.)
5. **The single-file HTML stays** in releases as a fallback.

How it works now:

- **Static files only.** `build.py` writes hashed, gzipped data files:
  - `hymns/<hash>/<group>-<bucket>.json.gz` (~302 pre-resolved ~100-hymn shards, hashed by shard contents so DB, sheet, lyrics, or MIDI changes invalidate stale shards) and book `counts` inside `data/version.json`, so opening a shared hymn link (e.g. `#/h/BF522`) or the home screen renders immediately (~24–57 KB for a shard) without waiting for SQLite or `sql.js` WASM.
  - `data/hymns-<hash>.sqlite.gz` (the full database plus the `search` table), `sheets/<group>-<hash>.json.gz` and `lyrics/<group>-<hash>.json.gz` (one pack per hymnal of MEI files and sheet-lyrics overlays), `data/index-<hash>.json` (which hymns have a sheet or an overlay, and tune paths) and `data/version.json` (which files are current). The browser unpacks `.gz` files (`DecompressionStream`, `files.js`), because GitHub Pages serves `.gz` files as they are. Verovio is plain JS (Pages compresses it on the way).
- **Two-stage boot & service worker** (`sw.js`, `db.js`, `app.js`):
  - On first visit (SQLite not in IndexedDB yet), `DB.init()` reads `version.json` (~1 KB), renders the home page from `version.counts` or fetches the single ~100-hymn shard (`DB.ensureHymn`) for `#/h/...` / `#/sheet/...`, and starts downloading `vendor/sql-wasm.js`, `sql-wasm.wasm`, and `hymns-<hash>.sqlite.gz` in the background (storing the unpacked DB in IndexedDB asynchronously without blocking render). Word search and Browse show an inline progress card until the background DB finishes.
  - Only the core shell (`SHELL`) and `data/version.json` are precached on a first install; heavy optional scripts (`LAZY`: sheet viewer, `music.js`, `vendor/*`) load on demand (and `qrcode.js` loads only when opening Settings → Share the app) so they don't compete with the first hymn load. On an app update, `sw.js` `install` also refreshes any `LAZY` files the previous build already had cached so offline sheets and SQLite WASM survive updates without a second online visit. Shards and older caches are cleaned up on `activate`.
  - When a new build's service worker activates while the app is open, it offers a sticky "Reload" toast without interrupting what is on screen (and reloads automatically only when the app is hidden and idle — not editing chords, playing audio, or downloading). Transient toasts temporarily overlay it and restore the sticky prompt after 1.8 s. Settings → Offline ensures the full SQLite database, `LAZY` assets, all sheet/lyric packs, Verovio, and tunes are stored in the background once per build (about 30 MB) and asks the browser to keep the storage.
- **Settings → Share the app** (same section on Android): a QR code on the page, drawn as an inline SVG by `qrcode.js`
  (error correction M, black on white in every theme), with a switch **Android | iPhone and all devices**: Android is the
  Google Play page, the other is this web app (`https://lemuelinchrist.github.io/hymnsforandroid/`, with the Add to Home
  Screen hint). It opens on the web app. Under the code: the address, **Copy link** and, where the browser has the Web
  Share API, **Share link**. `app.js` `shareCard`, `qrSvg`; checked by an e2e test.
- **Hymnals from `HymnGroup.java`** (order, app names, colours, right-to-left), with web names and a few darker
  colours from `DISPLAY` in `build.py`. A new language needs no change here.
- **Translated words under a borrowed sheet** (`sheetLyrics`, ported from the app's `viewer.js`): FR, FY, C, CS, Z, ZS.
- **Icons** from the Android app's icon (the serif H on dark grey), full tile, so iOS rounds it like any app.
- **Play** (`player.js`, 2026-10-20; upgraded to multi-sampled piano 2026-11-22): the app's tune files (`res/raw/m<tune>.mid`, published as `midi/<hash>.mid`,
  the hymn's tune or its parent's) read in JS and played looped with Web Audio using 22 Salamander Grand Piano MP3 samples (`vendor/piano/`, `A1`–`C7` every minor 3rd, CC-BY 3.0 by Alexander Holm, lazy-cached offline) with velocity-sensitive lowpass warmth, pitch-scaled damper release, a subtle procedural stereo room tail, and a lightweight synthesized fallback while loading or if offline without cache. Stops when another hymn is
  opened. iPhone: `navigator.audioSession.type = 'playback'` so the silent switch does not mute it.
  The `AudioContext` uses `latencyHint: 'playback'` and notes are made 2.5 s ahead by a 400 ms timer (not the whole
  tune at once), so tablets do not crackle (2026-10-31). 3 of the app's
  tune files are empty or not MIDI (m51113211615, m51355654355, m612343275); they do not play in the app either.
- **Same tune** (`DB.sameTune`, 2026-10-20; the Android app's "similar tune" button): a section "Also sung to this tune" at the
  end of the lyrics, always there when another hymn has the tune (no setting). One entry per hymn family (a hymn and its
  translations), shown in the hymnal being read when the family has a version there, else in its own hymnal; switched-off
  hymnals are skipped. The tune code must match exactly (the app took any tune starting with it, so a longer tune counted)
  and no key is needed (the app skipped hymns without a key, which hid most translations). 480 tunes are shared, up to 13 hymns.
- **Chord edits into the sheets** (2026-10-20): `tools/svg-to-lilypond/tools/chord_edits.py` (see
  `tools/svg-to-lilypond/DESIGN.md` §20). The app drops a device's edits once the sheet itself has those chords
  (`prepare()` in `sheet.js`; dim/°, aug/+ count as the same).

## 10. The app's language (2026-11-08, with the Android localization)

The web app's own texts speak English, Traditional Chinese, Simplified Chinese and Spanish, as the Android app
does (`docs/HYMNAL_SPEC.md` §10.1). Decisions: the translations are keyed by the English text in `src/strings.js`
(no build step, English is the fallback), the setting is kept on the device (`hfw.lang`; empty = follow the browser),
changing it redraws the open screen without a reload, and the book names, the hymn counts' wording and the first book of a
new person come from the Android string files so the two apps cannot disagree. Left English on purpose, as in the
Android app: " (New Tune)", the YouTube search words, Be Filled and New Songs; also the manifest name. The translations
are drafts for a reader of each language to check; those shared with the Android app are the same words.
