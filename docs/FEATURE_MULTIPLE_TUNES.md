# Design: Hymns with More Than One Tune

Status: **implemented on `multiple-tunes`** (2026-12-06); alternate-tune content population in progress.

## 1. Goals & Core Architecture

A hymn may be sung to several tunes: the main tune already in the app (e.g. `E501`'s tune already in the app, which most churches sing), one or more **Alternate** tunes (e.g. `E501`'s 4-voice tune from the printed hymnal, or the second printed tune of the 66 hymns in `tools/classicHymnsMigration/printed_tunes/README.md`), and one or more **New Tunes** (existing `BF436+` New Tunes and future ones).

**Key architectural decision (2026-12-05): Keep one primary sheet per parent hymn.**
- Earlier drafts proposed deduplicating all shared-tune English `.mei` sheets into a single head `.mei` + JSON lyric overlays ("Step 1"). We decided **against** runtime deduplication of parent sheets because:
  1. **Child hymns in ~20 languages without `sheetLyrics`** (Spanish, German, Portuguese, Korean, Tagalog, Tamil, Russian, etc.) point at their parent hymn's `.mei` so readers see that exact hymn's English words under the notes; removing a parent's `.mei` would require a second layer of `lyricsId` inheritance.
  2. **Lead sheet editor & classic pipeline simplicity:** each `.mei` stays self-contained with stable note IDs, and the 22 English tunes with minor note/rhythm/key/bar differences work naturally without special cases.
  3. **Multiple tunes does not depend on deduplication:** each extra tune is simply its own `.mei` file (or an existing `BF` New Tune `.mei`).
- To keep shared-tune sheets from drifting in tempo/chords when edited later, we can optionally keep a small **dev-time sync/drift-check script** instead of runtime deduplication.
- Note-ID safety for existing translation overlays (`FR`, `FRY`, `C`, `CS`, `Z`, `ZS`, `E5xxx+`) is enforced by `SheetLyricsFilesTest.everyLyricsFileMatchesItsSheetNotes()` and `tools/tune-sheets/verify.py`.

---

## 2. Data Model

### 2.1 Sheet files (`app/src/main/assets/sheetMei/`)
- **Main (default) tune**: unchanged — `sheetMei/<hymnId>.mei` (e.g. `E501.mei`). Nothing changes for hymns with only one tune.
- **Additional tunes for the same hymn**: standalone `.mei` files in `sheetMei/` named after the parent hymn so they sit beside it, pack into the parent's web sheet pack (`E`), and never collide with book codes (note: `T` is Tagalog):
  - Classic alternate tunes: `<hymnId>_a<n>.mei` (e.g. `E501_a1.mei`, `E1403_a1.mei`).
  - Future New Tunes without a `BF` number: `<hymnId>_n<n>.mei` (e.g. `E12_n2.mei`).
  - Existing `BF` New Tunes (`BF436+`): keep their existing `BF<n>.mei` files and hymn numbers so readers who know them can still open them directly.
- Sheet ID validation regexes (`ChordEdits.java`, `edits.js`, `build.py`) are widened from `[A-Z]{1,3}[0-9]+` to `[A-Z]{1,3}[0-9]+(?:_[a-z][0-9]+)?`.

### 2.2 New database table: `hymn_tunes`
A hymn with only one tune needs **no rows** in this table. Only extra tunes are listed; the hymn's primary sheet (`<hymnId>.mei`) always comes first.

