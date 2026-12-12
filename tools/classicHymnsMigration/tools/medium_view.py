#!/usr/bin/env python3
"""For hand-making Medium chords: usage  python3 medium_view.py <hymn> [...]  prints, bar by bar, the melody (beat:note), the bass voice,
the Original chords, our Medium (medium/<hymn>.txt) and the old Medium from master (hymnal.net-style, as a guide). With --check it only
lists the Medium chords that clash with the melody: a melody note on the chord's own beat, on a strong beat (a beat or longer), or of two beats or more, that is not a chord
tone (the 7th, 6th and 9th of the chord's root count as colour when the chord names them)."""
import os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'medium_draft.py'), encoding='utf8').read().replace('\nmain()', '\n')
MD = {'__file__': os.path.join(os.path.dirname(os.path.abspath(__file__)), 'medium_draft.py')}; exec(src, MD)
ROOT = MD['ROOT']; MEI = MD['MEI']; OUT = MD['OUT']
SH = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']


def medium(h):
    plan = {}
    p = os.path.join(OUT, h + '.txt')
    if not os.path.exists(p): return plan
    for l in open(p, encoding='utf8'):
        l = l.strip()
        if not l or l.startswith('#'): continue
        b, rest = l.split(':', 1)
        plan[int(b)] = [(float(z.split()[0]), z.split(None, 1)[1].strip()) for z in rest.split(',') if z.strip()]
    return plan


def old_medium(h):
    x = subprocess.run(['git', 'show', 'master:app/src/main/assets/sheetMei/%s.mei' % h], capture_output=True, text=True, cwd=ROOT).stdout
    return [', '.join('%s %s' % (re.search(r'tstamp="([\d.]+)"', a).group(1), c) for a, c in re.findall(r'<harm([^>]*)>([^<]*)</harm>', m) if 'type="medium"' in a)
            for m in re.findall(r'<measure\b.*?</measure>', x, re.S)]


def tones(c):
    t = MD['tones'](c)
    q = c['text'].split('/')[0]
    if '6' in q: t.add((c['pc'] + 9) % 12)
    if '9' in q or 'add9' in q: t.add((c['pc'] + 2) % 12)
    if 'maj7' in q.lower(): t.add((c['pc'] + 11) % 12)
    if 'sus4' in q: t.add((c['pc'] + 5) % 12)
    if 'sus2' in q: t.add((c['pc'] + 2) % 12)
    return t


def check(h, S=None, plan=None):
    S = S or MD['load'](h); plan = plan if plan is not None else medium(h); count, q = S['count'], 4.0 / S['unit']
    beat = 1.5 if S['unit'] == 8 and count % 3 == 0 else 1.0
    flat = sorted(((b - 1) * count + ts - 1, c) for b, r in plan.items() for ts, c in r)
    bad = []
    for k, (a, c) in enumerate(flat):
        e = flat[k + 1][0] if k + 1 < len(flat) else len(S['bars']) * count
        pc = MD['parse'](c)
        if not pc: bad.append((a, c, 'unreadable')); continue
        tn = tones(pc)
        for bi in range(int(a // count), min(len(S['bars']), int(e // count) + 1)):
            vs = S['bars'][bi]['voices']
            if not vs: continue
            for st, d, p in vs[0]:
                pos = bi * count + st / q
                if p is None or pos < a - 1e-6 or pos >= e - 1e-6: continue
                strong = abs((pos % count) % (count / 2 if count % 2 == 0 and count > 2 else count)) < 1e-6   # beat 1 (and 3 in 4/4, 4 in 6/8)
                if (abs(pos - a) < 1e-6 or d >= 2 * beat - 1e-6 or (strong and d >= beat - 1e-6)) and p not in tn:
                    bad.append((pos, c, 'melody %s' % SH[p]))
    count_ = count
    return [('bar %d beat %g' % (int(p // count_) + 1, p % count_ + 1), c, why) for p, c, why in bad]


def view(h):
    S = MD['load'](h); count, q = S['count'], 4.0 / S['unit']; plan = medium(h); old = old_medium(h)
    print('== %s  key %s  %d/%d' % (h, S['key'], count, S['unit']))
    for i, b in enumerate(S['bars']):
        vs = b['voices']
        mel = ' '.join('%g:%s%s' % (st / q + 1, SH[p], '' if d >= 1 else "'") for st, d, p in (vs[0] if vs else []) if p is not None)
        bass = ' '.join('%g:%s' % (st / q + 1, SH[p]) for st, d, p in (vs[3] if len(vs) >= 4 else []) if p is not None)
        print('%3d  mel %-40s bass %s' % (i + 1, mel, bass))
        print('     orig %-34s ours %-34s old %s' % (', '.join('%g %s' % x for x in b['O']), ', '.join('%g %s' % x for x in plan.get(i + 1, [])), old[i] if i < len(old) else ''))


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    for h in a:
        if '--check' in sys.argv:
            for r in check(h): print(h, *r)
        else: view(h)
