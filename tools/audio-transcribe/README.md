# Audio transcription: a lead sheet from a recording

Turns a recording of a song (a YouTube video or an audio file) into a draft lead sheet: melody, words under the notes,
chord symbols. It is meant for songs we have no sheet music for (for example a recording on a channel whose song is not
in the hymnal yet). The result is a **draft to check by ear**: on the first song tried (NYCYPCD, "Christ Is Everything for
God's Building", a choir with brothers and sisters and a band) it was about 90-95 % right before corrections.

Every step runs on the GPU (an RTX 5080 here; PyTorch needs CUDA 12.8 or newer for it) and takes seconds per song.

## Setup (once)

```sh
python3 -m venv /home/lemue/venvs/transcribe          # outside the repo
V=/home/lemue/venvs/transcribe/bin
$V/pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
$V/pip install -r tools/audio-transcribe/requirements.txt
```

LilyPond (`/usr/bin/lilypond`) engraves the sheet. The models download on first use (Demucs, CREPE, Whisper turbo
1.5 GB, MMS_FA 1.2 GB) into the user's cache.

## Steps

A song gets its own work folder outside git, e.g. `temp/transcribe/<song>/` (the audio is someone else's recording:
never commit it). `D` below is that folder.

| # | Script | What it does | Writes |
|---|---|---|---|
| 1 | `prepare.py D --url <youtube url>` (or `--audio <file>`, optional `--roformer`, `--librosa-beats`) | downloads, converts, separates the stems (Demucs `htdemucs`; `--roformer` swaps `vocals.wav` to BS-RoFormer), tracks beats & downbeats (Beat This!, falls back to librosa) | `source.wav`, `stems/htdemucs/source/*.wav`, `beats.npy`, `downbeats.npy` |
| 2 | `crepe_melody.py D` | melody of the vocals stem with CREPE: a pitch every 10 ms, cut into notes | `midi/melody_crepe.mid`, `pitch.npz` |
| 3 | `lyrics.py D` | the sung words with Whisper (turbo) | `lyrics.json`, `lyrics.txt` |
| 4 | `new_sheet_config.py D --title "..."` | key (music21 key finder), sections from the pauses | `sheet.json` (edit it) |
| 5 | `align_words.py D` | forced alignment (torchaudio MMS_FA) of the words, a time per syllable | `syllables.json` |
| 6 | `make_sheet.py D` | the lead sheet | `sheet.pdf`, `sheet.png`, `sheet.ly`, `sheet.musicxml`, `sheet.midi` |

Checking: `show.py D [first bar] [last bar]` prints the sheet bar by bar (note, length in eighths, syllable, chord);
`grid.py D <seconds> [<seconds> ...]` prints the raw sung pitch per eighth for each stanza side by side (one time per stanza, the same sung beat in each), with the strongest pitches of the vocals stem: it uses neither the words nor the octave rule, so it shows what the sheet got wrong where all stanzas went wrong alike;
`check_by_ear.py D melody_crepe` writes a stereo file with the vocals left and the melody as a plain tone right;
`roll.py D <from s> <to s> melody_crepe` draws a piano roll (`roll.png`).
`triplets.py D` lists the half bars of `leadsheet.json` the recording may sing as a quarter-note triplet (three
onsets in two beats with a short first gap), for the ear: the sheet's eighth grid cannot write one. It is a list to
listen to, not a detector: on the 17 triplets of five corrected sheets it found 9 and flagged 14 other half bars of 301,
because singers put both rhythms in between (see its docstring). A figure flagged each time it comes back, or in both
passes of a repeated part, is the strong case (BF367: 7 times "King-dom of God").

Measuring a rule change: `tune_notes.py [D ...] [-v]` runs `make_sheet.py` (with `NOTES_DUMP`: it writes nothing into
the folder) on every song in `temp/transcribe/` the user corrected (`leadsheet.json`) and counts, per matched syllable,
octave errors, other wrong pitches and lost or extra melisma notes against the corrected sheet; `-v` lists them. Run it
before and after changing a note rule (`tune_chords.py` does the same for the chords).

## sheet.json

| Key | Meaning |
|---|---|
| `title` | title on the sheet |
| `midi` | the melody to use (`melody_crepe`) |
| `key`, `mode` | LilyPond key, e.g. `"c"`, `"minor"`; `"ees"`, `"major"` |
| `beats_per_bar`, `bar_offset` | 4 for 4/4, 3 for 3/4 (then one chord per bar); `bar_offset` `"auto"` (see below; it prints its choice) or the tracked beat the bars start on (0-3), to overrule it |
| `chord_weights` | overrides the chord evidence weights: `acc`, `bass`, `melody`, `key`, `change`, `change_mid_bar` (see `make_sheet.py`) |
| `scale` | pitch classes allowed (0 = C); a note outside moves to the nearest one (sliding singers). Minor keys keep the leading tone |
| `range` | MIDI range of the written melody (58-77 = B♭3-F5): every note's octave is chosen inside it, the line moving smoothly |
| `octave` | `"sung"`: keep every note in the octave it was sung in (one singer; a line that starts low and leaps up). Without it the octave is chosen for a smooth line, which is right for a choir in two octaves but lifts a low line start an octave |
| `words` | fixes for misheard words, `{"history production": "His reproduction"}` |
| `lines` | the known words in place of Whisper's, one line each with its start: `[{"start": 54.7, "text": "Come with me from Lebanon, my bride"}, ...]` (`"end"` on the last line); the start of each from `lyrics.txt` |
| `notes` | `"syllables"` (default with `syllables.json`): one note per syllable, see below; `"pitch"`: the older way |
| `melisma_s` | how long (s) the voice must hold a second pitch inside one syllable to write it as a second note (default `clip(0.42 * beat, 0.14, 0.26)`; 0.7 of it for a pitch the voice falls from into the main one, 1.2 for one it rises from, 2 for the slide into the next syllable's pitch) |
| `hyphens` | syllables pyphen gets wrong, `{"Lebanon": "Leb-a-non"}` (it leaves many names whole; a possessive `s'` is always kept on the last syllable) |
| `sections` | `[{"mark": "A", "t0": 17.0, "t1": 34.5, "repeat": 2}, ...]`, seconds of the recording; keep one pass of a part sung twice and mark it `repeat` |
| a section's `key`, `mode`, `scale` | a section in another key than the song's (a chorus in B major after a stanza in D major): the key signature changes there, and its chords and its scale follow |
| a section's `fix` | one-off corrections per sung syllable, counted from 0 in the section: `{"syl": 4, "pitch": 67}` (MIDI pitch; the octave is still chosen), `{"syl": 8, "shift": -1}` (its start, in eighths), `{"syl": 4, "then": 67}` (a second note of that pitch on its second half: a short turn every stanza sings but that is shorter than `melisma_s`). For what the other stanzas or the user's ear say against this pass |

## How it works, and why

- **Stems first.** The vocals stem (Demucs) is clean enough for a pitch tracker; the full mix is not.
- **CREPE, not Basic Pitch, for the melody.** Basic Pitch (polyphonic) on the vocals gave many notes from the other
  voices and the reverb; CREPE follows the strongest voice and gave a clean line with all the notes.
- **A note ends where the voice breaks.** A pitch wobble (vibrato, a scoop) inside a sung note is smoothed (median over
  90 ms, parts under 70 ms join their neighbour); a repeated note on the same pitch is recognised by the short break of
  the consonant between them. Cutting at every wobble wrote one quarter note as two eighths.
- **Forced alignment for the words.** Whisper finds the words but its word times drift by up to half a second; MMS_FA
  places the known words in the audio letter by letter, so each syllable has a time within about 0.1 s of its note.
  Syllables come from pyphen. When the words are known (a hymn in the database), give them as `lines`: Whisper's
  guesses then only matter for where the lines start.
- **One note per syllable.** A hymn sings almost every syllable on one note, so the notes are made from the syllables
  (`"notes": "syllables"`, the default once `syllables.json` exists): a syllable's pitch is the semitone its voice holds
  longest between its start and the next syllable, so the scoop into it and the slide out of it do not count; it gets a
  second or third note only where the voice settles on another semitone for `melisma_s` or more (less or more by where
  the pitch is, see "What 35 corrected sheets taught" below). Cutting the
  pitch line into notes first (`"notes": "pitch"`, the older way, then matched to the syllables by a dynamic programme)
  wrote passing slides and other voices as notes of their own: on "Come with Me from Lebanon" 82 notes for 59
  syllables, against 65 this way.
- **Tuning.** An old recording or a choir that sank can sit between two semitones (that one was 28 cents flat), and
  rounding then flips between them (F♯ and G for one sung note). `crepe_melody.py` measures the offset on the sure
  frames and takes it out (it prints it; near 0 for a recording in tune).
- **Octave and key.** A choir sings the melody in two octaves; the sheet writes one, and a held note on which the
  tracker goes from the brothers to the sisters (an octave jump inside a syllable) stays one note. Between notes, a
  raw interval up to a sixth is one voice and is kept as sung; a bigger one is taken as an octave jump of the tracker
  and smoothed. Out-of-key notes
  are almost always slides, **unless a whole part is out of key**: then the part is in another key ("Bend Me to Thy
  Will": stanza in D major, chorus in B major, written flat as G/B/D/F sharp snapped into D major until the chorus got
  its own `key` and `scale`).
- **All the stanzas, not one.** A hymn sings its tune once per stanza: transcribe one, then run the others the same way
  (their words as `lines`) and compare. Fast eighth notes differ from pass to pass (scoops); the pitch most passes
  agree on goes into the section's `fix`. The beat tracker can gain or lose a beat between stanzas, so `"auto"` bar
  offsets differ per pass: take the offset that puts the long notes on beat 1 and set it as a number.
- **Where the bars start.** `prepare.py` now runs **Beat This!** (ISMIR 2024) on the GPU (~0.5 s/song), writing both
  `beats.npy` (with skipped quiet beats interpolated and a `+40 ms` offset to align beat-attack times with sung vowels)
  and `downbeats.npy` (beat 1). When `"bar_offset": "auto"` and `downbeats.npy` is present, `make_sheet.py` reads beat 1
  directly from the downbeats inside the active sections. Without `downbeats.npy` (older folders or `--librosa-beats`),
  it falls back to the two-step chord rule: first the half-bar grid on which the accompaniment's chords are clearest,
  then of that grid's two offsets **the one where the chords change on the bar line** (long sung notes on beat 1 only
  as a tie-break). `BAR_OFFSET_CHECK=1 make_sheet.py D` prints the choice without making the sheet.
- **Chords**, one per half bar (so on beats 1 and 3: in six corrected songs every chord change fell there; in 3/4 one per
  bar, as halves of a bar of three would put changes on beat 2½), weigh four
  kinds of evidence: the accompaniment's chroma against major and minor templates (found as **triads**: scoring
  sevenths from the recording made G7, C7, E7, D7 out of plain chords; the **dominant (V) then gets its 7th** afterwards,
  `"dominant_sevenths": false` in `sheet.json` turns that off; other 7ths are added by the user in the editor);
  the bass (the bass stem, or the accompaniment's low register when there is no bass player: a
  silent stem scaled to its own maximum is only noise); the sung melody (chord tones on the beat count double); and the
  key (the key's own chords, then the secondary dominants; others need clear evidence). A Viterbi pass charges for
  each change, more inside a bar. `CHORD_DEBUG=1 make_sheet.py D` prints the best three per half bar to calibrate.
  The key and melody made the old "Bm" for Cm over B into G7. A slash chord still comes out as its triad.

### What the corrected sheets taught (BF500, 2026-11-17, and five earlier songs)

Comparing the first draft of "By the Rivers of Babylon" with the sheet after the user's corrections, and the chord
rules with six corrected songs (`tune_chords.py`):
- **Chords**: the grid was right (changes on beat 1 and 3), the names were not: scored sevenths (G7, C7, E7, D7 where the
  sheet has G, C, E, D) and minor look-alikes (Am for C, Dm for G). Triads scored better against the corrected sheets
  (57 % -> 76 % per half bar), **but those sheets had no 7ths because nobody had added any, not because the music has
  none**: so the pipeline finds triads and then adds the 7th to the dominant only (the user's rule of thumb: a 7th on
  dominants, possibly on minor chords). The weights hardly matter.
  A bar of G/F# (melody D E F over it) still comes out as Dm: the melody's non-chord tones pull it; check bars like that.
  **Repeats**: the chord progression repeats in most hymns (one sheet 100 %, another 88 %), but pooling the evidence of
  repeated phrases did not raise the accuracy, even with the right period (the errors repeat alike): use the repeats to
  copy chords across stanzas in the editor (Ctrl C / V) and to see where the draft disagrees with itself.
- **Octave**: the fixed range [58, 77] lifted the low G3 notes (two songs). `new_sheet_config.py` now measures the tracked
  pitches: a line inside G3-G5 is one singer (`"octave": "sung"`, range from the pitches); a line below the staff or
  wider than two octaves keeps the smooth-line rule. Onset+pitch agreement on BF500 went 75 % -> 80 %.
- **Syllables**: pyphen leaves "rivers", "Jerusalem", "Above" whole and cuts "Baby-lon" short, so a same-pitch syllable
  pair became one long note and the syllables after it slipped. `syllabify.py` cuts by vowel groups when pyphen finds
  fewer (ri-vers, Je-ru-sa-lem, A-bove, Ba-by-lon): onset 85 % -> 90 %, onset+pitch 80 % -> 85 %. A curly apostrophe
  was turned into a space ("Lord s"): fixed. The vowel count took the final e of "comes", "makes", "rule", "whole" for a
  syllable ("be-co-mes", "ru-le": an extra note, and the words after it an eighth late; BF367): a final e is silent
  also after a vowel + l and before an s (not after a hiss: pla-ces, nor in ta-bles); 23 of the 804 words of the
  transcribed songs changed, all to the right split.
  `align_words.py` turned a hyphen into a space, so "all-inclusive" came out as two words on the sheet ("all
  in-clu-sive") and its "hyphens" entry never matched: a hyphen between letters now stays (one word, cut there).
- **Still missed**: two sixteenths on one syllable (E F on "and", "us", "re-") come out as one quarter (shorter than
  `melisma_s`); a verse that has the tune of another verse should be compared with it note by note (the stanza
  repeats), and these are where the user's corrections went.

- **Triple time.** The beat tracker finds beats, not the metre, and `new_sheet_config.py` writes 4/4. When the lines
  last 12 beats and the syllables fall every third beat (BF155, "O Tide of love": lines four bars of 3/4, a chorus that
  starts three beats after a 4/4 grid would have it), set `"beats_per_bar": 3`.
- **Sections and the empty bar.** python-ly writes the `||` bar line between two sections as a bar of its own with no
  notes; `make_sheet.py` removes it from the MusicXML (it gave a bar of rest before the second section and put every
  chord after it a bar early).

### What the 6-song benchmark taught (BF279, BF281, BF352, BF355, BF585, BF624 — 2026-12-15)

Measured across 474 syllables in six corrected songs (no manual `fix` entries):
- **Beat This! beats + downbeats (+40 ms phase alignment + skipped-beat fill)** fixed half-time tracking (`BF624`: 81 ->
  158 BPM) and beat-1 detection (**4/6 -> 6/6** bar offsets right), raising exact onset+pitch agreement from **65.6 % ->
  80.2 %** (onset within an eighth: **87.6 % -> 97.5 %**; chords: **56.3 % -> 61.6 %**).
- **Beat-relative `melisma_s`** (`clip(0.42 * beat_s, 0.14, 0.26)`) replaces the fixed `0.25 s` threshold, which had
  been longer than an eighth note at 144-162 BPM (`BF352`, `BF355`, `BF624`).
- **No bar-crossing rest bridge**: `make_sheet.py` still closes short breaths inside a bar, but leaves a full-beat rest
  at the start of a new bar intact instead of stretching the previous line's ending into a fake bar-line tie.
- **Section octave normalization for `"octave": "sung"`**: shifts a whole section by ±12 if its median pitch sits
  outside `range` (fixing songs where a brother sings one section an octave below a sister's section: `BF355` pitch
  50 % -> 86 %).
- **BS-RoFormer (`--roformer`)**: tested as an optional vocal stem upgrade — clearly helped solo-vocal + acoustic
  guitar (`BF352` pitch 74 % -> 81 %, onset 61 % -> 71 %), but was mixed on choir/harmony tracks (`BF355`) and quiet
  passages (`BF624`), so `htdemucs` stays the default.

### What 35 corrected sheets taught (2026-12-20)

`tune_notes.py` on 35 songs the user corrected by ear (2,740 matched syllables), before -> after: octave errors
66 -> 46, other wrong pitches 266 -> 252, lost melisma notes 88 -> 80, extra ones 57 -> 58.
- **A pitch's runs were cut up**: a pitch passing between two semitones (47.6 rounds to B for 20 ms inside a C) or a
  few unvoiced frames split one sung note into runs each shorter than `melisma_s`. Blips under 30 ms are dropped and
  runs of one semitone with up to 80 ms between them joined.
- **Where a second pitch sits says what it is.** Labelled against the corrected sheets: a pitch held before the main one
  that the voice *falls* from (C into B, A into G) was a real note about half the time from 0.7 `melisma_s` up; one it
  *rises* from is a scoop more often (1.2); the last pitch of a syllable on the next syllable's pitch was a slide in 27
  of 30 cases between 1 and 2 `melisma_s` (2); a short turn after the main pitch (B flat-C-B flat, under 1) was a slide
  more often than a note, so it stays at 1 (add such a turn with a section's `fix` `"then"`).
- **Real leaps were smoothed away.** The octave rule chose the smoothest line, so a sung F-B flat-G (down a fifth, up a
  sixth) became a line a third apart an octave too high. Keeping raw intervals up to a sixth (a cost of 8 for changing
  one) fixed most octave errors; what is left is mostly whole phrases an octave off, and a `range` whose floor is
  above the melody (B flat3 for a line going down to F3 or G3: check the low notes against `range`). A lower default
  floor for choirs, and a soft floor, were both tried and made it worse.

## Known limits

- Rhythm is snapped to eighths: dotted rhythms and triplets need checking (`triplets.py` lists the likely triplets).
- Where voices overlap (call and answer, a descant) the line can jump between voices.
- A short instrumental part with no singing gives no notes; leave it out of the sections.
