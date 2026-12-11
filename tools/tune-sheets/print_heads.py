#!/usr/bin/env python3
"""Lists what a photo of a printed hymn page holds, bar by bar (2026-12-07; for the printed tunes that have no sheet of our own).

Uses the page reader of tools/classicHymnsMigration/pages/read_page.py (staves, noteheads, stems, dots, accidentals) but needs no
sheet: it prints, per system, the bars (found by their bar lines) and in each bar the columns of heads from left to right:
    x   T: e4h. e5q  | B: c3q
i.e. staff (T treble / B bass), pitch name in the page's key signature (accidentals in the bar are NOT applied: they are shown as
  b- # n before the head), h = half note or longer (hollow head), q = filled head, ^ stem up, v stem down, . dotted.
The rhythm is read by eye from the picture; this only gives the pitches. Also writes <out>/sysN.png with the heads labelled.

usage: python3 tools/tune-sheets/print_heads.py <page.png> [--out DIR]
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools/classicHymnsMigration/pages'))
sys.path.insert(0, os.path.join(ROOT, 'tools/classicHymnsMigration/tools'))
_argv = sys.argv; sys.argv = [_argv[0]]
import read_page as R
sys.argv = _argv

path = sys.argv[1]
out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
import inspect, textwrap
_src = textwrap.dedent(inspect.getsource(R.Page.heads))
_src = _src.replace("out = [hd for hd in out if hd['kind'] == 'filled' or hd['up'] or hd['down']]", "out = [hd for hd in out if hd['kind'] == 'filled' or hd['up'] or hd['down'] or hd['kind'] == 'hollow']")   # keep whole notes (no stem)
_ns = dict(R.__dict__); exec(_src, _ns); R.Page.heads = _ns['heads']
pg = R.Page(path); hs = pg.heads(); pg.hs = hs
for h in hs:
    if h['kind'] == 'hollow' and not h['up'] and not h['down']: h['whole'] = True
key = pg.page_key() or 0
alt = R.alters(key)
print('page', os.path.basename(path), 'staves', len(pg.staves), 'sp %.1f' % pg.sp, 'key signature', key, '(negative = flats)')
sp = pg.sp


def barlines(tk, bk):
    """x of bar lines of the system whose treble staff is tk and bass staff bk: a dark vertical run through all 5 lines of the treble staff"""
    xs = []
    W = pg.W
    for x in range(int(8 * sp), W - 2):
        L = pg.lines_at(tk, x)
        y0, y1 = int(L[0]) + 2, int(L[4]) - 2
        col = pg.d[y0:y1, x]
        if col.mean() < 0.97: continue
        # an up or down stem passes here only next to a head
        if any(abs(h['x'] - x) < 0.95 * sp and h['staff'] in (tk, bk) for h in hs): continue
        xs.append(x)
    groups = []
    for x in xs:
        if groups and x - groups[-1][-1] <= 3: groups[-1].append(x)
        else: groups.append([x])
    return [sum(g) / len(g) for g in groups]


for s in range(len(pg.staves) // 2):
    tk, bk = 2 * s, 2 * s + 1
    bl = barlines(tk, bk)
    mine = sorted([h for h in hs if h['staff'] in (tk, bk) and h['x'] > 6 * sp], key=lambda h: h['x'])
    first = next((h['x'] for h in mine if h['up'] or h['down'] or h['kind'] == 'hollow'), None)
    mine = [h for h in mine if first is not None and h['x'] >= first - sp]
    cols = []
    for h in mine:
        if cols and h['x'] - cols[-1][-1]['x'] <= 0.9 * sp: cols[-1].append(h)
        else: cols.append([h])
    items = [(c[0]['x'], 'col', c) for c in cols] + [(b, 'bar', None) for b in bl]
    items.sort(key=lambda t: t[0])
    print('--- system', s + 1)
    n = 0; line = ''; labels = []
    for x, kind, c in items:
        if kind == 'bar': print('   |'); continue
        n += 1; parts = []
        for stf, lab in ((tk, 'T'), (bk, 'B')):
            names = []
            for h in sorted([h for h in c if h['staff'] == stf], key=lambda h: h['y']):
                p_, l = R.pitch(h['step'], lab, alt)
                nm = l + {-1: 'b', 0: '', 1: '#'}[alt[l]] + str((4 if lab == 'T' else 2) + ((2 if lab == 'T' else 4) + h['step']) // 7)
                acc = {'flat': 'b-', 'sharp': '#', 'natural': 'n'}.get(h['acc'], '')
                names.append(acc + nm + ('w' if h.get('whole') else 'h' if h['kind'] == 'hollow' else '') + ('^' if h['up'] and not h['down'] else 'v' if h['down'] and not h['up'] else '') + ('.' if h['dot'] else ''))
            if names: parts.append(lab + ' ' + ' '.join(names))
        print('   #%d  %s' % (n, '   |   '.join(parts)))
        labels.append((n, c))
    if out:
        os.makedirs(out, exist_ok=True)
        im = Image.open(path).convert('RGB'); dr = ImageDraw.Draw(im)
        for n_, c in labels:
            xs = c[0]['x']
            dr.text((xs - 5, pg.lines_at(tk, xs)[0] - 2.6 * sp), str(n_), fill=(220, 0, 0))
        L0 = pg.lines_at(tk, 200)[0]; L1 = pg.lines_at(bk, 200)[4]
        im.crop((0, int(L0 - 3.2 * sp), im.width, int(L1 + 3 * sp))).save(os.path.join(out, 'sys%d.png' % (s + 1)))
