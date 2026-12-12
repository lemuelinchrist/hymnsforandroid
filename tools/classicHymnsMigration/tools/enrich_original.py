#!/usr/bin/env python3
"""More Original chords: names the real chords the four voices make on the beats that the polished row (polished.tsv) left unnamed
(2026-12-12, the reader: "name more chords you find, but don't overdo it; an intermediate to expert pianist should still work with it").

On every beat (a dotted quarter in 6/8, 9/8, 12/8) the four sounding notes are named (polish_auto.name_of). A name is added where:
- all four voices sound and every one of them is a tone of the chord, and the chord has its third (no open fifths, no passing clusters;
  a diminished chord is written as the dominant it stands for, as in the polished rows);
- it is another harmony than the chord in effect (root or quality), or the same chord with its third in the bass for a beat or more
  (a first inversion); a seventh coming and going over one chord is not a change;
- after an added chord, the chord in effect is named again on the beat where the voices go back to it;
- a bar keeps at most one chord a beat; a bar that would have more keeps its polished chords.

usage: python3 tools/enrich_original.py [--write] [--show] [<hymn>...]   (no hymn: every row of polished.tsv; --write rewrites polished.tsv,
       then put it on the sheets with tools/apply_polish.py --write)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE); sys.path.insert(0, HERE)
import polish_view as PV, polish_auto as PA
ROOT = PV.ROOT
NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
QIV = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'aug': (0, 4, 8)}
CH = re.compile(r'^([A-G])([♭♯]?)(m(?!aj)|°|\+|dim|aug)?(7|Maj7|m7♭5|6|9|sus4|sus2)?(?:/([A-G])([♭♯]?))?$')


def parse(name):
    """(root pc, kind m/M/d/a, seventh, bass pc) of a chord name, or None"""
    m = CH.match(name.strip())
    if not m: return None
    r = (NAT[m.group(1)] + {'♭': -1, '♯': 1, '': 0}[m.group(2)]) % 12; q = m.group(3) or ''; e = m.group(4) or ''
    kind = {'m': 'm', '°': 'd', 'dim': 'd', '+': 'a', 'aug': 'a'}.get(q, 'M')
    b = (NAT[m.group(5)] + {'♭': -1, '♯': 1, '': 0}[m.group(6)]) % 12 if m.group(5) else r
    return r, kind, e in ('7', '9'), b


def dim_over_root(ps):
    """a diminished chord with its own root in the bass (the common-tone diminished over a pedal, E1045's E♭°7): (root, '°7' or '°'),
    written as it is rather than as the dominant it could stand for, which has no tone in the bass"""
    pcs = {p % 12 for p in ps}; b = min(ps) % 12
    if {b, (b + 3) % 12, (b + 6) % 12} <= pcs and pcs <= {b, (b + 3) % 12, (b + 6) % 12, (b + 9) % 12}:
        return b, '°7' if (b + 9) % 12 in pcs else '°'
    return None


def tones_of(c):
    """the pitch classes of a parsed chord"""
    iv = {'m': (0, 3, 7), 'd': (0, 3, 6), 'a': (0, 4, 8)}.get(c[1], (0, 4, 7)) + (((9,) if c[1] == 'd' else (10,)) if c[2] else ())   # °7: a diminished seventh
    return {(c[0] + k) % 12 for k in iv}


def fifths_of(x):
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1); m = re.match(r'(\d+)([sf]?)', sig)
    return int(m.group(1)) * (-1 if m.group(2) == 'f' else 1)


def plan_rows():
    rows = {}
    for line in open(os.path.join(PROJ, 'polished.tsv'), encoding='utf8'):
        if '\t' not in line or line.startswith('#'): continue
        h, spec = line.rstrip('\n').split('\t', 1); plan = {}
        for part in spec.split(';'):
            if not part.strip(): continue
            b, rest = part.split(':', 1)
            plan[int(b)] = [(float(z.split(None, 1)[0]), z.strip().split(None, 1)[1]) for z in rest.split(',') if z.strip()]
        rows[h] = plan
    return rows


def enrich(h, plan):
    x = open(os.path.join(ROOT, PV.SH + h + '.mei'), encoding='utf8').read()
    if 'type="parts"' not in x: return None, 'no voices'
    fifths = fifths_of(x); bars, _ = PV.bars_of(x)
    if len(bars) != len(plan): return None, 'bars differ'
    sd = re.search(r'<scoreDef\b[^>]*>', x).group(0); cnt = int(re.search(r'meter\.count="(\d+)"', sd).group(1))
    compound = cnt % 3 == 0 and cnt > 3
    new = {}; orig_eff = None; eff = None; added = 0
    for i, (unit, notes, harms) in enumerate(bars):
        b = i + 1; blen = max([n[1] + n[2] for n in notes] or [0]); beat = 1.5 if unit == 8 and compound else 4.0 / unit
        pol = {round((ts - 1) * 4 / unit, 3): c for ts, c in plan.get(b, [])}   # quarter position -> polished chord
        pts = sorted(set([round(k * beat, 3) for k in range(int(blen / beat + 0.999)) if k * beat < blen - 1e-6]) | set(pol))
        nbeats = len([p for p in pts if abs(p / beat - round(p / beat)) < 1e-6])
        start_eff, start_orig = eff, orig_eff
        row = []; adds = 0
        for q in pts:
            if q in pol:
                orig_eff = eff = pol[q]; row.append((q, pol[q])); continue
            if q % beat > 1e-6: continue
            snd = [n for n in notes if n[1] <= q + 1e-6 < n[1] + n[2]]
            voices = {n[0] for n in snd}
            c = None
            if voices >= set('SATB'):
                ps = [n[3] for n in snd]; nm = PA.name_of(ps); dim = dim_over_root(ps)
                tonic = (fifths * 7) % 12; scale = {(tonic + k) % 12 for k in (0, 2, 4, 5, 7, 9, 11)}
                if dim and dim[1] == '°' and (dim[0] - 4) % 12 in scale: c = PA.spell((dim[0] - 4) % 12, '7', dim[0], fifths)   # E° in F: C7/E, the house way
                elif dim: c = PA.spell(dim[0], dim[1], dim[0], fifths)
                elif nm:
                    root, qual, bass = nm
                    tones = {(root + k) % 12 for k in QIV.get(qual, (0, 4, 7))}
                    has3 = qual == 'aug' or any((root + k) % 12 in {p % 12 for p in ps} for k in ((3,) if qual.startswith('m') else (4,)))
                    if all(p % 12 in tones for p in ps) and has3: c = PA.spell(root, qual, bass, fifths)
            cur = parse(eff) if eff else None
            if c:
                pc = parse(c); o = parse(orig_eff) if orig_eff else None
                if o and eff != orig_eff and pc[0] == o[0] and pc[1] == o[1]:   # the voices go back to the polished chord: name it again
                    row.append((q, orig_eff if pc[3] == o[3] else c)); eff = row[-1][1]; adds += 1; continue
                if cur and {p % 12 for p in ps} <= tones_of(cur): continue   # nothing new: its notes are all in the chord (E° in C7)
                grp = 3 * 4.0 / unit   # compound meters: the dotted beat (6/8: a dotted quarter, 6/4: a dotted half)
                strong = q < 1e-6 or (compound and abs(q / grp - round(q / grp)) < 1e-6) or (cnt == 4 and abs(q - 2 * beat) < 1e-6)
                if cur and pc[3] == cur[3] and not strong and not dim: continue   # a neighbour chord over the held bass on a weak beat (E1305's Gm7/F over F)
                if cur and pc[3] == cur[3] and len({p % 12 for p in ps} - tones_of(cur)) < 2 and not dim: continue   # one voice stepping off over the same bass (C to Am/C): a colour, not a new chord
                if cur and pc[3] == cur[3] and tones_of((cur[0], cur[1], False, cur[3])) <= {p % 12 for p in ps}: continue   # the same chord with a 6th or 7th added (G6 read as Em7/G)
                if cur and pc[0] == cur[0] and pc[1] == cur[1]:   # same chord: only a first inversion held a beat or more is news
                    third = (pc[0] + (3 if pc[1] in 'md' else 4)) % 12
                    bassnote = next(n for n in snd if n[0] == 'B')
                    if not (pc[3] == third and cur[3] != third and bassnote[1] + bassnote[2] - q >= beat - 1e-6): continue
                row.append((q, c)); eff = c; adds += 1
            elif eff != orig_eff and orig_eff:
                o = parse(orig_eff)
                if o and all(n[3] % 12 in tones_of(o) | {o[3]} for n in snd if n[0] != 'S'):
                    row.append((q, orig_eff)); eff = orig_eff; adds += 1
        if adds and len(row) > max(nbeats, len(pol)):   # too many: the bar keeps its polished chords (and names the chord in effect again)
            row = sorted(pol.items())
            if start_eff != start_orig and start_orig and 0.0 not in pol: row.insert(0, (0.0, start_orig))
            orig_eff = row[-1][1] if row else start_orig; eff = orig_eff
            adds = len(row) - len(pol)
        out = []
        for q, c in sorted(row):
            out.append((round(1 + q * unit / 4, 3), c, q in pol and pol[q] == c))
        new[b] = out; added += adds
    # drop repeats across the whole hymn
    prev = None
    for b in sorted(new):
        keep = []
        for ts, c, polished in new[b]:
            if c == prev and not polished: continue   # (a repeat the polished row has stays: it was written on purpose)
            keep.append((ts, c)); prev = c
        new[b] = keep
    return new, added


def fmt(plan):
    return '; '.join('%d: %s' % (b, ', '.join('%g %s' % tc for tc in plan[b])) for b in sorted(plan))


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    rows = plan_rows(); todo = args or list(rows)
    tot_old = tot_new = 0; out = {}
    for h in todo:
        if h not in rows: print(h, 'skipped: not in polished.tsv'); continue
        x = open(os.path.join(ROOT, PV.SH + h + '.mei'), encoding='utf8').read()
        if len(set(re.findall(r'meter\.count="(\d+)"', x))) > 1 or len(set(re.findall(r'key\.sig="([^"]*)"', x))) > 1:
            print(h, 'skipped: its meter or key changes (not handled yet)'); continue
        new, info = enrich(h, rows[h])
        if new is None: print(h, 'skipped:', info); continue
        o = sum(len(v) for v in rows[h].values()); n = sum(len(v) for v in new.values()); tot_old += o; tot_new += n
        out[h] = new
        if '--show' in sys.argv:
            print('==', h, o, '->', n)
            for b in sorted(new):
                if new[b] != rows[h].get(b): print('  %2d  %-40s -> %s' % (b, ', '.join('%g %s' % tc for tc in rows[h].get(b, [])), ', '.join('%g %s' % tc for tc in new[b])))
    print('chords', tot_old, '->', tot_new, 'in', len(out), 'rows')
    if '--write' in sys.argv:
        p = os.path.join(PROJ, 'polished.tsv'); lines = open(p, encoding='utf8').read().splitlines(); res = []
        for l in lines:
            h = l.split('\t', 1)[0]
            res.append(h + '\t' + fmt(out[h]) if h in out else l)
        open(p, 'w', encoding='utf8').write('\n'.join(res) + '\n'); print('polished.tsv written')
