---
name: audio-transcription
description: Use when a recording (a YouTube video or an mp3) of a song should become sheet music, a melody MIDI or a lead sheet with words and chords, for example a song we have no sheet for; or when refining such a draft with the user's clues ("the first two notes are one quarter note"). Runs the tools/audio-transcribe pipeline on the GPU (Demucs, CREPE, Whisper, MMS_FA forced alignment, LilyPond).
---

# Transcribing a recording into a lead sheet

The scripts and their full description are in `tools/audio-transcribe/` (read its README first). This skill is the
workflow around them.

## Environment

- Python: `/home/lemue/venvs/transcribe/bin/python` (venv outside the repo; setup in the README). Check the GPU with
  `nvidia-smi` (RTX 5080, seen from WSL); PyTorch must be a cu128 build.
- Audio on Google Drive (`G:`) is not mounted in WSL: copy it in with
  `powershell.exe -NoProfile -Command "Copy-Item -LiteralPath 'G:\...\x.ogg' -Destination 'C:\...\temp\transcribe\<song>\source.ogg'"`.
- Work folder per song: `temp/transcribe/<song>/` (`temp/` is not tracked; the audio and stems are someone else's
  recording and must never be committed).

## First: the words

Before transcribing, **ask the user for the lyrics** (or which hymn it is), unless they already gave them. Known words
make the sheet much more accurate: Whisper mishears a choir ("Sunir and Irma" for "Senir and Hermon"), and every wrong
word puts syllables, and so notes, in the wrong place.
- A hymn in the app: its stanzas are in the database,
  `sqlite3 app/src/main/assets/hymns.sqlite "select no, text from stanza where parent_hymn='BF354' order by n_order"`
  (lines are split by `<br/>`). Search by a first line with `select _id, first_stanza_line from hymns where first_stanza_line like '%...%'`.
- Otherwise the user's text, or none (then Whisper's words, fixed in `words`).
Ask also how the song is built if it is not clear (one stanza? a chorus?): transcribe **one pass** of it, not the whole
recording; a part sung again only serves to check the first (repeats must agree).

