---
name: medium-chords
description: Use when the Medium chord level of the classic English hymns (E*, sheets with four voices) needs work - a hymn whose Medium chords sound bland, wrong or have long holds, adding bass walks, redrafting Medium after Original chords change, copying a hand-made Medium to tune-mates, or loading changed hymns in the local reviewer for the reader to compare. Covers the rules the reader set, the tools in tools/classicHymnsMigration/tools, and the checks.
---

# Medium chords for the classic hymns

Medium = the melody with simple chords made from the Original (four-voice) chords. The full how-to is at the top of
`tools/classicHymnsMigration/medium/README.md` ("How to work on Medium"); the rest of that file and
`tools/classicHymnsMigration/LESSONS.md` are the history of why. Read the how-to before changing anything.

## The rules, in short
- Only the Original's chords (inversions free; a 7th may be dropped, not added), the voices' own chord on that beat, or the key's
  1-5-1. Never a new chord, above all no new minor chord. No diminished or augmented chords at all.
- Walks are welcome (inversions, 1-5-1, a bass that steps into the next chord, best from a voice that walks).
- End on the home chord. Tune-mates get the same Medium. The melody note on a chord's beat is one of its tones.

## The loop
1. From `tools/classicHymnsMigration`: `python3 tools/medium_view.py <hymn>` to see a hymn bar by bar.
2. Drafted files: `medium_draft.py`, `medium_walk_ivi.py`, `medium_walk_invwalk.py`, `medium_fill_holds.py`. Hand-made files (any
   header without "draft from"): edit `medium/<hymn>.txt` by hand; single-bar fixes of drafted files go in `medium/overrides.txt`.
3. `medium_view.py --faithful` (nothing but E303 bar 12) and `--check` (compare the clash list before and after).
4. `set_medium.py <hymn>...` writes the chords into `app/src/main/assets/sheetMei/<hymn>.mei`.
5. Reviewer: build, `medium_review.py`, `review_server.py` as in the README; the reader checks on a phone (share the LAN address).

## Traps already found
- Sheets that change key are skipped by the drafter: make them by hand (E323, E879, E924). Sheets that change meter go through
  `tools/medium_segments.py` (stretch by stretch) instead of the one-meter tools.
- Walk passes must not touch hand-made files; `medium_fill_holds.py` does add to them (it only adds).
- A chord the four voices do not sound (an Original misprint, an augmented chord turned major) can slip in: the drafter now checks
  the voices; look at `--check` output and the voices in `medium_view.py`.
- The reader dislikes chords that make the harmony busy or "noisy": fewer, clean changes with a moving bass beat more chords.
