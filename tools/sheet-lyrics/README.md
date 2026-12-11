# French lyrics under the sheet music

A French hymn (FR<n>) borrows the sheet of its English hymn, so its sheet used to show English words.
This folder puts the French words under the notes, without making a second copy of every sheet.

```
python3 tools/sheet-lyrics/align.py            # all French hymns: writes app/src/main/assets/sheetLyrics/FR<n>.json and FRY<n>.json (French Youth) + review/
python3 tools/sheet-lyrics/align.py FR10 FR16  # just these
python3 tools/sheet-lyrics/align.py --lang en --own E1403 E1404  # English hymns whose own sheet carries Chinese words (translations of Chinese hymns, not in the printed hymnal): their English words under it
python3 tools/sheet-lyrics/check_fry_chords.py # rough score per FRY hymn: is the chord over the same word as in the PDF? flags hymns worse than master
python3 tools/sheet-lyrics/fit_fry_chords.py   # align FRY<n> lyrics to chord placements from the French youth chord hymnal PDF in originals/
python3 tools/sheet-lyrics/test_french.py      # checks of the syllable splitter
```

## How it works

1. `french.py` gives every French word a few *readings*: its syllables as sung. A final silent -e may be sung or not
   (*no-tre* / *notre*), *ion* may be one or two syllables, and so on. Each reading has a cost.
2. `align.py` reads the notes of the English sheet (`sheetMei/<parent>.mei`; only notes that carry a syllable count),
   finds how many notes each English phrase has (from the English stanza in the database), and picks one reading per
   French word so that the French fills exactly those notes. Cheapest combination wins.
3. The result is `sheetLyrics/FR<n>.json` (named with the hymn's current book code: when a code is renamed, rename these files too; `SheetLyricsFilesTest` checks it): the syllable for each note id, the title, and verses 2, 3... (plain text below
   the staff, taken from the database as they are). The viewer (`tools/web/src/sheet.js`, `applyLyrics`, in both apps) swaps them into
   the English MEI before drawing, when the app opens the sheet from a French hymn (`?lyrics=FR<n>`).
   Hymns with no overlay file just show the English sheet.

Only verse 1 and the chorus sit under the notes. The subtitle (the category) is left out of French sheets because the
database has it in capitals without accents.

## What a choir would do (adapted hymns)

A translation often has a syllable more or less than the music. When a phrase is off by a few syllables the tool does what a
choir does: **a syllable is held over two notes** (it picks the end of a word on a long note; the viewer draws an extender line),
or **two weak syllables share one note** (a silent -e before another word: `la‿chair`). It never changes any French word.
Those hymns are `adapted` in the report, and `review/FR<n>.txt` shows the result with `_` for a held syllable and `‿` for a
shared note, for a French speaker to check. If more than 15% of a hymn's notes would have to change, the hymn is left in English.

## What the tool cannot decide

Some translations differ too much from the music: the French text is much shorter or longer than the notes, or the music
repeats words the stanza text does not spell out. Those hymns get **no overlay** (they keep the English sheet) and a file
`review/FR<n>.txt` with each English phrase, its number of notes, and a French suggestion. See `review/INDEX.md` for the list.

To fix one: open the file, edit the French under each phrase so that it has exactly as many syllables as there are notes,
and run `python3 tools/sheet-lyrics/align.py FR<n>`. Edit **a copy in `overrides/`** (same name): `overrides/FR<n>.txt` wins over the
database. Syllables are joined by `-`, a hyphen that really belongs to the word is written `|`, a syllable held over two notes
ends with `_`, two syllables sung on one note are joined with `‿`, and a word that goes on in the next line ends with `-`.
`@split all` (or `@split n6 n12`, note ids) on a line of its own lets the second note of a slur, which the sheet gives no syllable, take one: the Chinese sheets slur a syllable over two notes where the English translation sings a syllable on each (the viewer then drops that slur). `@join` (or `@join 1 chorus 2`, or `@join 1 1:5-7 chorus` for lines 5-7 of stanza 1 sung again) says the sheet's one block holds these stanzas written out one after the other, while the database keeps them apart. `@key 4 bridge` gives the sheet's block `4.` the words of the database stanza `bridge`. A block (`== 1.`) may have any lines as long as they use all the notes; the rest of a stanza that is sung again on the same tune goes in a block `== +<label>.` (plain text below the staff). An override with only these directives fits the words by the usual rules (`overrides/E8047.txt`).

Every phrase line must use exactly as many notes as the English phrase above it has. When the override puts lines of other French stanzas under the notes (the French book splits the song differently), a line `@sung 2 3` names them, so they are not printed again below the staff. When one French stanza holds more verses than the notes take, the rest goes in a block `== +2.` (plain lines), shown below the staff as verse 2. When a sheet has the same label twice with different music (two choruses), `== (C)#2` is the second one.

`check` in the report means the French fits the notes but its lines do not end where the English phrases end. `hand` means the hymn was fitted in `overrides/` (`review/INDEX.md` lists them). For `FRY` (`Cantique des jeunes`), `fit_fry_chords.py` uses the chord placements in the contributor chord PDF (in the git-ignored `originals/` folder) as transposition-invariant anchors against each parent MEI sheet's `<harm>` chords, fits French syllables between chord anchors via `align.py`'s French readings, and writes the resulting `overrides/FRY<n>.txt` files so subsequent `align.py` runs keep the chord alignment without needing the PDF.

## Chinese words on an English four-part sheet (`fit_melody.py`)

A Chinese hymn whose tune is the same as an English hymn's can show its Chinese words under that hymn's four-part sheet
instead of keeping a one-staff lead sheet of its own. The tune is the same when the melodies agree note for note, even if
the key, the time or the rhythm of the two differ, so `align.py` (which counts syllables) cannot tell: the Chinese may sing
a phrase twice, or put a syllable on the first of two slurred notes where the English puts it on the second.
`fit_melody.py --lead <lead sheet of the Chinese hymn> --hymn C27 --twin Z27 --write` compares the steps from note to note
and puts each Chinese syllable on the English note at the same place (a hold where the English has a syllable and the
Chinese none). It refuses when a syllable cannot be placed (a repeated phrase, other notes): that hymn keeps its lead
sheet (`sheetMei/<id>.mei`, with the simplified twin as its child). Run `python3 tools/tune-sheets/verify.py` afterwards.
The viewer swaps the English sheet's chorus marks (the Chorus box, `(C)`) for 副 under Chinese words.
