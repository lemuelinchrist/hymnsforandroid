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
