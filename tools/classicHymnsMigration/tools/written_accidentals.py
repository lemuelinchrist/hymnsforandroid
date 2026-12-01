#!/usr/bin/env python3
"""Finds (and with --write fixes) notes whose sound (accid.ges, nothing written) differs from what a reader of the printed bar takes them
for: the last accidental written on that line of the staff earlier in the bar, in any layer (in the note's own layer also at the same
onset), else the key signature in force (a <scoreDef key.sig> between bars changes it). The player reads accid.ges first, so these notes
sound right and print wrong: E142 bar 11, an alto F-natural on beat 3, then the melody's F-sharp on beat 4 with no sharp written.
The fix writes the accidental (accid = the accid.ges value); the sound does not change.  (2026-12-01, LESSONS.md section 20.)

usage: python3 tools/written_accidentals.py [--write] [<hymn>...]      (no hymn: every sheet)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import graft_voices as G, fix_naturals as F
SH = os.path.abspath(os.path.join(HERE, '..', '..', '..', 'app/src/main/assets/sheetMei'))
ACC = G.ACC


def dur(a):
    if a.get('grace'): return 0
    d = 4.0 / int(a.get('dur', '4')); dd = d
    for _ in range(int(a.get('dots', '0'))): dd /= 2; d += dd
    return d


def bad_notes(x):
    """[(bar, staff, layer, xml:id, pitch name, sounding accid, accidental the reader takes)]"""
    ks = G.keys_by_bar(x); out = []
    for i, m in enumerate(G.MEAS.findall(x)):
        alt, _ = F.M.key_alters(ks[i])
        for st in re.finditer(r'<staff n="(\d)">(.*?)</staff>', m, re.S):
            notes = []
            for ly in re.finditer(r'<layer n="(\d)">(.*?)</layer>', st.group(2), re.S):
                pos = 0
                for el in re.finditer(r'<(note|rest|space|chord|tuplet)\b([^>]*)>', ly.group(2)):
                    a = dict(re.findall(r'([\w.:]+)="([^"]*)"', el.group(2)))
                    if el.group(1) in ('chord', 'tuplet'): continue
                    if el.group(1) == 'note' and 'pname' in a: notes.append((pos, ly.group(1), a))
                    pos += dur(a)
            for t, l, a in notes:
                if 'accid' in a or 'accid.ges' not in a: continue
                k = (a['pname'], a['oct'])
                prev = [(t2, a2) for t2, l2, a2 in notes if 'accid' in a2 and (a2['pname'], a2['oct']) == k and
                        (t2 < t - 1e-6 or (l2 == l and t2 <= t and a2 is not a))]
                shown = ACC[max(prev, key=lambda z: z[0])[1]['accid']] if prev else alt[a['pname']]
                if shown != ACC[a['accid.ges']]:
                    out.append((i + 1, st.group(1), l, a.get('xml:id'), a['pname'] + a['oct'], a['accid.ges'], shown))
    return out


def fix(x):
    done = []
    while True:
        b = bad_notes(x)
        if not b: return x, done
        t = re.search(r'<note\b[^>]*xml:id="%s"[^>]*>' % re.escape(b[0][3]), x).group(0)
        g = re.search(r'accid\.ges="([^"]*)"', t).group(1)
        x = x.replace(t, t.replace('accid.ges="%s"' % g, 'accid="%s" accid.ges="%s"' % (g, g), 1), 1); done.append(b[0])


if __name__ == '__main__':
    hymns = [a for a in sys.argv[1:] if not a.startswith('--')] or sorted(f[:-4] for f in os.listdir(SH) if f.endswith('.mei'))
    n = 0
    for h in hymns:
        p = os.path.join(SH, h + '.mei'); x = open(p, encoding='utf8').read()
        new, done = fix(x)
        for bar, st, ly, xid, nm, g, _ in done: print('%s bar %d staff %s layer %s %s: accid="%s" written' % (h, bar, st, ly, nm, g))
        if done and '--write' in sys.argv: open(p, 'w', encoding='utf8').write(new)
        n += len(done)
    print(n, 'accidentals', 'written' if '--write' in sys.argv else 'to write')
