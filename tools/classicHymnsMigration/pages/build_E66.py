#!/usr/bin/env python3
"""E66 'How sweet the Name of Jesus sounds' (and E1220, same tune and melody) made from the printed page (the user's photo, 2026-12-02).

The MIDI of this tune is a piano part (heard), so the alto, tenor and bass come from the hymnal's page. The page is in A-flat, our
sheet (from the hymnal.net sheet) in G: the page's notes are written here as printed and moved down a half step. The heads were
placed on their staff lines with a notehead finder on the photo (pages/find_heads.py), the
touching heads and the half notes looked at in zooms. The melody of our sheet is the page's soprano in every bar. The sheet's own
chords become the Medium level (hymnal.net's); the Original chords are named from the four voices and polished by hand.

usage: python3 pages/build_E66.py [E66|E1220] [--write]
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
import add_voices as A, midi_to_sheet as M

HYMN = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'E66'
PATH = os.path.join(A.SHEETS, HYMN + '.mei')
SHIFT = -1   # the page (A-flat) to our sheet (G)


def n(name):
    """a pitch of the page: 'Db4' = D flat 4"""
    L = name[0]; acc = -1 if name[1] == 'b' else 0 if name[1].isdigit() else 1; o = int(name[-1])
    return {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[L] + acc + 12 * (o + 1) + SHIFT


def bar(*notes):
    """'Eb4 Eb4 Eb4 Eb4/.5 C4/.5' -> [(pitch name, beats)]"""
    return [(t.split('/')[0], float(t.split('/')[1]) if '/' in t else 1.0) for t in ' '.join(notes).split()]


# the page, bar by bar (the sheet's bars; bar 1 is the pickup, the last beat of bars 5, 9 and 13 is the next line's pickup)
ALTO = [
    bar('C4'),
    bar('Eb4 Eb4 Eb4 Eb4/.5 C4/.5'),
    bar('Db4 Db4 Bb3 Ab3'),
    bar('Bb3 C4 Db4 Db4'),   # (beat 4: D-flat, below the line, as in bar 12; first read as E-flat, put right by pages/read_page.py)
    bar('Eb4/3 Eb4'),
    bar('Eb4 G4 Eb4 Ab4'),
    bar('F4 F4 F4 F4'),
    bar('F4 Db4/.5 Db4/.5 Db4 Db4'),   # (two eighths under 'a-way', as printed)
    bar('C4/3 C4'),
    bar('Eb4 Eb4 Eb4 Eb4/.5 C4/.5'),
    bar('Db4/1.5 Eb4/.5 Db4/.5 C4/.5 Ab3'),
    bar('Bb3 C4 Db4 Db4'),
    bar('Eb4/3 Eb4'),
    bar('Eb4 G4 Eb4 Ab4'),
    bar('F4 F4 F4 F4'),
    bar('Db4 Db4 Db4 Db4'),
    bar('C4/3'),
]
TENOR = [
    bar('Ab3'),
    bar('C4 C4 C4/.5 Bb3/.5 Ab3'),
    bar('Ab3 Ab3 G3 Eb3'),
    bar('Eb3 Ab3 Ab3 Bb3'),
    bar('Ab3/.75 Bb3/.25 C4/.5 Ab3/.5 G3 Ab3'),
    bar('C4 Db4 C4 Gb3'),
    bar('Ab3 Ab3 Db4 C4'),
    bar('Db4 Ab3 G3 Ab3/.5 G3/.5'),
    bar('Eb3/3 Ab3'),
    bar('C4 C4 C4/.5 Bb3/.5 Ab3'),
    bar('Ab3/3 Eb3'),
    bar('Eb3 Ab3 Ab3 Bb3'),
    bar('Ab3/.75 Bb3/.25 C4/.5 Ab3/.5 G3 C4'),
    bar('C4 Db4 C4 Gb3'),
    bar('Ab3 Ab3 Db4 C4'),
    bar('Ab3 Ab3 G3 Ab3/.5 G3/.5'),
    bar('Eb3/3'),
]
BASS = [
    bar('Ab2'),
    bar('Ab2 Ab2 Ab2 Ab2'),
    bar('Db3 Db3 Eb3 Ab2'),
    bar('Eb2 Ab2 Db3 Bb2'),
    bar('Eb3/3 Ab3'),
    bar('Ab3 Bb3 Ab3 Gb3'),
    bar('F3 F3 F3 F3'),
    bar('Db3 Bb2 Eb3 Eb3'),
    bar('Ab2/3 Ab2'),
    bar('Ab2 Ab3 Ab3 Ab3'),
    bar('Db3/2 Ab2 Ab2'),
    bar('Eb2 Ab2 Db3 Bb2'),
    bar('Eb3/3 Ab3'),
    bar('Ab3 Bb3 Ab3 Gb3'),
    bar('F3 F3 F3 F3'),
    bar('Db3 Bb2 Eb3 Eb3'),
    bar('Ab2/3'),
]


def build(write):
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
            assert t - b0 == (sum(d for o, d, p in notes) if bi == len(bars) - 1 else blen), (HYMN, bi + 1, v, t - b0, blen)   # the last bar: as long as its melody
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
    build('--write' in sys.argv)
