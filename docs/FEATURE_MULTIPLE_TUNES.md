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
- **Tune sheet**: kept as `sheetMei/<hymnId>.mei` under the id of the tune's **head hymn** (the first English hymn of the
  tune, by number). Keeping hymn ids as file names means the existing loading code, the review tools and the bar-numbered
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
5. Tempo, playback style and fermatas come from the head sheet. Where the hymns of a tune had different tempos, the
   list asks for one.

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
| `label` | what the reader sees: "Hymnal", "Commonly sung", "New Tune", "Alternate tune" ... |
| `ord` | order in the switcher; the first is the default |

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
New Tunes are hymns of their own today (BF436+, with their own numbers and the " (New Tune)" label). Two ways to
show them as tunes of their parent:
- **(a) Links only**: the New Tune hymn stays as it is, and the parent gets a row pointing at its sheet. The reader can
  switch from E501 to its New Tune inside the viewer, and the BF hymn still opens on its own.
- **(b) Merge**: the New Tune hymns become tune rows of their parent and their numbers are dropped.

(a) keeps every number and link that exists (search, recordings, YouTube links, other books' parents); I recommend it.

### 4.4 E501 as the first case
E501 and E1403: tune 1 = hymnal.net's (commonly sung), tune 2 = the hymnal's printed tune (from the photo already
taken). The printed tune gets its own sheet (melody, the hymn's words fitted to it, the page's four voices, chords
polished as in the classic project).

## 5. Order of work
1. Step 1 tools: the conversion script with its report (same / different per tune), the id-stability and words tests.
2. Convert the English tunes with the same notes (248 tunes); review the 23 others.
3. Move the translations' words files to the head sheets.
4. Web app, then an Android release with the new column.
5. Step 2: the table, the switcher, E501 as the first hymn, then the New Tunes (4.3).

## 6. Open questions
- Head hymn: the lowest English number of the tune, or the hymn the tune is best known by?
- One tempo per tune: when the hymns of a tune had different tempos, which one wins (or should the words file be
  allowed to set a tempo)?
- New Tunes: links (a) or merge (b)?
- Labels for the tunes ("Hymnal" / "Commonly sung" / "New Tune" / "Alternate tune"): the wording.
- Other books' own sheets (C, S, ...) that copy an English tune: convert them too, or later?
