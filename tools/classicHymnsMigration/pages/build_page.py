#!/usr/bin/env python3
"""Puts the alto, tenor and bass read from a printed page (a table file, pages/voices/<hymn>.py) on our sheet of a hymn (2026-12-02).

A table file holds SHIFT (semitones from the page's key to our sheet's; STEPS, the letters to move by, when SHIFT alone guesses wrong) and ALTO, TENOR, BASS: one bar('...') per bar of our sheet,
the page's notes as printed ('Eb4', 'F#3'; '/2' for two beats, '/.5' for an eighth); pages/read_page.py prints them in this form.
Like pages/build_E66.py: the sheet's own chords become the Medium level, the Original chords are named from the four voices (to be
polished with tools/polish_auto.py and tools/apply_polish.py), the staff of the lower voices is added.

usage: python3 pages/build_page.py pages/voices/<file>.py <hymn>... [--write]   (without --write: checks the bars and prints the chords)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
import add_voices as A, courtesy, midi_to_sheet as M


def bar(*notes):
    """'Eb4 Eb4 Eb4 Eb4/.5 C4/.5' -> [(pitch name, beats, triplet units, tied)]; 'G3/t' is a triplet eighth (a third of a beat), 'G3/2t' a
    triplet quarter (two thirds), three units of them make one beat; a '~' at the end ties the note to the next one ('G3~ G3/t');
    'r' is a rest ('r/2' a half rest), written as printed"""
    out = []
    for t in ' '.join(notes).split():
        tie = t.endswith('~'); t = t.rstrip('~')
        name, d = (t.split('/') + [''])[:2]
        if d.endswith('t'):
            u = int(d[:-1] or 1); out.append((name, u / 3, u, tie))
        else: out.append((name, float(d) if d else 1.0, 0, tie))
    return out


TICKS = {(1, 1, 1): [1, 2, 1], (2, 1): [3, 1], (1, 2): [1, 3], (2, 2, 2): [3, 2, 3]}   # a triplet on the sixteenth grid (the build's),
# written as a triplet after: one beat of triplet eighths, or (E152) two beats of triplet quarters


def triplets(notes):
    """the notes of one voice in one bar with ticks: [(name, ticks, unit or 0, tied, group number or None)]"""
    out = []; i = 0; g = 0
    while i < len(notes):
        name, beats, u, tie = notes[i]
        if not u: out.append((name, int(round(beats * 4)), 0, tie, None)); i += 1; continue
        j = i; us = []
        while j < len(notes) and notes[j][2] and not (us and sum(us) % 3 == 0): us.append(notes[j][2]); j += 1
        assert tuple(us) in TICKS, ('a triplet must fill one beat (or two beats of triplet quarters)', us)
        for k, tk in zip(range(i, j), TICKS[tuple(us)]): out.append((notes[k][0], tk, notes[k][2], notes[k][3], g))
        g += 1; i = j
    return out


def retime(xml, plan, show=False, tied_in=False):
    """write the triplet notes of a voice's bar as a triplet (<tuplet>, eighths and quarters) and add the ties (tied_in: the voice's
    last note of the bar before is tied to this bar's first)"""
    plan = [q for q in plan if q[0] != 'r']   # (rests are not retimed: no rest inside a triplet)
    parts = re.split(r'(<note\b[^>]*/>)', xml)
    notes = [k for k in range(1, len(parts), 2)]
    if len(notes) != len(plan): return xml   # (a note split in pieces: leave it on the grid)
    for k, (name, tk, u, tie, g) in zip(notes, plan):
        e = parts[k]
        if u: e = re.sub(r' dots="1"', '', re.sub(r'dur="\d+"', 'dur="%d"' % (8 if u == 1 else 4), e))
        parts[k] = e
    for i, (k, (name, tk, u, tie, g)) in enumerate(zip(notes, plan)):
        before = plan[i - 1][3] if i else tied_in
        if tie or before: parts[k] = parts[k].replace('/>', ' tie="%s"/>' % ('m' if tie and before else 'i' if tie else 't'))
    for i, (k, (name, tk, u, tie, g)) in enumerate(zip(notes, plan)):
        if g is None: continue
        if i == 0 or plan[i - 1][4] != g: parts[k] = '<tuplet num="3" numbase="2" num.visible="%s" bracket.visible="false">' % ('true' if show else 'false') + parts[k]
        if i + 1 == len(plan) or plan[i + 1][4] != g: parts[k] = parts[k] + '</tuplet>'
    return ''.join(parts)


def tied(table, bi):
    """whether a voice's last note of the bar before is tied over the barline"""
    return bool(bi and table[bi - 1][-1][3])


