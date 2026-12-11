#!/usr/bin/env python3
"""Reads the alto, tenor and bass of a printed hymn page (a photo from the Hymnal Page Scanner) and checks itself (2026-12-02).

It does the parts of LESSONS section 28 that cost the most when done by eye, and lists only the places it is not sure of:
- staves: the five lines of every staff are found in strips across the page and followed along it (a page may curve a little);
  the staves pair into systems (treble, bass);
- noteheads: filled heads by opening the dark pixels (lines, stems, beams and slurs go), half notes by closing them first and
  keeping the blobs with a white hole inside; two or three heads that touch (thirds) are split by their height; a dot right of a
  head and the stems (up, down) are read too; an eighth's or sixteenth's flag (at the free end of another note's stem) is not a head;
- time: the top heads of the treble staff are matched with the melody of our sheet (which is the page's soprano), and that gives
  the page's key and its shift to our key, and a time for every column of heads; the columns without a melody note (a lower voice
  moving alone) get their time from their place between the matched ones; when two spellings fit equally (C with -2, C-flat with
  -1) the key signature printed at the staves' start chooses (one upright stroke a flat, two a sharp);
- voices: in the treble the top head is the soprano and the next the alto, in the bass the tenor and the bass; one head with stems
  both ways is two voices in unison; one head with one stem belongs to that stem's voice, and the other voice holds its note if it
  still lasts (a half note, a dot) or sings this note too;
- an accidental (a flat, natural or sharp before a head) is noticed, not read: the MIDI's notes at that time choose between the
  three, else it is a place to look at;
- checks: the soprano against the melody (a head a step off shows a misread line), every voice note against the notes the MIDI
  sounds at that time (most piano MIDIs still have the right harmony), the voices' ranges and crossings.

usage: python3 pages/read_page.py <hymn> <page.png>... [--out DIR] [--shift N]   (--shift: semitones from the page's key to ours, when the guess is wrong)
  prints the voices bar by bar in the page's key (the tables of pages/build_E66.py) and SHIFT, then the places to look at; DIR gets
  one picture per system with every head labelled (S A T B and its pitch: look at these first) and a zoom of each place to look at.
"""
import os, re, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(PROJ, 'tools'))
import add_voices as A, midi_to_sheet as M

LET = 'CDEFGAB'; NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
SHARPS = 'FCGDAEB'; FLATS = 'BEADGCF'
RANGE = {'S': (57, 84), 'A': (53, 77), 'T': (45, 69), 'B': (36, 62)}


def comps(mask):
    """the 4-connected blobs of a small mask: [(x0, y0, x1, y1, n)]"""
    H, W = mask.shape; seen = np.zeros_like(mask); out = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]: continue
        q = deque([(y0, x0)]); seen[y0, x0] = 1; ys = []; xs = []
        while q:
            y, x = q.popleft(); ys.append(y); xs.append(x)
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not seen[yy, xx]: seen[yy, xx] = 1; q.append((yy, xx))
        out.append((min(xs), min(ys), max(xs), max(ys), len(ys)))
    return out


def morph(mask, op, k):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    a, b = (ImageFilter.MinFilter(k), ImageFilter.MaxFilter(k)) if op == 'open' else (ImageFilter.MaxFilter(k), ImageFilter.MinFilter(k))
    return np.array(im.filter(a).filter(b)) > 128


