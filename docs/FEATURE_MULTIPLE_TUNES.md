# Design: one sheet per tune, and hymns with more than one tune

Status: **draft** (2026-12-02), for review. Work starts after the classic hymns project (tools/classicHymnsMigration).

## 1. Goals

1. **One sheet per tune.** A tune's music (melody, four voices, chords at every level, tempo, fermatas) is kept once.
   Every hymn sung to that tune shows that sheet with its own words. A fix to the music (a voice, a chord, the tempo)
   reaches every hymn of the tune at once.
2. **More than one tune per hymn.** A hymn may be sung to several tunes: the tune printed in the hymnal, the one most
   churches sing (E501: hymnal.net's, not the printed one), a New Tune, an alternate tune. The reader can switch between
   them in the sheet viewer, and playback follows the tune chosen.

Step 1 comes first; step 2 builds on it.

## 2. What exists today

- **Sheets**: one MEI file per hymn, `app/src/main/assets/sheetMei/<hymnId>.mei` (3,523 files). An English sheet holds
  the notes, the voices, the chords (`<harm>` = Original, `<harm type="medium">` = Medium; Easy is derived), the tempo
  (`midi.bpm`), the playback style and the words: verse 1 under the notes (`<verse n="1"><syl>`) and the other stanzas
  below the staff (`<lg>`).
- **Words over a borrowed sheet**: a translation without a sheet of its own borrows its parent's (or, failing that, a
  sheet with the same tune code) and can lay its own words over it: `app/src/main/assets/sheetLyrics/<hymnId>.json`
  (2,447 files: C, CS, Z, ZS, FR, FRY). The file maps each note's `xml:id` to a syllable (`syl`), and gives the title,
  subtitle and stanzas (`verses`). Made by `tools/sheet-lyrics/align.py`. The web viewer applies it (`applyLyrics` in
  tools/web/src/sheet.js); the Android viewer runs the same code (`lyrics=` parameter in tools/web/android/android.js).
- **Which sheet a hymn shows**: its own, else its parent's or an ancestor's (unless it has its own tune), else a sheet
  with the same tune code (`loadHymn`/`findSheetByTune` in tools/web/src/db.js; `Hymn.getRootSheetId()` on Android).
- **Tune codes**: `hymns.tune` holds scale-degree digits of the tune's opening. New Tunes are separate hymns
  (`new_tune` = 1, mostly BF436+) linked to the hymn by `parent_hymn`; the apps add " (New Tune)" to their first line.
- **Chord edits** are kept on the device per sheet id (tools/web/src/edits.js) and can be exported and baked into the
  sheets.

So for translations the inheritance already works. What's missing is that English hymns sharing a tune each carry a
full copy of the music. On 2026-12-02, 271 English tune codes have more than one English sheet (759 sheets). In 248 of
them (697 sheets) every copy has the same melody notes. In the other 23 the copies differ (another key, a held note
where another hymn has two, a written-out repeat). Every hymn on such a tune had to be rebuilt separately in the
classic project, and their tempos have drifted apart (E50 at 120 bpm, the other three hymns of its tune at 70).

## 3. Step 1: one sheet per tune

### 3.1 Data
- **Tune sheet**: kept as `sheetMei/<hymnId>.mei` under the id of the tune's **head hymn**, the English hymn of the tune
  with the lowest number (decided 2026-12-02). Keeping hymn ids as file names means the existing loading code, the review tools and the bar-numbered
  chord edits all keep working. The head hymn's words stay in its sheet.
- **Every other hymn of the tune**: no `.mei` of its own; a `sheetLyrics/<hymnId>.json` with its words for the head
  hymn's sheet, in the format translations already use.
- **The link**: the hymn's sheet comes from the same lookup as today, but made exact. Add a column `hymns.sheet`
  (the id of the tune sheet the hymn shows), filled by a script and checked by a test, instead of guessing from the
  tune code at run time. An empty `sheet` means the current lookup (no change for books that are not converted).

### 3.2 Conversion (a script, per tune)
1. Group the English sheets by tune code and compare their notes (pitches, lengths, bars; the words aside).
2. **Same notes**: keep the head hymn's sheet. For each other hymn, write its words file from its own sheet (its `<syl>`
   per note mapped to the head sheet's note ids, which is a one-to-one match because the notes are the same), and
   delete its `.mei`.
3. **Different notes**: list them for review (the 23 tunes today), and decide per tune:
   - **Words can carry the difference**: a held note where another hymn has two notes is a syllable held over two
     notes (`syl` 0 in the words file).
   - **Truly different music**: it stays a sheet of its own.
4. Translations that point at a converted hymn's sheet move to the head sheet. Their words files are realigned with
   align.py and checked by the existing test (SheetLyricsFilesTest).
