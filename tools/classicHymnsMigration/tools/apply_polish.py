#!/usr/bin/env python3
"""Puts the polished Original chords of polished.tsv on the sheets (2026-11-30, LESSONS.md section 10).

For each hymn named, and the hymns of its tune (STATUS.tsv) that have the same melody and bars: the voices are grafted on the hymnal.net
sheet if it has none yet (graft_voices.py, from --ref), then the chords without a type (Original) are replaced bar by bar with the
polished ones. The hymnal.net chords (type="medium") stay. Each chord is checked: a name the viewer reads, a place inside its bar, and the
notes under it (a bass note outside the chord with two more voices outside it is reported: most are walks, some are typos).

usage: python3 tools/apply_polish.py [--ref classic/sheets] [--write] <hymn>...
"""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE); ROOT = os.path.abspath(os.path.join(PROJ, '..', '..'))
sys.path.insert(0, HERE)
import graft_voices, polish_view
SH = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
CH = re.compile(r'^([A-G])([♭♯]?)(m|°|\+|dim|aug)?(7|Maj7|6|9|sus4|sus2)?(?:/([A-G])([♭♯]?))?$')


def tones(name):
    m = CH.match(name)
    if not m: return None
    r = (NAT[m.group(1)] + {'♭': -1, '♯': 1, '': 0}[m.group(2)]) % 12; q = m.group(3) or ''; e = m.group(4) or ''
    iv = {'m': [0, 3, 7], '°': [0, 3, 6], 'dim': [0, 3, 6], '+': [0, 4, 8], 'aug': [0, 4, 8]}.get(q, [0, 4, 7])
    if e == 'sus4': iv = [0, 5, 7]
    if e == 'sus2': iv = [0, 2, 7]
    iv = iv + {'7': [10], 'Maj7': [11], '6': [9], '9': [10, 2]}.get(e, [])
    s = {(r + i) % 12 for i in iv}
    b = (NAT[m.group(5)] + {'♭': -1, '♯': 1, '': 0}[m.group(6)]) % 12 if m.group(5) else r
    return s, b


def spec_of(h):
    for line in open(os.path.join(PROJ, 'polished.tsv'), encoding='utf8'):
        if line.startswith(h + '\t'):
            plan = {}
            for part in line.rstrip('\n').split('\t')[1].split(';'):
                if not part.strip(): continue
                b, rest = part.split(':', 1)
                plan[int(b)] = [tuple(z.strip().split(None, 1)) for z in rest.split(',') if z.strip()]
            return plan
    return None


def family(h):
    """the hymns of h's tune: every STATUS.tsv row of that tune code (a tune can have more than one row)"""
    rows = [l.rstrip('\n').split('\t') for l in open(os.path.join(PROJ, 'STATUS.tsv'), encoding='utf8')]
    tune = next((f[0] for f in rows if len(f) > 2 and h in f[2].split()), None)
    return [x for f in rows if len(f) > 2 and f[0] == tune for x in f[2].split()] if tune else [h]


def melody(x):
    bars, _ = polish_view.bars_of(x)
    return [sorted((round(n[1], 3), round(n[2], 3), n[3]) for n in notes if n[0] == 'S') for unit, notes, harms in bars]


def put(x, plan):
    ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S))
    if len(plan) != len(ms): raise SystemExit('the plan has %d bars, the sheet %d' % (len(plan), len(ms)))
    out = []; last = 0
    for i, mm in enumerate(ms):
        body = re.sub(r'\n?<harm\b(?![^>]*type=)[^>]*>[^<]*</harm>', '', mm.group(0))
        body = body[:-len('</measure>')].rstrip('\n') + ''.join('\n<harm staff="1" tstamp="%s" place="above">%s</harm>' % tc for tc in plan[i + 1]) + '\n</measure>'
        out.append(x[last:mm.start()]); out.append(body); last = mm.end()
    out.append(x[last:]); return ''.join(out)


def check(h, x):
    bars, _ = polish_view.bars_of(x); warn = []
    prev = None
    for i, (unit, notes, harms) in enumerate(bars):
        blen = max([n[1] + n[2] for n in notes] or [0])
        orig = sorted((t, c) for t, ty, c in harms if ty == '')
        for k, (t, c) in enumerate(orig):
            tt = tones(c)
            if not tt: warn.append('bar %d: "%s" is not a chord the viewer reads' % (i + 1, c)); continue
            q = (t - 1) * 4 / unit
            if q >= blen - 1e-6: warn.append('bar %d: %s at %g is past the bar' % (i + 1, c, t)); continue
            snd = [n for n in notes if n[1] <= q + 1e-6 < n[1] + n[2]]
            s, b = tt; bass = [n[3] for n in snd if n[0] == 'B']
            out = [n for n in snd if n[3] % 12 not in s]
            if bass and bass[0] % 12 != b and bass[0] % 12 not in s: warn.append('bar %d: %s at %g, the bass is %d (not in the chord)' % (i + 1, c, t, bass[0] % 12))
            elif len(out) >= 2: warn.append('bar %d: %s at %g, %d voices outside it' % (i + 1, c, t, len(out)))
            elif bass and bass[0] % 12 != b: warn.append('bar %d: %s at %g, the bass is another chord tone (write the slash?)' % (i + 1, c, t))
            if c == prev and k == 0: warn.append('bar %d: %s again at the start (it goes on from the bar before)' % (i + 1, c))
            prev = c
    return warn


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; ref = 'classic/sheets'
    if '--ref' in sys.argv: ref = sys.argv[sys.argv.index('--ref') + 1]; args.remove(ref)
    for h in args:
        plan = spec_of(h)
        if not plan: print(h, 'not in polished.tsv'); continue
        base = None
        for f in [h] + [f for f in family(h) if f != h]:
            p = os.path.join(SH, f + '.mei')
            if not os.path.exists(p): continue
            x = open(p, encoding='utf8').read()
            if 'type="parts"' not in x:
                ours = subprocess.run(['git', 'show', ref + ':app/src/main/assets/sheetMei/' + f + '.mei'], capture_output=True, text=True, cwd=ROOT).stdout
                if 'type="parts"' not in ours: print(f, 'no voices in', ref); continue
                bad = graft_voices.melody_ok(x, ours)
                if bad: print(f, 'not grafted:', bad); continue
                x = graft_voices.graft(x, ours)
            mel = melody(x)
            if base is None: base = mel
            elif mel != base: print(f, 'SKIPPED: its melody differs from', h); continue
            x = put(x, plan)
            for w in check(f, x) if f == h else []: print('  ', f, w)
            if '--write' in sys.argv: open(p, 'w', encoding='utf8').write(x)
            print(f, 'done' + (' (written)' if '--write' in sys.argv else ''))
