#!/usr/bin/env python3
"""Puts the four voices and the chords of a voiced sheet on another hymn's sheet of the same tune (2026-12-28, LESSONS.md section 44).

The target sheet keeps its melody, words, tempo and fermatas; its own chords are replaced. From the source come the alto (staff 1
layer 2), the tenor and bass (staff 2) and the Original and Medium chords. A source in another key is moved to the
target's. Nothing is written unless the two have the same meters
and their melodies sound the same pitch at every moment of every bar (a note held in one and struck twice in the other passes;
the voices then hold their note too).

With --from N the target is the part of the source that starts at its bar N (a tune that is only the source's chorus).

With --keep-chords the target's own chords stay, as its Medium set, and only the voices and the Original chords come from the
source (a sheet whose chords are its own: nothing changes at the default level). Either way a target's Hard chords go: a sheet
with voices offers Original, Medium and Easy.

With --differ N[,N] the melodies of those bars may differ (a passing note): look at them, the target keeps its own melody.

usage: python3 tools/copy_voices.py <target> <source> [--from N] [--keep-chords] [--differ N[,N]] [--write]
Also writes the target's row of polished.tsv and its medium/<target>.txt (from the chords as they land on the sheet).
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE); ROOT = os.path.abspath(os.path.join(PROJ, '..', '..'))
SHEETS = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
MEAS = re.compile(r'<measure\b.*?</measure>', re.S)
HARM = re.compile(r'<harm\b[^>]*>[^<]*</harm>\n?')
ACC = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'x': 2, 'ff': -2}


def sig(x):
    """the key of a sheet and its meters in order (a sheet that changes its key is refused)"""
    found = {k: re.findall(k.replace('.', r'\.') + r'="([^"]*)"', x) for k in ('key.sig', 'meter.count', 'meter.unit')}
    assert len(set(found['key.sig'])) == 1, ('a sheet that changes its key', found)
    return {'key.sig': found['key.sig'][0], 'meter': list(zip(found['meter.count'], found['meter.unit']))}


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


def differs(a, b, last=False):
    """why two bars' melodies differ, or None (the last bar of the target may go on with a rest)"""
    if abs(a[0] - b[0]) > 1e-6 and not (last and a[0] - b[0] in VALUES): return 'length %g vs %g' % (a[0], b[0])
    at = lambda notes, t: next((n[2:] for n in notes if n[0] - 1e-6 <= t < n[1] - 1e-6), None)
    for t in sorted({n[0] for n in a[1]} | {n[0] for n in b[1]}):
        if at(a[1], t) != at(b[1], t): return 'beat %g: %s vs %s' % (t + 1, at(a[1], t), at(b[1], t))
    return None


VALUES = {4.0: ('1', 0), 3.0: ('2', 1), 2.0: ('2', 0), 1.5: ('4', 1), 1.0: ('4', 0), 0.75: ('8', 1), 0.5: ('8', 0), 0.25: ('16', 0)}


def hold(layers, onsets):
    """a voice's note struck again (same pitch) while the target's melody holds one note is one longer note"""
    def once(xml):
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
                into = re.search(r'\stie="[tm]"', e); on = a.get('tie') in ('i', 'm')   # the joined note is tied in as the first was, on as the second
                e = re.sub(r'\stie="[imt]"', '', e)
                if into or on: e = re.sub(r'\s*/>$', ' tie="%s"/>' % ('m' if into and on else 't' if into else 'i'), e)
                parts[prev[0]] = re.sub(r'dur="\d+"', 'dur="%s"' % dur + (' dots="1"' if dots else ''), e)
                parts[k] = ''; prev = (prev[0], pitch, prev[2] + d)
            else:
                prev = (k, pitch, d) if pitch else None
            t += d
        return ''.join(parts)

    def layer(ly):
        xml = ly.group(0)
        while once(xml) != xml: xml = once(xml)
        return xml
    return re.sub(r'<layer\b[^>]*>.*?</layer>', layer, layers, flags=re.S)


