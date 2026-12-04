#!/usr/bin/env python3
"""Tie the lower voices where the melody is tied: when the melody (staff 1, layer 1) has a tie from note s to note e and
another voice plays the same pitch in the note that ends where s ends and in the note that starts where e starts, that
voice's two notes are tied too (tie="i" / "t", "m" in the middle of a chain). Dry run unless --write.
usage: tie_voices.py [--write] [ids...]   (no ids = every sheet in app/src/main/assets/sheetMei)"""
import sys, re, os, glob
from fractions import Fraction as Fr
from lxml import etree
DIR = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'assets', 'sheetMei')
NS = '{http://www.music-encoding.org/ns/mei}'
def tag(e): return e.tag.replace(NS, '') if isinstance(e.tag, str) else ''
def dur_of(n, f):
    d = int(n.get('dur')); v = Fr(1, d); h = v
    for _ in range(int(n.get('dots', 0) or 0)): h /= 2; v += h
    return v * f
def layer_notes(layer, off):
    """[(element, onset, end)] of a layer, tuplets scaled"""
    out = []; t = Fr(0)
    def walk(e, f):
        nonlocal t
        for c in e:
            g = tag(c)
            if g == 'tuplet': walk(c, f * Fr(int(c.get('numbase')), int(c.get('num'))))
            elif g in ('beam', 'graceGrp'): walk(c, f)
            elif g in ('note', 'rest', 'space') and c.get('dur'):
                d = dur_of(c, f); out.append((c, off + t, off + t + d, g)); t += d
            elif g == 'chord': d = dur_of(c, f); out.append((c, off + t, off + t + d, 'chord')); t += d
    walk(layer, Fr(1)); return out
def pitch(n): return (n.get('pname'), n.get('oct'), n.get('accid.ges') or n.get('accid') or '')
def analyse(path):
    root = etree.parse(path).getroot()
    layers = {}   # (staff, layer) -> list
    off = Fr(0)
    for m in root.iter(NS + 'measure'):
        w = Fr(0)
        for st in m.findall(NS + 'staff'):
            for ly in st.findall(NS + 'layer'):
                L = layer_notes(ly, off); layers.setdefault((st.get('n'), ly.get('n')), []).extend(L)
                if L: w = max(w, L[-1][2] - off)
        off += w
    mel = layers.get(('1', '1'), [])
    byid = {n.get('{http://www.w3.org/XML/1998/namespace}id'): (n, a, b) for n, a, b, g in mel if g == 'note'}
    ties = []
    for t in root.iter(NS + 'tie'):
        s, e = byid.get(t.get('startid', '')[1:]), byid.get(t.get('endid', '')[1:])
        if s and e and s[2] == e[1]: ties.append((s, e))
    ties_attr = [(x, y) for x, y in zip(mel, mel[1:]) if x[3] == 'note' and y[3] == 'note' and x[0].get('tie') in ('i', 'm') and y[0].get('tie') in ('t', 'm')]
    ties += [((x[0], x[1], x[2]), (y[0], y[1], y[2])) for x, y in ties_attr]
    todo = {}   # id -> set of 'i','t'
    for (sn, sa, sb), (en, ea, eb) in ties:
        for key, L in layers.items():
            if key == ('1', '1'): continue
            x = [q for q in L if q[2] == sb and q[3] == 'note']; y = [q for q in L if q[1] == ea and q[3] == 'note']
            if x and y and pitch(x[0][0]) == pitch(y[0][0]) and x[0][1] < y[0][1]:
                # the voice must not be a part of a tuplet mismatch: both notes lie in this layer only
                todo.setdefault(x[0][0].get('{http://www.w3.org/XML/1998/namespace}id'), set()).add('i')
                todo.setdefault(y[0][0].get('{http://www.w3.org/XML/1998/namespace}id'), set()).add('t')
    return todo, {q[0].get('{http://www.w3.org/XML/1998/namespace}id'): q[0].get('tie') for L in layers.values() for q in L}
def main():
    write = '--write' in sys.argv; ids = [a for a in sys.argv[1:] if not a.startswith('--')]
    files = [os.path.join(DIR, i + '.mei') for i in ids] if ids else sorted(glob.glob(os.path.join(DIR, '*.mei')))
    nf = nt = 0; changed = []
    for p in files:
        try: todo, cur = analyse(p)
        except Exception as ex: print('skip', os.path.basename(p), ex); continue
        todo = {k: v for k, v in todo.items() if not (cur.get(k) and (cur[k] in v or cur[k] == 'm'))}
        if not todo: continue
        nf += 1; nt += sum(1 for v in todo.values() if 'i' in v); changed.append(os.path.basename(p)[:-4])
        if write:
            x = open(p, encoding='utf-8').read()
            for k, v in todo.items():
                m = re.search(r'<note xml:id="%s"([^>]*?)(/?)>' % re.escape(k), x)
                if not m: print('not found', k, p); continue
                attrs = m.group(1); c = re.search(r' tie="([a-z])"', attrs)
                new = ('m' if c else ('m' if v == {'i', 't'} else ('i' if 'i' in v else 't')))
                if c: attrs = attrs.replace(c.group(0), ' tie="m"')
                else: attrs += ' tie="%s"' % new
                x = x[:m.start()] + '<note xml:id="%s"%s%s>' % (k, attrs, m.group(2)) + x[m.end():]
            open(p, 'w', encoding='utf-8').write(x)
    print('%d sheets, %d new voice ties %s' % (nf, nt, '(written)' if write else '(dry run)'))
    if len(changed) < 60: print(' '.join(changed))
main()
