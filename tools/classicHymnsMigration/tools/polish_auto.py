#!/usr/bin/env python3
"""A first draft of the polished Original chords of a voiced sheet, by the rules of LESSONS.md section 10, for the hand to correct
(2026-11-30). It reads the four voices (polish_view.bars_of) and names a chord on every quarter, and on a half beat where the bass walks to a
note it holds; sus, add, 6th and major-7th colours become the plain chord, a diminished chord the dominant it stands for, a chord that comes and
goes over one bass within a beat (a neighbour) is left out, and a chord equal to the one before is not written again.

usage: python3 tools/polish_auto.py <hymn>...
       python3 tools/polish_auto.py --take <hymn> "<bar>: <chords>; ..."   the draft with these bars corrected, added to polished.tsv            the draft as a polished.tsv line, and bar by bar: the draft, hymnal.net's chords and
                                                         the voices on each beat (soprano/alto/tenor/bass), to read before the line is taken
"""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import polish_view as PV
SH = PV.SH; ROOT = PV.ROOT
LET = 'CDEFGAB'; NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
QUAL = [('', (0, 4, 7)), ('m', (0, 3, 7)), ('7', (0, 4, 7, 10)), ('Maj7', (0, 4, 7, 11)), ('m7', (0, 3, 7, 10)), ('dim', (0, 3, 6)),
        ('m7♭5', (0, 3, 6, 10)), ('dim7', (0, 3, 6, 9)), ('aug', (0, 4, 8)), ('sus4', (0, 5, 7)), ('sus2', (0, 2, 7)),
        ('6', (0, 4, 7, 9)), ('m6', (0, 3, 7, 9))]
STEP = {0: 0, 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 9: 5, 10: 6, 11: 6}


def name_of(ps):
    """(root pc, quality, bass pc) of the notes, as midi_to_sheet.chord_name scores them"""
    pcs = {p % 12 for p in ps}; bass = min(ps) % 12; best = None
    for root in range(12):
        for qi, (q, ivs) in enumerate(QUAL):
            tones = {(root + i) % 12 for i in ivs}
            if bass not in tones: continue
            miss = len(tones - pcs); extra = len(pcs - tones)
            if miss > 1: continue
            score = miss * 5 + extra * 4 + qi * .3 + (0 if bass == root else .8) + (5 if q in ('sus2', 'sus4', '6', 'm6') else 0) + (3 if miss else 0)
            if best is None or score < best[0]: best = (score, root, q)
    if not best: return None
    _, root, q = best
    if q in ('dim', 'dim7', 'm7♭5'): root, q = (root - 4) % 12, '7'      # the dominant it stands for (G♯dim -> E7)
    q = {'Maj7': '', 'sus4': '', 'sus2': '', '6': '', 'm6': 'm'}.get(q, q)
    return root, q, bass


def spell(root, q, bass, fifths):
    if fifths < 0: names = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭' if fifths <= -4 else 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
    else: names = ['C', 'C♯', 'D', 'E♭' if fifths < 4 else 'D♯', 'E', 'F', 'F♯', 'G', 'G♯' if fifths >= 2 else 'A♭', 'A', 'B♭' if fifths < 4 else 'A♯', 'B']
    r = names[root]; s = r + {'aug': '+'}.get(q, q)
    if bass != root:
        iv = (bass - root) % 12; L = LET[(LET.index(r[0]) + STEP[iv]) % 7]
        d = (bass - NAT[L] + 6) % 12 - 6
        s += '/' + L + {0: '', 1: '♯', -1: '♭', 2: '𝄪', -2: '𝄫'}[d]
    return s