STEPS = 'cdefgab'
SEMI = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}


def tonic(key):
    """(letter index, pitch class) of a key signature's major tonic"""
    n = 0 if key == '0' else int(key[:-1]) * (1 if key.endswith('s') else -1)
    return (4 * n) % 7, (7 * n) % 12


def move(x, to, low):
    """the sheet x in the key signature `to`, every note and chord moved by the same interval (low: an octave further down)"""
    frm = sig(x)['key.sig']
    (l0, p0), (l1, p1) = tonic(frm), tonic(to)
    semis = (p1 - p0 + 6) % 12 - 6
    steps = (l1 - l0 + 3) % 7 - 3
    semis -= 12 * round((semis - steps * 12 / 7) / 12)   # up or down as the letter goes (a tritone, C to C-flat)
    semis -= 12 * low; steps -= 7 * low
    a0, a1 = key_alters(frm), key_alters(to)
    NAMES = {1: 's', -1: 'f', 0: 'n', 2: 'x', -2: 'ff'}

    def bar(mm):
        def staff(st):
            seg = st.group(0); notes = []
            for ly in re.finditer(r'<layer\b[^>]*>.*?</layer>', seg, re.S):
                t = 0.0; scale = 1.0
                for tok in re.finditer(r'<(/?)(note|rest|space|tuplet)\b([^>]*)>', ly.group(0)):
                    a = dict(re.findall(r'([\w.:]+)="([^"]*)"', tok.group(3)))
                    if tok.group(2) == 'tuplet':
                        scale = 1.0 if tok.group(1) else float(a['numbase']) / float(a['num']); continue
                    if 'dur' not in a: continue
                    if tok.group(2) == 'note':
                        assert not re.search(r'<accid\b', ly.group(0)), 'an accidental written as an element'
                        notes.append((t, ly.start() + tok.start(), ly.start() + tok.end(), a))
                    t += 4.0 / float(a['dur']) * (2 - 0.5 ** int(a.get('dots', 0))) * scale
            was, now, new = {}, {}, {}
            for t, i, j, a in sorted(notes, key=lambda n: (n[0], n[1])):
                k = (a['pname'], int(a['oct']))
                if 'accid' in a: was[k] = ACC[a['accid']]
                alt = ACC[a['accid']] if 'accid' in a else ACC[a['accid.ges']] if 'accid.ges' in a else was.get(k, a0[a['pname']])
                d = STEPS.index(a['pname']) + 7 * k[1] + steps
                pname, octv = STEPS[d % 7], d // 7
                alt2 = SEMI[k[0]] + 12 * k[1] + alt + semis - SEMI[pname] - 12 * octv
                tag = re.sub(r'\s(?:accid|accid\.ges)="[^"]*"', '', seg[i:j])
                tag = tag.replace('pname="%s"' % a['pname'], 'pname="%s"' % pname).replace('oct="%s"' % a['oct'], 'oct="%d"' % octv)
                if alt2 != now.get((pname, octv), a1[pname]):
                    tag = tag.replace('<note ', '<note accid="%s" ' % NAMES[alt2], 1); now[(pname, octv)] = alt2
                elif alt2 or (pname, octv) in now:   # an accidental drawn in another voice: this one needs its own (each layer is read alone)
                    tag = tag.replace('<note ', '<note accid.ges="%s" ' % NAMES[alt2], 1)
                new[i] = (j, tag)
            for i in sorted(new, reverse=True):
                seg = seg[:i] + new[i][1] + seg[new[i][0]:]
            return seg
        return re.sub(r'<staff\b[^>]*>.*?</staff>', staff, mm.group(0), flags=re.S)

    def note_name(m):
        letter = m.group(1).lower(); alt = {'♯': 1, '♭': -1, '': 0}[m.group(2)]
        d = STEPS.index(letter) + steps
        name = STEPS[d % 7]
        alt2 = (SEMI[letter] + alt + semis - SEMI[name] + 6) % 12 - 6
        return name.upper() + {1: '♯', -1: '♭', 0: '', 2: '𝄪', -2: '𝄫'}[alt2]

    def chord(m):
        return m.group(1) + re.sub(r'(^|/)([A-G])([♭♯]?)', lambda g: g.group(1) + note_name(re.match(r'(.)(.?)', g.group(2) + g.group(3))),
                                   m.group(2)) + m.group(3)

    x = MEAS.sub(bar, x)
    x = re.sub(r'(<harm\b[^>]*>)([^<]*)(</harm>)', chord, x)
    return x.replace('key.sig="%s"' % frm, 'key.sig="%s"' % to)