| Column | Type | Meaning |
|---|---|---|
| `hymn_id` | TEXT | The parent hymn ID (e.g. `E501`, `E12`). |
| `sheet` | TEXT | The MEI file stem in `sheetMei/` (e.g. `E501_a1`, `BF436`, `E12_n2`). |
| `kind` | TEXT | `'alternate'` (another classic tune) or `'new'` (a New Tune). |
| `ord` | INTEGER | Display order within the hymn (1, 2, ...); numbers `Alternate 1, 2...` and `New Tune 1, 2...` separately per kind. |
| `tune` | TEXT | Scale-degree tune code for this tune (same convention as `hymns.tune`, e.g. `553217655523476765` for `E501_a1`, matching `E554`'s *"O Glorious Christ"*). |
| `name` | TEXT | Optional printed tune name (e.g. `'O Glorious Christ'`), NULL when unnamed. |

Index: `hymn_tunes_hymn (hymn_id, ord)` and `hymn_tunes_tune (tune)`.

### 2.3 Unique / shared scale-degree tune codes (`hymn_tunes.tune`)
- **Same melody = same tune code**: if an alternate tune is a melody already in `hymns.tune` (like `E501_a1` = `E554`'s *"O Glorious Christ"*), reuse that exact tune code (`553217655523476765`).
- **New melody = unique tune code**: if an alternate or new tune has a melody not yet in `hymns.tune` (or collides with another melody's prefix), extend its scale-degree digits until unique.
- **Any new song can adopt an alternate/new tune by tune code**: `findSheetByTune` (in `HymnsDao.java`, `tools/web/src/db.js`, and `tools/web/build.py`) queries **both** `hymns.tune` and `hymn_tunes.tune`. Thus a Spanish, Russian, Kikuyu, or New Songs hymn with no sheet of its own can simply be assigned `E501_a1`'s or `E1170_a1`'s tune code and automatically resolve to its sheet.
- **Instrumental links** (`link` table, `instrumental = 1`, keyed by tune code) and tune-code search naturally connect to alternate/new tunes as well.

### 2.4 Child hymns & translations
- A child hymn (`S501`, `FR501`, `C501`, …) with `ownTune == false` inherits its parent's extra tunes from `hymn_tunes`.
- A child hymn with `ownTune == true` (e.g. a Chinese hymn sung to a different tune from its English parent) does **not** inherit its parent's extra tunes.
- A New Tune with its own sheet (BF484 of E383) shows the family of tunes from its side: `This tune - BF484`, `Original tune - E383 ›`, `New Tune - BF101 ›` (`Hymn.getFamilyTunes`, `familyTunes` in `db.js` and `build.py`; kind `original`, `name` = the parent's id). Kept apart from `extraTunes` so that translations of the New Tune do not inherit it; none is playable when the New Tune's own sheet is chords-only.
- **Lyrics overlay safety**: a translation's `sheetLyrics/<hymnId>.json` specifies `"parent": "<sheetId>"`. When the reader switches to another tune whose sheet ID does not match the overlay's `parent`, the viewer skips that overlay (showing the alternate/new tune's own English words) unless a tune-specific overlay exists.

### 2.5 Existing & future New Tunes
- **Existing `BF` New Tunes (`BF436+`)**: keep their `BF` IDs, numbers, and ` (New Tune)` labels; each one that has a sheet also gets a `'new'` row in `hymn_tunes` under its `parent_hymn` (auto-populated by a script), so the parent hymn can switch to it directly.
- **Future New Tunes**: no new `BF` IDs needed — add `<parent>_n<k>.mei` + a `'new'` row in `hymn_tunes` with its own `tune` code.

---

## 3. UI & Behaviour

### 3.1 Labels
- Label (final format, 2026-12-10; the same in the Jukebox card, the same-tune card, the sheet's tune menu and the dock):
  - First / default tune: **Main tune**
  - Alternates: **Alternate - <name>** (the row's `name`, e.g. `Alternate - Trysting Place`); with no name **Alternate**, numbered when there are several.
  - New Tunes: **New Tune - <sheet>** (e.g. `New Tune - BF530`).

### 3.2 Always start on the main tune (no persistence for now)
- The app does **not** remember the user's chosen tune across hymn loads/restarts.
- Opening a hymn always starts on its primary (first) tune; switching tunes applies for the current viewing/listening session on that hymn.

### 3.3 Unified Jukebox tune picker (both lyrics page & sheet music view)
- All jukeboxes — the lyrics page Jukebox (`JukeboxCard.java` on Android, `jukeboxCard` in `tools/web/src/app.js` on Web) and the sheet music viewer's Unified Bottom Dock (`pianopanel.js`, shared by Web and Android) — work **identically**:
  - Single-tune hymns keep the existing style + BPM summary beside Play (zero visual change).
  - Multi-tune hymns display the **active tune label** (`Main tune ▾` / `Alternate - Printed hymnal ▾` / `New Tune - BF530 ▾`) right beside the Play button; tapping it opens a dropdown menu (`popupMenu` on Web / `PopupMenu` on Android) to switch tunes immediately (rebuilding `Hymn's own` tab availability, updating tempo, and restarting playback if playing).

### 3.4 Sheet music viewer — Upper-left tune dropdown (synced with Bottom Dock)
- The top toolbar (`sheetpanel.js`) stays untouched.
- On multi-tune hymns, a clickable tune dropdown pill (`Main tune ▾` / `Printed hymnal ▾`) sits in the **upper-left** of the sheet header (opposite the right-hand hymn ID, hidden when printing), synced 1:1 with the Bottom Dock's tune dropdown beside Play.
- Switching tunes in the viewer:
  - Loads the selected `.mei` (skipping any `sheetLyrics/<hymnId>.json` overlay whose `parent` does not match the active `sheetId`).
  - Keeps Simplify level (`Original` / `Medium` / `Easy`, enabling `Original` automatically on 4-voice sheets like `E1340_a1`) and Both Hands / playback style.
  - Resets transpose (`shift`) to `0` (since tunes may be in different keys).
  - Loads/saves chord edits under the active sheet's own ID (e.g. `E1340_a1`); Android's `EditsBridge` permits all sheet IDs passed in `tunesJson`.

### 3.5 Overhaul of the "Also sung to this tune" card (`SameTuneSection` / `sameTuneNode`)
- **Single-tune hymns**: behaves as before — lists other hymn families sharing `hymn.tune`, hidden if none.
- **Multi-tune hymns**: displays **"Tunes for this hymn"** with one grouped section per tune:
  - Each group header shows the tune label + inline **Play** (opens/plays that tune in the Jukebox, omitted for chords-only sheets) and **Sheet** (opens the sheet viewer directly on that tune) buttons, followed by any other hymn families sharing that tune's `tune` code.

---

## 4. Progress, Discoveries & Decisions (2026-12-06)

### Completed on `multiple-tunes`
- **Database & verification:** Added `hymn_tunes` table to `sqlite/hymns.sql` and `tools/web/build.py`, populated with **135 rows across 120 parent hymns** (`134` existing `BF` New Tunes with `.mei` sheets + `E1340_a1` labeled `Printed hymnal`) via `tools/tune-sheets/populate_hymn_tunes.py` and `tools/tune-sheets/extra_tunes.tsv`; validated by `tools/tune-sheets/verify.py` and `HymnTunesTest.java` / `ChordEditsTest.java`.
- **Web, shared sheet viewer, & Android UI:** Fully implemented, translated (English + Traditional/Simplified Chinese), documented (`docs/database_spec.md`, `docs/HYMNAL_SPEC.md`, `docs/APP_ARCHITECTURE.md`), and verified.
- **Identical-length tune-code cleanup:** Verified the tune-code disagreements in `printed_tunes/report.txt` bar-by-bar against `sheetMei/*.mei`:
  - **Unified 5 identical-length groups (26 hymn rows):** `Glory Song` (`E966` → `5176543513`), `Missionary Hymn` (`E915`/`E941`/`E1023` → `13556531714332`), `Work` (`E897` → `5345565111123`), `Nain` (`E1026` → `5533125645`), and 24-bar `Foundation (Haydn)` (`E1063` → `E663`'s `33221555662443326`).
  - **Preserved distinct codes for 4 different-length forms:** `All Saints, New` (9-bar `E11` vs 17-bar `E884`), `Foundation (Haydn)` (16-bar `E594` vs 24-bar `E663`/`E1063`), `Hermas` (16-bar `E841` vs 24-bar `E439`/`E644`), and `Abington (Var.)` (20-bar `E546` vs 12-bar `E627`). Keeping separate codes ensures `findSheetByTune` and tune-keyed instrumental links always match the exact length/form (`SimilarTuneButton` already prefix-matches shorter codes to longer ones).

### Decisions & Findings for Next Steps
1. **Printed hymnal single-tune differences (`E1340`, `E501`/`E1403`, `E1170`, `E1197`):**
   - Label all four directly as **`Printed hymnal`** (not `Alternate 1`). `E1340_a1.mei` is already live; `E501`/`E1403` (same tune as `E554`, *O Glorious Christ*), `E1170`, and `E1197` have their page photos saved in the scanner store (`tools/classicHymnsMigration/LESSONS.md` §39) ready to be built into `_a1.mei`.
2. **63 dual-tune printed hymns (`tools/classicHymnsMigration/printed_tunes/`):**
   - **44 of 63** already have a matching `.mei` sheet on another hymn in `sheetMei/`:
     - 37 inside `E1–E1080`
     - 1 reversed (`E888` has its `(2)` tune as the only one listed, so its missing `(1)` tune *Diademata* already exists on `E142`/`E422`/`E893`)
     - 3 found in `E1081+` / `C` / `NS` (`E181` *Ar Hyd y Nos* → `E1096`/`E1277`; `E300` *Lenox* → `E1109`/`E1209`/`E1244`; `E870` *Webb* → `C239`/`NS1079`)
     - 3 found by matching tune codes against `hymns.sqlite` (`E326` *Federal Street* → `C315`; `E339` *Foundation* → `E1129`; `E460` *Jesus, I My Cross* → `C174`/`CS750`)
   - **19 of 63** (**18 unique tunes**, since *Buckland* is shared by `E425` and `E632`) do not yet have a `.mei` sheet in the app. All 22 investigated hymns' exact tune codes, composers, keys, and time signatures are recorded in `tools/classicHymnsMigration/printed_tunes/alt_tunes.tsv` (which also independently confirmed the OCR'd entries in `printed_tunes.tsv`).
   - **Scanning decision:** the 4-part voice sheets of the missing alternate tunes are scanned directly from the printed pages.
3. **Traditional tune names (`printed_tunes.tsv`):**
   - Desirable for display (Details card / tune labels) once OCR'd single-hymn entries are audited, but **keep out of Search** for now.
4. **Additional alternate-tune source in DB:**
   - `link` (`kind = 'piano'`, from the `kind` = `piano` rows of `tools/youtube-monitor/recordings.tsv`) also documents 25 `"Alt tune: <hymnNo>"` pairings (e.g. `E10`→`E295`, `E31`→`E177`, `E45`→`E43`, `E53`/`E54`→`E50`) whose donor sheets all exist in `sheetMei/`.

---

## 5. Open Questions

- **Recordings per tune**: `link` rows (YouTube / SoundCloud) are currently keyed by `hymn_id` (or by `tune` code for instrumentals). Left as-is for now; having `hymn_tunes.tune` gives a clean key if we add per-tune sung recordings later.
- **Reusing existing donor sheets for the 44 dual-tune hymns**: decide whether to generate lyric-aligned `<hymnId>_a1.mei` copies (so each hymn displays its own English lyrics under the alternate tune's 4-part score) or link directly to the donor sheet ID.

## 6. Printed second tunes: hand-built sheets (2026-12-07)

Tools: `tools/tune-sheets/` (`make_sheet.py` builds an `<hymn>_a1.mei` from a spec in `printed/<hymn>_a1.py`; `print_heads.py` lists the note heads of a page photo; `register_printed.py` adds the `extra_tunes.tsv` and `hymn_tunes` rows). Original = the printed notes with chords named from them; Medium = hand-made, slightly fewer chords; Easy is derived (at most a chord a bar in 3/4, two in 4/4, plus the V of a V to I; the guitar sheet's default; `tools/web/README.md`, "Simplify").
Built (22 sheets): E326, E393, E339, E355, E407, E413, E425, E460, E466, E526, E533, E567, E662, E718, E810, E874, E881, E81, E927, E955, E632 (same music as E425).
Built since: E501_a1 and E1403_a1 (same music as E554, made with `tools/tune-sheets/copy_sheet.py`), E1170_a1 (hand-built; `make_sheet.py` now supports ties across bars and chorus labels via `LABELS`).

E634_a1 (printed second tune, 24 bars with chorus) was built from a rescan that came out flat; `tools/tune-sheets/staves.py` and `straighten.py` (straightens one staff and draws a pitch ruler) help with skewed photos.

E1197_a1 (printed 'As Light' tune: verse plus the call-and-response chorus) was built from two straight rescans. All 25 requested sheets (22 second printed tunes, E501+E1403, E1170, E1197) now exist.
Every doubtful spot is listed per sheet in `tools/tune-sheets/printed/DOUBTS.md` (check these by ear). Judgement calls: keys follow the printed page, tempo is my own, only verse 1 words, bass octave pairs use one note, single heads read as unisons.

### 6.1 State at the end of the 2026-12-07 session (where to pick up)

**Review loop.** Lemuel reviews the hand-built sheets one by one in a local reviewer page (`tools/classicHymnsMigration/tools/review_server.py`, one hymn per tune code, `REVIEW_DIR/only.txt` lists the hymns; it needs a web build made from `sqlite/hymns.sql`: `sqlite3 <scratch>/assets/hymns.sqlite < sqlite/hymns.sql`, symlink `sheetMei`, `sheetLyrics`, `fonts`, `viewer` next to it, `python3 tools/web/build.py --assets <that folder>`, serve the dist with `review_server.py --old <dist> --new <dist> --port <free port>`; never read or write `app/src/main/assets/hymns.sqlite`). His fixes so far are in. Tempos he asked for (BPM): E326 100, E339 130, E393 100, E526 120, E634 100, E718 110, E81 140, E881 110, E927 110, E955 100. Notes fixed after his review: E1170 bars 29-31 (and tied inner voices over bar lines), E339 (checked against E1129, same tune code), E466 bar 4, E810 (5 flats, every G is G-flat), E927 bar 9, E1403/E501 fermata (a whole note, `FERM = 8`). Not reviewed yet by him: E1197, E634 (notes), the other sheets he did not mention.

**Sheets that share a tune code** are built from one master so a correction reaches both: E501_a1 (master, copies E554) -> E1403_a1, E425_a1 (master) -> E632_a1. Correct the master's spec, then run `python3 tools/tune-sheets/build_shared.py`. The reviewer lists only one hymn per tune code.

**Ties.** `make_sheet.py` ties an inner voice (alto, tenor, bass) over a bar line where the soprano is tied there and holds the same pitch. A split quarter inside a bar is not a tie.

**Other open points.** The tune-switcher work (section 4-5) and the web/Android build are untouched by this session; `docs` open questions in section 5 still apply. The doubtful spots per sheet are in `tools/tune-sheets/printed/DOUBTS.md`.

### 6.2 Melody check, finished (2026-12-10)

Every second-tune sheet was checked bar by bar. Decided by Lemuel after the check: E874 bar 6 beat 2 is G#4 (fixed, with the E7 chord on beat 2); E881 bar 5 beat 4 is G#4 and the bass of beats 3 and 4 is E#3 (fixed; the chord stays G#°7/E# over both beats) and bar 8: the C4 on beat 3 is the alto's (slurred D4-C4 on 'foe;'), the soprano holds D4 for the whole bar. make_sheet.py got SLURS = [('A', bar, from beat, to beat)] for this. E460: the printed page has a chorus (8 bars, 'I will follow Thee, my Saviour'); the sheet now carries verse + chorus (20 bars, label (C) on bar 11). Chorus line 2 is the music of verse line 2.

### 6.3 The dual-tune hymns that already had a sheet: linked, not copied (2026-12-10)

Decision (Lemuel): no duplicate sheets. 41 more hymns with a printed second tune got an `alternate` row in `hymn_tunes` whose `sheet` is the donor hymn's own sheet (a hymn that has that tune as its main tune; name = the printed tune name; `tune` = the donor's tune code). The switcher shows it as "Alternate - <tune name>" with the donor's words under the notes, like the New Tunes. Method: for each hymn with a (2) in `printed_tunes.tsv`, the printed tune that no tune-mate of our main sheet matches is the missing one; the donor is the lowest-numbered tune-mate that lists the tune as its (1) or unbracketed tune and has a sheet (a mate that has it as its (2) is never a donor, its tune code is another tune). Rows are in `tools/tune-sheets/extra_tunes.tsv` and `sqlite/hymns.sql`. Donors chosen by hand because the index has no mate: E181 (Ar Hyd y Nos) E1096, E300 (Lenox) E1109, E870 (Webb) NS1079 (an English book; C239 has the same tune). Total: 68 alternate rows (27 hand-built sheets + 41 links), 134 New Tunes.

**The hymn's own words under the donor sheet (2026-12-10).** Linking alone showed the donor's words, so the words are fitted: `HYMNS_DB=<db from sqlite/hymns.sql> python3 tools/sheet-lyrics/align.py --lang en --alt` (the English fitter of tools/sheet-lyrics, now also for a hymn's alternate tune that is another hymn's sheet) writes `sheetLyrics/<hymn>.json` with `parent` = the donor sheet: verse 1 / chorus under the notes, the other verses below, the hymn's title. The viewer uses such a file only under the sheet it names as parent (the main tune keeps its own sheet); `db.js` and `build.py` now give a hymn with a sheet of its own its `lyricsId` too, the Android viewer always passes it. 36 of 41 are fitted; 5 are not (E10: a syllable "th'", E300, E536, E621, E785: the text and the notes differ too much or the chorus is missing); they still show the donor's words under the notes until fitted by hand in `tools/sheet-lyrics/overrides/`.

**The last three, from the scans (2026-12-10).** E10 ("th'" is no syllable: th'e-ter-nal) and E785 (donor E1062; no words under the donor's chorus) are fitted. E300: the printed second tune is the melody of E1109 and has 48 syllables for its 48 notes (phrases 6,6,6,6,8,8,8; the last line is sung twice), so it is fitted by hand in `overrides/E300.txt`. E536 (Afton) does not fit its donor E389 (44 notes against 88): hand-built sheet `E536_a1` (A major 3/4, 16 bars + pickup, fermata on 'them'), made from the scan. E621 (Trysting Place) first got its own sheet `E621_a1`, then Lemuel saw it is E58's melody and had it borrow E58 (a key lower on the page, E-flat; the sheet shows D, transposable): compared pitch by pitch the two differ only in bar 3, where E58 splits the half note into a dotted quarter and an eighth, so 'Je-sus' is fitted `Je_-sus` in `overrides/E621.txt` (the verse part '1.' and the chorus part '(C)' of E58's sheet carry lines 1-2 and 3-4); two-eighth pickups are one slot, hence `From‿the`, `And‿the`. E58's tempo was lowered from 160 to 110 bpm. That makes 28 hand-built sheets and 40 donor links (68 alternate rows). E300's New Tune BF439 turned out to be the same melody as the alternate (Lenox = E1109), so BF439's own sheet was dropped (Lemuel, 2026-12-11): BF439 keeps its entry (links, related) and borrows E1109 by its tune code, its words fitted in `overrides/BF439.txt`; its `hymn_tunes` row under E300 is gone, so E300 lists Main tune and Alternate - Lenox. Not yet checked by Lemuel; the database lists E621 in D-flat while the page prints E-flat.

## 7. An alternate tune transcribed from a recording: NS118_a1 (2026-12-17)

The first alternate outside the E book, and the first made from a recording instead of a printed page. A recording sings
NS118 ("Jesus Lord, You're our first love") to another tune than its main sheet; the lead sheet came from the
`tools/audio-transcribe` pipeline and is corrected in the lead sheet editor like a New Tune, then made into
`sheetMei/NS118_a1.mei` with `finish_mei.py` (parent NS118: header and `<back>` stanzas from the main sheet). Row in
`extra_tunes.tsv` and `hymn_tunes`: `alternate`, ord 1, no name (shown as "Alternate"), its own tune code.

- **Two stanzas to one pass of the tune.** Like the main sheet, the tune's verse is 16 bars that carry stanzas 1 and 2
  (the labels `1.` and `2.` under the notes), then the chorus `(C)`; the `<back>` lists stanzas 3 and 4. The recording
  sings it that way (1+2, chorus, 3+4, chorus).
- **Nothing in the app or the web app assumes an E hymn.** Sheet ids are checked with `[A-Z]{1,3}[0-9]+(?:_[a-z][0-9]+)?`,
  web sheet packs are grouped by the letters before the number (`NS118_a1` goes into the `NS` pack), and the children
  of NS118 that share its tune (FRY, GY, SY, UR, T, BF translations) inherit the alternate. A translation's
  `sheetLyrics` file (FRY26) names NS118 as its parent, so under the alternate the viewer shows the English words.
- **Tools.** `tools/lead-sheet-editor/mark_chorus.py` looked up the chorus by the file name, so it skipped every
  `<hymn>_a<n>` / `_n<n>` sheet; it now strips the suffix like `tools/sheet-lines/mark_lines.py` does.
  `mark_lines.py` reports sheets that carry two stanzas under the notes (NS118 and NS118_a1) as "poor" and marks no
  line ends there (it aligns stanza 1 and the chorus only), so their "Chords only" view breaks lines by sentence ends.

## 8. An alternate borrowed from a New Song: E673 (2026-12-24)

A recording sings E673 to *Sweet Hour* (Bradbury), the tune of NS544 and C578. No new hymn number: `extra_tunes.tsv` has the row
E673 → NS544 ("Alternate - Sweet Hour"), E673's words are fitted in `tools/sheet-lyrics/overrides/E673.txt`, and the recording is
linked on E673 with the tune's name in its label.

NS544's sheet has four voices (the hymnal setting of the tune), so both hymns offer Original, Medium and Easy; Medium keeps the chords
of the lead sheet. A voiced sheet has no Hard level: `tools/ns-polish/hard/NS544.txt` stays as a record only.
C578 sings the same 67 notes. Since 2026-12-27 it has a sheet of its own again, made from the printed Chinese hymnal (3/8, with its
fermatas and four voices: `tools/classicHymnsMigration/pages/voices/C578.py`), and Z578 puts its words on that sheet
(`sheetLyrics/Z578.json`). NS544 stays in 6/8 and has the same printed voices (`pages/voices/NS544.py` pairs C578's bars), in place
of the ones from a MIDI; E673 shows them too.

**Changing a sheet that others borrow.** `sheetLyrics/<hymn>.json` puts its words on the sheet's notes by their `xml:id`. Chords, tempo and
layout can change freely. When notes are added, removed, split or renumbered, or a syllable moves to another note, fit the borrowers again
(`tools/sheet-lyrics/align.py`; `grep -l '"parent":"NS544"' app/src/main/assets/sheetLyrics/*.json` lists them) and run
`python3 tools/tune-sheets/verify.py`. That check finds missing notes and uncovered syllables, not an id that now names another note.

**E1018 has a sheet of its own for *Loch Lomond* (2026-12-24).** The tune is also NS867's, but E1018 sings the melody twice (stanza, then
chorus) in 2/4 with other note lengths, so the words do not fit NS867's notes. `sheetMei/E1018_a1.mei` was made from the recording and is in
F major like E1018's main sheet. Its row has NS867's tune code, so the two hymns are listed under each other's tune.
Its alto, tenor and bass were written for this app from the sheet's chords; it plays as Chorale, like the other classic hymns.

**E152 borrows E114's sheet for *Hyfrydol* (2026-12-24).** It was the New Tune BF631 with a sheet of its own; the melody is E114's and E1258's
note for note, so BF631 was removed (the number has another song since 2026-12-30). E114's first line has one syllable less, so `overrides/E152.txt` has `@split n7`: "far" takes the second
note of that slur.

**BF661 has an alternate tune from a second recording (2027-01-02).** `sheetMei/BF661_a1.mei` is in G and 4/4, the main sheet in A and 3/4. Its
singers repeat "as the King", so the words under its notes differ there from the lyrics page. BF679 is the other case: it sings NS799's tune, but
with other syllables in each stanza, so it has its own sheet and only shares NS799's tune code; each hymn is listed under "Also sung to this tune" of the other.