class Page:
    def __init__(self, path):
        self.path = path; self.gray = Image.open(path).convert('L'); I = np.array(self.gray); self.d = I < 128
        H, W = self.d.shape; self.H, self.W = H, W
        cs = np.cumsum(np.pad(self.d.astype(np.int32), ((0, 0), (21, 21))), axis=1)
        self.line = (cs[:, 41:41 + W] - cs[:, 0:W]) >= 41
        self.find_staves()

    def strip_staves(self, x):
        x0, x1 = max(0, x - 50), min(self.W, x + 50)
        rows = np.nonzero(self.line[:, x0:x1].mean(1) > 0.3)[0]; g = []
        for y in rows:
            if g and y - g[-1][-1] <= 2: g[-1].append(y)
            else: g.append([y])
        c = [sum(k) / len(k) for k in g]; out = []; i = 0
        while i <= len(c) - 5:
            s = c[i:i + 5]; sp = (s[4] - s[0]) / 4
            if 12 < sp < 26 and all(abs((s[j + 1] - s[j]) - sp) < 3 for j in range(4)): out.append(s); i += 5
            else: i += 1
        return out

    def find_staves(self):
        xs = list(range(150, self.W - 100, 60)); found = [(x, s) for x in xs for s in self.strip_staves(x)]
        staves = []   # each: list of (x, lines)
        for x, s in sorted(found, key=lambda f: f[0]):
            best = None
            for st in staves:
                px, ps = st[-1]
                if abs(ps[0] - s[0]) < 12 and x > px:
                    if best is None or abs(ps[0] - s[0]) < abs(best[-1][1][0] - s[0]): best = st
            if best is not None: best.append((x, s))
            else: staves.append([(x, s)])
        staves.sort(key=lambda st: st[0][0]); joined = []
        for st in staves:   # a staff found in two pieces (a curve, a gap in the lines): join them
            j = next((o for o in joined if o[-1][0] < st[0][0] and abs(o[-1][1][0] - st[0][1][0]) < 0.8 * (st[0][1][4] - st[0][1][0]) / 4 * 2), None)
            if j is not None: j.extend(st)
            else: joined.append(st)
        staves = [st for st in joined if len(st) >= max(4, len(xs) // 4)]
        staves.sort(key=lambda st: np.mean([s[0] for x, s in st]))
        self.staves = staves; self.sp = float(np.median([(s[4] - s[0]) / 4 for st in staves for x, s in st]))
        if len(staves) % 2:   # one staff too many: leave out the one found in the fewest strips
            staves.remove(min(staves, key=len))
            sys.stderr.write('note: an odd number of staves; the least certain one left out\n')

    def lines_at(self, k, x):
        st = self.staves[k]; X = [p[0] for p in st]
        return [float(np.interp(x, X, [p[1][j] for p in st])) for j in range(5)]

    def staff_of(self, x, y):
        best = None
        for k in range(len(self.staves)):
            L = self.lines_at(k, x); lo, hi = L[0] - 3 * self.sp, L[4] + 3 * self.sp
            if lo <= y <= hi:
                dist = 0 if L[0] <= y <= L[4] else min(abs(y - L[0]), abs(y - L[4]))
                if best is None or dist < best[0]: best = (dist, k)
        return None if best is None else best[1]

    def heads(self):
        sp = self.sp; d = self.d
        k = max(5, int(round(sp * 0.55)) | 1)
        filled = morph(d, 'open', k); out = []
        big = np.zeros_like(filled)   # only blobs the size of a notehead blank the slivers beside them
        for x0, y0, x1, y1, n in comps(filled):
            if 0.9 * sp <= x1 - x0 + 1 <= 2.6 * sp and 0.6 * sp <= y1 - y0 + 1 <= 4.6 * sp: big[y0:y1 + 1, x0:x1 + 1] |= filled[y0:y1 + 1, x0:x1 + 1]
        filled_heads = big
        for hx, hy in self.hollow_centres(filled_heads):
            stf = self.staff_of(hx, hy)
            if stf is None: continue
            L = self.lines_at(stf, hx); stp = (L[4] - hy) / ((L[4] - L[0]) / 8)   # (this staff's own spacing: staves differ in size)
            out.append(dict(x=hx, y=hy, x0=int(hx - 0.65 * sp), x1=int(hx + 0.65 * sp), y0=int(hy - 0.5 * sp), y1=int(hy + 0.5 * sp), staff=stf,
                            step=int(round(stp)), off=abs(stp - round(stp)), kind='hollow', stacked=False, w=int(1.3 * sp)))
        for mask, kind in ((filled, 'filled'),):
            for x0, y0, x1, y1, n in comps(mask):
                w, h = x1 - x0 + 1, y1 - y0 + 1
                if not (0.9 * sp <= w <= 2.6 * sp and 0.6 * sp <= h <= 4.6 * sp): continue
                cx = (x0 + x1) / 2; stf = self.staff_of(cx, (y0 + y1) / 2)
                if h <= 1.4 * sp and self.raw_hole[y0 + 2:y1 - 1, x0 + 3:x1 - 2].sum() >= 0.05 * sp * sp:   # a half note with a heavy rim
                    if any(abs(o['x'] - cx) < 0.6 * sp and abs(o['y'] - (y0 + y1) / 2) < 0.6 * sp for o in out): continue
                    kind = 'hollow'
                else: kind = 'filled'
                if stf is None: continue
                hh = 1.1 * sp; nh = max(1, 1 + int(round((h - hh) / sp)))
                for j in range(nh):
                    cy = y0 + hh / 2 + (j * (h - hh) / (nh - 1) if nh > 1 else (h - hh) / 2)
                    L = self.lines_at(stf, cx); stp = (L[4] - cy) / ((L[4] - L[0]) / 8)
                    out.append(dict(x=cx, y=cy, x0=x0, x1=x1, y0=y0, y1=y1, staff=stf, step=int(round(stp)), off=abs(stp - round(stp)),
                                    kind=kind, stacked=nh > 1, w=w))
        for hd in out: hd['up'], hd['down'] = self.stems(hd)
        out = [hd for hd in out if hd['kind'] == 'filled' or hd['up'] or hd['down']]   # a half note has a stem (a flat's bowl, a gap under a slur have none)
        out = [hd for hd in out if not self.is_flag(hd, out)]
        for hd in out: hd['dot'] = self.dot(hd); hd['acc'] = self.accidental(hd, out)
        return out

    def key_signature(self, k, heads):
        """the key signature printed on staff k (a treble staff): +n sharps or -n flats, or None. Signs between the clef (the
        tallest sign, at the staff's start) and the first note; a staff line is taken out only where nothing crosses it, so the
        clef and each sharp or flat stay whole. A flat has one upright stroke, a sharp two."""
        sp = self.sp; xs0 = int(self.staves[k][0][0]); y = int(round(self.lines_at(k, xs0)[0]))
        while xs0 > 0:   # follow the top line left to the staff's start (it may slope)
            col = self.line[max(0, y - 3):y + 4, xs0 - 1]
            if not col.any(): break
            y = max(0, y - 3) + int(np.argmax(col)); xs0 -= 1
        firsts = sorted(h['x'] for h in heads if h['staff'] == k and h['x'] > xs0 + 3.5 * sp and (h['up'] or h['down'] or h['kind'] == 'hollow'))
        if not firsts: return None
        L = self.lines_at(k, xs0 + 4 * sp); y0, y1 = max(0, int(L[0] - 2.5 * sp)), int(L[4] + 2.5 * sp)
        x1 = int(firsts[0] - 0.8 * sp)
        d = self.d[y0:y1, xs0:x1]; ln = self.line[y0:y1, xs0:x1]
        above = np.zeros_like(d); above[2:] = d[:-2]; below = np.zeros_like(d); below[:-2] = d[2:]
        win = d & ~(ln & ~(above & below))
        cs = comps(win)
        clef = max(cs, key=lambda c: c[3] - c[1], default=None)
        if clef is None or clef[3] - clef[1] < 4.5 * sp: return None
        signs = []
        for a, b, c, e, n in cs:
            w, h = c - a + 1, e - b + 1
            if a <= clef[2] or h > 4.2 * sp or h < 1.5 * sp or w > 2 * sp or w < 0.4 * sp or n < 0.3 * sp * sp: continue
            part = win[b:e + 1, a:c + 1]; strokes = 0; prev = False
            for j in range(part.shape[1]):   # upright strokes: a flat has one, a sharp two
                col = part[:, j]; best = r = 0
                for v in col:
                    r = r + 1 if v else 0; best = max(best, r)
                tall = best >= 0.7 * h
                if tall and not prev: strokes += 1
                prev = tall
            signs.append('flat' if strokes == 1 else 'sharp')
        f = signs.count('flat'); sh = signs.count('sharp')
        return -f if f > sh else sh

    def page_key(self):
        """the key signature of the page: what most treble staves show"""
        votes = [self.key_signature(k, self.hs) for k in range(0, len(self.staves), 2)]
        votes = [v for v in votes if v is not None]
        return max(set(votes), key=votes.count) if votes else None

    def is_flag(self, hd, heads):
        """an eighth's or sixteenth's flag, not a head: it sits at the free end of another note's stem, the stem on its left edge
        (above an up-stem head, or below a down-stem head), and the stem stops there (a second head on a shared stem has the stem
        running on past it). The curl of a flag can enclose white and read as a half note: those go too."""
        sp = self.sp; d = self.d; line = self.line
        xs = range(int(hd['x0']) - 3, int(hd['x0']) + 7)
        def dark(x, y): return 0 <= y < self.H and 0 <= x < self.W and (d[y, x] or line[y, x])
        for o in heads:
            if o is hd or o['staff'] != hd['staff']: continue
            dy = o['y'] - hd['y']
            if 1.8 * sp <= dy <= 4.8 * sp and abs(o['x1'] - hd['x0']) <= 0.5 * sp: step = -1   # o below: an up stem, the flag at its top
            elif 1.8 * sp <= -dy <= 4.8 * sp and abs(o['x0'] - hd['x0']) <= 0.5 * sp and not hd['down']: step = 1   # o above: a down stem, the flag at its bottom
            else: continue
            runs = []
            for x in xs:
                if not all(dark(x, y) for y in range(int(min(o['y'], hd['y'])), int(max(o['y'], hd['y'])))): continue
                y = int(hd['y']); r = 0
                while dark(x, y + step * (r + 1)) and r < 3 * sp: r += 1
                runs.append(r)
            if runs and max(runs) < 2.4 * sp: return True   # the stem ends at it (or at a second flag just past it)
        return False

    def hollow_centres(self, filled):
        """half notes: white places walled in close on all four sides (a notehead's inside), merged when a staff line cuts one in two"""
        d = self.d; sp = self.sp; H, W = d.shape; idx = np.arange(W)[None, :].repeat(H, 0); idy = np.arange(H)[:, None].repeat(W, 1)
        left = idx - np.maximum.accumulate(np.where(d, idx, -10 ** 6), axis=1)
        right = (np.minimum.accumulate(np.where(d, idx, 10 ** 6)[:, ::-1], axis=1)[:, ::-1]) - idx
        up = idy - np.maximum.accumulate(np.where(d, idy, -10 ** 6), axis=0)
        down = (np.minimum.accumulate(np.where(d, idy, 10 ** 6)[::-1, :], axis=0)[::-1, :]) - idy
        hole = ~d & (left + right <= 1.15 * sp) & (up + down <= 0.75 * sp) & (left + right >= 0.4 * sp)
        self.raw_hole = ~d & (left + right <= 1.15 * sp) & (up + down <= 0.75 * sp) & (left + right >= 0.25 * sp)
        hole &= ~(np.array(Image.fromarray((filled * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 128)   # not the slivers beside a filled head
        groups = [[(a + c) / 2, (b + e) / 2, n, c - a + 1, 1, e - b + 1] for a, b, c, e, n in comps(hole) if n >= 5]
        groups.sort(key=lambda g: g[1]); out = []
        for g in groups:   # [x, y, pixels, width, pieces, tallest piece]
            m = next((o for o in out if abs(g[1] - o[1]) < 0.6 * sp and abs(g[0] - o[0]) < 0.75 * sp), None)
            if m: m[0] = (m[0] * m[2] + g[0] * g[2]) / (m[2] + g[2]); m[1] = (m[1] * m[2] + g[1] * g[2]) / (m[2] + g[2]); m[2] += g[2]; m[3] = max(m[3], g[3]); m[4] += 1; m[5] = max(m[5], g[5])
            else: out.append(list(g))
        # one whole inside (a head in a space) or two halves (a line through it); a flat's bowl or a gap under a slur is narrower
        return [(x, y) for x, y, n, w, k, hmax in out if n >= (0.12 if k == 1 else 0.1) * sp * sp and w >= 0.3 * sp and (k > 1 or hmax >= 0.45 * sp) and self.ring(x, y) >= 1.05 * sp]

    def ring(self, x, y):
        """how wide the dark ring around a hole is: about a notehead (1.3 spaces) for a half note, less for a flat's bowl"""
        d = self.d; best = 0
        for yy in range(int(y) - 3, int(y) + 4):
            if not 0 <= yy < self.H or self.line[yy, int(x)]: continue
            xl = int(x)
            while xl > 0 and not d[yy, xl]: xl -= 1
            while xl > 0 and d[yy, xl]: xl -= 1
            xr = int(x)
            while xr < self.W - 1 and not d[yy, xr]: xr += 1
            while xr < self.W - 1 and d[yy, xr]: xr += 1
            if xr - xl < 2.2 * self.sp: best = max(best, xr - xl - 1)
        return best

    def holes(self, x0, y0, x1, y1):
        """the white holes inside a blob of the original (a half note's inside; a staff line through it cuts it in two): their centres"""
        sp = self.sp; X0, Y0 = max(0, x0 - 3), max(0, y0 - 3)
        win = ~self.d[Y0:y1 + 4, X0:x1 + 4]; Hh, Ww = win.shape; hs = []
        for a, b, c, e, n in comps(win):
            if a == 0 or b == 0 or c == Ww - 1 or e == Hh - 1: continue
            if n < 0.06 * sp * sp or c - a + 1 < 0.25 * sp or e - b + 1 > 0.9 * sp: continue
            hs.append([X0 + (a + c) / 2, Y0 + (b + e) / 2, n])
        hs.sort(key=lambda h: h[1]); out = []
        for h in hs:
            if out and abs(h[1] - out[-1][1]) < 0.55 * sp and abs(h[0] - out[-1][0]) < 0.6 * sp:
                o = out[-1]; o[0] = (o[0] + h[0]) / 2; o[1] = (o[1] + h[1]) / 2
            else: out.append(h[:2])
        return [(x, y) for x, y in out]

    def enclosed(self, x0, y0, x1, y1):
        d = self.d; cy = (y0 + y1) // 2; cx = (x0 + x1) // 2
        for yy in range(cy - 4, cy + 5):
            for xx in range(cx - 3, cx + 4):
                if d[yy, xx]: continue
                ok = True
                for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                    y, x, hit = yy, xx, False
                    for _ in range(int(self.sp * 1.2)):
                        y += dy; x += dx
                        if d[y, x]: hit = True; break
                    ok &= hit
                if ok: return True
        return False

    def stems(self, hd):
        d = self.d; sp = self.sp; cy = int(hd['y'])
        def run(cols, ys):
            best = 0
            for x in cols:
                if not 0 <= x < self.W: continue
                r = 0
                for y in ys:
                    if 0 <= y < self.H and d[y, x] and not self.line[y, x]: r += 1
                    elif 0 <= y < self.H and self.line[y, x]: r += 1   # a staff line crossing the stem
                    else: break
                best = max(best, r)
            return best
        edges = list(range(int(hd['x1']) - 4, int(hd['x1']) + 3)) + list(range(int(hd['x0']) - 2, int(hd['x0']) + 5))   # (the lower head of a chord whose stem goes down has it on its left, going up)
        up = run(edges, range(cy - int(0.4 * sp), cy - int(4 * sp), -1)) >= 1.6 * sp
        down = run(edges, range(cy + int(0.4 * sp), cy + int(4 * sp))) >= 1.6 * sp
        return up, down

    def dot(self, hd):
        sp = self.sp; x0 = int(hd['x1'] + 2); x1 = int(hd['x1'] + 1.8 * sp); y0 = int(hd['y'] - 0.75 * sp); y1 = int(hd['y'] + 0.75 * sp)   # (a lower voice's dot may sit below)
        win = self.d[y0:y1, x0:x1] & ~self.line[y0:y1, x0:x1]
        for j in range(win.shape[1]):   # a stem beside the head is not a dot
            x = x0 + j; yy = int(hd['y']); r = 0
            for dy in (-1, 1):
                y = yy
                while 0 < y < self.H - 1 and self.d[y, x]: r += 1; y += dy
            if r > 0.9 * sp or (self.d[max(0, y0 - 3):y0, x].all() and self.d[y1:y1 + 3, x].all()): win[:, j] = False
        if not win.any(): return False
        for a, b, c, e, n in comps(win):
            if 0.2 * sp <= c - a + 1 <= 0.7 * sp and 0.2 * sp <= e - b + 1 <= 0.7 * sp and n >= 0.04 * sp * sp: return True
        return False

    def accidental(self, hd, heads):
        sp = self.sp; x1 = int(hd['x0'] - 2); x0 = int(hd['x0'] - 1.5 * sp); y0 = int(hd['y'] - 1.7 * sp); y1 = int(hd['y'] + 1.0 * sp)
        if x0 < 0: return False
        win = self.d[y0:y1, x0:x1] & ~self.line[y0:y1, x0:x1]
        for j in range(win.shape[1]):   # the stem of another note (it ends at that note's head) is not an accidental
            x = x0 + j
            if win[:, j].sum() < 0.8 * sp: continue
            ys = np.nonzero(win[:, j])[0]; ya, yb = y0 + ys[0], y0 + ys[-1]
            if any(o is not hd and o['x0'] - 3 <= x <= o['x1'] + 3 and o['y0'] - 3 <= yb + 3 and ya - 3 <= o['y1'] + 3 and abs(x - hd['x0']) > 2 for o in heads): win[:, j] = False
        for o in heads:   # other heads and their stems are not accidentals
            if o is hd: continue
            win[max(0, int(o['y0']) - y0 - 2):max(0, int(o['y1']) - y0 + 3), max(0, int(o['x0']) - x0 - 3):max(0, int(o['x1']) - x0 + 4)] = False
        for j in range(win.shape[1]):   # a stem left of the head (of the note before) runs on far above or below: not an accidental
            if win[:, j].sum() >= 1.3 * sp:
                x = x0 + j; up = 0; y = y0 - 1
                while y > 0 and self.d[y, x]: up += 1; y -= 1
                dn = 0; y = y1
                while y < self.H and self.d[y, x]: dn += 1; y += 1
                if up > 0.8 * sp or dn > 1.2 * sp: win[:, j] = False
        cols = win.sum(0); tall = (cols >= 1.3 * sp).sum()
        if not (tall >= 1 and win.sum() >= 0.5 * sp * sp): return False
        if x0 + np.nonzero(cols)[0][-1] < hd['x0'] - 0.6 * sp: return False   # too far left of the head: something else
        ys = np.nonzero(win.any(1))[0]; top, bot = y0 + ys[0] - hd['y'], y0 + ys[-1] - hd['y']
        if bot < 0.75 * sp: return 'flat'
        return 'sharp' if win.sum() > 1.6 * sp * sp else 'natural'


def pitch(step, clef, alt):
    i = (2 if clef == 'T' else 4) + step; l = LET[i % 7]; o = (4 if clef == 'T' else 2) + i // 7
    return NAT[l] + alt[l] + 12 * (o + 1), l


def name(p, prefer_flat=True):
    names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] if prefer_flat else ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    return names[p % 12] + str(p // 12 - 1)


def spelled(p, hd):
    """a note's name from the line or space its head is on (F-sharp in G, not G-flat); a sound name when that is not known"""
    l = hd.get('l') if hd else None
    if l is None: return name(p)
    acc = (p - NAT[l] + 6) % 12 - 6
    if abs(acc) > 1: return name(p)
    return l + {-1: 'b', 0: '', 1: '#'}[acc] + str((p - acc - NAT[l]) // 12 - 1)


def alters(n):
    """a key signature as a number: -4 = four flats"""
    alt = {l: 0 for l in LET}
    for l in (SHARPS[:n] if n > 0 else FLATS[:-n]): alt[l] = 1 if n > 0 else -1
    return alt


def midi_reader(h, bars):
    tune = A.tune_of(h)
    path = os.path.join(PROJ, 'midi', 'm%s.mid' % tune) if tune else None
    if not path or not os.path.exists(path): return None, 'no MIDI'
    div, mnotes, bpm, ts, ks = M.read_midi(path); q16 = div / 4
    mel = [n for b in bars for n in b[2]]; first = mel[0][0]; t0 = min(s for s, e, p in mnotes)
    def top_at(tm): return max([p for s, e, p in mnotes if s <= tm < e] or [-99])
    best = None
    for f in (1, 0.5, 2):
        for off in range(-48, 49, 2):
            tl = [top_at(t0 + ((o - first) * f + off) * q16 + q16 * 0.2) for o, d, p in mel]
            for sh in range(-12, 13):
                bad = sum(1 for t, (o, d, p) in zip(tl, mel) if (t + sh) % 12 != p % 12)
                if best is None or bad < best[0]: best = (bad, f, off, sh)
    bad, f, off, sh = best
    if bad > len(mel) * 0.15: return None, 'the MIDI does not follow the melody (%d of %d notes off)' % (bad, len(mel))
    def pcs(t16):
        tm = t0 + ((t16 - first) * f + off) * q16 + q16 * 0.2
        return {(p + sh) % 12 for s, e, p in mnotes if s <= tm < e}
    return pcs, 'MIDI %s, %d melody notes off its top' % (tune, bad)


def read(h, paths, out_dir):
    x = open(os.path.join(A.SHEETS, h + '.mei'), encoding='utf8').read()
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1); salt, skind = M.key_alters(sig)
    unit = int(re.search(r'meter\.unit="(\d+)"', x).group(1)); beat = 16 // unit
    bars = A.sheet_bars(x, salt); mel = [n for b in bars for n in b[2]]
    pages = [Page(p) for p in paths]
    # columns: per system (a treble and a bass staff), heads close in x
    cols = []
    for pi, pg in enumerate(pages):
        hs = pg.heads(); pg.hs = hs
        for s in range(len(pg.staves) // 2):
            mine = sorted([hd for hd in hs if hd['staff'] in (2 * s, 2 * s + 1) and hd['x'] > (MINX if MINX else 6 * pg.sp)], key=lambda hd: hd['x'])
            # the key signature and the clef are left of the first head; time signatures are not heads (too narrow/tall): kept out by size
            first = next((hd['x'] for hd in mine if hd['up'] or hd['down'] or hd['kind'] == 'hollow'), None)
            mine = [hd for hd in mine if first is not None and hd['x'] >= first - pg.sp]
            cur = None
            for hd in mine:
                if cur is not None and hd['x'] - cur['x1'] <= 1.5 * pg.sp: cur['h'].append(hd); cur['x1'] = max(cur['x1'], hd['x'])
                else: cur = dict(page=pi, sys=s, x=hd['x'], x1=hd['x'], h=[hd]); cols.append(cur)
    # the page's key and its shift to the sheet: the top treble head of the columns against the melody (an alignment)
    def tops(n):
        alt = alters(n); r = []
        for c in cols:
            tr = [hd for hd in c['h'] if hd['staff'] % 2 == 0]
            if tr: r.append(max(pitch(hd['step'], 'T', alt)[0] for hd in tr))
            else: r.append(None)
        return r
    m = re.match(r'(\d+)([sf]?)', sig); fs = int(m.group(1)) * (-1 if m.group(2) == 'f' else 1)
    def keys_for(shift):   # the page's key follows from the shift to our key (a semitone up is seven fifths)
        n = (fs - 7 * shift + 6) % 12 - 6
        return [k for k in (n, n + 12, n - 12) if -7 <= k <= 7]
    printed = pages[0].page_key()   # the key signature as printed (read roughly: it only settles ties)
    best = None
    for shift in ([FORCE_SHIFT] if FORCE_SHIFT is not None else range(-6, 7)):   # --shift N: when the page's key is known
        for n in keys_for(shift):
            tp = tops(n)
            sc, path = align([None if t is None else t + shift for t in tp], [p for o, d, p in mel])
            key = (sc, -abs(n - printed) if printed is not None else 0, -abs(n), -abs(shift))   # of two spellings of one reading (C with -2 or C-flat with -1): the printed key signature's, else fewer sharps or flats
            if best is None or key > best[0]: best = (key, n, shift, path)
    (sc, *_), ksig, shift, path = best
    alt = alters(ksig)
    for ci, mi in path: cols[ci]['t'] = mel[mi][0]; cols[ci]['mel'] = mi
    unmatched_mel = sorted(set(range(len(mel))) - {mi for ci, mi in path})
    # times of the other columns: between the matched ones of the same system
    for i, c in enumerate(cols):
        if 't' in c: continue
        prev = next((cols[j] for j in range(i - 1, -1, -1) if 'mel' in cols[j] and (cols[j]['page'], cols[j]['sys']) == (c['page'], c['sys'])), None)
        nxt = next((cols[j] for j in range(i + 1, len(cols)) if 'mel' in cols[j] and (cols[j]['page'], cols[j]['sys']) == (c['page'], c['sys'])), None)
        if prev and nxt and nxt['x'] > prev['x']:
            t = prev['t'] + (nxt['t'] - prev['t']) * (c['x'] - prev['x']) / (nxt['x'] - prev['x'])
            c['t'] = int(round(t / 2) * 2) if abs(t / 2 - round(t / 2)) < 0.3 else int(round(t)); c['guess'] = True
        else: c['t'] = None
    flags = []
    def flag(c, why, hd=None): flags.append(dict(col=c, why=why, hd=hd))
    for mi in unmatched_mel: flags.append(dict(col=None, why='melody note %d (%s, at %s) not found on the page' % (mi + 1, name(mel[mi][2] - shift), where(bars, mel[mi][0], beat)), hd=None))
    pcs, midinote = midi_reader(h, bars)
    # voices
    notes = {v: [] for v in 'SATB'}   # (t, page pitch, head)
    accs = {}   # an accidental lasts to the end of its bar, on its line or space
    def last(v): return notes[v][-1] if notes[v] else None
    def lasts(v, t):
        """does voice v's note still sound at t (its written value: a half note 2 beats, a dot 1.5 times)?"""
        n = last(v)
        if not n or n[2] is None: return False
        hd = n[2]; val = (2 if hd['kind'] == 'hollow' else 1) * beat * (1.5 if hd['dot'] else 1)
        if hd['kind'] == 'filled' and not hd['dot'] and n[0] % beat: val = beat - n[0] % beat   # off the beat: an eighth (or shorter)
        return t < n[0] + val
    end = bars[-1][0] + sum(d for o, d, p in bars[-1][2]) if bars else 0
    for c in sorted([c for c in cols if c.get('t') is not None], key=lambda c: (c['t'], c['page'], c['sys'], c['x'])):
        t = c['t']
        for staff, (hi, lo), clef in ((0, ('S', 'A'), 'T'), (1, ('T', 'B'), 'B')):
            hs = sorted([hd for hd in c['h'] if hd['staff'] % 2 == staff], key=lambda hd: -hd['step'])
            for hd in hs:
                p, l = pitch(hd['step'], clef, alt); hd['p'] = p; hd['l'] = l
                if hd['acc']:
                    nat = p - alt[l]; hd['p'] = nat + {'flat': -1, 'natural': 0, 'sharp': 1}[hd['acc']]
                    hd['accnote'] = 'a %s before %s: %s' % (hd['acc'], name(p), name(hd['p']))
                    accs[(c['page'], c['sys'], staff, hd['step'], bar_of(bars, t))] = hd['p']
                elif (c['page'], c['sys'], staff, hd['step'], bar_of(bars, t)) in accs: hd['p'] = accs[(c['page'], c['sys'], staff, hd['step'], bar_of(bars, t))]
                if hd['off'] > 0.3 and not (staff == 0 and 'mel' in c and hd is hs[0] and hd['p'] + shift == mel[c['mel']][2]):   # (a melody note that is our melody's needs no look)
                    flag(c, 'a head between a line and a space (%s?)' % name(hd['p']), hd)
                if hd['stacked']: hd['check'] = True
            if not hs: continue
            if staff == 0 and 'mel' in c:
                s_hd = hs[0]; mp = mel[c['mel']][2]
                if s_hd['p'] + shift != mp: flag(c, 'the top head is %s, the melody has %s' % (name(s_hd['p']), name(mp - shift)), s_hd)
                notes['S'].append((t, mp - shift, s_hd)); rest = hs[1:]
                if len(rest) == 1: notes['A'].append((t, rest[0]['p'], rest[0]))
                elif not rest:
                    if s_hd['down'] or not lasts('A', t): notes['A'].append((t, s_hd['p'], s_hd))
                else: flag(c, '%d heads under the melody in the treble' % len(rest), rest[0])
                continue
            if staff == 0 and len(hs) == 1 and lasts('S', t) or staff == 0 and 'mel' not in c and len(hs) == 1:
                notes['A'].append((t, hs[0]['p'], hs[0])); continue
            if staff == 0:
                flag(c, 'treble heads at a time without a melody note', hs[0]); continue
            if len(hs) == 2: notes[hi].append((t, hs[0]['p'], hs[0])); notes[lo].append((t, hs[1]['p'], hs[1]))
            elif len(hs) == 1:
                hd = hs[0]
                if hd['up'] and hd['down']: notes[hi].append((t, hd['p'], hd)); notes[lo].append((t, hd['p'], hd))
                elif hd['up']:
                    notes[hi].append((t, hd['p'], hd))
                    if not lasts(lo, t): notes[lo].append((t, hd['p'], hd))
                elif hd['down']:
                    notes[lo].append((t, hd['p'], hd))
                    if not lasts(hi, t): notes[hi].append((t, hd['p'], hd))
                else:
                    notes[hi].append((t, hd['p'], hd)); notes[lo].append((t, hd['p'], hd)); flag(c, 'one head, no stem found: taken as tenor and bass', hd)
            else: flag(c, '%d heads in the bass staff' % len(hs), hs[0])
    firstx = {}
    for c in cols:
        if 'mel' in c: firstx[(c['page'], c['sys'])] = min(firstx.get((c['page'], c['sys']), 1e9), c['x'])
    for c in cols:
        if c.get('t') is None:
            if c['x'] < firstx.get((c['page'], c['sys']), 1e9) and not any(hd['up'] or hd['down'] for hd in c['h']): continue   # the clef or the key signature
            flag(c, 'a column whose time is unknown (no melody note around it)', c['h'][0])
        elif c.get('guess') and c['t'] % 2: flag(c, 'a column between the melody notes, put at a sixteenth', c['h'][0])
    # checks: ranges, crossings, the MIDI
    for v in 'ATB':
        for t, p, hd in notes[v]:
            sp = p + shift
            if not RANGE[v][0] <= sp <= RANGE[v][1]: flags.append(dict(col=None, why='%s %s at %s is outside its range' % (v, name(p), where(bars, t, beat)), hd=hd, page=hd and pages and None))
            if pcs:
                have = pcs(t) | pcs(t + 1)
                if have and sp % 12 not in have: flags.append(dict(col=None, why='%s %s at %s: not in the MIDI (it has %s)' % (v, name(p), where(bars, t, beat), ' '.join(sorted(name(q - shift + 60)[:-1] for q in have))), hd=hd, midi=True))
    tables = {v: to_bars(notes[v], bars, end, v, flags, beat) for v in 'ATB'}
    for hd_list in ([hd for c in cols for hd in c['h'] if hd.get('check')],):
        for hd in hd_list:
            flags.append(dict(col=None, why='touching heads (%s): their lower note may be a step off' % name(hd['p']), hd=hd, light=True))
    return dict(ksig=ksig, shift=shift, tables=tables, flags=flags, pages=pages, cols=cols, notes=notes, midinote=midinote, bars=bars, beat=beat, unmatched=len(unmatched_mel))


def align(cols, mel):
    """the best order-keeping match of columns (pitch or None) with melody pitches: (score, [(col index, melody index)])"""
    n, m = len(cols), len(mel); NEG = -1e9
    S = np.full((n + 1, m + 1), NEG); B = np.zeros((n + 1, m + 1), dtype=np.int8); S[0, 0] = 0
    for i in range(n + 1):
        for j in range(m + 1):
            if i == 0 and j == 0: continue
            best, bb = NEG, 0
            if i > 0 and S[i - 1, j] > NEG: v = S[i - 1, j] - (0.2 if cols[i - 1] is None else 1.0); best, bb = (v, 1) if v > best else (best, bb)
            if j > 0 and S[i, j - 1] > NEG: v = S[i, j - 1] - 3; best, bb = (v, 2) if v > best else (best, bb)
            if i > 0 and j > 0 and S[i - 1, j - 1] > NEG and cols[i - 1] is not None:
                c = cols[i - 1]; v = S[i - 1, j - 1] + (3 if c == mel[j - 1] else 1 if c % 12 == mel[j - 1] % 12 else -2)
                if v > best: best, bb = v, 3
            S[i, j] = best; B[i, j] = bb
    i, j, path = n, m, []
    while i > 0 or j > 0:
        b = B[i, j]
        if b == 3: path.append((i - 1, j - 1)); i -= 1; j -= 1
        elif b == 1: i -= 1
        else: j -= 1
    return S[n, m], path[::-1]


def bar_of(bars, t):
    return next((bi for bi, (b0, blen, ns) in enumerate(bars) if b0 <= t < b0 + blen), len(bars))


def where(bars, t, beat):
    for bi, (b0, blen, ns) in enumerate(bars):
        if b0 <= t < b0 + blen: return 'bar %d beat %g' % (bi + 1, 1 + (t - b0) / beat)
    return 't=%d' % t


def to_bars(seq, bars, end, v, flags, beat):
    seq = sorted({t: (t, p, hd) for t, p, hd in seq}.values(), key=lambda n: n[0]); out = []
    if seq and seq[0][0] > bars[0][0]: flags.append(dict(col=None, why='%s starts after the first beat (a rest?)' % v, hd=None))
    for bi, (b0, blen, ns) in enumerate(bars):
        b1 = b0 + (blen if bi < len(bars) - 1 else sum(d for o, d, p in ns)); row = []
        for k, (t, p, hd) in enumerate(seq):
            e = seq[k + 1][0] if k + 1 < len(seq) else end
            a, b = max(t, b0), min(e, b1)
            if a < b:
                row.append((spelled(p, hd), (b - a) / beat))
                if t < b0: flags.append(dict(col=None, why='%s %s held over the bar line into bar %d (a tie on the page?)' % (v, name(p), bi + 1), hd=hd, light=True))
        out.append(row)
    return out


def table_text(tables):
    lines = []
    for v, title in (('A', 'ALTO'), ('T', 'TENOR'), ('B', 'BASS')):
        lines.append('%s = [' % title)
        for row in tables[v]:
            lines.append("    bar('%s')," % ' '.join(n if d == 1 else '%s/%g' % (n, d) for n, d in row))
        lines.append(']')
    return '\n'.join(lines)


def pictures(r, out_dir):
    os.makedirs(out_dir, exist_ok=True); files = []
    colors = {'S': (200, 0, 0), 'A': (0, 120, 0), 'T': (0, 0, 220), 'B': (150, 0, 150)}
    for pi, pg in enumerate(r['pages']):
        im = pg.gray.convert('RGB'); dr = ImageDraw.Draw(im)
        for v in 'SATB':
            for t, p, hd in r['notes'][v]:
                if hd is None or hd not in pg.hs: continue
                dx = {'S': 4, 'A': 4, 'T': 4, 'B': 4}[v]; dy = {'S': -22, 'A': 8, 'T': -22, 'B': 8}[v]
                dr.text((hd['x1'] + dx, hd['y'] + dy), v + name(p)[:-1], fill=colors[v])
        for s in range(len(pg.staves) // 2):
            top = int(pg.lines_at(2 * s, pg.W / 2)[0] - 5 * pg.sp); bot = int(pg.lines_at(2 * s + 1, pg.W / 2)[4] + 5 * pg.sp)
            f = os.path.join(out_dir, 'p%d_system%d.png' % (pi + 1, s + 1)); im.crop((0, max(0, top), pg.W, min(pg.H, bot))).save(f); files.append(f)
    k = 0
    for fl in r['flags']:
        hd = fl.get('hd')
        if hd is None or fl.get('light') or fl.get('midi'): continue
        pg = next(p for p in r['pages'] if hd in p.hs); sp = pg.sp; k += 1
        box = (int(hd['x'] - 5 * sp), int(hd['y'] - 6 * sp), int(hd['x'] + 5 * sp), int(hd['y'] + 6 * sp))
        im = pg.gray.convert('RGB').crop(box); im = im.resize((im.width * 2, im.height * 2)); ImageDraw.Draw(im).rectangle(
            (int((hd['x0'] - box[0]) * 2) - 4, int((hd['y'] - 0.6 * sp - box[1]) * 2), int((hd['x1'] - box[0]) * 2) + 4, int((hd['y'] + 0.6 * sp - box[1]) * 2)), outline=(220, 0, 0), width=2)
        f = os.path.join(out_dir, 'look%02d.png' % k); im.save(f); fl['file'] = f
    return files


MINX = float(sys.argv[sys.argv.index('--minx') + 1]) if '--minx' in sys.argv else None   # --minx X: ignore everything left of x (a clef, key or time signature read as heads)
FORCE_SHIFT = int(sys.argv[sys.argv.index('--shift') + 1]) if '--shift' in sys.argv else None

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
    if out in args: args.remove(out)
    if FORCE_SHIFT is not None: args.remove(str(FORCE_SHIFT))
    if MINX is not None: args.remove(sys.argv[sys.argv.index('--minx') + 1])
    h, paths = args[0], args[1:]
    r = read(h, paths, out)
    print('%s: page key %s, SHIFT = %+d (page to sheet), %s; %d melody notes not found' % (
        h, ('%d flats' % -r['ksig']) if r['ksig'] < 0 else ('%d sharps' % r['ksig']), r['shift'], r['midinote'], r['unmatched']))
    print(table_text(r['tables']))
    files = pictures(r, out) if out else []
    look = [f for f in r['flags'] if not f.get('light') and not f.get('midi')]
    midi = [f for f in r['flags'] if f.get('midi')]; light = [f for f in r['flags'] if f.get('light')]
    print('\nplaces to look at: %d' % len(look))
    for fl in look:
        hd = fl.get('hd'); pos = ' (x %d, y %d)' % (hd['x'], hd['y']) if hd else ''
        print('  %s%s%s' % (fl['why'], pos, '  -> ' + fl['file'] if fl.get('file') else ''))
    for hd in [hd for p in r['pages'] for hd in p.hs if hd.get('accnote') and hd.get('p') is not None]: print('  %s (x %d, y %d): check it' % (hd['accnote'], hd['x'], hd['y']))
    print('notes: %d touching heads (thirds; a lower one may be a step off), %d notes held over a bar line' % (
        sum(1 for f in light if f['why'].startswith('touching')), sum(1 for f in light if 'bar line' in f['why'])))
    print('the MIDI: %d voice notes are not among its notes at their time%s' % (len(midi), ' (--midi lists them)' if midi and '--midi' not in sys.argv else ''))
    if '--midi' in sys.argv:
        for fl in midi: print('  ' + fl['why'])
    if files: print('\nlabelled systems:', ' '.join(files))
