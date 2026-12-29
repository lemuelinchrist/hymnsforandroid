# classicHymnsMigration

Replace the English hymns' hymnal.net sheets with our own **classical hymnary** sheets, made from the MIDI files
(which are the standard four-part hymnal setting), a little each day. When a tune's sheets are done and nothing else plays
its MIDI, the MIDI is archived (`archive/midi/`) and the file leaves the app.

- `PLAN.md`: why, what we know, the decisions, the pipeline, the daily routine. **Read this first.**
- `LESSONS.md`: the chord taste we aim for, how the MIDI gets misread, the tool bugs found, what was undone, how to redo a hymn by hand. **Read it before changing a hymn's chords.**
- `midi/`: copies of the 874 English tunes' MIDI files (`m<tune>.mid`, 1.5 MB). The originals stay in
  `app/src/main/res/raw` until their sheets replace them.
- `INDEX.tsv`: one row per tune (the unit of work): its English hymns, key, time, bars, tempo, voices, off-grid notes, tempo dips
  (fermatas), and `needs care`. Made by `tools/make_index.py` (re-run it; it never touches STATUS.tsv).
- `STATUS.tsv`: where each tune is (`todo` is implied; list only tunes that are `in progress`, `drafted`, `imported`).
- `tools/`: scripts: `make_index.py`; `midi_to_sheet.py` (a new sheet from the MIDI: melody and chords, for the hymns whose MIDI lines up with the sheet on
  the sixteenth grid); `midi_align.py` (the old sheet keeps its notes and words, only the chords come from the MIDI, lined up with the melody note for note;
  for the rest); `review_server.py` with `review_page.html` (old and new sheet side by side); `show_hymn.py` (a hymn bar by bar next to what the MIDI plays) and
  `set_chords.py` (write chords by hand into a hymn and its same-melody tune-mates); `add_offbeat.py`, `simplify_dim.py`, `tuplet_chords.py` (one-off fixes, see LESSONS.md).
- `polished.tsv`: the Original chords as polished by hand, one row per hymn (`tools/polish_auto.py`, `tools/apply_polish.py`).
- `SCANS.tsv`: the hymns that want a photo of the printed page (no usable four-part MIDI); `pages/`: the page reader
  (`check_page.py` first, then `read_page.py`, `build_page.py`; `new_sheet.py` when a Chinese hymn needs a sheet of its own first) and `pages/voices/<hymn>.py`, the voices read from each page.
  The photos come from the Hymnal Page Scanner (a phone page; one entry per tune). LESSONS.md sections 28-30.

## State on 2026-12-02 (on master)
- The design changed on 2026-11-28: every English sheet keeps hymnal.net's melody and words, and has three levels
  (LESSONS.md): **Original** = the four voices (alto, tenor, bass under the melody) with chords named
  from them (`<harm>` without a type, polished by hand), **Medium** = hymnal.net's chords (`<harm type="medium">`), **Easy** =
  derived from Medium.
- 1,089 of the 1,362 English sheets have four voices and all three levels: from the four-part MIDI where it is a real four-part
  setting, else from a photo of the printed page (48 sheets so far: E66, E847, E702, E1030, E1278, E1345, E4, E8, E9, E10, E13,
  E20, E25, E31, E33, E50, E65, E1022 and their tune-mates).
- The other 273 show hymnal.net's melody and chords only. 295 hymns (191 tunes) are in `SCANS.tsv` waiting for a photo
  (24 of them have MIDI voices kept for now). E501 and E1403 are set aside for the multiple-tunes feature (LESSONS.md section 30).

Daily: photos from the scanner -> `pages/check_page.py` -> read -> build with the tune-mates -> polish -> checks -> review page
(`tools/review_server.py`) -> merge on the reader's word (LESSONS.md section 30 has the steps). Work is on the branch
`classic/pilot3`, merged into master when the reader accepts a batch.

## Now: the Chinese hymnal (from 2026-12-27)
The C hymns whose sheets have the melody only get their four voices from photos of the printed Chinese hymnal, the same way (LESSONS.md section 43).
Done: C28, C39, C44, C578 (and NS544, the same tune as C578), C47, C67, C68, C78, C89, C90, C107, C111, C114, C128, C136, C183, C189, C191, C195, C206, C239, C243, C244, C253, C255, C273, C283, C293, C313, C319, C323, C326, C329, C330, C333, C347, C353, C357, C360, C383, C385, C409, C417, C430, C439, C450, C465, C467, C468, C474, C482, C485, C488, C512, C518, C519, C526, C548, C549, C570, C616, C617, C619, C620, C649, C651, C652, C678, C689, C702, C710, C736, C752, C753, C757, C770, C1002 (and E1357, E1359, E1356, E501, E1353 and BF69, from pages 242, 339, 377, 382, 476 and 773). Every printed hymn has been photographed.
A tune that a voiced sheet already has needs no photo: `tools/copy_voices.py` (LESSONS.md sections 44 and 50; `--keep-chords` for a sheet whose chords are its own).

## Next
After this project: one sheet per tune (each hymn only its words for it), then hymns with more than one tune.
The design is in `docs/FEATURE_MULTIPLE_TUNES.md`.
