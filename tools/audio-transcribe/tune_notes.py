"""Measures make_sheet.py's notes against the sheets the user corrected by ear, to check a change to the note rules on
every corrected song instead of one.

usage: tune_notes.py [<song dir> ...] [-v]      (default: every temp/transcribe/* with leadsheet.json and syllables.json)

For each song: make_sheet.py with NOTES_DUMP (the notes it would write, nothing else is written), then the sung syllables
of the draft are matched with the corrected leadsheet.json by their words (difflib: stanzas the user wrote out or left
out drop out of the match). A corrected sheet may be in another key (moved by the user), so the most common interval
between the two is taken as the transposition. Per matched syllable it counts:
  octave   the pitch an octave (or two) off            pitch   another pitch
  turn-    the corrected sheet has more melisma notes on the syllable (a short turn the draft lost)
  turn+    the draft has more (a slide written as a note)
-v lists every disagreement. Compare the totals before and after a change: the user's corrections are the truth, but
some are taste (a melody simplified), so look at what moved, not only at the sum."""
import json, os, re, subprocess, sys, difflib, collections, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NAMES = 'C C# D Eb E F F# G Ab A Bb B'.split()
nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
norm = lambda w: re.sub(r'[^a-z0-9]', '', (w or '').lower())


def corrected(song):
    """[(syllable, pitch, melisma notes after it)] of leadsheet.json"""
    out = []
    for n in json.load(open(song / 'leadsheet.json'))['notes']:
        if n.get('p') is None or n.get('tie'): continue
        w = (n.get('w') or [None])[0]
        if w: out.append([norm(w), n['p'], 0])
        elif w == '' and out: out[-1][2] += 1
    return out


def draft(song):
    f = tempfile.NamedTemporaryFile(suffix='.json', delete=False); f.close()
    r = subprocess.run([sys.executable, str(HERE / 'make_sheet.py'), str(song)], env={**os.environ, 'NOTES_DUMP': f.name},
                       capture_output=True, text=True)
    if r.returncode: sys.exit(f'{song.name}: make_sheet.py failed\n{r.stderr[-2000:]}')
    out = []
    for s, e, p, lab, mark in json.load(open(f.name)):
        if lab: out.append([norm(lab.replace(' --', '')), p, 0])
        elif out: out[-1][2] += 1
    os.unlink(f.name)
    return out


def compare(song, verbose):
    a, b = draft(song), corrected(song)
    sm = difflib.SequenceMatcher(None, [x[0] for x in a], [x[0] for x in b], autojunk=False)
    pairs = [(a[blk.a + k], b[blk.b + k], blk.a + k) for blk in sm.get_matching_blocks() for k in range(blk.size)]
    if not pairs: return None
    shift = collections.Counter(y[1] - x[1] for x, y, _ in pairs).most_common()
    pc = collections.Counter((y[1] - x[1]) % 12 for x, y, _ in pairs).most_common(1)[0][0]
    t = next(s for s, _ in shift if s % 12 == pc)   # the transposition: the commonest exact interval of that class
    c = collections.Counter(matched=len(pairs), syllables=len(b))
    for x, y, i in pairs:
        dv = y[1] - x[1] - t
        kind = None
        if dv and dv % 12 == 0: kind = 'octave'
        elif dv: kind = 'pitch'
        if kind: c[kind] += 1
        if y[2] > x[2]: c['turn-'] += 1
        if y[2] < x[2]: c['turn+'] += 1
        if verbose and (kind or y[2] != x[2]):
            ctx = ' '.join(z[0] for z in a[max(0, i - 2):i + 3])
            print(f'  {song.name:9} #{i:<3} {x[0]:10} draft {nm(x[1] + t):4}+{x[2]}  corrected {nm(y[1]):4}+{y[2]}  {kind or ""}  ({ctx})')
    return c


def main():
    args = [a for a in sys.argv[1:] if a != '-v']; verbose = '-v' in sys.argv
    songs = [Path(a) for a in args] or sorted(p for p in (ROOT / 'temp/transcribe').iterdir()
                                              if (p / 'leadsheet.json').exists() and (p / 'syllables.json').exists())
    tot = collections.Counter()
    for song in songs:
        c = compare(song, verbose)
        if c is None: print(f'{song.name:9} no syllables matched'); continue
        tot += c
        print(f"{song.name:9} matched {c['matched']:3}/{c['syllables']:3}  octave {c['octave']:3}  pitch {c['pitch']:3}  "
              f"turn- {c['turn-']:3}  turn+ {c['turn+']:3}", flush=True)
    print(f"{'total':9} matched {tot['matched']:3}/{tot['syllables']:3}  octave {tot['octave']:3}  pitch {tot['pitch']:3}  "
          f"turn- {tot['turn-']:3}  turn+ {tot['turn+']:3}")


if __name__ == '__main__':
    main()
