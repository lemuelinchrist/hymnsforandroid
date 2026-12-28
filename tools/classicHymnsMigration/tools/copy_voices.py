#!/usr/bin/env python3
"""Puts the four voices and the chords of a voiced sheet on another hymn's sheet of the same tune (2026-12-28, LESSONS.md section 44).

The target sheet keeps its melody, words, tempo and fermatas; its own chords are replaced. From the source come the alto (staff 1
layer 2), the tenor and bass (staff 2) and the Original and Medium chords. Nothing is written unless the two have the same key and meter
and their melodies sound the same pitch at every moment of every bar (a note held in one and struck twice in the other passes;
the voices then hold their note too).

With --from N the target is the part of the source that starts at its bar N (a tune that is only the source's chorus).

usage: python3 tools/copy_voices.py <target> <source> [--from N] [--write]
Also writes the target's row of polished.tsv and its medium/<target>.txt (from the chords as they land on the sheet).
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE); ROOT = os.path.abspath(os.path.join(PROJ, '..', '..'))
SHEETS = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
MEAS = re.compile(r'<measure\b.*?</measure>', re.S)
HARM = re.compile(r'<harm\b[^>]*>[^<]*</harm>\n?')
ACC = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'x': 2, 'ff': -2}


def sig(x):
    """the key and meter of a sheet (a sheet that changes them is refused)"""
    found = {k: re.findall(k.replace('.', r'\.') + r'="([^"]*)"', x) for k in ('key.sig', 'meter.count', 'meter.unit')}
    assert all(len(set(v)) == 1 for v in found.values()), ('a sheet that changes its key or meter', found)
    return {k: v[0] for k, v in found.items()}


def key_alters(key):
    n = 0 if key == '0' else int(key[:-1])
    order, a = ('fcgdaeb', 1) if key.endswith('s') else ('beadgcf', -1)
    return {p: (a if p in order[:n] else 0) for p in 'cdefgab'}


def melody(measure, key):
    """(length in quarters, [(start, end, pname, octave, alteration)]) of staff 1 layer 1"""
    layer = re.search(r'<layer n="1">(.*?)</layer>', measure, re.S).group(1)
    alt = key_alters(key); seen = {}; t = 0.0; scale = 1.0; out = []
    for tok in re.finditer(r'<(/?)(note|rest|space|tuplet)\b([^>]*)>', layer):
        close, tag, a = tok.group(1), tok.group(2), dict(re.findall(r'([\w.:]+)="([^"]*)"', tok.group(3)))
        if tag == 'tuplet':
            scale = 1.0 if close else float(a['numbase']) / float(a['num']); continue
        if 'dur' not in a: continue
        d = 4.0 / float(a['dur']) * (2 - 0.5 ** int(a.get('dots', 0))) * scale
        if tag == 'note':
            k = (a['pname'], a['oct'])
            if 'accid' in a: seen[k] = ACC[a['accid']]
            al = seen.get(k, ACC[a['accid.ges']] if 'accid.ges' in a else alt[a['pname']])
            out.append((t, t + d, a['pname'], a['oct'], al))
        t += d
    return t, out


def differs(a, b):
    """why two bars' melodies differ, or None"""
    if abs(a[0] - b[0]) > 1e-6: return 'length %g vs %g' % (a[0], b[0])
    at = lambda notes, t: next((n[2:] for n in notes if n[0] - 1e-6 <= t < n[1] - 1e-6), None)
    for t in sorted({n[0] for n in a[1]} | {n[0] for n in b[1]}):
        if at(a[1], t) != at(b[1], t): return 'beat %g: %s vs %s' % (t + 1, at(a[1], t), at(b[1], t))
    return None


VALUES = {4.0: ('1', 0), 3.0: ('2', 1), 2.0: ('2', 0), 1.5: ('4', 1), 1.0: ('4', 0), 0.75: ('8', 1), 0.5: ('8', 0), 0.25: ('16', 0)}


def hold(layers, onsets):
    """a voice's note struck again (same pitch) while the target's melody holds one note is one longer note"""
    def layer(ly):
        xml = ly.group(0)
        if re.search(r'<(beam|tuplet)\b', xml): return xml
        parts = re.split(r'(<(?:note|rest|space)\b[^>]*/>)', xml)
        t = 0.0; prev = None   # (index in parts, attributes, length)
        for k in range(1, len(parts), 2):
            a = dict(re.findall(r'([\w.:]+)="([^"]*)"', parts[k]))
            d = 4.0 / float(a['dur']) * (2 - 0.5 ** int(a.get('dots', 0)))
            pitch = tuple(a.get(n) for n in ('pname', 'oct')) if parts[k].startswith('<note') else None
            struck_again = (prev and pitch and prev[1] == pitch and 'accid' not in a and not parts[k - 1].strip()
                            and not any(abs(t - o) < 1e-6 for o in onsets) and prev[2] + d in VALUES)
            if struck_again:
                dur, dots = VALUES[prev[2] + d]
                e = re.sub(r'\sdots="\d+"', '', parts[prev[0]])
                parts[prev[0]] = re.sub(r'dur="\d+"', 'dur="%s"' % dur + (' dots="1"' if dots else ''), e)
                parts[k] = ''; prev = (prev[0], pitch, prev[2] + d)
            else:
                prev = (k, pitch, d) if pitch else None
            t += d
        return ''.join(parts)
    return re.sub(r'<layer\b[^>]*>.*?</layer>', layer, layers, flags=re.S)


