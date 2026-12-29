# Lessons and findings (2026-11-24 to 2026-11-28)

What we learned while making the English sheets from the MIDIs: the taste we aim for, how the MIDI gets misread, the tool bugs
found (all fixed), what was tried and undone, and how to redo a hymn. Read this before touching a hymn's chords again.
The commits named here hold the details (`git show <hash>`).

## 1. The taste: what a good chord sheet is here
- **Clean classic four-part hymnal harmony.** "Complex doesn't always mean good." The aim is the hymnal's own setting, with
  enough movement to sound good and still be easy to play on the piano. Not the lead-sheet style (sus2, add9, maj7 and 7ths
  everywhere, ii-V on every bar).
- **Keep the real moves**: walking basses (E245 bars 23-24, E1130 E♭-G♭-F), secondary dominants (E884's C → C/E, B♭7 → E♭m),
  4-3 suspensions at cadences, V-I and ii-V-I at the ends of lines.
- **Remove the noise**: a sus or add chord flickering on a half beat, a chord for every passing note, a chord that changes and
  comes back within a beat.
- **When two readings differ, take the cleaner one.** Reference pairs from the listening review (2026-11-27): E594 is better
  than E663 (same melody: E663 has some nice chords but also noise), and E340 (plain, classic) is better than E580 (complex in
  the wrong way). E663 and E1063 now take E594's chords.
- **Endings close V (or ii-V) → I on the home chord.** A vi → I, a iii → I or a final IV/I "Amen" chord sounds wrong. An
  ending over a held tonic bass (a pedal) is fine when the MIDI plays it.
- **Diminished chords** are written as the plain chord they stand for (G♯dim → E/G♯, Edim/B♭ → C7/B♭): pianists read those
  more easily (`tools/simplify_dim.py`, 55774dcda, kept after a side-by-side review).
- **A rule that fits one bar is not a general rule.** C♯m7/E → E was right in E541/E751 bar 15 (an E over a walking bass), but
  "a minor seventh over its own third is the relative major" for all sheets was wrong and was reverted (107754758, af748dc0c).
  Look at the context before turning a fix into a rule.

## 2. How the MIDI gets misread (and how to spot it)
The MIDIs are four-part settings played as one track. A chord named from "the notes sounding at the beat" is wrong in these
cases, all found by ear and fixed in bulk:

| Misreading | What the MIDI really does | Found in | Fix |
|---|---|---|---|
| iii or vi just before the last chord | the V with its 6th in the melody (named iii/5), or the tonic arriving half a beat early (named vi) | E1349, E245, 38 hymns (51cf4c03f) | V (V7 where the 7th sounds) carries to the end |
| a minor chord on the 3rd, or a 7th on the 6th, over the dominant bass before V or I | the V with its 6th in the melody | E235 (E7/D was D7), 114 hymns (65fd00b1d) | write V / V7, or drop it if the V before goes on |
| a final IV over the tonic ("Amen") | the Amen chord under the closing fermata | 15 hymns (f8cf4606d) | left out: end on I |
| major chord on a bare fifth or octave | no third sounds yet; it comes in a moment later | E715's A on "tears" (Am), E1243 in F minor played as F major, 178 chords (386848626) | the key's own quality: ii, iii, vi minor (i, iv in minor). `midi_align.py BARE=<file>` lists them |
| inversions jumping under one chord | a bass played in broken chords, like a piano part | E245 (5138459a1) | a bass leap under the same chord is not a change |
| chords on passing notes | the melody or an inner voice passing | E715 bars 2 and 6, E720 | keep only real harmonic moves |
| no chord at all in the first bars | the MIDI plays the opening in unison or octaves | E834 bars 1-2 and 106 more (6d41f9df5) | the old sheet's chords kept there |
| an E7/D in a hymn in G | a D7 with its 6th in the melody | E235 | V7 |

When a hymn sounds wrong, suspect first: the chord just before the last one, any chord that is not diatonic, and anything on a half beat.

## 3. Tool bugs found (all fixed; worth knowing if an old sheet looks odd)
- **Triplets** (2026-11-28): `midi_align.py` read a tuplet at its written length (three quarters, not two), so the chords
  after a triplet came half a beat late or past the end of the bar (an F♯m in E337, D♭/F in E303). E152 by hand (1036dbfc0) and 16 more by
  `tools/tuplet_chords.py` (7b0e2095d). `read_old` in `midi_to_sheet.py` now counts tuplets. Check: no E or NS sheet has a chord past
  its bar's end.
- **Chord order**: `add_offbeat.py` put the chords it added at the end of the bar's list; the viewer, Simplify and the player
  expect time order. 786 bars in 245 sheets were sorted (953cb6744); Simplify sorts by itself as well.
- **6/8, 9/8, 12/8**: chord positions are counted in the meter's unit (eighths), not the dotted beat (6a3e72975). `add_offbeat.py`
  samples every eighth there (`SUB=3`).
- **Jittery voices**: a hand-played MIDI starts its voices a few ticks apart; they count as one onset, and only exact pitch matches
  fix the time map (90439b206, E20 "stand").
- **A chord between two beats** goes at the melody note it starts with (d202c6134, E16 bar 8).
- **Low bass notes** taken as melody (E1151, E1024): left out (6f37b3355).
- **Tempo**: `midi.bpm` is always quarter notes a minute, whatever the meter. A MIDI that counts half notes doubles the tempo (E25 and E52
  at 154 → 92). The user sets tempos by ear: E154 120, E152 130, E889 and its tune 110, E25/E52 92.
- **Ties**: a slur over notes of one pitch with no syllable on the later ones is a tie (5e6ceaf37); otherwise the player strikes the note again.

## 4. What was tried and undone
- **One chord per beat, named by the notes that last** (`chords.py`, 92587d667): cleaner, but it lost the colour of the four parts
  and the user disliked it ("the playing feels less colorful"). Reverted in dbed5ccc6. Clean up noise by hand, hymn by hand, instead.
- **Relative-major rule** for minor sevenths over their third: reverted (see 1).
- **Stretching a fermata note by hand** (E384 bar 15): reverted. The sheet keeps its written lengths.

## 5. How to redo a hymn's chords by hand (the E1130 way)
1. `python3 tools/show_hymn.py E152` (add `SUB=2` for every half beat): the bars, the sheet's chords and what the MIDI plays on each beat.
   For a bar with a tuplet, check the times by the notes' real positions. The samples blur where the voices move every half beat
   (they catch the old and the new notes together); for a MIDI on the grid (`off 16th grid` 0% in `INDEX.tsv`) read the voices exactly with
   `python3 tools/midi_voices.py <tune> <pickup quarters> <quarters a bar> [0.5]` (E74, E659, E1313), or better
   `python3 tools/read_hymn.py <hymn>`: the same voices laid bar by bar under the sheet's melody and chords, already in the sheet's key,
   with a check that the top voice is the melody (if most bars differ, the MIDI does not line up by time: E406). The MIDI can be in another key than
   the sheet (E659's in G for a sheet in F): transpose the reading.
2. Read it beat by beat. Name the chord of the four voices, skip passing notes, and keep the moves in section 1.
3. `python3 tools/set_chords.py E152 "1: 1 Fm, 2 Fm/A♭, 3 C, 4 D♭; 2: 1 C, 3 Fm"`. It writes into the hymns of the same tune that have the
   same melody too (it compares pitch, octave and duration, not other attributes).
4. Rebuild (`python3 tools/web/build.py`) and listen on the local server before committing.

Other sources, by how well they worked:
- **A photo of the hymnal page** is the most accurate (E223, E1201, E346, E384, E577): read the four parts bar by bar. Pages are often in
  another key than our sheet: keep our key and transpose the reading.
- **Another hymn with the same melody** whose chords are better (E30, E11 and E865 take E884's; E841 takes E439's; E663 takes E594's).
- A MIDI of another tune with the same melody: `MIDI_TUNE=<hymn>=<tune>` (E1356, E811, E897).

## 6. Player, viewer and Simplify facts the sheets rely on
- **Off-beat chords sound** where they are written (2eb30da7e). Of two chords closer than an eighth, the one on the beat wins.
  A chord that never sounds is hidden in the viewer.
- **Overlapping chord labels**: the viewer hides the less important label (the bar's first beat, then other beats, then off-beats).
- **Transposing**: Verovio's transposition ignores the key signature, so the viewer first writes the implied accidental onto every note
  (`spellOut` in piano.js). Checked across all 1,362 hymns at +1, -1, +2 and +5.
- **Simplify** (tools/web/src/simplify.js, 24c88a601): both levels keep every chord on degrees 1, 2, 4, 5 and 6, and every secondary
  dominant, so the hymn stays recognizable. Medium uses light shapes, keeps the slash bass, and has at most 3 changes a bar. Easy uses
  plain triads, turns colour chords into the nearest main chord, and has at most one change a beat (a V into I may be half a beat). The
  key comes from the key signature, plus the last chord for minor. So a sheet with a wrong key signature or a wrong last chord simplifies badly.

## 6b. Three levels with the four voices (pilot, 2026-11-28)
Decided after batch 3: the cleaned chords lost complexity, so a sheet keeps the MIDI's four voices and three levels share them.
- **Original**: the raw, unedited voices (soprano and alto on the treble staff, tenor and bass on the bass staff) and chords named from
  them exactly as they sound (`<harm>` with no type). Never edited by hand: a wrong Original chord means wrong notes or a naming bug.
- **Medium**: the melody with simplified chords (`<harm type="medium">`): the hand clean-ups of batches 1-3 are this. Sheets without
  hand-made Medium chords get them from simplify.js, which since this day has no limit on chord changes a bar.
- **Easy**: worked out from Medium (simplify.js).
- Medium is the default level; the guitar sheet uses Medium's chords. Chorale plays the four voices at every level (the hymnal's own
  parts); Flowing, the guitar and the rest play the chords of the level shown. Chord editing is off on voiced sheets for now.
- `tools/add_voices.py <hymn>... --write` adds the voices: only on-grid MIDIs that play the sheet once, the melody the top voice in every
  bar; tuplets, repeats and endings are refused. Pilot: E789, E149, E602, E803, E743 and their tune-mates (14 sheets). E889's family
  points at another tune entry and did not line up.

## 7. Open items (2026-11-28)
- Noisiest hymns still to clean by hand: 151 (98 tunes) score above 1.0, 35 above 1.5. Done so far: batch 1 (6dde673ab, E1130 and 11 tunes),
  batch 2 (2026-11-28: E287, E1334, E1311, E952, E74, E659, E1313), batch 3 (2026-11-28: 19 tunes, 40 sheets: E702, E149, E789, E743,
  E844, E803, E335, E418, E190, E1151, E1196, E344, E1243, E1302, E592, E943, E713, E602, E921 and their tune-mates). E702 sounded good
  but was cleaned too, to be easier to play. E406 left alone: its MIDI is played too freely to line up (do it from the hymnal page).
- Common noise in batch 2: a chromatic or neighbour-note melody over a held bass read as a new chord on every half beat (E1334's C-D♭-D-E♭
  over A♭ gave A♭sus4, E/A♭, A♭), sus2/sus4/Maj7 named from passing notes, 16th-note chords at the end of a bar, and the chord with
  its 6th in the melody named as the relative minor (E659's B♭ as Gm/B♭, E1313's D as Bm/D).
- Batch 3 patterns: a waltz or "oom-pah" piano part (E702: bass and chord on beat 1, two voices in thirds after) is one chord a bar; a broken
  bass alternating root and fifth (E844: C-G-C-G) is one chord; a drone of open fifths (E1243) gives Fm or B♭m a bar, the passing notes
  above it are not chords; a piano MIDI with five or six notes puts accompaniment above the melody (E190): read the bass and chord tones.
  Diminished chords follow the rule of section 1 (E°7 → C7/E, A°7 → F7/A, G♯°7 → E7/G♯); the converter often spelled them as nonsense
  (G♭7/E, A/D♭, A♭7/F♯). The last bar follows section 1 too: no IV over the tonic before the final chord (E190).
- Hymnal page photos needed: E1340 (12/8 or 3/4?), E379/E393, E598, E993, E1296.
- Spots for a listen: E577 bars 5-8 and 14; E384 bars 4, 7, 8, 12, 15; E1353 bars 7 and 13; E1226/E1354 bar 1; E715 bar 3 (D/A or D7/A?);
  the dominant endings of E75/E1108.
- Optional: respell 411 slash chords spelled the wrong way; the half-beat pass for the `midi_to_sheet.py` hymns; fermatas in playback.

## 8. Voices for every English hymn (branch voices/original, 2026-11-28)

- `add_voices.py` was run over all English sheets: 1,130 now have their four voices (the pilot 14 included); 197 were refused because
  more than 2 melody notes are not the MIDI's top voice (the MIDI is another arrangement, or in another key/layout), 21 for tuplets,
  repeats or endings. Those keep the melody-only sheet and need a look by hand (or the printed page).
- A melody note an octave off the MIDI's top is accepted (same voice); up to 2 notes with another pitch class are accepted and
  reported ("N melody notes differ from the MIDI top"): look at those bars when listening.
- Medium chords: hymns cleaned by hand (hand_medium.txt, from batches 1-3 and the earlier hand work) are filed as `<harm type="medium">`;
  all the others as `type="medium-auto"`: the converter's chords, from which the player and viewer work Medium out with Simplify, as before.
  A hymn becomes hand-made Medium by editing its `medium-auto` harms and renaming the type to `medium`.
- Sheets grew from 48 to about 63 MB when every voiced sheet is in. 727 high-confidence sheets went to master first; after a listening check of the first few (all fine) 160 more followed (those that only had a melody note or two off the MIDI, or a note count a little off 2). The 87 whose MIDI looks like a piano part (sixteenths in the lower voices, or judged not four-part) stay on branch voices/original for a check by ear.
- **Not every MIDI is a four-part setting** (found on E33, 2026-11-28): some are a piano accompaniment (broken chords, sixteenths in the
  lower voices) or one line only; ranking their simultaneous notes gives nonsense voices. add_voices.py now refuses a MIDI unless the
  tenor and bass have 1.6-2.5 notes per melody note and at most 25% sixteenths (a chorale: about 2.0 and none; E33 had 3.3 and 41%).
  207 sheets that the first roll-out had voiced were put back to their melody-only sheets (kept in the commit history; list: this commit's message).
- `tools/midi_kind.py` classifies every MIDI (midi_kinds.tsv: 650 four-part, 117 mostly four-part, 72 piano, 14 one line, 21 other). It counts
  the notes that start together, how many sound, and how many are sixteenths. add_voices.py now takes only four-part and mostly-four-part
  MIDIs. Its verdicts were checked by eye on E33 and E1118 (both piano: right). 8 voiced sheets that it calls piano/other/one line
  (E1118, E1165, E1214, E1280, E1287, E1289, E1337, E720) went back to melody-only. 974 sheets keep their voices.
  The two detectors disagree on about 100 more hymns (a four-part MIDI whose voices the rank rule cannot pull apart, or a sheet whose
  melody is not the MIDI's): listed by comparing midi_kinds.tsv with the refused ones.
- Group C of the refused hymns (2026-11-28, 34 hymns whose melody differed from the MIDI by under 15%): 10 have a piano MIDI (E1017, E1054,
  E1101, E1199, E1265, E1284, E190, E580, E870, E877: left out), 6 more have 29-43% sixteenths or sixteenth-note runs (E1066, E1125, E1351,
  E1359, E566, E881: left out), and 18 got their voices after three rules were loosened: up to 10% of the melody notes may differ from the
  MIDI top (the voice above the melody is then still dropped as the MIDI's soprano), a MIDI judged four-part may have 1.0-2.5 lower
  notes per melody note (a melody that moves over held voices), and the same limit of 25% sixteenths. E501 was marked wrong by ear
  (a piano arpeggio pattern in the tenor or bass that midi_kind.py had not caught: look for repeated broken-chord figures next).
- **Accidentals the player carries** (found on E789 bar 9, 'O what peace we often forfeit', 2026-11-28): piano.js carries a written
  accidental through the bar over all layers of a staff (the melody first, then the alto), so a plain G after a G♭ plays G♭ again. The sheets
  of our own converter mean "no carry" (a note without accidental is the key's note), so after an altered note the natural was missing:
  the soprano played a wrong note against the voices, and the printed bar was ambiguous. tools/fix_naturals.py writes the missing
  accidental (printed when the layer itself had the altered note, accid.ges when only another layer had it). Run on the 987 voiced
  sheets of master: 429 notes in 241 sheets. NOT for hymnal.net sheets (there the carry is what the page means).
- **Checks run over all 987 voiced sheets of master** (2026-11-28): (1) every layer of a bar has the same length: yes in all; (2) the sheet's
  soprano and bass against the MIDI's top and lowest note, eighth by eighth, aligned at the sheet's first note (a sheet that starts with a
  pickup rest is not aligned at time 0: an easy mistake in such a check): 972 sheets within 5%; the rest are the few melody notes that
  differ from the MIDI by design, except E456 and E1168; (3) voice crossings (the soprano under the alto): E456/E1168 52% (from bar 17 the
  MIDI has a descant above the melody, so the melody is the third voice: put back to melody-only), E929 8% (bars 16-18) and E1308 5%: listen;
  (4) bars whose length is not the meter's, in sheets with one meter: E1341 bar 23, E443 bar 8 (5.5 beats in 4/4), E498, E532 bar 22, E560 bar 8
  (4.5 beats), E581 bars 49-50, E649, E759, E777, E992: the voices are aligned with the MIDI there, but the melody's printed bar is wrong
  (as in E114, the bar that drifted the voices): the printed page or a listen settles them.
- A detector of arpeggio patterns (one new low note over notes that hold on) was tried for the E501 kind of piano MIDI: it flags E501 (0.16)
  but also hymns the ear passed (E316, E1278, E702 0.26-0.28: walking basses), and misses E1222/E1271 (0.01). Not used.
- **Decisions on the bar-length check** (2026-11-28, from the ear and the printed pages): E1341 bar 23 is right as it is; E443 bar 8 (a D written
  as a half note, an eighth in the MIDI), E560 bar 8 (an E written dotted) and E532 bar 22 (an F written as a half note) had a wrong
  note length in the melody, corrected and the voices made again (tools/strip_voices.py, correct the note, tools/add_voices.py, tools/fix_naturals.py);
  E581 bars 49-51 are 3/2, E498 chorus 9/8, E649 chorus 6/4, E759 chorus 4/4 (its chords' tstamp from eighths to quarters), E777 from
  'shall be done' (bar 10) to the end 3/4: written with tools/change_meter.py (a <scoreDef meter.../> between bars, which the player and the
  viewer follow); E992 had no half rest at the end of seven bars of 4/2 (bars 2, 3, 6, 7, 10, 14, 15): added in every layer.
  Always check a sheet's bar lengths against its meter after a conversion: tools in this folder do not.
- The arpeggio detector was right after all (the user listened): 41 voiced sheets with a score over 0.10 went back to melody-only with
  tools/strip_voices.py: E1022 E1030 E104 E1078 E1130 E1198 E1220 E1278 E1288 E1307 E1326 E1329 E1345 E1403 E166 E2 E254 E265 E299 E316
  E349 E455 E485 E547 E597 E611 E63 E638 E657 E66 E702 E712 E731 E743 E76 E821 E844 E847 E862 E886 E951 (their chords are the sheet's ordinary ones).
  E1222 and E1271 (a close call) were put back as correct for now and will be revisited.
- **Checking a melody against a printed score** (E560, E532, 2026-11-28): hymnary.org refuses scripted downloads (403), but the Christian
  Classics Ethereal Hymnary (ccel.org/cceh) still serves its tune pages with a four-part PDF and MIDI per tune (the PDF is marked public domain):
  find the tune by its name index (cceh/index/name_<letter>.htm) or its incipit in do-re-mi form (our tune code is that incipit in digits:
  E560 1335566551275545 is Melita, E532 123542123436511712 is Pater Omnium), download <tune>a.mid and read its top voice with
  midi_to_sheet.read_midi: it is the printed melody, exactly. Both sheets match it note for note after the note-length corrections made
  from our own MIDI. E443's tune ('From Weber' in our data, incipit sfmmmmsf fmrrsfm) is not among the hymnary's tunes for the text nor among the
  7,6,7,6 tunes of the CCEH: a photo of the printed page is needed to check it.
- **A sheet made from a photo of the printed page** (E393 and E379, 2026-11-28; the script is pages/build_E393.py, the page read is in it): the noteheads
  are found on the photo by image analysis (numpy only: dark pixels, an opening with a 9-pixel box leaves the heads, the stems and staff
  lines go), each head is put on the staff lines found at its place (spacing about 18 px, five lines fitted per place: the photo is curved),
  and hollow heads, ledger lines and accidentals are looked at in zooms with the line grid drawn on them. The first reading by eye was wrong in
  places (a head on the second ledger line read as the third); the numbers were right every time they were checked in a zoom with the grid.
  The sheet we had (hymnal.net's) had the page's melody but the wrong rhythm of its last phrase ('hand,' alone before the double bar, then
  3/4: Choose, out and A-flat as two eighths, the); the MIDI of the tune code is another tune and was not used. The page's one accidental
  (a flat before the tenor's C in 'own') is C-flat, so the chord there is a diminished one (F dim over A-flat).

## 9. The levels after the first reviews (2026-11-30, pilot of 46 sheets)

Reviewing the bulk import showed that Medium and Easy cannot be worked out well by rules (the important chords fall anywhere in the bar, a 3/2 hymn
has a chord on every beat). What we do instead:

- **Original** = the notes (our four voices) with our polished chords (`<harm>` with no type).
- **Medium** = hymnal.net's own chords, as they are on its sheet (`<harm type="medium">`); nothing is worked out. A sheet without voices has one set: its own chords.
- **Easy** = worked out from Medium by `tools/web/src/simplify.js` (plain triads, no slash bass, dominant sevenths). The rules are still to be learned from listening.
- **How a sheet is made** (`tools/graft_voices.py`): the hymnal.net sheet as it is (melody, words, its chords as Medium) plus our alto, tenor, bass and
  Original chords from a voiced sheet (default ref `classic/sheets`, the archive of the bulk work). The melodies are the same note for note in 13 of the 50 pilot
  hymns and in 33 more except the last note, which hymnal.net shortens; E659 (note lengths) and E1302, E1311, E74 (pitches) were left out.
- **Playback**: what sounds always has the Medium chords; the written voices play at the Original level (sheet view), and by default in the jukebox and the hymn
  page's Play (the hymn's own style or Chorale). Any other style is made from the Medium chords (made from the Original chords it sounds crude).
- Polished chords are checked against the voices and hymnal.net before they are shown (a bass note outside its chord with two other voices outside it is a flag;
  most flags are walks): E11 family, E934/E958 and E418 were corrected this way.
- `tests/levels.cjs` runs the three levels and playing in a browser for given hymns.

## 10. Polishing the Original chords by hand (2026-11-30, batch 2: 50 sheets, 20 tunes)

- **Which hymns**: voiced on `classic/sheets`, a four-part MIDI, the melody the same as hymnal.net's (or only the last note longer), whole tunes
  in hymn-number order (E3 to E42 and their tune-mates).
- **How**: `python3 tools/polish_view.py <hymn>` prints the four voices at every moment a voice moves, with the chord they make and hymnal.net's
  chords. The polished chords go in `polished.tsv` (one line a tune, `bar: tstamp chord, ...`), and `python3 tools/apply_polish.py --write <hymn>...`
  grafts the voices onto the hymnal.net sheet (graft_voices.py) and writes them, for every hymn of the tune with the same melody (a tune can have
  more than one STATUS.tsv row: E41 and E1128).
- **What is kept**: a chord a beat where the harmony moves, walking and slash basses, secondary dominants (V/V, V/ii), cadential 6/4 (B♭/F → F7),
  the 7th where it sounds. **Left out**: neighbour and passing chords that come back within a beat (a 6/4 over a pedal, a sus or maj7 from a
  passing melody note), an anticipation of the next bar's chord on the last half beat, a bass leaping under one chord, a chord repeated at a bar's
  start. Diminished sevenths are written as the dominant they stand for (B°7 → G7/B, F♯°7 → D7/F♯). Unison bars take hymnal.net's chord.
- **The checks** of apply_polish.py report a chord whose bass note is outside it, or with two voices outside it: in this batch the ones left are
  appoggiaturas on the beat (E5 bar 3, E19 bars 18 and 20, E32 bar 2) and unison bars (E18 bar 16, E21 bars 6 and 12).

## 11. Batch 3 (2026-11-30): 100 sheets, 51 tunes (E44 to E144 with their tune-mates)

- `tools/polish_auto.py` writes a first draft by the rules of section 10 (a chord a beat, or a dotted beat in 6/8 and 9/8; a half-beat chord only
  where the bass walks to a note held a beat; colours to the plain chord, diminished to its dominant; neighbours over one bass, 7 -> triad over
  one bass, an anticipation of the next bar and repeats left out). Against the hand-polished batch 2 it agreed on 73% of the bars. Each tune's
  draft was read bar by bar with the voices and hymnal.net's chords (`polish_auto.py <hymn>`), and corrected with
  `polish_auto.py --take <hymn> "<bar>: <chords>; ..."` (the draft with those bars replaced, into polished.tsv).
- The corrections were mostly: a bass leaping under one chord, a 6/4 or sus over a pedal, a cadential 6/4 -> V7 written as two chords instead of
  three, unison bars given hymnal.net's chord, and a few chromatic passing chords (B°7, F♯°7) left out.
- Tune-mates whose melody differs from the polished hymn are skipped (E151 and E1301 for E128, E422 and E893 for E142).

## 12. Batch 4 (2026-11-30): 100 sheets, 48 tunes (E145 to E293 with their tune-mates)

- **What is left** after this batch: 475 sheets in 357 tunes that qualify (voiced on `classic/sheets`, a four-part MIDI, the melody the same as
  hymnal.net's or only its last note longer). Not in this process yet: about 60 sheets with a "mostly four-part" MIDI and about 115 whose melody
  differs from hymnal.net's (E1, E7, E26, E36, E53 are among them).
- **A neighbour 6/4 over a pedal** is left out when it lasts a beat or less; one that holds two beats or more (E241 B♭/F, E286 B♭m7/A♭, E159 Cm7/B♭)
  is a chord of its own and is written.
- **Misread names in the draft** to watch for: a 6th colour read as the relative minor over the same bass (F♯m/A for A, Am/C for C), a sus or
  added-tone chord (C7sus → C7, F7 with a 13 → F7), an augmented passing chord (D+ → D7 when it goes to G; dropped when it only passes), a diminished
  seventh spelled as a dominant on the wrong root (E♭7/G for C♯°7 over G). Common-tone diminished chords that hold a whole bar are written as
  such (E252 bar 4, C°7); short chromatic passing ones are left out.
- `tools/fix_naturals.py` reads a double sharp (`accid="x"`), first met in E26.
- The checker of `apply_polish.py` does not know `m7♭5` (E252 bar 19); the viewer reads it.

## 13. Batch 5 (2026-11-30): 100 sheets, 63 tunes (E294 to E434 with their tune-mates)

- Same method as sections 11 and 12. More of these tunes move a chord on every beat (E327, E332, E339, E366, E411): there the walking bass is kept
  and only the half-beat passing chords and the leaps under one chord are left out.
- Augmented-sixth and chromatic chords: an augmented sixth that goes to the cadential 6/4 is written as the dominant seventh it sounds like
  (E420 D♭7 → F/C); a ♯iv°7 that goes to I6/4 as the dominant it stands for (E390 F♯°7 → D7/F♯); a diminished chord held two beats over a pedal as
  its dominant over the pedal (E420 C7/B♭).
- A sus or added-ninth chord on the first beat is named by its resolution (E373 C9sus → C7, E414 D7sus → D7, G7sus → G7, E432 Esus4 → Em).
- Reviewers now serve a frozen copy of the build (`scratchpad/dist<n>`) so a later build cannot change a page that is being reviewed.

## 14. Batch 6 (2026-11-30): 101 sheets, 65 tunes (E435 to E585 with their tune-mates)

- In 6/4 and 9/4 a "beat" for the neighbour rule is the dotted half: a 6/4 or colour chord over a pedal that lasts three quarters or less is left
  out (E447, E498, E503, E513, E529, E584).
- Augmented chords: a V+ that leads to I or IV is kept as written (E486 F+ → B♭, E493 G+ → C, E565 A♭+ → D♭); one with the seventh in it is a
  dominant seventh. Borrowed chords are kept: minor iv (E523 Fm/A♭, E546 D♭m, E562 B♭m/F), ♭VI (E530 F♭ written E), minor v (E508 A♭m/C♭).
- Unison bars and unison pickups take hymnal.net's chord (E467 C, E567 C7, E469 bars 17–20 the chord already sounding).
- E993 (a tune-mate in this batch) stays without voices: STATUS.tsv has it skipped (its MIDI has another melody).

## 15. Batch 7 (2026-11-30): 99 sheets, 84 tunes (E587 to E771 with their tune-mates)

- More augmented sixths, written as the dominant seventh they sound like: E709 F7 → A/E, E718 G♭7 → B♭/F, E621 G♭7 → F, E636 E♭7 → D.
  Diminished sevenths are written as the dominant they stand for (E589 G7/B → Cm, E612 F♯7/C♯ → Bm, E660 E7/B → Am, E699 C7/B♭ over a pedal).
- A chord whose bass moves a half beat before its upper voices (the upper voices still hold the chord before) is written from the beat where
  the upper voices change (E685 bar 10, E717 C/G → G at 1.5).
- Skipped tune-mates (melody differs): E730 (E605's tune), E897 (E666's tune). E384 has no voices on classic/sheets.

## 16. Batch 8 (2026-11-30): 99 sheets, 81 tunes (E772 to E1009 with their tune-mates)

- Pedal tunes (E931, E939, E974, E990, E1007) keep the pedal chord through the bar; only a chord the upper voices really change to
  gets a name, and a bar that only repeats the chord of the bar before stays empty.
- A diminished seventh over the tonic pedal is written as the dominant it stands for over that bass (E777 B♭7/E♭, E898 B♭7/A♭,
  E978 D7/E♭). The same sound against a moving bass keeps the dominant with that bass (E995 E7/A♯, E955 C7/G).
- When the tenor and alto leave the named chord on beat 1 and come back on the next beat (suspensions over the bass), the chord stays
  (E772, E777 bars 7 and 15, E781, E790, E834, E872); the checker lists them as "voices outside" and they are left as they are.
  A beat-1 sound that is a real chord gets its own name instead (E986 and E990 A7/G before G, E804 F7/E♭ before E♭).
- Skipped tune-mates (melody differs): E416 (E811's tune), E284 (E839's tune), E1023 and E941 (E915's tune).

## 17. Batch 9 (2026-12-01): 73 sheets, 64 tunes (E1010 to E1348 with their tune-mates), the last of the English four-part tunes

- Neighbour and passing chords over a held bass are dropped and the bar keeps its chord (E1171 bar 1, E1305 Gm7/F over F in bars 2,
  6, 10, 14, 20 and 30, E1338 D/A between G and G/B).
- A suspension that lasts a whole beat or more is a chord of its own and gets a name: E1046 D7/G before G, E1085 F/G before G7,
  E1106 G7/D and D7, E1228 Am7/G before G, E1324 F7/B♭ before B♭. A half-beat one stays inside the chord (E1085 bars 14 and 30,
  E1228 bar 10, E1141, E1283 bars 8 and 24).
- The minor iv over a moving bass (E1305 bars 13 and 29, E1348 bars 13 and 29) is written the house way: the half-diminished
  G-B♭-D♭-F becomes E♭7/G, next to B♭m.
- A beat where the voices hold only the root and fifth (E1348 bar 4, G-D) gets no new name; the chord before it carries on.
- Minor tunes (E1222) keep i and V only where the voices say so; the relative-major F that the alto and tenor imply on beat 4 is
  dropped as part of D minor.
- The tune-mates skipped in batches 7 and 8 (E897, E941, E1023) did have their own voices on classic/sheets; only the head's chords
  did not fit their melody. Each melody got its own polished.tsv row (E897; E941, which E1023 shares) and apply_polish.py put them on,
  leaving the heads E666 and E915 as they were. A skipped tune-mate is polished as a head of its own, not left behind.

## 18. Batch 10 (2026-12-01): 57 sheets, 44 tunes whose hymnal.net melody differs a little from the MIDI's

These had voices on classic/sheets (made from the MIDI by midi_to_sheet.py) and the same bars, key and meter as hymnal.net, but were
left out of batches 2 to 9 because the melodies were not note for note the same. Comparing each hymnal.net melody note with the
voices sounding under it (classic/sheets) split them:

- 44 sheets differ only in rhythm (the MIDI repeats a note hymnal.net holds, or the reverse): every hymnal.net note is the pitch the
  MIDI soprano sounds at that moment. Grafted as they are.
- 14 differ in a few pitches, but every hymnal.net note that differs is a note of the chord the alto, tenor and bass sound there.
  Grafted as they are.
- 44 have at least one hymnal.net note outside the chord under it (84 notes, mostly a semitone, F against F-sharp): left for a
  note-by-note look. 3 more have a different number of bars (E379, E393, E992).
- E1302 (left out of the pilot for its pitches) passed the check, but its MIDI voices double the melody in the alto and sit on
  open fifths; it goes back to the hand-check pile.

The polishing rules of sections 16 and 17 held. Two more:
- A tune-mate skipped earlier (E284 with E839, E416 with E811, E730 with E605) is polished as its own head; where the bars match the
  head's, the head's polished chords are the starting point (E284 took E839's).
- A whole beat of a suspension in a one- or two-beat bar is named (E561 and E659 D7/G before Gm, E659 G7/C before C); half a beat
  stays inside the chord.

## 19. Batch 11 (2026-12-01): 39 sheets, 26 melodies whose four-part MIDI never reached classic/sheets

Of the 133 English sheets whose tune has a four-part MIDI (midi_kinds.tsv) but no voices on classic/sheets:
- 37 had their voices taken out after the listening check of section 8 (piano arpeggio patterns): left out.
- 52 are still refused by add_voices.py: the melody is not the MIDI's top voice (33), the MIDI's lower notes are not a chorale's (19)
  or the sheet has tuplets, repeats or endings (3).
- 41 are accepted when add_voices.py lays the MIDI directly on the hymnal.net sheet. Most had no voices only because the MIDI is
  in another key than the classic/sheets sheet; add_voices.py transposes it to the hymnal.net key. E456 and E1168 stay out (the
  MIDI's top voice is a descant from bar 17, section 8). The other 39 got their voices this way, then the same treatment as a
  grafted sheet: the hymnal.net chords renamed from medium-auto to medium (they are Medium, as on every hymnal.net sheet), the
  missing naturals written (fix_naturals.py) and the Original chords polished (polished.tsv).
- E1279 shares E1103's tune but not its melody note for note, so it has its own polished row (the same chords).
- Neighbour chords over a pedal that change every beat (E1334's E7/A♭ between A♭ chords, the B-natural and D-natural notes against
  the held A♭) are left out, as in section 16; hymnal.net names them (E/A♭), so Medium still shows them.

## 20. Batch 12 (2026-12-01): 33 sheets from the note-by-note look at the clash sheets, and three reader mistakes

The 44 sheets of section 18 with a hymnal.net melody note outside the voices were put on a listening page, a few bars around each
clash: the hymnal.net melody over our voices, the MIDI's melody over them, and, where it was a small step, our voices moved to fit.
For each tune one answer: it sounds fine as printed, the MIDI's melody is right, fix the voices, or leave it out.

- **Two reading mistakes made 18 of the 44 clashes.** The reader behind the check (and behind polish_view.py) took an accidental
  written earlier in the bar before the note's own sounding accidental (accid.ges): after an F-natural, an F that sounds F-sharp was
  read as F. The player reads the sound first. And it kept the first key signature through a change of key between bars (E323 goes
  from four flats to none at bar 9, E879 from one sharp to four). Read the way the player reads, those 18 sheets (13 tunes) have no
  clash: the hymnal.net melody is the MIDI's soprano note for note. They are grafted as they are, whatever the answer on the page
  (E1120 and E244 had "the MIDI is right", which is the same melody). The page now lists only the 20 tunes with a real clash.
- **Sounds fine as printed** (3 tunes, 5 sheets with a real clash: E1024/E353, E1173/E807, E453): grafted as they are.
- **The MIDI's melody is right** (5 tunes, 10 sheets: E1092/E875, E1139/E1156/E7/E93, E1149, E422/E893, E545): every hymnal.net melody note
  that differs from the MIDI's soprano at the same moment takes the MIDI's pitch and spelling; the rhythm and words stay. 13 notes a
  tune, the most in E545 (6, bars 8, 11 and 12) and E1149 (4, bars 8 and 16: G E becomes E A).
- **graft_voices.py with a key change**: where the hymnal.net sheet's key differs from our voiced sheet's for a bar, the alto, tenor and
  bass copied from ours get the accidentals the hymnal.net key needs, each note keeping its sound (respell()). Only E323 and E879 so far.
- **Accidentals that sound but do not print** (tools/written_accidentals.py): a note whose sound (accid.ges) differs from what the printed
  bar gives it (an accidental written earlier in the bar on that line of the staff, in any voice, else the key) gets its accidental
  written. 32 notes in 20 sheets, most of them an alto note after the melody's accidental (E1113 bar 16, E64 bars 2, 6 and 14), five
  of them hymnal.net melody notes (E142 bar 11, NS405, NS722, NS991). fix_naturals.py does not see these (it skips notes with accid.ges).
- **polish_auto.py placed a seventh a beat late**: its neighbour rule (X Y X over one bass) compared roots only, so E E7 E7 lost the
  middle chord and the seventh was written where it was already sounding for a beat. Fixed (the two sides must be the same chord). The
  hand checks of batches 2 to 11 had caught most of them; 8 were left in 7 sheets (E1064, E1075 twice, E1158, E294, E338, E521, E929)
  and are moved to the beat where the seventh starts.
- Polishing as in sections 16 and 17. Third-less tonic chords in a minor key are named minor (E879 Em); a dim7 that comes for one
  beat over the tonic and goes back (E1092 bar 7, C♯°7 over G) is left out, one before the tonic's return as its dominant over the
  pedal (E1092 bar 2, D7/G); a double-sharp bass the viewer cannot read is written as its plain name (E237 D♯7/G).
- E422 bar 11 keeps a cross-relation of the MIDI (an A-flat in the tenor against the bass's A on beat 4); the chord follows the bass (F/A).
- Still to come from the page: the other 12 tunes (E572, E641, E677, E678, E700, E74, E793, E902, E967, E968, E973 and E1302).

## 21. Batch 13 (2026-12-01): the last 12 clash tunes, answered from the printed hymnal

The answers on the clash page were given again, this time from the printed copy of the hymnal; these are the final ones and replace
the earlier answers of section 20 where they differ.
- **Changed answers**: E1139 (with E1156, E7, E93) and E1149 are as printed after all: their melody goes back to hymnal.net's
  (E1139 bar 12 F, E1149 bars 8 and 16 G E). Their Original chords still fit (B♭, A7). E453 bar 7 beat 4 is an F in the hymnal, not
  hymnal.net's G♭: the MIDI's note.
- **The MIDI's melody is right** (9 tunes: E572, E677, E700, E74, E793, E902, E967, E968, E973): 15 melody notes take the MIDI's pitch,
  as in section 20. E902 bar 12 is an octave lower (D4, not D5).
- **As printed** (E1302): grafted as it is. Its MIDI voices are thin (open fifths, the alto doubling the melody in bars 9 to 20):
  the chords there follow the progression the voices outline (Cm7, F7, Dm7, A7/C♯) rather than the two notes sounding.
- **Fix the voices**: the melody is right and the MIDI's lower notes are wrong. E641 bars 2, 10 and 26, beat 2: the MIDI had the alto,
  tenor and bass on one low G (G2); the alto is B♭3 (the hymnal), the tenor stays on its G3. E678 bar 2: the MIDI had the three lower
  voices on B♭1 under the melody's D4; it is a B♭ chord now (alto B♭3, tenor F3, bass B♭2). The rest of E678's MIDI is piano-like too
  (bass in octaves down to F1, the alto at B♭2 in bar 4): listen to it before the sheet goes out.
- **E1335** (batch 11): its notes are wrong against the hymnal (the MIDI is a piano part with six voices). Its voices are taken out
  again (strip_voices.py), so the sheet is hymnal.net's as on master, and its polished row is removed from polished.tsv. E678 (six
  voices in its MIDI too) is the same kind of MIDI.
- Spelling of the MIDI voices: midi_to_sheet.py spells a raised note in a flat key as the flat above (D♭ for the C♯ of an A chord in
  E968 bars 11 to 13, G♭ for the F♯ of D7/F♯ in E74, E1302 and E678, A♯ for B♭ in E967 bar 13). The sound is right; the printed
  Original level reads oddly there. Not corrected yet (it is in every batch).

## 22. Batch 14 (2026-12-01): 63 sheets, 50 tunes with a "mostly four-part" MIDI

The batches so far took only tunes whose MIDI midi_kind.py calls four-part. 75 English sheets had voices on `classic/sheets` from a
"mostly four-part" MIDI (some bars are piano-like) and were never grafted; their voices had passed the listening review on master
before the English sheets went back to v5.11. This batch is the 63 whose hymnal.net melody is the classic/sheets soprano note for
note (pitches and starts). Left for later: 9 whose melody differs in one to four notes (E1157, E1204, E123, E139, E331, E620, E623,
E895, E97) and E379, E393 and E992 (another number of bars).
- Same method as sections 11 to 17 (polish_auto.py drafts, read bar by bar, apply_polish.py).
- These MIDIs are often written in octaves for a bar or two (the alto, tenor and bass on one note, or a run in unison): those bars
  take hymnal.net's chord or keep the chord before (E1172, E1240, E1286, E452 bars 17 to 20, E909 bars 9 to 12), and a slash bass is
  only written where the bass holds a note.
- A neighbour 6/4 over a held bass is left out also on beat 1 of a bar (E300 bars 4 and 10, E538 bars 3 and 7, E900 bars 10 and 14):
  the checker lists them as "voices outside", as for suspensions (section 16).
- Where the draft missed the dominant of a cadence because it lasts half a beat or less, it is written (E387 bar 16 D7 at 4.5, E457 and
  E1062 C7, E788 A7 at 3.75, E1230 C at 2.5, E1146 D7, E928 bar 17 E7): every phrase ends V -> I.
- A diminished triad of the leading tone written by the draft on the wrong root (C♯7/E♯ for B-F over F in E1005, C♯7/B for G♯-B-F in
  E452) is the dominant it stands for (G7/F, E7/B) or, when it comes back within a beat, left out.
- Tune-mates with a melody that differs in rhythm (E1252 and E558 for E276/E1144, E1080 for E1045, E953 for E1316) have their own rows
  with the same chords.

## 23. Batch 15 (2026-12-01): seven more from the group with voices ready, and a list of hymns that want a scan

- E139, E331 and E895 differ from the MIDI's melody only in rhythm, E123 and E623 in one note that belongs to the chord under it:
  grafted as they are (the rule of section 18) and polished.
- E379 and E393 (one tune): the sheet made from the photo of the printed page (section 8) is used whole, melody and words included,
  since hymnal.net's last phrase has the wrong rhythm. Its hand-made chords become Medium and the Original chords are polished from its
  voices (bar 9: the page's C-flat makes F dim over A-flat, written D♭7/A♭).
- Left for the printed hymnal (a review page): E1157 bars 7 and 15, E1204 and E620 bar 10, E97 bar 7 (a hymnal.net melody note outside
  the chord of the voices), and E992 (hymnal.net writes seven bars in 3/2; the MIDI holds a half rest at the end of these lines).
- `SCANS.tsv` lists the hymns for which a scan of the printed page is wanted: sheets voiced from a MIDI with piano-like bars (lower
  voices in unison or octaves for 10% or more of the moments: E1172, E1005, E1240, E917, E670, E775, E468, E554, E1062, E452, and
  E678), E1335, and the 196 sheets without voices whose MIDI is not four-part (piano, one line or other).

## 24. Batch 16 (2026-12-01): the printed-hymnal answers, and MIDIs read at another speed

- From the review page (the printed hymnal): E1157 bars 7 and 15, E1204 and E620 bar 10, and E97 bar 7 take the MIDI's melody note
  (graft, then the midi_melody step of section 20). E992 is printed with a half rest at the end of bars 2, 3, 6, 7, 10, 14 and 15, not
  with 3/2 bars: the hymnal.net sheet gets the half rests in its melody and loses its meter changes, then is grafted.
- `add_voices.py` refused 47 sheets because "the melody is not the top voice of the MIDI". Most of these MIDIs are right but count in
  another note value than the sheet (a 3/2, 6/4 or 9/4 sheet over a MIDI in quarters, read twice as fast; a 6/8 sheet over a MIDI in
  quarters, twice as slow) or start a pickup earlier. add_voices.py now tries these readings (time x0.5, x1, x2, moved up to three
  beats) when the plain one fails, and says which it took. 22 sheets lined up; E25, E52, E1178 and E1180 then show broken chords in
  the lower voices (the section 8 score, rebuilt: onsets where one lower voice moves alone over held notes, over all lower onsets;
  rejected sheets score 0.08 to 0.25, accepted ones 0 to 0.09) and stay without voices; E501 stays out (marked wrong by ear). The other
  18 (E29, E67, E70, E82, E127, E132, E889, E1021, E1088, E1100, E1166, E1227, E1267, E1336, E273, E1176, E1261, E586) got their voices,
  their hymnal.net chords as Medium, fix_naturals.py and polished Original chords. E889's tune scores 0.09: listen.
- `SCANS.tsv` now has every English sheet still without voices (358) with the reason, and the 23 voiced ones that want a check
  against the printed page (piano-like bars, or the borderline score).

## 25. Batch 17 (2026-12-01): melodies with triplets

- The 12 sheets add_voices.py refused for "tuplets, repeats or endings" all have triplets only. add_voices.py now counts a note inside
  `<tuplet num="3" numbase="2">` at its real length (a triplet eighth is 4/3 of a sixteenth), so the bars add up; the voices it writes
  stay on the sixteenth grid (the MIDIs' lower voices do not move in triplets), and repeats and endings are still refused.
- E279 (with E481), E303, E343, E392 and E1083 got their voices, hymnal.net's chords as Medium and polished Original chords; the
  viewer and player passed tests/levels.cjs with the triplets. E1086 lined up but scores 0.12 (broken chords): left out. E130 (not a
  four-part setting) and E398, E1154, E1340, E1343 (the melody is not the MIDI's top voice) are in SCANS.tsv.
- E1083 moves chromatically over held chords (A♭, A♭+, A♭6, A♭7 under the melody's E♭, E, F, G♭): the augmented and sixth chords are
  passing notes over the held chord and are left out of the Original level.

## 26. Low alto notes that double the tenor or bass (2026-12-01)

- Where the MIDI has fewer than four notes sounding (a unison line, the bass alone under the melody, a pickup), add_voices.py gave
  the alto the tenor's or bass's note, and it printed three or four ledger lines under the treble staff (E1204 bars 1-3, reported by
  the reader). `tools/low_alto.py` finds alto notes under G3 that the tenor or bass sounds at the same moment (the same note or an
  octave away) and replaces them with `<space>` (nothing printed or played; the note still sounds in the tenor or bass): 1,458
  notes in 465 English sheets. The sound of every other note was compared before and after (the player's accidental carry over a
  staff's layers): no change. polish_view.py and written_accidentals.py now count `<space>` in a layer's time.
- About 150 low alto notes double nothing (one to four in about 70 sheets, mostly F-sharp 3 to D3, and 34 in E1336, whose MIDI is
  piano-like): left as they are; `low_alto.py` lists them.

## 27. Batch 18 (2026-12-01): the sheets taken out after the first listening, heard again

- The reader listened again to the 42 sheets whose voices were taken out in section 8 (broken-chord score over 0.10, and E501 marked
  wrong by ear) with the MIDI's voices laid on the sheet, and found them alright except E66, E1022, E847 and E844 (a piano part);
  E1220 has E66's MIDI and stays out with it. The other 37 (21 tunes) got their voices (add_voices.py), hymnal.net's chords as
  Medium, fix_naturals.py, low_alto.py and polished Original chords.
- Many of these MIDIs move the bass between the root and the fifth of one chord on every beat (E1278, E1326, E1345, E1403): that
  is the "one new low note over held notes" the section 8 score counts. The Original level names the chord once, not each bass note
  (a bass leap under one chord, section 10).
- `C♯m7♭5/B` is not read by the chord checker: E657 bar 6 is written A7/B (the dominant the half-diminished chord stands for).
- On review the reader refused E501, E702, E1030, E1278 and E1345 and their tune-mate E1403 (E501's tune): they stay without
  voices and are listed in SCANS.tsv for a printed page. The other 31 sheets were accepted. E886 plays its fermatas
  (`requiredFermata`) at 105 bpm.

## 28. E66 from a photo of the printed page (2026-12-02)

- The first page from the Hymnal Page Scanner (the reader's phone, flattened and in black and white on the phone): E66 and E1220
  (same tune, same melody; their MIDI is a piano part) get the page's alto, tenor and bass, moved down a half step (the page is in
  A-flat, our sheets in G). `pages/build_E66.py` holds the page bar by bar; hymnal.net's chords stay as Medium and the Original chords
  are polished from the four voices (polished.tsv).
- `pages/find_heads.py` places the filled noteheads of such a photo on their staff lines and names them. It was right for every head
  that stood alone; two touching heads (a third) and the half notes needed a zoom (one lower head of a pair was a step off).
- What the page has that the MIDI lacked: the bass climbs to the upper octave in bars 6, 10 and 14 (A-flat 3 on the page), the tenor
  and bass meet on one note at the end of bars 5 and 6 (G-flat 3: in G an F natural under the G7/F chord), and the second half
  differs from the first in a few alto and tenor notes (bars 12, 13 and 16): all kept as printed.

- `pages/read_page.py` (2026-12-02) reads a whole page and checks itself: it finds the staves, the filled and the half noteheads
  (a half note by its walled-in inside, also when a staff line cuts it in two or its rim is heavy), stems, dots and accidentals (by
  their shape), matches the top treble heads with our melody (which gives the page's key, the shift to ours and a time for every
  column of heads) and gives the voices bar by bar in build_E66.py's form, with a short list of places to look at and pictures of
  them. On E66 it agrees with the hand reading in all 51 voice-bars, after two of the hand reading's notes were found wrong by it (the
  alto's D-flat at bar 4 beat 4, below the line, and its two eighths at bar 8 beat 2): both are now corrected in E66 and E1220.
  The MIDI comparison is only a count for a piano MIDI like E66's (55 notes differ); for a four-part MIDI it points at misreads.

## 29. The first batch of photographed pages (2026-12-02)

- Ten pages came from the Hymnal Page Scanner. `pages/read_page.py` gave a first reading of each; Sonnet helpers (medium effort, the
  protocol of pages/README-like steps: the reader, its labelled system pictures, small crops, then `pages/build_page.py` without
  --write to check the bars) settled them and wrote `pages/voices/<hymn>.py`. They cost 60,000 to 280,000 tokens a page: the reader
  read these printings far worse than E66's (other sizes, slopes, crowded eighths), so the helpers read much by eye.
- Built with `pages/build_page.py` (the general form of build_E66.py; it keeps the page's spelling: a printed G-sharp moved down a
  whole step stays F-sharp) and polished as in the batches: E847, E702, E1030, E1278 (the page in C, our sheet in D-flat; its plagal
  ending chord left out, section 2), E1345 (two pages).
- Where the page has only three voices or a rest in a lower voice, the alto doubles the soprano or the last note is held (the build
  has no rests). E1030's page differs from our sheet in two melody notes (bar 6 beat 3.5, bar 13); E1345's in three re-struck notes
  (bars 2, 19, 26): our sheet's melody was kept, the voices are the page's.
- Not built: E501 (with E1403): the printed tune is another than our sheet's (hymnal.net's, and the MIDI's): the reader's choice.
  E1022 (with E844): the page is a piano setting (chords in the right hand, a waltz left hand); pages/voices/E1022.py holds a four-part
  reduction, waiting for the reader's choice. E1220: its page is E66's setting in F: its voices (from E66's page) stand.
- Reader fixes found on the way: the page's key follows from the shift to our key (it guessed "7 sharps" for a page in C), a staff
  found in two pieces is joined, each staff's own line spacing places its heads (pages with staves of different sizes), `--shift N`.
- The scanner lists one entry per tune since (one photo serves every hymn of a tune: 209 tunes for 343 hymns).


## 30. The second photo batch: a checker first, and the page's own spelling (2026-12-02)

- `pages/check_page.py <hymn> <png>...` runs first on every new photo: it lines the page's top notes up with our melody and says OK,
  CHECK (a few notes not found: mostly whole notes, which have no stem and which the reader skips), END/START MISSING (a page not
  photographed) or WRONG HYMN? (also a page with two tunes: E10's page prints two, ours is the first; crop it). Eleven pages, all right
  and complete; E48 was marked finished with no photo.
- Reader fixes: an eighth's or sixteenth's flag is not a head (E13's first reading had 72 doubtful places, 15 after); the printed key
  signature settles between two spellings of one reading (E9's C was named C-flat). It is read roughly: E25's four flats were
  read as a tie and lost, so the helper passed `--shift 0`. Each note is named by its line or space (F-sharp in G): build_page.py
  spells from those names, and the reader had named every black key as a flat, so E847's merged sheet showed G-flats and D-flats in
  D major; it was rebuilt (only the spelling changed). Check a voices file for flat names in a sharp key before building.
- hymnal.net sheets write a fermata as a longer note or an extra held beat (E8, the Doxology): map the page to our sheet syllable by
  syllable, the voices holding their chord over the extra beats. E31's last bars likewise.
- E50: the printed last line gives the tune (C B C) to the tenor and the soprano holds G; our sheet keeps the tune on top, the
  voices are the page's. E13's tune-mates (E386, E474, E1163) hold one melody note where E13 has two (bar 12): the same voices and
  chords serve them (apply_polish skips them: polished.tsv gets E13's line for each).
- Built with their tune-mates: E4 (E490, E733), E8, E9 (E124, E186, E277, E691, E836), E10 (E37, E757, E805), E13, E20 (E43, E977,
  E1183, E1203, E1263, E1275), E25 (E52), E31 (E410), E33 (E60, E321, E1089), E50 (E270, E354, E1352), E65 (E614): 39 sheets.
  Helpers: 55,000 to 175,000 tokens a page.
- E8 afterwards, on the reader's word: the sheet as printed, every note a quarter with fermatas on flow, low, host and Ghost, the
  page's bar lines (a one-beat pickup, seven bars of four, a last bar of three), and `requiredFermata` so playback holds them (as
  E886). The hymnal.net chords and the voices were moved with the notes (a hold's extra beats dropped); Original chords polished again.
- E1022 and E844 (the reader's choice: the hymnal's setting is the official one): built from pages/voices/E1022.py, the four-part
  reduction of the printed piano setting (alto and tenor from the right hand's chords, the bass the left hand's waltz notes);
  Original chords by hand (polish_auto heard an alto F as F-sharp: the tenor's F-sharp in the same bar on the other staff).
- E8's fermatas: `requiredFermata` may be a number, how many times its written length a fermata note lasts (true = 2); E8 is 3.
- E50 plays at 120 bpm (was 110), on the reader's word; its tune-mates (E270, E354, E1352) keep 70. The batch was accepted and
  merged to master on 2026-12-02 (41 new sheets, E847 respelled).
- E501 (with E1403) is set aside: the hymnal prints another tune than the one sung (hymnal.net's), and the reader wants the printed
  one kept as well, as a second tune of the hymn, not as a level of one sheet. That waits for the multiple-tunes feature
  (docs/FEATURE_MULTIPLE_TUNES.md). Both stay on hymnal.net's melody-only sheets and are out of SCANS.tsv; the photo is kept in
  the scanner's store (its `scans` record for E501).

## 31. The third photo batch (2026-12-02)

- Nine pages, all right and complete by `pages/check_page.py` (E82 on two photos: CHECK, five whole notes the reader skips).
  Read by Sonnet helpers (65,000 to 175,000 tokens a page) and built with their tune-mates: E68, E70 (its MIDI voices replaced
  by the page's), E77 (E896), E80 (E146, E192, E1187), E81 (E609, E736, E942, E1322), E82, E91, E116 (E1126, E1262), E119:
  19 sheets. E882 has E116's tune but adds an eight-bar chorus that E116's page does not print: left out, and it has its own entry
  in the scanner now (SCANS.tsv).
- E68's first two lines are printed in two parts (the tune over a men's line a sixth below); as printed, the alto doubles the tune
  and tenor and bass share the men's line there; its Original chords are named as root chords in those bars, not from the two notes.
- E82's page has bass pickups under the tune's rests (F2, C2 and a low B-flat 1 in the page's key) and E91's lower voices rest
  now and then: a rest is held as the next or the last note (the build has no rests).
- `pages/build_page.py` compares a bar's length with a tolerance: a triplet bar's length is not a whole number of sixteenths (E68).
  The voices of a triplet bar stay on the sixteenth grid, as in section 25.
- E68 again, on the reader's word: the page has seven triplets; hymnal.net's melody had two of them (bars 6 and 8) as dotted eighths
  and sixteenths: they are triplets now, as printed. `pages/build_page.py` writes triplets in the lower voices too ('G3/t' a triplet
  eighth, 'G3/2t' a triplet quarter; three units fill one beat; 'G3~' ties a note to the next) and `tools/polish_view.py` counts
  them at their real length. E68 plays at 105 bpm.

## 32. fix_naturals.py had turned 373 naturals of the voices into flats or sharps (2026-12-02)

- add_voices.layer_xml writes `accid.ges` for every sharp or flat a voice sings and writes nothing on a natural that needs no sign,
  so a plain voice note is natural. tools/fix_naturals.py read a plain note as the key's flat or sharp, and where the same voice had
  written a natural earlier in the bar it wrote the key's sign on it (`<note accid="f" ...`, its mark: accid before xml:id): E1 bar 5
  sang E-flat under a C chord where the MIDI has E. 373 notes in 209 sheets since 2026-11-28; the melody's fixes (E789) were right.
- Repaired: those notes sound natural again (accid.ges="n", or a written natural where the bar had no natural before); the MIDI was
  checked at E1, E92, E237, E422, E700, E1085, E1256, E1311 and E320. E323 and E879 change key within the hymn: their plain notes
  follow the new key and the tool's signs there were right (E879 bar 13 C-sharp in the MIDI): left as they were.
- The Original chords named from the wrong notes (188): a minor chord whose third the fix had lowered is major again (Gm7 -> G7,
  Cm -> C ...), the others take the chord polish_auto names from the corrected voices at that beat; a chord that now repeats the one
  before it in the bar is dropped. By hand: E1311 bars 2 and 6 D♭7/F (B natural, the MIDI's), E320 bar 8 G7.
- fix_naturals.py now reads a plain voice note (xml:id v...) as natural.
- E48 (photo added later; with E463, E646, E710): built from its page as the batch above; no triplets on it.

## 33. The fourth photo batch (2026-12-02)

- Twelve pages, all right and complete by check_page.py: E123 (its MIDI voices replaced), E130, E139 (its MIDI voices replaced),
  E152, E167 (with E242), E172, E173, E174, E175 (with E1314), E176 (with E377), E178 (with E428, E624), E180 (two photos): 17 sheets.
  Helpers 65,000 to 170,000 tokens a page; a usage limit stopped ten of them halfway and they went on where they stopped.
- `pages/build_page.py` writes rests as printed ('r', 'r/.5', 'r/2' ...: a gap the voice leaves, which layer_xml writes as a rest)
  and a triplet of three quarters over two beats ('/2t' three times, E152). Before, rests were held notes (E82, E91, E702 still are).
- E242 sings E167's tune a whole step lower with even eighths where E167's page has dotted ones: pages/voices/E242.py is E167's
  with SHIFT -4 and the dotted pairs as eighths. E1314 holds one note where E175 has two (bar 3): E175's voices fit it.
- E172's bass starts on a high D in unison with the tenor and walks down chromatically (measured against the staff lines; the
  helper's reading). E178 prints the alto below the tenor in bars 8, 19 and 20: kept as printed.
- Original chords: a chord is named from the voices that sound; where the tenor and bass rest (E123, E139, E173 choruses) the
  lowest singing voice is not written as a slash bass.

## 34. Fifth photo batch (2026-12-03)

- 19 pages, 34 sheets (E181-E214 and tune-mates). E199's page stops inside the chorus (needs a second photo); E200 has the tune of
  E197 with another rhythm in bars 8-9 and 16 bars: it needs its own page and keeps the MIDI voices for now.
- E187: the page has one more beat in bar 5 than our sheet (a melisma on "mea"); the sheet's rhythm was kept.
- Every sheet with four voices of ours names "Hymns For Android" as its source (`tools/mark_source.py`): the viewer shows
  www.hymnal.net when a sheet names none. Run it on every new batch.
- Helpers: no more than three at a time (the host is shared and the quota goes fast).

## 35. Sixth photo batch (2026-12-03)

- E219, E223, E224, E225, E226, E228, E240, E266 and tune-mates (14 sheets). E598 (E219's tune) has another bar count and keeps
  its MIDI voices until it has its own page.
- E235's photo is the chorus only (the verse page is missing). E245: the page's melody differs from the sheet's in bars 7 and 22
  (page G4 on the half note, sheet E4): waits for a decision. E199 still lacks its second page.
- E245 (2026-12-03): the printed page is right where hymnal.net's melody differs (bars 7 and 22 took the lower note of a chord:
  D4 for F4): the sheet's melody follows the page; voices from the page. E598 (31 bars) only shares the first 14 bars with
  E219's tune: it has its own scanner entry (v8) and needs its own tune code.

## 36. Seventh photo batch (2026-12-03)

- E199 (second page now there), E235 (verse page + chorus page: the reader wants the verse page first), E267, E287, E292, E303,
  E306, E307, E310, E325, E337, E340, E341, E345 and tune-mates, plus E598 (built the day before): 22 sheets.
- Curved pages (E303, E307, E337, E340, E341, E345): the reader loses the staff lines toward the right edge and its pitches
  drift 1-2 steps; helpers re-tracked the lines (a wrapper of the reader, not in the repo) and measured heads by hand. The
  reader also guesses the key signature wrong on some pages (E306: it assumed sharps, the page has flats; E345): check it first.
- Helpers: three at a time, the quota ran out twice with more.

## 37. Eighth photo batch (2026-12-03)

- E346, E362, E370, E384, E391, E396, E406, E431, E439, E452 and tune-mates E1300, E764, E1202, E644 (14 sheets). E398's page
  stops before the end (needs a second page). E653 has E384's tune with another melody (needs its own page).
- Still waiting in the scanner store (uploaded, not read yet): E468, E479, E484, E487, E506, E518, and E398 (incomplete).

## 38. Batch 9 (E468, E479, E484, E487, E506, E518 and E994)
- read_page/rp2 can take the clef and key-signature marks of system 1 as heads and lose the pickup; drop heads left of page x about 260 and read curved pages with a local staff fit.
- E456's chorus is a piano texture (the top line an octave above our melody); it does not map onto four voices and is left out.
- E506 bar 3: our sheet holds one note for 4 beats where the page has 2+1+1; the lower voices hold their chord.
- E1170: the printed hymnal sets another melody than hymnal.net's (same words, key and meter; the tune and the chorus rhythm differ from the
  first bar on). On the reader's word hymnal.net's tune stays on the sheet (the more commonly sung one) and the printed tune is set aside as
  a second tune of the hymn for the multiple-tunes feature, as E501 (with E1403). The photos stay in the scanner store; E1170 is out of SCANS.tsv.
- E1197: the printed hymnal sets another melody than hymnal.net's (F major, quarter notes; ours is E-flat with eighth-note runs). Decided 2026-12-05: hymnal.net's sheet stays; the printed tune is set aside as a second tune of the hymn for the multiple-tunes feature (like E501, E1170). E1197 is out of SCANS.tsv; the photos stay in the scanner store.

## 39. Summary of the printed-page scans project and its end (2026-12-02 to 2026-12-05)

**What it was.** The user photographed the printed hymnal's pages (phone page "Hymnal Page Scanner", an artifact; collection `scans`,
photos fetched by asset id). From each photo the four voices (alto, tenor, bass, and the soprano check) were read and put on our sheet,
so Original (untyped `<harm>`) and Medium (`type="medium"`) have the printed hymnal's voices; Easy is derived. 207 voices files live in
`pages/voices/<hymn>.py`; the hymns still listed in SCANS.tsv (39 on 2026-12-05) have no printed page and stay hymnal.net's sheet.
**The scanning is finished** (the last hymns are not in the printed hymnal any more).

**Pipeline (per hymn; run from tools/classicHymnsMigration, `nice`):**
1. `pages/check_page.py <h> <png...> --out <dir>`: does the page fit our sheet (OK / CHECK / WRONG HYMN?). Most flags are reader
   misses (whole and open notes, short notes beside stems, curved pages), not a different hymn: find out why before building.
2. A helper (Sonnet, up to three at a time) follows the protocol and writes `pages/voices/<h>.py` (`SHIFT`, `ALTO/TENOR/BASS` as `bar('...')`).
3. `pages/build_page.py pages/voices/<h>.py <h> [--write]` for the hymn and each tune-mate (same bar count or it asserts);
   `tools/polish_auto.py --take <h> ""`, copy the `polished.tsv` row to the mates; `tools/apply_polish.py --write`; `tools/fix_naturals.py --write`;
   `tools/written_accidentals.py --write`; `tools/low_alto.py`; `tools/mark_source.py --write`; remove the hymn from SCANS.tsv;
   `python3 tools/tie_voices.py --write` (repo root).
4. Web build into scratch, `tools/web/tests/levels.cjs` (passes on "all ok page errors: 0"), the review server
   (`tools/review_server.py`, old vs new side by side, the user listens), then merge.
Direct edits to the .mei survive a rebuild with build_page (it only adds voice layers); polish rows are later-wins in polished.tsv.

**Decisions made along the way**
- The scanned page is the authority: where it differs from hymnal.net's sheet (a rhythm, a note, a bar), the sheet follows the page.
  Batch 17 (2026-12-05) built six hymns that differ much: E1330 (two notes), E1335 (bars 5, 10, 15, 19), E1336 (bar 12; the ending is one bar
  shorter), E1337 (the page writes the verse once with two endings; our sheet keeps its 37 bars with the page's rhythms; the MIDI in
  res/raw still has the old rhythm), E1340 (the page's 37 bars: the refrain a second time with a first-time "thee." bar was added to
  our 33), E1346 (the page is in five parts: alto = treble staff's second head, tenor = its third, bass = the lowest bass-staff voice,
  the bass staff's upper moving line is left out; the tenor rests where the page has two treble heads). The user accepted all of them
  as recognisable to the singers and merged them ("we can accept all the scanned pages").
- Different printed tune: E501 (with E1403), E1170, E1197. hymnal.net's tune is the commonly sung one and stays on the sheet; the printed
  tune is **set aside for the multiple-tunes feature** (docs/FEATURE_MULTIPLE_TUNES.md, step 2: the tune switcher). The photos stay in the
  scanner store (collection `scans`, docs E501, E1170, E1197). E1170's bar-by-bar difference table was only in a session scratch.
- E1350 (chorus only, same tune as E324): the chorus of E324's voices was copied and E1350's words placed in; tempo 125 vs E324's 140 (not changed).
- Tempos set by the user in this stretch: E362 110, E398 90, E479 130, E639 130, E720 130, E871 120, E991 110, E1050 110, E1059 75,
  E1067 100, E1068 90, E1118 115, E1331 100 (bpm counts quarters; with multiple tunes one tempo per tune).
- Not done / for later: E653 has E384's tune with another melody and needs its own page (never scanned); E82, E91, E702 rests could be
  redone from the page; E1243's bar 7 holds a verse end and the chorus pickup in one bar (could be split).

**State.** All of it is merged on master (last merge ede385ef3, 2026-12-05). The web app and the Android assets show the new sheets only
after the deploy workflow, which runs from a separate session.

## 40. E1348 redone from the printed page (2026-12-12)

- E1348's voices had come from a MIDI that looked four-part (it was never on the photo list) and were wrong in about a third of the
  bars: the tenor and bass swapped or merged (bar 8: the tenor walks B-flat A G B-flat over a held B-flat and a low G; bars 12 and 13: the
  bass walks down C B-flat A G and B-flat A-flat G F under a held tenor B-flat), the alto E-flat and D-flat missing (bars 11, 13, 27, 29), a
  long chord where the page has moving quarters. Two photos (F major, like the sheet) read into `pages/voices/E1348.py`, built with
  `pages/build_page.py`, Original chords polished (polished.tsv) and Medium drafted again from them (`medium_draft.py`, `set_medium.py`).
- The reader (`pages/read_page.py`) named the pitches right but timed the voices by our melody, whose eighths the page does not have
  (bars 3, 15, 19, 31, 13 and 29): the rhythm and the lower-voice order were read by eye from its system pictures and from zooms of the touching
  heads. At the left edge of a curved page the same head reads a step lower (a C4 on a ledger line named B-flat): compare with its neighbours.
- The page's soprano differs from hymnal.net's melody in bar 14 beat 4 (page G4, hymnal.net A4); the sheet's melody was kept.
  Page 2's bars 29 and 33 have a half note and two quarters (or a half and two quarters) where hymnal.net holds a dotted half; the
  voices follow the page.
- A photographed hymn that was not on SCANS.tsv can still have a bad MIDI reading: when the reader finds errors in a sheet, a photo
  is the way to redo it.

## 41. More chords: Original named more fully, Medium keeps more, melody-fit chords (2026-12-12)

- The reader found the drafted Medium bland next to the four-part harmony. Two causes: the drafter dropped what the voices do (E990's
  voices change chord about 25 times, its Medium kept 7), and many settings truly stay on the home chord for bars (E939, E1045, E70,
  E291: a tonic pedal with neighbour notes), where hymnal.net's extra chords are its own reharmonisation, some clashing with the voices.
- What was done, on the reader's word ("name more chords, don't overdo it, an intermediate to expert pianist should still work with it";
  "melody-fit chords, sparingly, the music must stay recognisable"): see medium/README.md. Numbers: the Original gained about 800 chords
  in 268 polished rows (403 sheets with their tune-mates), every one a full chord of the voices on a beat; our Medium went from a median
  72% to 91% of hymnal.net's chord count; 798 melody-fit chords in 498 hymns (about one per affected hymn and line).
- Most polished Originals already named what the voices do: the voices are the limit, not the naming. The rest of the movement can only
  come from chords the voices do not have.
- Code review of the branch (2026-12-12) fixed, in medium_draft.py: `<space>` in a voice layer now keeps the time (287 sheets had voice
  notes read a beat early); `xml:id` is read (voice notes written natural were read with the key's flat or sharp); `m7♭5`, `Maj7` and
  `°7` are read and written as such (a Dm7♭5 had been dropped as a Dm, `C°7` written `C°`); the chord after a melody-fit chord is the
  Original's chord there (E335 bar 15 had the home chord over a B); a hand-made file is never redrafted without `--force`; overrides
  come before the fills. The three tools refuse sheets whose meter changes (not handled yet). Result: 72 Medium files changed, mostly
  `°` to `°7`; E420 bar 13 lost a misread A/E. A check of all 36,009 drafted Medium chords against the Original chord in effect finds one
  difference left (E929 bar 13 beat 4, E♭/G for Gm over the same bass).

## 42. Medium takes no chord the Original does not have (2026-12-12)

- The reader on the first bass walks (some copied from hymnal.net): "I can accept walks, but I cannot accept chord additions", naming
  E291's Em7. So the melody-fit chords are off and the hand-made walks were redone from the Original's chords: inversions only, a 7th
  may be dropped, not added (`medium_view.py --faithful`). Across all 1,332 Medium files only E929 bar 13 (E♭/G for Gm, the drafter; since the review of 2026-12-12 only E303 bar 12 is left, see medium/README.md)
  and three pilots differ from that.
- Two drafter gaps found on the way: in 6/4 it dropped every chord shorter than a dotted half (E1048 bar 3), now a half; and C to C7
  counted as no change (E250 bar 3, where the melody's B♭ needs the C7), now a change. Am7/G and Cmaj7/B keep their names (a 7th in the
  bass), A7/D-style pedals stay as the Original writes them.
- E745 had no tonic at the end: the last bar held the old sheet's A♭/E♭. Every hymn's Medium now ends on the Original's last chord.
- The reader: "the chorale style plays very low chords that sound distorted" (E745's last bars). music.js now applies low interval
  limits to every piano left-hand chord (clearLow): a third under C3, a fourth under A2, a second under E♭3 is opened up an octave;
  octaves of the bass and fifths stay.
- Then E448 was bare again ("lots of bars with no chords, they're just begging for bass walks"). The reader allows I-V-I and fifths, not
  new minor chords: two passes now give every drafted hymn inversion walks and a V in long stretches of I (medium/README.md).

## 43. The printed Chinese hymnal: C28, C39, C578 (2026-12-27)

- The book prints the staff with all four parts and the melody in jianpu above it: the digits check the soprano. The three pages' melodies
  are our sheets' note for note. Of the 788 C hymns 639 borrow a four-voice English sheet; the others are melody only. 65 of those have
  the melody of a sheet that has voices already (matched by script: listen before copying them), the rest want a page.
- `pages/check_page.py` works on these photos (OK for C28 and C39). `pages/read_page.py` does not: thirds of touching heads, the clef read as
  heads, curved line ends. What worked: each system cut in two halves, enlarged to about 1600 pixels a half, and read by eye against the
  staff lines at that place; then `build_page.py`, whose bar lengths and chord names show a slip at once.
- `build_page.py` writes no accidental on a note of the key. A reminder accidental of the page (C39 bar 6, the alto's C sharp after a C natural
  in bar 5) is put in by hand: `accid="s"` in place of `accid.ges="s"`. Look for them on every page.
- hymnal.net's C sheets have the page's fermatas already: look before adding any.
- In 3/8 and 6/8 the chords' places in `polished.tsv` and `medium/` count eighths; `build_page.py`'s first chord names count quarters (they are
  replaced by the polished ones).
- C578 has its own sheet again (3/8, from the page) and NS544, the same tune in 6/8, takes its voices (`pages/voices/NS544.py`); the
  MIDI's voices it had differed in six notes. Both at 60. NS544 keeps its Medium chords; C28, C39 and C578 have Medium from the Original's.
- A hymn without a sheet or a parent may still borrow one by its tune code (`findSheetByTune`), with its words in
  `sheetLyrics/<hymn>.json`. When it gets a sheet of its own, remove that file and point its translations' files at the new sheet.

## 44. Voices copied from another hymn's sheet: C113, C302, C622, C641, C643, C712 (2026-12-28)

- A Chinese sheet whose tune another voiced sheet has needs no photo: `tools/copy_voices.py <target> <source>` puts that sheet's voices,
  Original and Medium chords on it. The target keeps its melody, words, tempo and fermatas; its own chords are replaced.
- It refuses unless key and meter agree and the two melodies sound the same pitch at every moment of every bar. Comparing the steps of
  the pitches only (how the candidates were found) is not enough: look at bars and pickup too.
- Where the target holds a note that the source strikes again (C712 on E1077, more English syllables), the voices hold too.
- A tune that is only the source's chorus: `--from <bar>` (C643 on E1017 from bar 10); the chord in effect there is carried into bar 1.
- 58 more the same day, 64 in all. A source in another key is moved to the target's (C174, C315); a source that splits a bar at a line
  end is joined (C174 on E460_a1, whose stray D/A on the joined bar was left out of C174).
- Match candidates with the sounding pitches (key signature and accidentals carried through the bar): a first matcher that read only the
  written accidentals missed C174, C315 and C604.
- Real differences, left for the page: C385 (bars 10 and 11 against E379/E393), C450 (E1012), C617 (E562).

## 45. Five more from the printed Chinese hymnal: C47, C67, C68, C89, C90 (2026-12-28)

- All five sheets are lower than the page (B♭ for C, F for G, A♭ for A, G for B♭, C for D), on purpose: the printed keys are often too
  high for singing together. The sheet keeps its key and `SHIFT` moves the voices down, and the Key in the hymn's details names the
  sheet's key, not the book's (changed for the Chinese hymns with a sheet of their own on 2026-12-28).
- A semitone between the same letters (A to A♭) needs `STEPS = 0` in the voices file, or the notes are spelled a letter too low.
- A sheet's barlines may not be the page's (C47: a one-beat pickup the page does not have). The voices file then holds the page's bars and
  cuts them to the sheet's.
- Where the last chord has three notes on the bass staff, the tenor takes the one the chord needs (C89: the third).
- Read by eye from enlarged half-lines; the chords named from the four voices are the check (a misread note usually names a strange chord).

## 46. Eleven more from the printed hymnal: C107, C111, C114, C128, C136, C183, C189, C191, C195, C206, C239 (2026-12-28)

- All eleven melodies are the page's note for note. C114, C195 and C206 are in the page's key; the other eight are lower.
- Reading each system as two enlarged halves (one picture a system) was enough; only a few bass pairs needed a closer zoom.
- A scan for inner voices leaping a sixth or more, and for crossed voices, is a quick test of a reading: every one it raised was on the
  page.
- `polish_auto.py --take` with a bar's chords replaces the whole bar: a chord carried in the draft from the bar before is lost unless the
  new one starts with it (C206 bars 6 and 14). Give a bar its first beat again. It also redrafts from the sheet, so give all the hymn's
  corrected bars every time.
- A sharp or natural on the melody's beat usually means the chord there is right as drafted: `medium_view.py --check` showed it (C206,
  `Am7/C` taken for a 6th and simplified).
- C189's second photo dots the last tenor and bass notes of a full bar: one beat in the sheet.
- Reminder accidentals (found by the reader, C107 bar 8): a sheet that only writes the signs a bar needs reads wrong beside the book,
  which prints a flat again in the bar after a natural. `tools/courtesy.py` writes them (build_page.py runs it; section 43's by-hand
  step is no longer needed). A sign the page prints for no reason (C107 bar 12, a natural on the tenor) is still added by hand.

## 47. Nine more from the printed hymnal: C243, C244, C253, C255, C273, C283, C293, C313 and page 242 (2026-12-29)

- All nine melodies are the page's note for note. C243, C255, C283 and C313 are in the page's key; C244, C253, C273 and C293 are
  lower.
- Page 242 is not four-part: an alto under the melody and a rolling left hand, no tenor. It is the hymnal's setting, so it counts as
  one of the four-part pages: C242 shows E1357's sheet, and the page went on that (`pages/voices/E1357.py`), in the sheet's D, a half
  step above the page's D-flat. E1357 keeps hymnal.net's chords as Medium. `build_page.py` writes invisible spacing, not rests, for a
  voice the page does not have.
- Where the page's bass staff holds a chord and runs a line above it (C283 bars 4, 8, 12, 16), the tenor takes the moving line.
- A photo may be upside down (C293's first page): turn it before reading, and in the reviewer too.
- A printed fill that only the alto sings (C255's triplets) shows its own 3 now.
- `polish_view.py` carries a sharp from one layer of a staff into the other, even to an earlier note: a chord check or a crossed-voice
  scan can then report a C-sharp bass where the page and the player have C (C283 bar 19). The sheet is right.
- The first note of a chorus on a downbeat gets its chord even when it is the chord already sounding (found by the reader, C273): without
  one the 副 box sits where that chord should be and the next chord reads as pushed aside. The drafter leaves a repeated chord out, so
  add it by hand in `polished.tsv` and `medium/` (done on C67, C137, C212, C253, C255, C273, C293, C463, C691, C734).

## 48. Fifteen more from the printed hymnal: C319 to C409, and E1359, E1356, E501 (2026-12-29)

- All melodies are the page's note for note. No sheet is higher than its page.
- Pages 339, 377 and 382 are the tunes of the English sheets their hymns show (E1359, E1356, E501), so the voices went on those.
- E501 was set aside (section 30) because the English book prints another tune for 501 (now E501_a1). Page 382 prints E501's own
  tune, so E501 has voices now; C413 and E1403 took them with `copy_voices.py`.
- C347's sheet writes the hymn in double note values, two bars to the page's one: its voices file is written as printed and halves it.
  The page also drops the last line an octave; the reader chose the page, so the melody (and alto) of bars 27-30 were lowered.
- A tie over a barline ('~' on a bar's last note) is now written; before, only ties inside a bar were (E1357 bar 11 had lost one).
- A sheet whose meter changes (C385) gets Medium from `medium_segments.py`, not `medium_draft.py`.
- `medium_draft.py` leaves out the repeated chord at a chorus's downbeat too (C353): check `medium/` for it after drafting.
- The reader reviews one sheet per tune: leave the sheets that took its voices out of the reviewer and give them the same corrections.
- A fermata that should be held: `<identifier type="requiredFermata">3</identifier>` on the sheet (C385: the held quarter sounds
  three beats, one 2/4 bar more).
- The fermata line and the tempo are set by hand in the sheet: after rebuilding a sheet from its copy before the voices
  (`git show`), put them back.

## 49. The last pages of the printed Chinese hymnal (2026-12-29)

- Voiced: C430 to C1002, and E1353 and BF69 (pages 476 and 773). C198, C444, C632 and C761 took their tune-mates' voices.
- C485 and C651 were completed from new photos of both pages.
- A voices file must cover the melody only up to its last note in the last bar: no rest after it.
- C512: bar 9's pickup was two plain eighths; dotted as printed, before the voices were added.
- C526 bar 13: the flat sign in the bass is read as a G-flat walking down (the note sits on the A line).
- C617 bar 2: the page prints no lower notes under two beats; the note before is held. C620 has up to five parts.
- A hymn's sheet is **not** always its `parent_hymn`'s. When its tune code differs from the parent's, the app skips the
  parent and opens a sheet with the same code (`find_sheet_by_tune` in `tools/web/build.py`, `HymnsDao.findSheetByTune`):
  C44 opens E187, C78 and C616 E198, C333 E928, C417 C413, C465 E436. All are the printed tunes. Before saying a hymn
  shows the wrong tune or lacks voices, take its sheet from the built web data (`sheetId` in `tools/web/dist/hymns/`).
- C44, C78, C333, C417, C465 and C616 then got sheets of their own from the printed pages (`pages/new_sheet.py`: melody from
  the voices file, words from the old `sheetLyrics` overlay). The pages differ from the English sheets: C333 is in 6/4 with the
  chorus barred a beat earlier, C465's second half runs its phrases in another order, C78 and C616 end a bar sooner, C417 has
  broken chords in the tenor.

## 50. Voices for other books' sheets of a voiced tune (2026-12-29)

- 43 sheets (CS, NS, CH, BF) took the voices of a voiced sheet with `copy_voices.py --keep-chords`: their own chords stay as
  Medium, so the default view does not change; Original shows the donor's voices and chords. Their Hard chords are gone (a
  sheet with voices has Original, Medium and Easy).
- `--differ N`: a bar whose melody differs by a passing note (CS246, CS742, CS808, CS811, CS513, CS613, CS626, NS1018). Look at
  the bar: no voice above the tune, and in a unison passage the alto must follow the new note (CS613 and CS626 bar 10).
- A bare fifth gets a major name from the voices: in a minor tune check it (CS613, CS626: F to Fm).
- Searching only the donors with a `pages/voices` file missed NS12 (C305 has copied voices): search every voiced sheet.
- The same day, 39 more (33 CS, 4 CH, 2 NS) took voices from any voiced sheet of their tune that fits note for note, English
  donors in the same key first.
- A review the same day found: `copy_voices.py` dropped a tie when it joined a repeated note (C205, CH66, CS410, CS423; fixed),
  an accidental carried across layers when the viewer changed the key (C273 bar 5, C283 bar 19; `spellOut` and `readBars` in
  `piano.js` carry it along its own layer now), and D flats over an A chord in NS235 and E1222 (written C sharp now).