5. Tempo, playback style and fermatas come from the head sheet: **one tempo per tune** (decided 2026-12-02). Until the
   conversion, a tempo change on one hymn is made on all its tune-mates too (done on 2026-12-02 for the tunes of E50,
   E55, E384, E886 and E953, and for E142 (110), E334 (75), E472 (75) and E149 (170); E886's mates also got its fermata
   playback). The bpm counts quarter notes: E149 is written in 3/2 with quarters where its tune-mates (3/4) have eighths, so
   they play at 85 to sound at E149's speed. The conversion must compare the notes' lengths too, not only the pitches.

### 3.3 Note ids must stay put
Words files point at note `xml:id`s. Any tool that rewrites a tune sheet (build_page.py, the polish tools, the
lead-sheet editor) must keep the ids of the notes it does not remove. A test checks that every id in every words file
exists in its sheet and that every syllabled note of the sheet has a syllable in each words file.

### 3.4 Chord edits
Edits are kept per sheet, so after the conversion an edit on a tune's sheet applies to every hymn of that tune: this is
intended (decided 2026-12-02: keep it simple). Edits already saved under a hymn id that is no longer a sheet move to
its tune sheet on first load (edits.js reads the old key once, writes the new one).

### 3.5 Apps
- **Web**: load the sheet named by `sheet`, apply the hymn's words file; the jukebox, the sheet player and search work
  as now.
- **Android**: the viewer already applies words files. `Hymn.getRootSheetId()` reads the new column, and the
  database ships with the release.
- Sharing, printing and the guitar view show the hymn's own title and words (they read the sheet after `applyLyrics`;
  check each).

### 3.6 Checks before switching
For every converted hymn: render it from the tune sheet plus its words file and compare with its old sheet (same
syllables on the same notes, same title, same stanzas). Any difference is a bug in the conversion.

## 4. Step 2: more than one tune

### 4.1 Data
A new table:

| column | meaning |
|---|---|
| `hymn_id` | the hymn |
| `sheet` | the tune sheet (a head hymn's id, as in step 1) |
| `kind` | `alternate` (another classic tune) or `new` (a New Tune) |
| `ord` | order in the switcher and in the numbering below; the hymn's own tune comes first |

**Names in the switcher** (decided 2026-12-02): the hymn's own tune first, then the classic tunes as **Alternate 1,
Alternate 2** ... and the New Tunes as **New Tune 1, New Tune 2** ..., each numbered in its own kind by `ord`.

A hymn with one tune needs no rows (its `sheet` column is enough). For each extra tune the hymn has a words file
fitted to that tune's sheet. The tune's sheet may belong to another hymn (a shared tune) or be a sheet of its own made
only as a tune (an id such as `T501b`, for E501's printed tune, which no other hymn uses).

### 4.2 Viewer
- A tune switcher in the sheet toolbar, shown only when the hymn has more than one tune.
- Switching loads the other sheet with the hymn's words for it; the level (Original / Medium / Easy) and the playback
  style carry over; transpose resets, because the tunes may be in different keys.
- The choice is remembered per hymn on the device.
- Playback, the sheet player, the jukebox and the Play button use the chosen tune.

### 4.3 New Tunes
New Tunes are hymns of their own today (BF436+, with their own numbers and the " (New Tune)" label).

Decided 2026-12-02:
- **Every existing BF New Tune keeps its id and number** (readers know them). Each also becomes a `new` row of its
  parent, pointing at its sheet, so the parent's viewer can switch to it; the BF hymn still opens on its own.
- **No new BF ids for New Tunes from now on.** A New Tune found later is only a tune of its parent: a tune sheet of its
  own (an id such as `T<parent>n1`) and a `new` row.

**Not solved yet: recordings per tune.** YouTube and SoundCloud links belong to a hymn today. A recording is sung to
one tune, so with several tunes on one hymn each link would also need the tune it is sung to (and the BF New Tunes'
links would have to show under the parent's New Tune). Left open on purpose; until then, links stay per hymn as now.

### 4.4 E501 as the first case
E501 and E1403: two classic tunes, hymnal.net's (the one commonly sung) and the hymnal's printed tune (from the
photo already taken), the second shown as Alternate 1. Which of the two comes first is the reader's choice. The printed tune gets its own sheet (melody, the hymn's words fitted to it, the page's four voices, chords
polished as in the classic project).

## 5. Order of work
1. Step 1 tools: the conversion script with its report (same / different per tune), the id-stability and words tests.
2. Convert the English tunes with the same notes (248 tunes); review the 23 others.
3. Move the translations' words files to the head sheets.
3b. Then the Chinese books (decided 2026-12-02): the C and CS sheets that are full copies of an English tune (57 and 62
    on 2026-12-02) become words files on the English tune sheet where the notes are the same. NS and CH copies after.
4. Web app, then an Android release with the new column.
5. Step 2: the table, the switcher, E501 as the first hymn, then the New Tunes (4.3).

## 6. Open questions
- Recordings (YouTube, SoundCloud) per tune: see 4.3.

> Set-aside printed tunes (E501/E1403, E1170, E1197) and how the scanning project ended: tools/classicHymnsMigration/LESSONS.md section 39.

> The printed hymnal's index of tunes (which hymns have two printed tunes, tune names): tools/classicHymnsMigration/printed_tunes/README.md.