def pitch_of(x):
    """octave of the first melody note, counted in semitones"""
    n = melody(MEAS.search(x).group(0), sig(x)['key.sig'])[1][0]
    return int(n[3]) * 12 + SEMI[n[2]] + n[4]


def join(bars, want, key):
    """the source's bars put together where it splits one of the target's (a line that ends in the middle of a bar)"""
    out = []; i = 0
    for n in want:
        got = [bars[i]]; t = melody(bars[i], key)[0]; i += 1
        while t < n - 1e-6 and i < len(bars):
            got.append(bars[i]); t += melody(bars[i], key)[0]; i += 1
        m = got[0]; at = melody(got[0], key)[0]
        for more in got[1:]:
            for s in ('1', '2'):
                for ly in ('1', '2'):
                    find = r'(<staff n="%s">(?:(?!</staff>).)*?<layer n="%s">(?:(?!</layer>).)*)(</layer>)' % (s, ly)
                    add = re.search(r'<staff n="%s">(?:(?!</staff>).)*?<layer n="%s">((?:(?!</layer>).)*)</layer>' % (s, ly), more, re.S)
                    if add: m = re.sub(find, lambda g: g.group(1) + add.group(1) + g.group(2), m, count=1, flags=re.S)
            size = melody(more, key)[0]   # (a beat past a short bar's end already counts from the whole bar's start: E460_a1)
            place = lambda g: 'tstamp="%g"' % (float(g.group(1)) + (at if float(g.group(1)) < 1 + size else 0))
            extra = ''.join(re.sub(r'tstamp="([\d.]+)"', place, e.strip()) + '\n' for e in HARM.findall(more)) + ''.join(e + '\n' for e in re.findall(r'<(?:slur|tie)\b[^>]*/>', more))
            m = m.replace('</measure>', extra + '</measure>')
            at += size
        out.append(m)
    return out + bars[i:]


def harms(measure, medium):
    """[(tstamp, chord, element)] of one level in a bar"""
    out = []
    for h in HARM.findall(measure):
        if ('type="medium"' in h) == medium:
            out.append((float(re.search(r'tstamp="([\d.]+)"', h).group(1)), re.search(r'>([^<]*)</harm>', h).group(1), h.strip()))
    return out


