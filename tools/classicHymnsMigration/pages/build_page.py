#!/usr/bin/env python3
"""Puts the alto, tenor and bass read from a printed page (a table file, pages/voices/<hymn>.py) on our sheet of a hymn (2026-12-02).

A table file holds SHIFT (semitones from the page's key to our sheet's) and ALTO, TENOR, BASS: one bar('...') per bar of our sheet,
the page's notes as printed ('Eb4', 'F#3'; '/2' for two beats, '/.5' for an eighth); pages/read_page.py prints them in this form.
Like pages/build_E66.py: the sheet's own chords become the Medium level, the Original chords are named from the four voices (to be
polished with tools/polish_auto.py and tools/apply_polish.py), the staff of the lower voices is added.

usage: python3 pages/build_page.py pages/voices/<file>.py <hymn>... [--write]   (without --write: checks the bars and prints the chords)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
import add_voices as A, midi_to_sheet as M


def bar(*notes):
    """'Eb4 Eb4 Eb4 Eb4/.5 C4/.5' -> [(pitch name, beats)]"""
    return [(t.split('/')[0], float(t.split('/')[1]) if '/' in t else 1.0) for t in ' '.join(notes).split()]


class P(int):
    """a pitch that remembers its letter: the page's note moved to our key keeps its spelling (a printed G-sharp moved down a
    whole step stays F-sharp, not G-flat)"""
    letter = None


def n(name):
    L = name[0]; acc = -1 if name[1] == 'b' else 0 if name[1].isdigit() else 1; o = int(name[-1])
    p = P({'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[L] + acc + 12 * (o + 1) + SHIFT)
    p.letter = 'cdefgab'['CDEFGAB'.index(L) + round(SHIFT * 7 / 12) - 7 * (('CDEFGAB'.index(L) + round(SHIFT * 7 / 12)) // 7)]
    return p


_spell = M.spell
def spell(midi, alt, kind):
    l = getattr(midi, 'letter', None)
    if l is None: return _spell(midi, alt, kind)
    nat = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}[l]
    acc = (int(midi) - nat + 6) % 12 - 6
    if acc not in (-1, 0, 1): return _spell(midi, alt, kind)   # (a letter two steps away: spell it as the key does)
    o = (int(midi) - nat - acc) // 12 - 1
    w = {1: 's', -1: 'f', 0: 'n'}[acc]
    return (l, o, None, {1: 's', -1: 'f', 0: None}[acc]) if acc == alt[l] else (l, o, w, None)
M.spell = spell


TABLES = sys.argv[1]; HYMNS = [a for a in sys.argv[2:] if not a.startswith('--')]
_g = {'bar': bar}; exec(open(TABLES, encoding='utf8').read(), _g)
SHIFT, ALTO, TENOR, BASS = _g['SHIFT'], _g['ALTO'], _g['TENOR'], _g['BASS']


def build(HYMN, write):
    PATH = os.path.join(A.SHEETS, HYMN + '.mei')
    x = open(PATH, encoding='utf8').read()
    if 'type="parts"' in x: x = __import__('strip_voices').strip(x)
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1)
    alt, kind = M.key_alters(sig)
    bars = A.sheet_bars(x, alt)
    assert len(bars) == len(ALTO) == len(TENOR) == len(BASS), (len(bars), len(ALTO))
    vs = {'A': [], 'T': [], 'B': []}
    for bi, (b0, blen, notes) in enumerate(bars):
        for v, tab in (('A', ALTO), ('T', TENOR), ('B', BASS)):
            t = b0
            for name, beats in tab[bi]:
                d = int(round(beats * 4)); vs[v].append((t, d, n(name))); t += d
            assert abs(t - b0 - (sum(d for o, d, p in notes) if bi == len(bars) - 1 else blen)) < 1e-6, (HYMN, bi + 1, v, t - b0, blen)   # the last bar: as long as its melody (a triplet bar's length is a float)
    original = A.chords_of(bars, [m for b in bars for m in b[2]], vs, kind, 4)
    ids = [100]; ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S)); out = []; last = 0
    for bi, mm in enumerate(ms):
        m = mm.group(0); b = bars[bi]; acc1, acc2 = {}, {}
        alto = A.layer_xml(b, vs['A'], alt, kind, ids, acc1)
        ten = A.layer_xml(b, vs['T'], alt, kind, ids, acc2); bas = A.layer_xml(b, vs['B'], alt, kind, ids, dict())
        m = re.sub(r'(<staff n="1">.*?</layer>)', lambda g: g.group(1) + '\n<layer n="2">' + alto + '</layer>', m, count=1, flags=re.S)
        m = m.replace('</staff>', '</staff>\n<staff n="2"><layer n="1">' + ten + '</layer><layer n="2">' + bas + '</layer></staff>', 1)
        m = re.sub(r'<harm\b(?![^>]*type=)', '<harm type="medium"', m)   # hymnal.net's chords: the Medium level
        m = m.replace('</measure>', ''.join('<harm staff="1" tstamp="%g" place="above">%s</harm>\n' % (t, c) for t, c in original[bi]) + '</measure>')
        out.append(x[last:mm.start()]); out.append(m); last = mm.end()
    out.append(x[last:]); new = ''.join(out)
    new = new.replace('<staffGrp>', '<staffGrp symbol="brace" bar.thru="true">', 1)
    new = re.sub(r'(<staffDef n="1"[^>]*/>)', r'\1<staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>', new, count=1)
    new = new.replace('</pubStmt>', '<identifier type="parts">SATB</identifier></pubStmt>', 1)
    if write: open(PATH, 'w', encoding='utf8').write(new)
    for bi, o in enumerate(original): print(bi + 1, ' '.join('%g:%s' % (t, c) for t, c in o))
    return new


if __name__ == '__main__':
    for h in HYMNS: print('==', h); build(h, '--write' in sys.argv)