**Writing the words down** (Lemuel's rules): follow the recording, not the corpus; **the first letter of every line is a capital**;
we add the commas and periods at the line ends; curly apostrophes (’); capital He/Him/His, Thy/Thee/Thou for the Lord. The
full list is in the `hymn-provisioning` skill ("Writing the lyrics of a new song").

## Steps

```sh
V=/home/lemue/venvs/transcribe/bin; T=tools/audio-transcribe; D=temp/transcribe/<song>
$V/python $T/prepare.py $D --url "https://www.youtube.com/watch?v=<id>"     # or --audio file.mp3
$V/python $T/crepe_melody.py $D
$V/python $T/lyrics.py $D                    # then read $D/lyrics.txt: where each line starts, the structure
$V/python $T/new_sheet_config.py $D --title "<title>"
#   edit $D/sheet.json: "lines" = the known words, one line each with its start from lyrics.txt ("end" on the last);
#   sections (one pass of the stanza; "repeat": 2 for a part sung twice); "hyphens" for names pyphen leaves whole
$V/python $T/align_words.py $D
$V/python $T/make_sheet.py $D                # sheet.pdf / .png / .musicxml / .midi
$V/python $T/show.py $D                      # bar by bar, to review
$V/python $T/grid.py $D <s> [<s> ...]          # the raw pitch per eighth, every stanza side by side: must agree with show.py
```

Look at `sheet.png` with the Read tool and review with `show.py`. `make_sheet.py` prints per section the syllables, how many
were placed and any lost (must be none).

Give the user: `sheet.pdf` (to read), `sheet.midi`, and say plainly what is uncertain (bars, why). Also convert the draft to `leadsheet.json` and start the lead sheet editor (`tools/lead-sheet-editor/`, see its README) if it is not already running, then give the user the `http://localhost:8777/?song=<song>` link so they can review and polish it by ear right away:
```sh
$V/python tools/lead-sheet-editor/from_musicxml.py $D        # sheet.musicxml -> $D/leadsheet.json (kept if it exists: --force)
python3 tools/lead-sheet-editor/server.py                    # in the background; http://localhost:8777/?song=<song>
```

**Correcting it together**: the user fixes notes by ear in the lead sheet editor (`tools/lead-sheet-editor/`), not in MuseScore.
From then on `leadsheet.json` is the sheet: the user's edits are saved into it, so do not run `from_musicxml.py --force`
over them. Read their `message` and note comments (`c`) there, see what they changed against the newest file in
`leadsheet.history/`, and make your own changes in the file (`server.dump`); the page shows them in blue. What the
user corrected by ear is a clue like any other: find why the pipeline had it wrong.

The editor also makes a **piano part** from the chords (the page's "Chords & piano"): a left hand (in the file `acc`, a
pattern such as `{"pat": "1 5 8 5", "rate": 2, "low": 36}`, a note's `lh` for a part of the song, and `left` once it is
written out as notes) and notes of the chord added under the melody (`rh`, such as `{"add": 1, "on": "beat"}`, a note's
`h` by hand): see the README. The logic runs under Node, so a pattern can be checked without the browser:
`node -e 'const M=require("./tools/lead-sheet-editor/music.js"), s=JSON.parse(require("fs").readFileSync(process.argv[1])); console.log(M.accompany(s).events.slice(0, 20))' $D/leadsheet.json`.
Beside `leadsheet.mei` (always the lead sheet alone, the one that goes into the app) the page then writes `piano.mei`
with both hands; the app's viewer does not read a second staff yet, so `piano.mei` stays out of `sheetMei/`.

**Before the sheet goes into the app** (`app/src/main/assets/sheetMei/<id>.mei`): the editor's `leadsheet.mei` is only the
music, so make it uniform with the other sheets (the BF473 sheet lacked all of this at first). Compare it with the
parent's or a neighbour's MEI:
- Every later stanza must be in `<back><div type="verses"><lg label="2."><l>…</l></lg>…</div></back>` before `</music>`
  (copy it from the parent hymn's MEI for a New Tune; the notes carry only verse 1). The viewer draws the stanzas below
  the notes from this block only, so without it a sheet shows just the first stanza.
- A 4/4 sheet has `meter.sym="common"` on `scoreDef` (shown as C; all other 4/4 sheets have it).
- One element per line like the other files, and every bar adds up.
- `<identifier type="source">Hymns For Android</identifier>` in `pubStmt`: the sheet is ours, so the viewer's footer says
  Hymns For Android instead of www.hymnal.net.

`python3 tools/lead-sheet-editor/finish_mei.py leadsheet.mei <id> <parent id> "<title> (New Tune)" [strike/two/half] > app/src/main/assets/sheetMei/<id>.mei` (the last argument: the piano part the user chose in the editor, from `acc.style` + `acc.rate`, which the sheet then starts with in Both hands and in the hymn page's Play; the tempo is `sheet.tempo`, written as `midi.bpm`). If the hymn has a chorus, then `python3 tools/lead-sheet-editor/mark_chorus.py <id> --write` puts the `(C)` label on its first note (all our own sheets need it)
does all of this (the editor itself now writes `meter.sym` and one element per line): the music from `leadsheet.mei`, the
subtitle, number and `<back>` stanzas from the parent's sheet, and it prints each bar's length to stderr.

## After the user corrects a sheet: learn from it

When the user has corrected a draft (`leadsheet.json`, the first file in `leadsheet.history/` is the draft), **compare the
two** before moving on, the way BF500's was: which notes lost or changed (onsets, pitch, octave), which chords. Group the
differences by cause (the same rule behind many), find the rule in the scripts and fix it, and **measure** the fix on the
corrected songs in `temp/transcribe/*/` instead of one song: `tune_chords.py` for chords (dump with `CHORD_DUMP`), and for
notes, run `make_sheet.py` on a copy of the folder and compare the onsets and pitches with the corrected sheet. What came
out of BF500 is in the README ("What the corrected sheets taught"): triads only, the octave range from the pitches,
`syllabify.py`.

## Finishing a song: into the app (what BF500 needed, 2026-11-17; do all of it, do not leave it for later)

When the user says the sheet is done ("import the sheet"), do every step in the same change:
1. **The key the user wants**: they may ask to move the song ("a little too low, set it to D"). Transpose `leadsheet.json` like
   the editor's **+ / −** does (notes `p`, chords with `M.trChord`, `key`; run it in Node on `music.js`), keep the old file in
   `leadsheet.history/`, and make the sheet from the transposed one. Then the app's sheet and the tune code agree.
2. **The sheet**: `leadsheet.mei` from `M.toMei(sheet)` (the editor writes it on every save; regenerate it after any change
   made outside the page), the app's header (title, subordinate title = the category, hymn id, `source` Hymns For Android),
   every bar adds up (only the pickup bar is short) -> `app/src/main/assets/sheetMei/<id>.mei`. A song with no parent has no
   `<back>`: all stanzas stand under the notes in the one pass.
3. **The database row** (`hymn-provisioning` "Every new song"): `key`, `time` (4/4), `main_category`, `verse` for a scripture song
   (BF500: `Psalms 137:1-6,`), and the **tune code**: the scale degrees (1-7, relative to the key's tonic) of the sheet's first
   16 notes, melisma notes included (BF500: `5511233423455345`); check `select _id from hymns where tune='<code>'` is empty.
   Edit `app/src/main/assets/hymns.sqlite`, then `cp` it to `sqlite/` and `.dump > hymns.sql`; `git diff sqlite/hymns.sql`
   shows only that row.
4. **The recording link (`link` table + `recordings.tsv`)**: when transcribing from a YouTube video (and that video is not already linked to the hymn), record it in both places in the same change:
   - **`link` table** (`sqlite/hymns.sql`, then `./gradlew :sqlite:importSql`): insert a `youtube` row with the clean URL (`https://www.youtube.com/watch?v=<vid>`, without `&t=...`), `n_order` (`1` if none exists), and `NULL` for `label` and `album` unless a known publisher/album applies (never store a personal channel name in `label`), and bump `SEQUENCE` (`link`) to `max(id)`.
   - **`tools/youtube-monitor/recordings.tsv`**: add a `linked` row with all 17 tab-separated columns (`<vid>`, `linked`, `<hymn_id>`, blank `link label`, blank `album / playlist` if hand-added so `ImportNycypcdYoutube.groovy` skips it without duplicating the DB row, `youtube channel`, blank `publisher / studio`, video `title`, blank `note`, `youtube`, `https://www.youtube.com/watch?v=<vid>`, blank `instrumental`, language e.g. `English`, `priority` `3`, blank `soundcloud url` and `link order`). Check if the same channel already has a row (e.g. `bKYQ2Aki-bw`) and place it right beside it.
5. **No MIDI.** **No new MIDI files** (Lemuel, 2026-11-21): the app plays a hymn's sheet itself (`SheetPlayer`, with the left hand the sheet starts with), so a MIDI is not needed and a tune-only MIDI without accompaniment is worse. Never add a `res/raw/m<tune>.mid`; a hymn with no MIDI file falls back to its sheet (a child without a tune of its own plays its parent's sheet). (BF541 and BF522 got one at first; BF541's was removed again.) `leadsheet_to_midi.py` stays only for listening or sharing a draft, never for `res/raw`.
6. Commit your own paths only (`git commit <paths>`), and tell the user the app and the web app need a new build.

## Lessons from BF474 (2026-11-19): when the first draft's melody has many mistakes

- **The forced alignment is the weak spot, not the pitch.** Its syllable times can be an eighth or two off, and it cuts held notes
  short into rests. When the user says "a lot of mistakes in the melody", skip the aligner: run `grid.py` with one time per
  stanza and `--bars 30` (a stanza of 8 lines is about 29 bars), take the **majority of the stanzas per eighth** (drop a stanza
  whose beat tracking drifted, and the last one if the recording ends), read the runs of equal pitch, and write the notes of
  `leadsheet.json` by hand from them. Lines that rhyme musically (1 and 3, 2 and 4) have the same rhythm: use that to settle doubtful notes.
- **The user's chord tip is a bar-line check:** every chord starts on beat 1 of a bar. After rewriting, check that each `ch` falls on a
  bar start (`(position - pickup) % 16 == 0`; sixteenths). A note that crosses a bar line is written as two notes, the second with
  `"tie": true`, so the chord can sit on it.
- **`leadsheet.json` units:** `d` is in sixteenths (an eighth = 2), `pickup` the first bar's length in sixteenths (0 = none), a rest has
  `"p": null`, a melisma note `"w": [""]`, a tied one no `w`. Keep the first draft in `leadsheet.history/` before overwriting.
- **The row may already exist** (a freed id such as BF474 had a row with no key, time or tune): update it, do not insert.
- **MIDI:** `leadsheet_to_midi.py` needs the venv's python (`pretty_midi`), not the system one.
- **New files must be `git add`ed** before `git commit <paths>`.
- **Piano part the user chose:** the left hand is `acc` in `leadsheet.json` (the user calls it "the left hand"; `rh` is notes
  added to the right hand and is often absent). Pass it to `finish_mei.py` as `family/kind/rhythm` from `acc.style` + `acc.rate`
  (0 = `held`, 8 = `half`, 4 = `beat`), so the sheet starts with it in Both hands and in the hymn page's Play. The tempo is `sheet.tempo`.

## Lessons from BF155 (2026-11-24): a waltz, a lost note, stanzas that do not fit one tune

- **Find the metre before trusting the draft.** Print each syllable's position in tracked beats: lines of 12 beats with the
  syllables on every third beat are 3/4 (`"beats_per_bar": 3`; chords then come one per bar), not 4/4.
- **CREPE can lose a held note where the choir sings in parts** (confidence under 0.5: "so" was D♯5 in every chorus, written
  C♯5). Check held notes with low confidence against a CQT of the vocals stem with the harmonics folded (a pitch's own bin
  plus its octave and twelfth): it showed D♯5 in all four passes.
- **A low note may be real.** Before calling A3/G♯3 an octave error, look for its fundamental and third harmonic (A3 with
  E5) in the vocals stem; the stanza really went down to G♯3.
- **A line after a breath:** its `start` in `lines` must be before the breath ends, or the aligner's window starts too
  late and puts the first syllable on the next note ("Who" on B3 after a breath came out on the A4 of "loves").
- **Stanzas with different syllable counts** (BF155: 23, 32, 30, each with its own turns of the tune) cannot share one
  line of notes: write stanza 1 and the chorus, use the other passes as checks where the words line up, and ask the
  user how the other stanzas go on the sheet.

## Reviewing without ears

The model cannot listen, so check the draft against itself:
- **Repeats must agree.** A part sung twice (a verse repeated, a line sung again) should give the same notes both times;
  where they differ, one is wrong. Compare the bars with `show.py`.
- **Syllables on notes**: almost every note of a hymn carries one syllable; many melisma notes (`_` in `show.py`) in a
  line mean the alignment or the note cutting is off there.
- **The tuning line** `crepe_melody.py` prints: tens of cents means an old or sunk recording; it is taken out.
- **Raw data** for one spot: notes of the melody MIDI, `pitch.npz` (time, f0, confidence every 10 ms), `beats.npy`,
  `syllables.json`. A short Python look at 2-3 seconds around the bar usually shows the cause.

- **A hymn with several stanzas: every stanza is a repeat.** Run each stanza through align and make_sheet (its words
  as `lines`, its seconds as sections) and compare the bars; a per-syllable look at `pitch.npz` in its raw octave,
  against `beats.npy`, shows what the passes agree on. Put what the majority says into the section's `fix`.
- **A part whose raw pitches are steadily outside the scale** (G sharp, D sharp in a D major song) is in another key,
  not sliding: give the section its own `key`, `mode`, `scale`.

## Using the user's clues

The user listens and gives clues like "the first two notes are eighths but it is one quarter: 'Christ' is the G quarter,
'is' the C quarter". Do not only patch that note: find **why** the pipeline got it wrong in the raw data, fix the rule
in the script, re-run, and check the other places the rule touches (repeats must still agree). Examples so far:
- Two eighths for one quarter → CREPE's pitch wobbled a semitone for 50 ms inside the note and the note cutter split it.
  Fixed: smooth the pitch, join parts under 70 ms, start a same-pitch note only at a break in the voice.
- Words on the wrong notes → Whisper's word times drift. Fixed: forced alignment (MMS_FA) per syllable.
- G♭/E♮ in a C minor line → slides into the next note. Fixed: `scale` in sheet.json.
- Octave flips → brothers and sisters. Fixed: octave chosen per note for a smooth line inside `range`.
- Notes "all over the place", repeats disagreeing (F♯/G for one sung note) → the recording was 28 cents flat. Fixed:
  `crepe_melody.py` measures the tuning and takes it out.
- Passing slides and stray notes between the sung ones → notes are now made per syllable (`"notes": "syllables"`).
- Wrong words → for a hymn in the database, give its stanza as `lines` in sheet.json instead of Whisper's words, and
  only one pass of the stanza as the section (hence: ask for the lyrics first).
- Every bar line half a bar late (chords changing in the middle of each bar; the user: "the song starts at G, and the
  chord changes every four beats") → of the two offsets half a bar apart, the one with the long notes on beat 1 was
  taken. Fixed: the offset where the accompaniment changes across the bar line; long notes only as a tie-break.
- Chords flat (one chord for bars) or odd → the bar lines were a beat off and the bass stem silent (no bass player).
  Fixed: `"bar_offset": "auto"`, bass from the accompaniment's low register, melody and key as evidence; check with
  `CHORD_DEBUG=1`. Ask the user if the key sounds right (a song ends on its tonic, mostly).
- Notes an eighth early → a syllable's time is its first consonant's. Fixed: the note starts at the voice onset.
- A line's first word placed inside the line before ("Come" inside "mountains") → the alignment window reached back
  into the previous line. Fixed: a line's window starts after the previous line's last syllable.
- A chorus written with the wrong notes throughout (G/B/D/F sharp read as D major) → the chorus is in another key.
  Fixed: a section's own `key`, `mode`, `scale`.
- A held note cut in two an octave apart → the tracker went from the brothers to the sisters. Fixed: an octave jump
  inside a syllable is one note.
- A passing note the user hears but the sheet lacks (an E between F sharp and D sharp) → shorter than `melisma_s`, so
  dropped as a slide; if it is there in every repeat it is a note: put it in with the section's `fix`
  (`"then"`: a second note on the syllable's second half).

- Line starts an octave too high (C5 B4 written for a sung C4 B3 that leaps up to A4) → the octave rule smoothed away a
  real leap. Fixed: `"octave": "sung"` in sheet.json; see the next section.

## Before giving the sheet: check it against the raw pitch of every stanza

Do this on the first draft, not after the user says the notes are wrong ("We Rest on Thee": the first sheet had every
low line start an octave up, and the stanza comparison had not shown it, because all four stanzas went through the same
rules and so agreed with each other in the same error). `show.py` on each stanza compares the pipeline with itself;
`grid.py` compares it with the recording:

```sh
$V/python $T/grid.py $D 6.07 42.59 79.00 115.82    # one time per stanza: the same sung beat in each (from syllables.json)
```

It prints, per half bar and per eighth, CREPE's pitch in its raw octave and the strongest pitches of the vocals stem,
for each stanza. It uses neither the words nor their alignment. Read it against `show.py`, bar by bar:
- **Octave.** A note the grid has an octave away from the sheet (B3 against B4) is the octave rule at work. Decide which
  it is from the vocals stem: a sung B3 comes with F♯5 (its third harmonic), and when the next note is A4 with no A3
  under it, one voice really leaps. One voice, no doubling → `"octave": "sung"` (and a `range` that reaches the low
  notes). Brothers and sisters an octave apart → leave the rule on.
- **An eighth the sheet does not have.** A pitch that fills an eighth in most stanzas but is missing in the sheet is a
  note under `melisma_s`: a pickup of two eighths on one syllable (D4 C4 before the B3), a line's last syllable falling
  a step (A then G), a turn (F♯ then G). Put it in with `"then"` in the section's `fix`. "B4/A" in one eighth is a
  short note or a slide, not a second eighth.
- **Syllables an eighth late or early.** Where one stanza's `show.py` has a line's notes one eighth off from the grid
  and from the other stanzas (a long first note, the rest squeezed), the alignment slipped a syllable: `"shift"` them.
- **Lengths.** A long note followed by a pickup: the grid shows how many eighths each really has (a quarter and a
  two-eighth pickup, not a dotted quarter and one eighth).
- **A repeat that is not the same.** Lines sung again may start or end differently (the second time like another line;
  an ending on the tonic instead of the second). If every stanza does it, it is the tune: write the lines out, no
  `repeat`.
- **A note split between two pitches in the stanzas' vote** (2 against 2): print the pitch every 40 ms inside that
  syllable in each stanza; it usually is a slide or a turn that all stanzas sing alike, cut differently.
- **The first bar line.** The bar line is where the chord changes, not where the long notes are. Look at the chords
  per half bar (`CHORD_DEBUG=1`, or the accompaniment's root per half bar): a chord that lasts four beats starts on
  beat 1, so the first of those half bars begins a bar ("We Rest on Thee": G from "rest" for four beats, then A minor
  from "Shield" for four, so the bar line is before "rest" and only "We" is the upbeat). The word stress agrees with
  it more often than the note lengths do ("We REST on Thee, our SHIELD"): a long note at the end of a line may well sit
  on beat 3. `"bar_offset": "auto"` now decides this way and prints `by chord changes` with both numbers; when it
  prints `by held syllables` the harmony did not say, so tell the user the bar lines may be half a bar off. The beat
  tracker's phase differs from stanza to stanza, so the offset number of one stanza is not the next one's.
- **Chords are plain triads on beats 1 and 3, and they repeat.** Every chord change in six corrected songs fell on beat 1 or
  3 (so a change at any other place is a mistake), the corrected sheets had no sevenths, but only because the user had not added any: the pipeline
  finds triads and adds the 7th to the dominant (V) by default (`"dominant_sevenths": false` to turn off); the user adds the
  rest (a 7th on minor chords is common too), and the progression of one stanza returns in the others (BF489: all 48 half bars, BF500: stanzas
  1, 2, 4 for 7 of their 8 bars). After the draft, compare the chords of each stanza with the first: where they differ and the
  melody is the same, take the first stanza's (the editor copies them: Ctrl C / V), and tell the user where a stanza's last
  line really goes elsewhere (BF500's "To sing the songs of Zion").
  Known weak spot: a bar whose melody has non-chord tones (D E F over G/F#) comes out as the minor chord of the melody (Dm).
- **Chords.** `CHORD_DEBUG=1` scores close together and a chord foreign to the key (A7 in G major) with no sign of its
  third in the accompaniment: prefer the key's chord (`"chord_weights": {"key": 0.6}`) and tell the user the chords
  are weak.

Then say in the report what the stanzas agree on and what stays open (slides, sixteenths the eighth grid cannot write).

**When the user hears another note than the sheet has**, look at every voice, not only the tracked melody: a CQT
(librosa, 36 bins per octave, averaged per half beat from `beats.npy`) of the vocals stem, of `other.wav` and of
`source.wav` at that spot, in each repeat. It shows whether a second voice sings the note, whether it is the
accompaniment's (a guitar holding the third above the voice), or whether the pitch tracker dropped it. Say what the
recording shows either way, and leave the choice to the user's ear.

A clue that is a one-off (a word misheard, a section limit, one note's pitch or start: the section's `fix`) goes into
`sheet.json`. Last-mile corrections the rules
cannot reach are best made by the user in MuseScore on `sheet.musicxml`.

## Traps

- music21 caches parsed files: `show.py` parses with `forceSource=True`, or it may show an older sheet.
- `pkill -f yt-dlp` kills your own shell if its command line contains "yt-dlp": use `pkill -f "[y]t-dlp"`.
- Whisper calls `ffmpeg` by name: `lyrics.py` links imageio-ffmpeg's binary into the venv's `bin/`.
- python-ly's MusicXML export loses the lyric text and turns chord names into a second part: `make_sheet.py` exports the
  melody alone and puts the words and chord symbols back with music21. Keep it that way.
- Basic Pitch was tried first (polyphonic, noisy on a choir); CREPE replaced it. Basic Pitch needs TensorFlow or the
  ONNX model and `--no-deps` installs; not in the requirements any more.
- YouTube auto-captions often do not exist for music; Whisper on the vocals stem is the way to the words.
- A sheet transcribed from someone's recording is a derivative of their arrangement: ask the user before anything goes
  into the app.
