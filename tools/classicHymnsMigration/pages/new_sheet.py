#!/usr/bin/env python3
"""Gives a Chinese hymn that borrows another hymn's sheet one of its own, from its printed page (2026-12-29).

The melody comes from the hymn's voices file (pages/voices/<hymn>.py: MELODY, one string per bar, in the page's pitches), the
words and verses from sheetLyrics/<hymn>.json (one character per note), the header (key, tempo, playback style) from the sheet the
hymn borrowed (SOURCE). pages/build_page.py then adds the alto, tenor and bass. Remove sheetLyrics/<hymn>.json afterwards and
remake its translations' overlays (tools/sheet-lyrics/align.py --lang zh Z<n>).

MELODY notes: 'Bb4/.5' as in build_page (beats of a quarter), 'r' a rest; '(' and ')' a slur ('A4/1.5( C5/.5 B4/.5)'),
'~' a tie to the next note, '^' a fermata, '@' the first note of the chorus. Slurred and tied notes take no syllable.
METER = (6, 4, 240) overrides the source's meter and tempo.

usage: python3 pages/new_sheet.py <hymn> [--write]
"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SHEETS = os.path.join(ROOT, 'app/src/main/assets/sheetMei'); LYRICS = os.path.join(ROOT, 'app/src/main/assets/sheetLyrics')
sys.path[:0] = [os.path.join(ROOT, 'tools', 'sheet-lyrics'), os.path.join(HERE, '..', 'tools')]
import chinese, midi_to_sheet as M

DUR = {.25: ('16', 0), .5: ('8', 0), .75: ('8', 1), 1: ('4', 0), 1.5: ('4', 1), 2: ('2', 0), 3: ('2', 1)}
STEP = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}


def parse(bar):
    """[{name, beats, slur_start, slur_end, tie, fermata, chorus}] of one bar"""
    out = []
    for t in bar.split():
        d = dict(chorus=t.startswith('@'), fermata='^' in t, tie='~' in t, start='(' in t, end=')' in t)
        name, beats = (re.sub(r'[@^~()]', '', t).split('/') + ['1'])[:2]
        out.append(dict(d, name=name, beats=float(beats)))
    return out


def pitch(name, shift, steps):
    """a page pitch ('Eb4') moved to our key, as (letter, octave, semitones off the letter)"""
    acc = -1 if name[1] == 'b' else 1 if name[1] == '#' else 0
    midi = STEP[name[0].lower()] + acc + 12 * (int(name[-1]) + 1) + shift
    k = 'cdefgab'.index(name[0].lower()) + steps
    letter = 'cdefgab'[k % 7]
    off = (midi - STEP[letter] + 6) % 12 - 6
    return letter, (midi - STEP[letter] - off) // 12 - 1, off


def measure(notes, alt, shift, steps, compound, words, ids, state):
    acc = {}; items = []; marks = []; beat = 0.0
    for n in notes:
        dur, dots = DUR[n['beats']]
        attrs = 'dur="%s"%s' % (dur, ' dots="1"' if dots else '')
        ids[0] += 1
        if n['name'] == 'r':
            items.append((beat, n['beats'], '<rest xml:id="r%d" %s/>' % (ids[0], attrs))); beat += n['beats']; continue
        letter, octave, off = pitch(n['name'], shift, steps)
        nid = 'n%d' % ids[0]
        head = '<note xml:id="%s" pname="%s" oct="%d" %s' % (nid, letter, octave, attrs)
        sign = {1: 's', -1: 'f', 0: 'n'}[off]
        if off != acc.get((letter, octave), alt[letter]): head += ' accid="%s"' % sign
        elif off: head += ' accid.ges="%s"' % sign
        acc[(letter, octave)] = off
        sung = not (state['slur'] or state['tie'])
        text = ''
        if sung:
            u = words.pop(0)
            label = '<label>1.</label>' if state['first'] else ''
            state['first'] = False
            text = '\n<verse n="1">%s<syl>%s</syl></verse>' % (label, u[0] + u[1] + u[2])
        items.append((beat, n['beats'], head + ('>%s</note>' % text if text else '/>')))
        if state['tie']: marks.append('<tie startid="#%s" endid="#%s"/>' % (state['tie'], nid))
        state['tie'] = nid if n['tie'] else None
        if n['start']: state['slur'] = nid
        if n['end']: marks.append('<slur startid="#%s" endid="#%s"/>' % (state['slur'], nid)); state['slur'] = None
        if n['fermata']: marks.append('<fermata startid="#%s" place="above"/>' % nid)
        if n['chorus']: marks.append('<dir startid="#%s" place="above" staff="1"><rend rend="box" fontweight="bold">副</rend></dir>' % nid)
        beat += n['beats']
    # beam the flagged notes of one beat (a dotted quarter in compound meters)
    size = 1.5 if compound else 1.0
    xml = []; group = []
    def flush():
        if len(group) > 1: xml.append('<beam>\n%s\n</beam>' % '\n'.join(g[2] for g in group))
        else: xml.extend(g[2] for g in group)
        group.clear()
    for it in items:
        flagged = it[1] < 1 and it[2].startswith('<note')
        if group and (not flagged or int(it[0] / size + 1e-6) != int(group[0][0] / size + 1e-6)): flush()
        if flagged: group.append(it)
        else: xml.append(it[2])
    flush()
    return '\n'.join(xml), marks


def make(hymn, write):
    g = {'bar': lambda *a: a}
    exec(open(os.path.join(HERE, 'voices', hymn + '.py'), encoding='utf8').read(), g)
    melody, source, shift = g['MELODY'], g['SOURCE'], g['SHIFT']
    steps = g.get('STEPS', round(shift * 7 / 12))
    o = json.load(open(os.path.join(LYRICS, hymn + '.json'), encoding='utf8'))
    text = ''.join(s if isinstance(s, str) else s[0] for _, s in sorted(o['syl'].items(), key=lambda kv: int(kv[0][1:])) if s)
    words = chinese.units(text.replace('‿', ''))
    src = open(os.path.join(SHEETS, source + '.mei'), encoding='utf8').read()
    head = src[:src.index('<measure')]
    head = re.sub(r'(<title type="main">)[^<]*', r'\g<1>' + o['title'], head)
    head = re.sub(r'(<title type="subordinate">)[^<]*', r'\g<1>' + o['subtitle'], head)
    head = re.sub(r'(<identifier type="(?:hymn|number)">)[^<]*', r'\g<1>' + hymn, head)
    head = head.replace('<identifier type="parts">SATB</identifier>', '').replace('<staffGrp symbol="brace" bar.thru="true">', '<staffGrp>')
    head = re.sub(r'<staffDef n="2"[^>]*/>', '', head)
    if 'METER' in g:
        count, unit, bpm = g['METER']
        head = re.sub(r' meter\.sym="[^"]*"', '', head)
        head = re.sub(r'meter\.count="\d+" meter\.unit="\d+"', 'meter.count="%d" meter.unit="%d"' % (count, unit), head)
        head = re.sub(r'midi\.bpm="\d+"', 'midi.bpm="%d"' % bpm, head)
    compound = re.search(r'meter\.unit="(\d+)"', head)[1] == '8'
    alt, _ = M.key_alters(re.search(r'key\.sig="([^"]*)"', head)[1])
    ids = [0]; state = {'slur': None, 'tie': None, 'first': True}; out = [head]; marks_later = []
    for i, bar in enumerate(melody, 1):
        xml, marks = measure(parse(bar), alt, shift, steps, compound, words, ids, state)
        attrs = ' metcon="false"' if i == 1 else ' right="end"' if i == len(melody) else ''
        out.append('<measure n="%d"%s><staff n="1"><layer n="1">\n%s\n</layer></staff>\n%s</measure>\n'
                   % (i, attrs, xml, ''.join(m + '\n' for m in marks)))
    assert not words, ('syllables left over', len(words), words[:8])
    back = ''.join('<lg label="%s">%s</lg>\n' % (v['label'], ''.join('<l>%s</l>' % l for l in v['lines'])) for v in o.get('verses', []))
    out.append('</section></score></mdiv></body>\n%s</music></mei>\n' % ('<back><div type="verses">\n%s</div>\n</back>\n' % back if back else ''))
    new = ''.join(out)
    if write: open(os.path.join(SHEETS, hymn + '.mei'), 'w', encoding='utf8').write(new)
    print(hymn, len(melody), 'bars')


if __name__ == '__main__':
    for h in [a for a in sys.argv[1:] if not a.startswith('--')]: make(h, '--write' in sys.argv)