class P(int):
    """a pitch that remembers its letter: the page's note moved to our key keeps its spelling (a printed G-sharp moved down a
    whole step stays F-sharp, not G-flat)"""
    letter = None


def n(name):
    L = name[0]; acc = -1 if name[1] == 'b' else 0 if name[1].isdigit() else 1; o = int(name[-1])
    p = P({'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[L] + acc + 12 * (o + 1) + SHIFT)
    k = 'CDEFGAB'.index(L) + (round(SHIFT * 7 / 12) if STEPS is None else STEPS)
    p.letter = 'cdefgab'[k % 7]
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
STEPS = _g.get('STEPS')   # letters to move by; give it where SHIFT alone guesses wrong (A to A-flat: SHIFT -1, STEPS 0)


def build(HYMN, write):
    PATH = os.path.join(A.SHEETS, HYMN + '.mei')
    x = open(PATH, encoding='utf8').read()
    if 'type="parts"' in x: x = __import__('strip_voices').strip(x)
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1)
    alt, kind = M.key_alters(sig)
    bars = A.sheet_bars(x, alt)
    balts = A.bar_alts(x, alt)
    assert len(bars) == len(ALTO) == len(TENOR) == len(BASS), (len(bars), len(ALTO))
    vs = {'A': [], 'T': [], 'B': []}
    for bi, (b0, blen, notes) in enumerate(bars):
        for v, tab in (('A', ALTO), ('T', TENOR), ('B', BASS)):
            t = b0
            for name, d, u, tie, g in triplets(tab[bi]):
                if name != 'r': vs[v].append((t, d, n(name)))   # (a rest: a gap, which layer_xml writes as a rest)
                t += d
            assert abs(t - b0 - (sum(d for o, d, p in notes) if bi == len(bars) - 1 else blen)) < 1e-6, (HYMN, bi + 1, v, t - b0, blen)   # the last bar: as long as its melody (a triplet bar's length is a float)
    original = A.chords_of(bars, [m for b in bars for m in b[2]], vs, kind, 4)
    ids = [100]; ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S)); out = []; last = 0
    for bi, mm in enumerate(ms):
        m = mm.group(0); b = bars[bi]; acc1, acc2 = {}, {}
        alto = retime(A.layer_xml(b, vs['A'], balts[bi], kind, ids, acc1), triplets(ALTO[bi]), not any(t[2] for t in TENOR[bi]), tied(ALTO, bi))   # (the alto's own 3 where the tenor has no triplet: C255)
        ten = retime(A.layer_xml(b, vs['T'], balts[bi], kind, ids, acc2), triplets(TENOR[bi]), True, tied(TENOR, bi))   # the 3 once, over the lower staff
        bas = retime(A.layer_xml(b, vs['B'], balts[bi], kind, ids, dict()), triplets(BASS[bi]), tied_in=tied(BASS, bi))
        if not vs['T']: ten = ten.replace('<rest', '<space')   # a page with no tenor at all (E1357): no rest signs for a voice it lacks
        m = re.sub(r'(<staff n="1">.*?</layer>)', lambda g: g.group(1) + '\n<layer n="2">' + alto + '</layer>', m, count=1, flags=re.S)
        m = m.replace('</staff>', '</staff>\n<staff n="2"><layer n="1">' + ten + '</layer><layer n="2">' + bas + '</layer></staff>', 1)
        m = re.sub(r'<harm\b(?![^>]*type=)', '<harm type="medium"', m)   # hymnal.net's chords: the Medium level
        m = m.replace('</measure>', ''.join('<harm staff="1" tstamp="%g" place="above">%s</harm>\n' % (t, c) for t, c in original[bi]) + '</measure>')
        out.append(x[last:mm.start()]); out.append(m); last = mm.end()
    out.append(x[last:]); new = ''.join(out)
    new = new.replace('<staffGrp>', '<staffGrp symbol="brace" bar.thru="true">', 1)
    new = re.sub(r'(<staffDef n="1"[^>]*/>)', r'\1<staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>', new, count=1)
    # the Chorale mark too: without it the viewer has no level button, so no way to show the four voices
    hands = '' if 'type="hands"' in new else '<identifier type="hands">dynamic/chorale/half rh=1:beat</identifier>'
    new = new.replace('</pubStmt>', hands + '<identifier type="parts">SATB</identifier></pubStmt>', 1)
    new = courtesy.mark(new)[0]   # the reminder accidentals the printed page shows
    if write: open(PATH, 'w', encoding='utf8').write(new)
    for bi, o in enumerate(original): print(bi + 1, ' '.join('%g:%s' % (t, c) for t, c in o))
    return new


if __name__ == '__main__':
    for h in HYMNS: print('==', h); build(h, '--write' in sys.argv)
