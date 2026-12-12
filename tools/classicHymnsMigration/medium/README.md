# Hand-made Medium chords (pilot)

Medium = the melody with simple chords. These files are the Medium chords written by hand from the Original chords (the four voices'
own harmony), using the hymnal.net-style sheet only as a guide to how many changes a bar should carry. Where the two disagree on a chord,
the Original wins. One file per hymn, one line per bar: `bar: beat chord, beat chord`. A bar that is not listed has no chord of its
own (the chord before it holds). Lines starting with `#` are notes on why.

Apply with `python3 tools/classicHymnsMigration/tools/set_medium.py <hymn> ...`; it replaces only the `<harm type="medium">` chords of the
listed hymn and leaves the Original chords alone.

Rules used: each chord is the Original's chord at that beat; passing, neighbour and inversion-only chords are left out unless the bass
line leads into the next chord (then the slash bass stays); a secondary dominant and the ii-V-I of a cadence are kept; the number of
changes in a bar stays near what the sheet already has, and may go above it where the Original's harmony needs it.

## How to work on Medium (start here)

**The reader's rules** (everything below is the history of how they were reached):
- Every Medium chord is one of: the Original's chord in effect (any of its tones in the bass; a 7th may be left out, not added), the
  chord the four voices sound on that beat, or the key's V between or into I (1-5-1). No other added chord, above all no new minor
  chord (hymnal.net's Em7, Dm: "exactly why I wanted to avoid hymnal.net").
- No diminished or augmented chords at all (G♯° on the leading tone becomes the V7, E7/G♯; E+ is played as E where the voices have E).
- Walks welcome: 1st/2nd inversions, the 1-5-1, and a bass that steps into the next chord, best taken from a voice that walks (the tenor).
- Every hymn ends on its home chord; tune-mates (the same Original chords) get the same Medium.
- Clean four-part hymnal harmony, not noise; the melody note on a chord's beat (and every long note under it) is one of its tones.

**The files**: `medium/<hymn>.txt`, one line per bar (`7: 1 E/G♯, 2 D/F♯, 3 A/E`); `#` lines are notes. A first line `# <hymn>: draft from
the Original chords` marks a drafted file (the tools may rewrite it); any other header ("hand-made", "same tune ... as") is hand-made and
no tool touches it. `medium/overrides.txt`: hand corrections of single bars of drafted files (`E303 12: 1 G7`), applied by the drafter.

**The tools** (run from `tools/classicHymnsMigration`, under `nice -n 10`):
1. `python3 tools/medium_draft.py <hymn>...`: drafts from the Original (skips hand-made files, meter and key changes).
2. `python3 tools/medium_walk_ivi.py <hymn>...` then `python3 tools/medium_walk_invwalk.py <hymn>...`: the 1-5-1 and the inversion walks
   (drafted files only).
3. `python3 tools/medium_fill_holds.py <hymn>...`: one inversion or V in each bar that still has no chord of its own (hand-made files too).
4. Check: `python3 tools/medium_view.py --faithful <hymn>...` (must print nothing; E303 bar 12 is the known exception) and
   `--check` (melody clashes; compare before and after, a new one needs a look). `python3 tools/medium_view.py <hymn>` shows a hymn
   bar by bar (melody, bass, Original, Medium, master's Medium) for hand work.
5. `python3 tools/set_medium.py <hymn>...` writes the files into `app/src/main/assets/sheetMei/<hymn>.mei` (`<harm type="medium">`).

Sheets whose meter changes (E1355: 4/4, 3/4, 4/4; 20 hymns) are drafted by `python3 tools/medium_segments.py <hymn>...` instead of
steps 1-3: each stretch of one meter goes through the same passes on its own and the stretches are joined (its files say so in their
header; the one-meter tools leave them alone). `medium_segments.py --check <hymn>` (also what `medium_view.py --faithful` runs for them)
gives both checks under the hymn's bar numbers.

To hand-make a hymn: view it, write its file with a header that says what was done (no "draft from"), check, set_medium, and copy it
to its tune-mates with a `# <mate> (same tune and Original chords as <hymn>)` header.

**The reviewer** (the reader listens and compares on a phone):
1. A build of the base: `git worktree add /tmp/medium-base master`, then `python3 /tmp/medium-base/tools/web/build.py` (its
   `tools/web/dist`); a build of ours: `python3 tools/web/build.py`, then copy `tools/web/dist` aside (each build overwrites it).
2. `python3 tools/classicHymnsMigration/tools/medium_review.py <dir> --group "What to check first" <hymn>...` (from the repo root).
3. From `tools/classicHymnsMigration/tools`: `REVIEW_GROUPS=<dir>/order.tsv REVIEW_DIFFS=<dir>/diffs.tsv REVIEW_DIR=<dir>/answers
   REVIEW_OLD_LABEL="master" REVIEW_NEW_LABEL="New Medium" REVIEW_DIFFS_LABEL="Medium chords changed:" python3 review_server.py --old
   <base dist> --new <our dist copy> --port 8140`; share it as http://<this host's LAN address>:8140/. An alternate tune opens as
   `#/h/E1170?tab=sheet&sheet=E1170_a1`.

## Since 2026-12-12: more movement (the reader found the first drafts bland)

- `tools/enrich_original.py` first names more Original chords (polished.tsv, then `apply_polish.py --write`): a full chord the four voices
  sound on a beat (every voice a chord tone, the third present) that is another harmony than the chord in effect, or its first inversion
  held a beat; not a colour (G6 read as Em7/G, C to Am/C over one bass), not a neighbour chord over a held bass on a weak beat; one chord a
  beat at most. A diminished chord over its own root that no diatonic dominant explains (E1045's E♭° over the E♭ pedal) keeps its name.
- `medium_draft.py` now keeps every Original chord that lasts a beat or more (a dotted beat in 6/8), the slash basses, dominants and
  resolutions; it leaves out chords shorter than a beat and sevenths that are not dominant. Up to three changes a bar, or hymnal.net's count.
- Then, sparingly, melody-fit chords (`fill_static`): where Medium holds the home chord of a major hymn for a bar and a half or more, one IV,
  vi or ii goes on a bar's first beat in the middle of the stretch for half a bar (a bar in 3/4), when every melody note on its beats and
  every long note under it belongs to it; the home chord comes back after it. These are not in the voices: the file names them on a
  `# melody-fit chords` line. Not in the last two bars, not in minor hymns.
- Hand-made files (no draft header) are never redrafted: the ten pilots, E990, E16 with E539, E760, E1072, E1014, and E939 (written
  by hand with more melody-fit chords than the rule puts in, as the example of that way).

## Bass walks, by hand, from the Original's chords only (2026-12-12)

The reader's rule: walks yes, added chords no ("minor chords like this are exactly why I wanted to avoid hymnal.net"). So every Medium
chord is the Original's chord in effect, or the chord the four voices sound on that beat; only its bass may move to another of its tones
(an inversion: E♭/G, B♭7/D, D7/F♯), and a 7th may be left out but not added. `tools/medium_view.py --faithful <hymn>` lists any chord that
breaks this; `--check` lists the chords that clash with the melody (those left are mostly the Original's own appoggiaturas and suspensions; some are a passing note over a chord Medium holds longer than the Original); without a flag it
shows a hymn bar by bar (melody, bass, Original, our Medium, the old sheet). The melody-fit chords of `fill_static` are off (`--fill`
turns them back on); E939 is a draft again. The walks: where a chord holds a bar or more, its first inversion on the last strong beat
before the next chord when that bass steps into the next chord's bass (G G/B C, C C/E D7, B♭7 B♭7/D E♭). Hand-made this way: E745, E291,
E448, E250, E382, E457, E1058, E997, E1048, E309, E844, E698, E405, E301, E991, E320, E57, and the hymns that share their tunes.
Not changed: the pilots E30, E358 (a 7th) and E966 (A♭ for B♭m7/A♭ over the pedal), as they were made.

## Walks in every drafted hymn, and I-V-I (2026-12-12)

The reader, on E448 left bare: "maybe I can allow a 1-5-1 chord progression if it can help fill the gaps, but definitely not new minor
chords; 5ths are okay". So, after `medium_draft.py`, every drafted hymn goes through two passes (both keep the faithful rule, now with
the key's V or V7 allowed inside a stretch of I):
- `tools/medium_walk_ivi.py`: where the home chord holds two bars or more, one V (V7 when the melody has the 7th) for a bar in 3/4 and
  6/8, half a bar in 4/4, near the middle, in the inversion whose bass is a step from the I's bass (B♭/D or B♭/F under E♭), when every
  strong or long melody note under it is in V7 and the note it starts on is in V; then I again (I/3 when that is the step).
- `tools/medium_walk_invwalk.py`: where a chord holds a bar or more, its first inversion on the last strong beat before the next chord when
  that bass steps into the next chord's bass, the melody note there is one of its tones, and the Original has no other chord there.
Result: 370 V chords in 242 hymns, 1,976 inversions in 866 hymns. E448 is by hand (E♭ E♭/G B♭7/F E♭/G, B♭7 B♭7/D E♭, F/A into B♭7).

## No diminished or augmented chords in Medium; E601 the model (2026-12-12)

The reader: "for medium we can avoid diminished and augments ... keep it simple and do either 1-5-1, or 1st/2nd inversions or bass
walks". `medium_draft.py` now leaves a diminished chord out (the chord before goes on), except on the leading tone, where it is the
key's V7 (G♯° in A: E7/G♯); an augmented chord is played as its major chord (E+ as E). Then the two walk passes as before. Where the
melody has the chromatic note the diminished or augmented chord was for (59 beats, E1085's B♭ over D), it now passes over the plain chord.
E601, by hand, is the model: E/G♯ under the tune's E (I-V-I), A/C♯, and in bar 7 the tenor's own walk put in the bass, A G♯ F♯ E
(E/G♯, D/F♯, A/E: the voices' chords on those beats) into the E of bar 8; E7/D to A/C♯ (E D C♯) in bars 22-23.
The alternate-tune sheets (`*_a1.mei`) were not part of this pipeline then (they are since the next section).

## The empty-bar list by hand; alternate tunes (2026-12-12)

The 37 hymns where a fifth or more of the bars had no Medium chord (E1045, E1333, E231, E402, E844/E1022, E1326, E711, E1336, E57/E141,
E40, E570, E70, E347, E686, E451, E573, E687, E1018, E1030, E348, E58, E203, E363, E707, E1337, E229, E1205, E1286, E503, E513, E157,
E81_a1, E931, E974) are hand-made in E601's way: inversions of the chord in effect (1st or 2nd), the key's V between two I's, and a
bass that steps into the next chord, taken from the voices where they walk (E231, E402: the tenor's D C B; E348: the voices' D7/C).
Only the Original's chords, the voices' chords and the key's V; every file passes `medium_view.py --faithful` and adds no melody clash.
`medium_view.py --faithful` now also allows the key's V just before an Original I (1-5-1 into the I).
The 28 alternate-tune sheets (`*_a1`) are drafted and walked like the rest (no diminished or augmented chords left anywhere in Medium).
Two fixes in the tools: `medium_draft.py` keeps a downbeat chord that is followed by its own 7th (E♭ then E♭7: E1177, E1254, E949,
E503 bar 22 had lost the E♭), and the two walk passes leave hand-made files alone.

## E501's main tune: the printed hymnal's chords (2026-12-12)

E501's main tune has no voices (its MIDI is a broken-chord piano pattern), so its sheet is a lead sheet. Its chords are replaced, by the
reader's choice, with the chords of the alternate tune ("printed hymnal", E501_a1, A♭) taken down to G, with its inversions and more bass
walks (G B D, C♯ D into bar 9, D7/C to G/B, B7/D♯ to Em); bar 1 G and bar 4 C (not the alternate's Bm and D), bar 3 G then Dm7 into C
(the reader's 5-1-4). The melody stays; the sheet is now marked as made here (source Hymns For Android).

## Long holds: 82 more hymns (2026-12-12)

Every other hymn with 15% or more bars without a Medium chord of its own (82 hymns, 54 tunes). 15 are tune-mates of hymns already done
by hand (E855 = E601, E734 = E231, E1094/E1123/E1253/E271/E780 = E203, E1177/E1254/E949 = E503, ...) and take their files. The rest go
through `tools/medium_fill_holds.py`: in each held bar one chord, an inversion of the chord that holds or the key's V inside a stretch of
I, where the Original holds the chord and the melody note is a chord tone; the bass that steps into the next chord wins, and a chord
that would clash with the melody anywhere it sounds (not only on its own beat) is not taken. By hand: E457, E629, E374 (+ E610, E742,
E814, E979), E1292 (+ E1303, E292, E904), E529. Held bars without a chord of their own in these 82: 316 before, 53 after (bars where
no inversion fits the melody). `medium_walk_invwalk.py` can now be imported (its run is under `__main__`).

## The last held bars: 451 hymns (2026-12-12)

`medium_fill_holds.py` on every hymn that still had a bar with melody and no Medium chord of its own (451 hymns, 295 tunes, 660 such
bars, one or two in most): 470 filled, no new melody clash, every chord faithful; tune-mates came out the same. E252 (+ E419), the only
tune with a hold of three bars, by hand (C E G C under the held C). Left: bars where no inversion or V fits the melody.

## The review's fixes (2026-12-12)

A review of the whole branch found, and these were fixed:
- Sheets that change key (E323, E879, E924) were read in their first key: `load()` now reads the key bar by bar (`bars[i]['key']`,
  `keychange`) and an accidental written once in a bar now holds to its end (`pitch()` missed 8 such notes). The drafter skips these
  sheets like meter changes; the three are hand-made from the Original's chords (E924's walks A♭ G F G A♭, B♭ C♭ C kept).
- A new harmony on a strong beat is never dropped by the drafter, however short (E850 bar 10's Gm, E995 bars 3 and 7's F♯m/A).
- `medium_walk_ivi.py` put the return to I at beat 5.5 in 9/8 (E458, E787, E957): in odd meters the V lasts the bar.
- Medium chords that the four voices do not sound: an augmented chord is played as major only where the voices have its root, else the
  voices' triad (E1151 bar 6: Fm) or the chord before; a chord from outside the key over a diminished triad in the voices, or a 7th
  chord from outside the key with neither root nor fifth in the voices, is a diminished chord and goes (C♯7/E♯ in C: E1005, E1205,
  E1142); where the voices sound another full triad, theirs (E1105 bar 7: E♭ under the Original's A♭). A V of V without its root in
  the voices (E515's E7/B) stays. A chord's 7th stays when the melody sings it (E1046 bar 13's Am7). In a minor key (the last chord
  the relative minor) the leading tone's diminished chord is the V7 too. `medium_fill_holds.py` takes only chords the voices agree with.
- Tune-mates of hand-made hymns copied: E30 (E11, E865), E822 (E1169, E1272, E892, E903, E927, E943), E1198 (E1288, E886), E124 (E186,
  E277, E691, E836, E9), E358 (E125, E1299, E5), E157 (E606, E761, E763), E996 (E782). The pilots E30, E358, E966 now pass `--faithful`
  (E30 bar 3 has the Original's B♭m7 and E♭/B♭ the melody sings). Hand corrections in `overrides.txt`: E303 12 (G7 a beat early: the
  voices are B and F), E1305 29, E1158 9 (the Original's dominant sevenths), E1069/E1150 12-13.
- Left: `--faithful` lists only E303 bar 12; E1355 and E715 (same tune, meter changes) keep master's Medium, which differs.

## Sheets whose meter changes (2026-12-12)

The 20 sheets the one-meter tools skipped (E248, E286, E305, E337, E362, E379, E383, E393, E498, E506, E649, E715, E759, E777, E1071,
E1232, E1238, E1341, E1355, and E581's closing 3/2 bars) kept master's Medium until now. `tools/medium_segments.py` drafts them stretch by
stretch with the usual passes; `set_medium.py` now reads each bar's own meter. E1355 and E715 (one tune) come out the same. The melody
clashes left are the Original's own chords over passing notes and appoggiaturas, as elsewhere.