def harms(measure, medium):
    """[(tstamp, chord, element)] of one level in a bar"""
    out = []
    for h in HARM.findall(measure):
        if ('type="medium"' in h) == medium:
            out.append((float(re.search(r'tstamp="([\d.]+)"', h).group(1)), re.search(r'>([^<]*)</harm>', h).group(1), h.strip()))
    return out


def copy(target, source, start):
    x = open(os.path.join(SHEETS, target + '.mei'), encoding='utf8').read()
    s = open(os.path.join(SHEETS, source + '.mei'), encoding='utf8').read()
    if 'type="parts"' in x: raise SystemExit(target + ' has its voices already')
    if 'type="parts"' not in s: raise SystemExit(source + ' has no voices')
    if sig(x) != sig(s): raise SystemExit('key or meter differ: %s vs %s' % (sig(x), sig(s)))
    key = sig(x)['key.sig']
    mt, ms = MEAS.findall(x), MEAS.findall(s)
    part = ms[start - 1:start - 1 + len(mt)]
    if len(part) != len(mt) or (start == 1 and len(ms) != len(mt)): raise SystemExit('bars %d vs %d' % (len(mt), len(ms)))
    bad = ['bar %d: %s' % (i + 1, w) for i, (a, b) in enumerate(zip(mt, part)) for w in [differs(melody(a, key), melody(b, key))] if w]
    if bad: raise SystemExit('the melodies differ\n' + '\n'.join(bad))
    held = {}   # a part of a longer sheet: the chord in effect where it starts
    for med in (True, False):
        before = [h for m in ms[:start - 1] for h in harms(m, med)]
        if before and not any(t == 1 for t, _, _ in harms(part[0], med)):
            held[med] = re.sub(r'tstamp="[\d.]+"', 'tstamp="1"', before[-1][2])
    out = []; last = 0; chords = {True: [], False: []}
    for i, (mm, sm) in enumerate(zip(MEAS.finditer(x), part)):
        st1 = re.search(r'<staff n="1">.*?</staff>', sm, re.S).group(0)
        alto = re.search(r'<layer n="2">.*?</layer>', st1, re.S).group(0)
        lower = re.search(r'<staff n="2">.*?</staff>', sm, re.S).group(0)
        onsets = [n[0] for n in melody(mm.group(0), key)[1]]
        alto, lower = hold(alto, onsets), hold(lower, onsets)
        ids = set(re.findall(r'xml:id="([^"]+)"', alto + lower))
        links = [e for e in re.findall(r'<(?:slur|tie)\b[^>]*/>', sm) if set(re.findall(r'(?:start|end)id="#([^"]+)"', e)) & ids]
        add = []
        for med in (True, False):
            els = ([held[med]] if i == 0 and med in held else []) + [h[2] for h in harms(sm, med)]
            add += els
            chords[med].append([(float(re.search(r'tstamp="([\d.]+)"', e).group(1)), re.search(r'>([^<]*)</harm>', e).group(1)) for e in els])
        m = HARM.sub('', mm.group(0))
        m = re.sub(r'(<staff n="1">.*?</layer>)', lambda g: g.group(1) + '\n' + alto, m, count=1, flags=re.S)
        m = m.replace('</staff>', '</staff>\n' + lower, 1)
        m = m.replace('</measure>', ''.join(e + '\n' for e in links + add) + '</measure>')
        out.append(x[last:mm.start()]); out.append(m); last = mm.end()
    new = ''.join(out) + x[last:]
    new = new.replace('<staffGrp>', '<staffGrp symbol="brace" bar.thru="true">', 1)
    new = re.sub(r'(<staffDef n="1"[^>]*/>)', r'\1<staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>', new, count=1)
    new = new.replace('</pubStmt>', '<identifier type="parts">SATB</identifier><identifier type="source">Hymns For Android</identifier></pubStmt>', 1)
    return new, chords


if __name__ == '__main__':
    args = sys.argv[1:]; start = 1
    if '--from' in args:
        k = args.index('--from'); start = int(args[k + 1]); del args[k:k + 2]
    write = '--write' in args
    target, source = [a for a in args if not a.startswith('--')]
    new, chords = copy(target, source, start)
    if write:
        open(os.path.join(SHEETS, target + '.mei'), 'w', encoding='utf8').write(new)
        row = lambda bars, sep: ['%d:%s' % (i + 1, ' ' + ', '.join('%g %s' % c for c in b) if b else '') for i, b in enumerate(bars)]
        with open(os.path.join(PROJ, 'polished.tsv'), 'a', encoding='utf8') as f:
            f.write('%s\t%s\n' % (target, '; '.join(row(chords[False], ';'))))
        with open(os.path.join(PROJ, 'medium', target + '.txt'), 'w', encoding='utf8') as f:
            f.write('# %s (same tune and Original chords as %s%s)\n' % (target, source, ', from its bar %d' % start if start > 1 else ''))
            f.write(''.join(l + '\n' for l, b in zip(row(chords[True], '\n'), chords[True]) if b))
    print(target, 'from', source, 'written' if write else 'fits (not written)')
