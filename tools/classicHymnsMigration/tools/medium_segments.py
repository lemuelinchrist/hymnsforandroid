#!/usr/bin/env python3
"""Medium for a sheet whose meter changes (E1355: 4/4, 3/4, 4/4), which the other tools, made for one meter, cannot read. Usage, from
tools/classicHymnsMigration:
    python3 tools/medium_segments.py <hymn> ...          writes medium/<hymn>.txt
    python3 tools/medium_segments.py --check <hymn> ...  only the checks (--faithful and --check of medium_view.py) of medium/<hymn>.txt
Each stretch of one meter becomes a sheet of its own in a scratch folder (MEDIUM_MEI, MEDIUM_OUT); the usual passes run on it
(medium_draft.py, medium_walk_ivi.py, medium_walk_invwalk.py, medium_fill_holds.py) and the stretches are joined again, bar numbers
moved back. The file it writes has no "draft from" header, so the one-meter tools leave it alone; run this again to redraft it.
A hand correction of a bar goes in medium/overrides.txt under the hymn's own bar number, as for any hymn."""
import os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__)); BASE = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(BASE, '..', '..')); MEI = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
HEAD = '# %s: drafted from the Original chords stretch by stretch, its meter changes (medium_segments.py; rerun it to redraft)'


def stretches(h):
    """[(first bar, last bar, count, unit, the stretch's MEI text)], bars from 1"""
    x = open(os.path.join(MEI, h + '.mei'), encoding='utf8').read()
    ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S))
    first = ms[0].start(); end = ms[-1].end()
    meter = None; per = []
    for m in re.finditer(r'<scoreDef[^>]*>|<measure\b', x):
        t = m.group(0)
        if t.startswith('<scoreDef'):
            c = re.search(r'meter\.count="(\d+)"', t); u = re.search(r'meter\.unit="(\d+)"', t)
            if c: meter = (int(c.group(1)), int(u.group(1)))
        else: per.append(meter)
    out = []; i = 0
    while i < len(ms):
        j = i
        while j + 1 < len(ms) and per[j + 1] == per[i]: j += 1
        c, u = per[i]
        head = re.sub(r'meter\.count="\d+"', 'meter.count="%d"' % c, x[:first], count=1)
        head = re.sub(r'meter\.unit="\d+"', 'meter.unit="%d"' % u, head, count=1)
        out.append((i + 1, j + 1, c, u, head + '\n'.join(m.group(0) for m in ms[i:j + 1]) + x[end:]))
        i = j + 1
    return out


def read(p):
    d = {}
    for l in open(p, encoding='utf8'):
        if l.startswith('#') or not l.strip(): continue
        b, r = l.split(':', 1)
        d[int(b)] = [(float(z.split()[0]), z.strip().split(None, 1)[1]) for z in r.split(',') if z.strip()]
    return d


def run(w, args):
    env = dict(os.environ, MEDIUM_MEI=os.path.join(w, 'mei'), MEDIUM_OUT=os.path.join(w, 'medium'))
    return subprocess.run([sys.executable] + args, cwd=w, env=env, capture_output=True, text=True).stdout


def setup(h, w):
    os.makedirs(os.path.join(w, 'mei'), exist_ok=True); os.makedirs(os.path.join(w, 'medium'), exist_ok=True)
    if not os.path.exists(os.path.join(w, 'tools')): os.symlink(HERE, os.path.join(w, 'tools'))
    names = []
    for k, (a, b, c, u, text) in enumerate(stretches(h)):
        s = '%s_m%d' % (h, k + 1); names.append((s, a, b, c, u))
        open(os.path.join(w, 'mei', s + '.mei'), 'w', encoding='utf8').write(text)
    over = os.path.join(BASE, 'medium', 'overrides.txt')   # the hymn's own overrides, moved to each stretch's bar numbers
    lines = []
    for l in (open(over, encoding='utf8').read().split('\n') if os.path.exists(over) else []):
        m = re.match(r'(E\d+\w*) (\d+):(.*)$', l)
        if m and m[1] == h:
            for s, a, b, c, u in names:
                if a <= int(m[2]) <= b: lines.append('%s %d:%s' % (s, int(m[2]) - a + 1, m[3]))
    open(os.path.join(w, 'medium', 'overrides.txt'), 'w', encoding='utf8').write('\n'.join(lines) + '\n')
    return names


def draft(h):
    w = tempfile.mkdtemp(prefix='medium_seg_'); names = setup(h, w); ids = [s for s, *_ in names]
    for tool in ('medium_draft.py', 'medium_walk_ivi.py', 'medium_walk_invwalk.py', 'medium_fill_holds.py'):
        run(w, ['tools/' + tool] + ids)
    plan = {}; cur = None
    for s, a, b, c, u in names:
        for bar, row in sorted(read(os.path.join(w, 'medium', s + '.txt')).items()):
            row2 = []
            for ts, ch in row:
                if ch != cur: row2.append((ts, ch)); cur = ch   # (a stretch starts with the chord in effect: not again)
            if row2: plan[bar + a - 1] = row2
    body = ['%d: %s' % (b, ', '.join('%g %s' % z for z in r)) for b, r in sorted(plan.items())]
    meters = ', '.join('bars %d-%d %d/%d' % (a, b, c, u) for _, a, b, c, u in names)
    open(os.path.join(BASE, 'medium', h + '.txt'), 'w', encoding='utf8').write('\n'.join([HEAD % h, '# ' + meters] + body) + '\n')
    return w


def check(h):
    """medium_view.py's --faithful and --check of medium/<hymn>.txt, stretch by stretch, under the hymn's bar numbers"""
    w = tempfile.mkdtemp(prefix='medium_seg_'); names = setup(h, w); plan = read(os.path.join(BASE, 'medium', h + '.txt'))
    res = []
    for s, a, b, c, u in names:
        sub = {bar - a + 1: r for bar, r in plan.items() if a <= bar <= b}
        before = [(bb, r) for bb, r in sorted(plan.items()) if bb < a and r]
        carried = None
        if before and 1 not in {bb for bb in sub} or (before and sub.get(1, [(9, '')])[0][0] > 1):   # the chord in effect at the stretch's start
            carried = before[-1][1][-1][1]; sub.setdefault(1, []).insert(0, (1.0, carried))
        open(os.path.join(w, 'medium', s + '.txt'), 'w', encoding='utf8').write('# %s: stretch of %s\n' % (s, h) + ''.join('%d: %s\n' % (bb, ', '.join('%g %s' % z for z in r)) for bb, r in sorted(sub.items())))
        for flag in ('--faithful', '--check'):
            for l in run(w, ['tools/medium_view.py', flag, s]).splitlines():
                m = re.match(r'%s bar (\d+)(.*)$' % re.escape(s), l)
                if m and flag == '--faithful' and carried and m[1] == '1' and m[2].startswith(' beat 1 %s ' % carried): continue   # (only the chord carried in from the stretch before)
                if m: res.append('%s bar %d%s%s' % (h, int(m[1]) + a - 1, m[2], '  [faithful]' if flag == '--faithful' else ''))
    return res


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a: sys.exit(__doc__)
    only = '--check' in a; a = [x for x in a if not x.startswith('--')]
    for h in a:
        if not only:
            f = os.path.join(BASE, 'medium', h + '.txt')
            if os.path.exists(f) and not open(f, encoding='utf8').readline().startswith(HEAD % h) and '--force' not in sys.argv:
                print('%s SKIPPED: medium/%s.txt is hand-made; --force to redraft it' % (h, h)); continue
            draft(h)
        for l in check(h): print(l)
