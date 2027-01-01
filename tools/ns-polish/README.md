# Lead Sheet Polish (Hard / Medium / Easy Chords & Notation Cleanup)

Tools for cleaning tied subdivisions in `NS*`, `CH*`, and `BF*` lead sheets and maintaining three chord levels
in `app/src/main/assets/sheetMei/{NS,CH,BF}*.mei`:

- **Hard**: computed live by `tools/web/src/enrich.js` on every 1-staff melody lead sheet (bass walks,
  secondary dominants, color extensions like `m9`/`9`/`13`/`maj7`/`add9`/`7sus4`, plagal tags).
  Static `<harm type="hard">` overrides in `hard/<id>.txt` are kept for `NS`/`CH`.
- **Medium** (default `<harm>`): clean harmony preserving the song's original chord skeleton with
  Pachelbel descending bass lines and smooth 1st/2nd triad inversions and bass walks (no invented chord
  roots, no added `maj7`, `9`/`13`, `sus4`, or secondary dominants; `NS`/`CH` allow warm diatonic `m7`s
  and store Medium in `medium/<id>.txt`).
- **Easy**: computed live in the viewer by `tools/web/src/simplify.js` (no bass walks, simple
  dominant sevenths only, 1–2 strum slots per bar, or one per beat where the beat is long).

## Files

- `ns_music.py`: MEI parser, key-aware chord speller, and melody-clash analyzer.
- `clean_notes.py`: safe, playback-identical tied-subdivision cleanup on `tools/svg-to-lilypond/ly/piano/{NS,CH,BF}*.ly`
  (skips sheets referenced by `app/src/main/assets/sheetLyrics/*.json` so translation overlays stay aligned).
- `adopt_classic_satb.py`: copies Classic English (`E1`–`E1360`) four-part SATB sheets into `{NS,CH,BF}*.mei` for hymns
  that share an exact classic tune, fitting syllables onto the soprano voice (every word must stay on its beat), remapping any `sheetLyrics` overlays,
  and setting Chorale as default accompaniment on skipped classic-tune lead sheets.
- `arrange_ns.py`: Hard arranger, Medium deriver, MEI injector, and validator (skips 4-part voiced sheets and `kind="chords"`
  lyrics-only chord sheets). The original chords are read from `orig/<id>.txt` first, then `v5.16` (`NS`/`CH`) or `v5.17` (`BF`):
  later versions of the sheets have Medium in their place. For a brand-new sheet, `draft` saves its chords to `orig/<id>.txt`
  automatically; when re-importing an existing sheet with new chords (e.g. from the lead-sheet editor), pass `--from-sheet`
  (plus `--force` if overwriting hand-made files) to update `orig/<id>.txt` from the newly written `.mei`.
- `check_sound.py`: compares the sheets with an earlier version (tempo, key, melody with ties, words, slurs, major/minor changes).
- `hard/<id>.txt`, `medium/<id>.txt`: one line per bar (`bar: beat chord, beat chord`). Any file
  whose header does not start with `# <id>: draft` is treated as hand-crafted and never overwritten.

## Commands (run from `hymnsforandroid/`)

Pass `--group NS` (default), `--group CH`, or `--group BF` to operate on New Songs, Children's, or Be Filled sheets:

```bash
python3 tools/ns-polish/clean_notes.py [--group CH|BF] [--write] [NS19 NS858 ...]
python3 tools/ns-polish/adopt_classic_satb.py [--group CH|BF] [--write]
python3 tools/ns-polish/arrange_ns.py medium [--dry-run] BF680 ...    # clean Medium polish for new/live-Hard lead sheets (+ syncs .ly)
python3 tools/ns-polish/arrange_ns.py draft [--group CH] --all
python3 tools/ns-polish/arrange_ns.py derive [--group CH] --all
python3 tools/ns-polish/arrange_ns.py apply [--group CH] --all
python3 tools/ns-polish/arrange_ns.py check [--group CH] --all
python3 tools/ns-polish/arrange_ns.py view NS11 NS19
```

A hymn that takes a classic sheet in another key or time needs its `key` and `time` in `sqlite/hymns.sql` changed with it
(`adopt_classic_satb.py` lists the key changes).

After running any of these with `--write`, or `apply --all`, verify with:

```bash
python3 tools/ns-polish/check_sound.py                 # against HEAD: must say the sound is the same (--base <tag> for another)
python3 tools/tune-sheets/verify.py
node tools/lead-sheet-editor/test_music.js
node tools/web/tests/simplify.mjs
```