def copy(target, source, start, keep=False, allow=()):
    x = open(os.path.join(SHEETS, target + '.mei'), encoding='utf8').read()
    s = open(os.path.join(SHEETS, source + '.mei'), encoding='utf8').read()
    if 'type="parts"' in x: raise SystemExit(target + ' has its voices already')
    if 'type="parts"' not in s: raise SystemExit(source + ' has no voices')
    if sig(x)['meter'] != sig(s)['meter']: raise SystemExit('meter differs: %s vs %s' % (sig(x), sig(s)))
    if sig(x)['key.sig'] != sig(s)['key.sig']:   # the same tune in another key: the source is moved to the target's
        gap = lambda low: abs(pitch_of(move(s, sig(x)['key.sig'], low)) - pitch_of(x))
        s = move(s, sig(x)['key.sig'], min((0, 1, -1), key=gap))
    key = sig(x)['key.sig']
    mt, ms = MEAS.findall(x), MEAS.findall(s)
    if start == 1 and len(ms) > len(mt): ms = join(ms, [melody(m, key)[0] for m in mt], key)
    part = ms[start - 1:start - 1 + len(mt)]
    if len(part) != len(mt) or (start == 1 and len(ms) != len(mt)): raise SystemExit('bars %d vs %d' % (len(mt), len(ms)))
    bad = ['bar %d: %s' % (i + 1, w) for i, (a, b) in enumerate(zip(mt, part)) for w in [differs(melody(a, key), melody(b, key), i == len(mt) - 1)] if w and i + 1 not in allow]
    if bad: raise SystemExit('the melodies differ\n' + '\n'.join(bad))
    plain = lambda bar: [h.strip() for h in HARM.findall(bar) if 'type=' not in h]
    keep = keep and any(plain(m) for m in mt)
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
        rest = melody(mm.group(0), key)[0] - melody(sm, key)[0]
        if rest > 1e-6:   # the voices are silent where the target's last bar rests
            dur, dots = VALUES[rest]
            pad = lambda v: v.replace('</layer>', '<rest dur="%s"%s/></layer>' % (dur, ' dots="1"' if dots else ''))
            alto, lower = pad(alto), pad(lower)
        ids = set(re.findall(r'xml:id="([^"]+)"', alto + lower))
        links = [e for e in re.findall(r'<(?:slur|tie)\b[^>]*/>', sm) if set(re.findall(r'(?:start|end)id="#([^"]+)"', e)) & ids]
        add = []
        for med in (True, False):
            els = ([held[med]] if i == 0 and med in held else []) + [h[2] for h in harms(sm, med)]
            if med and keep: els = [e.replace('<harm', '<harm type="medium"', 1) for e in plain(mm.group(0))]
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
    # the Chorale mark too: without it the viewer has no level button, so no way to show the four voices
    hands = '' if 'type="hands"' in new else '<identifier type="hands">dynamic/chorale/half rh=1:beat</identifier>'
    source_mark = '' if 'type="source"' in new else '<identifier type="source">Hymns For Android</identifier>'
    new = new.replace('</pubStmt>', hands + '<identifier type="parts">SATB</identifier>' + source_mark + '</pubStmt>', 1)
    return new, chords


if __name__ == '__main__':
    args = sys.argv[1:]; start = 1
    if '--from' in args:
        k = args.index('--from'); start = int(args[k + 1]); del args[k:k + 2]
    write = '--write' in args
    allow = ()
    if '--differ' in args:
        k = args.index('--differ'); allow = tuple(int(n) for n in args[k + 1].split(',')); del args[k:k + 2]
    keep = '--keep-chords' in args
    target, source = [a for a in args if not a.startswith('--')]
    new, chords = copy(target, source, start, keep, allow)
    if write:
        open(os.path.join(SHEETS, target + '.mei'), 'w', encoding='utf8').write(new)
        row = lambda bars, sep: ['%d:%s' % (i + 1, ' ' + ', '.join('%g %s' % c for c in b) if b else '') for i, b in enumerate(bars)]
        with open(os.path.join(PROJ, 'polished.tsv'), 'a', encoding='utf8') as f:
            f.write('%s\t%s\n' % (target, '; '.join(row(chords[False], ';'))))
        with open(os.path.join(PROJ, 'medium', target + '.txt'), 'w', encoding='utf8') as f:
            what = 'its own chords; voices and Original chords as' if keep else 'same tune and Original chords as'
            f.write('# %s (%s %s%s)\n' % (target, what, source, ', from its bar %d' % start if start > 1 else ''))
            f.write(''.join(l + '\n' for l, b in zip(row(chords[True], '\n'), chords[True]) if b))
    print(target, 'from', source, 'written' if write else 'fits (not written)')
