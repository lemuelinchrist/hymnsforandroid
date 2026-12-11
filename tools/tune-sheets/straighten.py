#!/usr/bin/env python3
"""Straightens one staff of a (wavy, hand-held) photo of a hymnal page and draws a pitch ruler over it (2026-12-07).
The page reader of print_heads.py assumes straight staves; on curved photos its pitches are off by a step or two. This warps the columns of one
staff so its five lines are horizontal, then draws a faint line at every step (lines and spaces) labelled with the note name, so the note heads can
be read by eye reliably.
usage: python3 tools/tune-sheets/straighten.py <page.png> <treble|bass> <y_from> <y_to> <x_from> <x_to> <out.png> [flats=BEA] [zoom=1.5]
  y_from..y_to must hold exactly one staff (with a margin for ledger lines)."""
import sys, numpy as np
from PIL import Image, ImageDraw
page, clef, ya, yb, xa, xb, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), sys.argv[7]
flats = set(sys.argv[8]) if len(sys.argv) > 8 else set('B'); zoom = float(sys.argv[9]) if len(sys.argv) > 9 else 1.5
img = Image.open(page).convert('L'); A = np.array(img); D = A < 128
H, W = D.shape
def lines_at(x):
    w = D[ya:yb, max(0, x - 20):x + 21]
    rows = [ya + i for i in range(w.shape[0]) if w[i].mean() > 0.88]
    g = []
    for r in rows:
        if g and r - g[-1][-1] <= 2: g[-1].append(r)
        else: g.append([r])
    c = [sum(a) / len(a) for a in g]
    best = None
    for i in range(len(c) - 4):
        s = c[i:i + 5]; sp = (s[4] - s[0]) / 4
        if 13 < sp < 28 and all(abs((s[k + 1] - s[k]) - sp) < 3 for k in range(4)):
            best = s if best is None or abs(sp - 18.5) < abs((best[4] - best[0]) / 4 - 18.5) else best
    return best
xs = list(range(xa, xb)); bot = {}; spv = {}
for x in xs[::3]:
    s = lines_at(x)
    if s: bot[x] = s[4]; spv[x] = (s[4] - s[0]) / 4
if len(bot) < 5: sys.exit('no staff found')
kx = sorted(bot); sp0 = float(np.median([spv[k] for k in kx]))
bots = np.interp(xs, kx, [bot[k] for k in kx])
# smooth
k = 25; pad = np.pad(bots, k, mode='edge'); bots = np.array([np.median(pad[i:i + 2 * k + 1]) for i in range(len(bots))])
ref = float(np.median(bots)); up = 5 * sp0; dn = 5 * sp0
oh = int(up + dn + sp0 * 4) + 1; top = ref - up - 2 * sp0
o = np.full((oh, len(xs)), 255, np.uint8)
for j, x in enumerate(xs):
    d = bots[j] - ref
    for i in range(oh):
        y = int(round(top + i + d))
        if 0 <= y < H: o[i, j] = A[y, x]
im = Image.fromarray(o).convert('RGB'); dr = ImageDraw.Draw(im)
L = 'CDEFGAB'; base = ('E', 4) if clef == 'treble' else ('G', 2)
for step in range(-7, 16):
    y = ref - step * sp0 / 2 - top
    li = L.index(base[0]) + step; l = L[li % 7]; ol = base[1] + li // 7
    nm = l + ('b' if l in flats else '') + str(ol)
    line = step in (0, 2, 4, 6, 8)
    col = (255, 0, 0) if line else (0, 130, 255)
    for x in range(0, len(xs), 6): dr.point((x, y), fill=col)
    if step % 1 == 0:
        for xx in range(40, len(xs), 160): dr.text((xx, y - 5), nm, fill=col)
im = im.resize((int(im.width * zoom), int(im.height * zoom)), Image.LANCZOS); im.save(out)
print('ok', out, im.size, 'spacing %.1f' % sp0)
