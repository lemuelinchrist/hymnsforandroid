#!/usr/bin/env python3
"""Is this photo the right hymn's page, and the whole of it? usage: python3 pages/check_page.py <hymn> <page.png>... [--out DIR]

Reads the photo with read_page.py and lines its top treble notes up with our sheet's melody. One line per hymn:
  OK                    nearly every melody note found, the top notes right
  CHECK                 a few melody notes not found (often whole notes, which have no stem: the reader skips them)
  END MISSING           the last melody notes are not on the photo: a second page?
  START MISSING         the first ones are not: the first page?
  WRONG HYMN?           the notes do not follow our melody: another hymn, or another tune of it (a page with two tunes:
                        crop the one that is ours and check again)
"""
import os, sys, io, contextlib, tempfile
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
CM = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = [os.path.abspath(p) for p in sys.argv[2:] if not p.startswith('--') and p != OUT]
sys.path.insert(0, os.path.join(CM, 'pages')); sys.path.insert(0, os.path.join(CM, 'tools')); os.chdir(CM)
import read_page as R
h, paths = sys.argv[1], ARGS
out = OUT or tempfile.mkdtemp(prefix='check_page_')
os.makedirs(out, exist_ok=True)
with contextlib.redirect_stdout(io.StringIO()):
    r = R.read(h, paths, out)
mel = [n for b in r['bars'] for n in b[2]]
cols = r['cols']; shift = r['shift']
matched = [c for c in cols if 'mel' in c]
same = 0
for c in matched:
    tr = [hd for hd in c['h'] if hd['staff'] % 2 == 0 and hd.get('p') is not None]
    if tr and max(hd['p'] for hd in tr) + shift == mel[c['mel']][2]: same += 1
got = sorted(c['mel'] for c in matched)
lost = sorted(set(range(len(mel))) - set(got))
# where the lost melody notes are: a run at the end or the start = a page or a system missing
tail = 0
for i in range(len(mel) - 1, -1, -1):
    if i in lost: tail += 1
    else: break
head = 0
for i in range(len(mel)):
    if i in lost: head += 1
    else: break
systems = sum(len(p.staves) // 2 for p in r['pages'])
extra = len([c for c in cols if 'mel' not in c and any(hd['staff'] % 2 == 0 for hd in c['h'])])
pitch_ok = same / max(1, len(matched))
verdict = 'OK'
mid = len(lost) - head - tail
if pitch_ok < 0.8 or mid > 0.2 * len(mel): verdict = 'WRONG HYMN?'
elif tail >= 4: verdict = 'END MISSING (second page?)'
elif head >= 4: verdict = 'START MISSING (first page?)'
elif len(lost) > 2: verdict = 'CHECK'
print('%-6s %-28s melody %d notes, found %d (top note right %d%%), lost %d (start %d, end %d); systems %d; page key %s shift %+d; treble columns off the melody %d' % (
    h, verdict, len(mel), len(matched), round(100 * pitch_ok), len(lost), head, tail, systems, r['ksig'], shift, extra))