def draft(x, fifths):
    sd = re.search(r'<scoreDef\b[^>]*>', x).group(0); cnt = int(re.search(r'meter\.count="(\d+)"', sd).group(1)); compound = cnt % 3 == 0 and cnt > 3
    bars, _ = PV.bars_of(x); spec = []; prev = None; rows = []
    for i, (unit, notes, harms) in enumerate(bars):
        blen = max([n[1] + n[2] for n in notes] or [0])
        bass = sorted([n for n in notes if n[0] == 'B'], key=lambda n: n[1])
        beat = 1.5 if unit == 8 and compound else 1.0   # 6/8, 9/8, 12/8: the dotted quarter
        pts = [k * beat for k in range(int(blen / beat + 0.999)) if k * beat < blen - 1e-6]
        for n in bass:   # a half-beat bass that walks to a note it holds to the next beat
            if n[1] % beat and n[2] >= beat - 1e-6 and n[1] not in pts: pts.append(n[1])
        pts.sort(); got = []
        for q in pts:
            snd = [n[3] for n in notes if n[1] <= q + 1e-6 < n[1] + n[2]]
            if len({p % 12 for p in snd}) < 2: continue
            c = name_of(snd)
            if c: got.append([q, spell(*c, fifths), c])
        # a neighbour: X Y X over one bass, Y not longer than a beat
        k = 1
        while k + 1 < len(got):
            a, b, c = got[k - 1], got[k], got[k + 1]
            if a[2] == c[2] and a[2][2] == b[2][2] and c[0] - b[0] <= beat + 1e-6: del got[k]   # X the same chord both sides (2026-12-01: E E7 E7 is no neighbour)
            else: k += 1
        # a seventh that resolves into its own triad over the same bass (F7 -> F) is one chord
        got = [g for j, g in enumerate(got) if not (j and got[j - 1][2][0] == g[2][0] and got[j - 1][2][2] == g[2][2] and got[j - 1][2][1] == '7' and g[2][1] == '')]
        rows.append([i + 1, got, unit, notes, harms, blen])
    # an anticipation: a chord on the bar's last half beat that is the next bar's first chord
    for j, r in enumerate(rows[:-1]):
        nxt = rows[j + 1][1]
        if r[1] and nxt and r[1][-1][0] % 1 and r[1][-1][0] > r[5] - 1 + 1e-6 and nxt[0][0] < 1e-6 and r[1][-1][1] == nxt[0][1]: r[1].pop()
    for r in rows:
        out = []
        for q, nm, c in r[1]:
            if nm == prev: continue
            out.append((round(1 + q * r[2] / 4, 3), nm)); prev = nm
        r[1] = out
        spec.append('%d: %s' % (r[0], ', '.join('%g %s' % tc for tc in out)))
    return '; '.join(spec), [tuple(r[:5]) for r in rows]


def line_of(h):
    x = open(os.path.join(ROOT, SH + h + '.mei'), encoding='utf8').read()
    voiced = x if 'type="parts"' in x else subprocess.run(['git', 'show', 'classic/sheets:' + SH + h + '.mei'], capture_output=True, text=True, cwd=ROOT).stdout
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1); m = re.match(r'(\d+)([sf]?)', sig)
    return draft(voiced, int(m.group(1)) * (-1 if m.group(2) == 'f' else 1))[0]


def take(h, fixes):
    bars = dict(part.strip().split(':', 1) for part in line_of(h).split(';'))
    for part in fixes.split(';'):
        if part.strip(): b, rest = part.strip().split(':', 1); assert b.strip() in bars, b; bars[b.strip()] = ' ' + rest.strip()
    line = '; '.join('%s:%s' % (b, bars[b].rstrip()) for b in sorted(bars, key=int))
    tsv = os.path.join(os.path.dirname(HERE), 'polished.tsv')
    rows = [r for r in open(tsv, encoding='utf8').read().splitlines() if not r.startswith(h + '\t')]
    open(tsv, 'w', encoding='utf8').write('\n'.join(rows + [h + '\t' + line]) + '\n')
    print(h, 'taken')


if __name__ == '__main__':
    if sys.argv[1] == '--take': take(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''); sys.exit()
    for h in sys.argv[1:]:
        x = open(os.path.join(ROOT, SH + h + '.mei'), encoding='utf8').read()
        voiced = x if 'type="parts"' in x else subprocess.run(['git', 'show', 'classic/sheets:' + SH + h + '.mei'], capture_output=True, text=True, cwd=ROOT).stdout
        sig = re.search(r'key\.sig="([^"]*)"', x).group(1); m = re.match(r'(\d+)([sf]?)', sig); fifths = int(m.group(1)) * (-1 if m.group(2) == 'f' else 1)
        line, rows = draft(voiced, fifths)
        hb, kind = PV.bars_of(x)
        names = PV.FL if fifths < 0 else PV.SHP
        print('%s (key %s)' % (h, sig))
        for (b, out, unit, notes, harms), (_, _, hh) in zip(rows, hb):
            hn = [(t, c) for t, ty, c in hh if ty in ('', 'medium')]
            beats = []
            for q in sorted({round(n[1], 3) for n in notes}):
                snd = {v: next((n for n in notes if n[0] == v and n[1] <= q + 1e-6 < n[1] + n[2]), None) for v in 'SATB'}
                beats.append('%g:%s' % (1 + q * unit / 4, '/'.join((names[s[3] % 12] if s else '-') for s in snd.values())))
            print(' %2d  auto: %-28s hn: %-22s | %s' % (b, ', '.join('%g %s' % tc for tc in out) or '-', ', '.join('%g %s' % tc for tc in hn) or '-', ' '.join(beats)))
        print('LINE\t%s\t%s' % (h, line))
