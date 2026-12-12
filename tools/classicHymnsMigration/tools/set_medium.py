#!/usr/bin/env python3
"""Write hand-made Medium chords into sheets: usage  python3 set_medium.py [--diffs out.tsv] <hymn> [<hymn> ...]
Reads tools/classicHymnsMigration/medium/<hymn>.txt (one line per bar, `bar: beat chord, beat chord`; a bar not listed has no chord of its own,
the chord before it holds) and replaces the sheet's <harm type="medium"> chords with them. The Original chords (<harm> without a type) are not touched.
--diffs writes a TSV (hymn, bar, beat, before, after) of the bars whose Medium chords changed, with the Original chords of the bar for reference."""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
MEI = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
SPEC = os.path.join(ROOT, 'tools/classicHymnsMigration/medium')
HARM = re.compile(r'\n?<harm\b([^>]*)>([^<]*)</harm>')

def read_spec(h):
    plan = {}
    for l in open(os.path.join(SPEC, h + '.txt'), encoding='utf8'):
        l = l.strip()
        if not l or l.startswith('#'): continue
        b, rest = l.split(':', 1)
        cs = [tuple(z.strip().split(None, 1)) for z in rest.split(',') if z.strip()]
        bad = [c for c in cs if len(c) != 2]
        if bad: raise SystemExit('%s bar %s: an entry without a beat or a chord: %r' % (h, b.strip(), bad))
        plan[int(b)] = cs
    return plan

def fmt(cs): return ', '.join('%s %s' % c for c in cs) or '(holds)'

def apply(h, diffs):
    p = os.path.join(MEI, h + '.mei'); x = open(p, encoding='utf8').read(); plan = read_spec(h)
    count = int(re.search(r'meter\.count="(\d+)"', x).group(1))
    ms = list(re.finditer(r'<measure\b[^>]*>.*?</measure>', x, re.S))
    if len(set(re.findall(r'meter\.count="(\d+)"', x))) > 1: raise SystemExit('%s: its meter changes; set_medium does not handle that yet' % h)
    if plan and max(plan) > len(ms): raise SystemExit('%s: bar %d does not exist (%d bars)' % (h, max(plan), len(ms)))
    out = []; last = 0; changed = 0
    for i, m in enumerate(ms, 1):
        body = m.group(0)
        old = [(re.search(r'tstamp="([\d.]+)"', a).group(1), t) for a, t in HARM.findall(body) if 'type="medium"' in a]
        orig = [(re.search(r'tstamp="([\d.]+)"', a).group(1), t) for a, t in HARM.findall(body) if 'type=' not in a]
        new = plan.get(i, [])
        for ts, c in new:
            if not 1 <= float(ts) < count + 1: raise SystemExit('%s bar %d: beat %s is outside the bar' % (h, i, ts))
        body = HARM.sub(lambda mo: '' if 'type="medium"' in mo.group(1) else mo.group(0), body)
        add = ''.join('\n<harm type="medium" staff="1" tstamp="%s" place="above">%s</harm>' % tc for tc in new)
        k = body.find('\n<harm')
        body = body[:k] + add + body[k:] if k >= 0 else body[:-len('</measure>')].rstrip('\n') + add + '\n</measure>'
        out.append(x[last:m.start()]); out.append(body); last = m.end()
        if old != new:
            changed += 1
            diffs.append((h, i, '–', fmt(old), '%s   [Original: %s]' % (fmt(new), fmt(orig))))
    out.append(x[last:]); open(p, 'w', encoding='utf8').write(''.join(out))
    print(h, 'written:', changed, 'bars changed of', len(ms))

def main():
    a = sys.argv[1:]; dst = None
    if a[:1] == ['--diffs']: dst, a = a[1], a[2:]
    diffs = []
    for h in a: apply(h, diffs)
    if dst:
        with open(dst, 'w', encoding='utf8') as f:
            f.write('hymn\tbar\tbeat\tbefore\tafter\n')
            for d in diffs: f.write('\t'.join(str(v) for v in d) + '\n')
main()
