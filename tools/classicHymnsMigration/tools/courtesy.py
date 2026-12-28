#!/usr/bin/env python3
"""Shows the reminder accidentals on a four-voice sheet, as the printed hymnals do (2026-12-28).

The converters and pages/build_page.py write a sign only where the bar needs one, so after a D natural the D flat of the next bar is
read from the key alone. Here a note gets its sign written when the same note (letter and octave, same staff) ended the bar before
altered away from the key, or another voice of the staff altered it earlier in this bar. Only the sign changes, never a pitch.
pages/build_page.py runs this on every sheet it builds.

usage: python3 tools/courtesy.py [--write] <hymn>...     prints the notes (bar, staff, voice, note, sign)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import add_voices as A, midi_to_sheet as M

ALTER = {'s': 1, 'f': -1, 'n': 0}
SIGN = {1: 's', -1: 'f', 0: 'n'}


def notes_of(layer):
    """[(onset in whole notes, match of the <note>, attributes)] of one layer"""
    out = []; t = 0.0; scale = 1.0
    for m in re.finditer(r'<(?:note|rest|space|tuplet|/tuplet)\b[^>]*>', layer):
        tag = m.group(0)
        if tag.startswith('</tuplet'): scale = 1.0; continue
        a = dict(re.findall(r'([\w.:]+)="([^"]*)"', tag))
        if tag.startswith('<tuplet'): scale = int(a.get('numbase', 2)) / int(a.get('num', 3)); continue
        if 'dur' not in a or 'grace' in a: continue
        if tag.startswith('<note'): out.append((t, m, a))
        t += 1.0 / int(a['dur']) * (2 - 0.5 ** int(a.get('dots', 0))) * scale
    return out


def mark(x):
    """(the sheet with the reminder signs, [(bar, staff, voice, note, sign)])"""
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1)
    alts = A.bar_alts(x, M.key_alters(sig)[0])
    last = {}    # (staff, letter, octave) -> how the bar before left it
    changed = []; out = []; end = 0
    for bi, mm in enumerate(re.finditer(r'<measure\b.*?</measure>', x, re.S)):
        measure = mm.group(0); alt = alts[bi]; now = {}; edits = []
        for sm in re.finditer(r'<staff\b[^>]*\bn="(\d+)"[^>]*>(.*?)</staff>', measure, re.S):
            staff = sm.group(1); notes = []
            for lm in re.finditer(r'<layer\b[^>]*\bn="(\d+)"[^>]*>(.*?)</layer>', sm.group(2), re.S):
                base = sm.start(2) + lm.start(2)
                notes += [(t, int(lm.group(1)), base + m.start(), m.group(0), a) for t, m, a in notes_of(lm.group(2))]
            altered = set(); seen = set()   # pitches another voice has altered in this bar; (voice, pitch) already met
            carried = {}   # (voice, pitch) -> the sign written earlier in this bar
            for t, voice, pos, tag, a in sorted(notes, key=lambda n: (n[0], n[1])):
                l, o = a['pname'], a['oct']; key = (staff, l, o)
                if 'accid' in a: carried[voice, l, o] = ALTER.get(a['accid'], 0)
                # a note with no accidental of its own (the melody's) sounds as the bar so far says, else as the key says
                alter = ALTER.get(a.get('accid') or a.get('accid.ges'), carried.get((voice, l, o), alt[l]))
                first = (voice, l, o) not in seen; seen.add((voice, l, o))
                remind = (first and last.get(key, alt[l]) != alt[l]) or key in altered
                if remind and alter == alt[l] and 'accid' not in a and a.get('tie') not in ('t', 'm'):
                    if 'accid.ges' in a: new = tag.replace(' accid.ges="', ' accid="')
                    else: new = tag.replace('pname="%s"' % l, 'pname="%s" accid="%s"' % (l, SIGN[alter]))
                    edits.append((pos, len(tag), new))
                    changed.append((bi + 1, int(staff), voice, l + o, SIGN[alter]))
                if alter != alt[l]: altered.add(key)
                now[key] = alter
        for pos, n, new in sorted(edits, reverse=True): measure = measure[:pos] + new + measure[pos + n:]
        out.append(x[end:mm.start()]); out.append(measure); end = mm.end()
        last = now
    out.append(x[end:])
    return ''.join(out), changed


if __name__ == '__main__':
    for h in [a for a in sys.argv[1:] if not a.startswith('--')]:
        path = os.path.join(A.SHEETS, h + '.mei')
        new, changed = mark(open(path, encoding='utf8').read())
        if changed and '--write' in sys.argv: open(path, 'w', encoding='utf8').write(new)
        print(h, len(changed), '; '.join('bar %d staff %d voice %d %s=%s' % c for c in changed))
