#!/usr/bin/env python3
"""The four voices of a voiced sheet beat by beat, next to the hymnal.net chords (Medium) and the chords named from the voices: what to
read when the Original chords of a hymn are polished by hand (LESSONS.md section 10).

usage: python3 tools/polish_view.py <hymn> [--ref classic/sheets]     (voices from the ref's sheet, hymnal.net chords from the working tree;
       a grafted sheet in the working tree is read for both)
Each line is a moment where a voice moves: tstamp (in the meter's unit), the soprano, alto, tenor and bass, and the chord they make."""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
import midi_to_sheet as M
SH = 'app/src/main/assets/sheetMei/'
ACC = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'ff': -2}
FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']; SHP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']


def bars_of(x):
    """[(unit, [ (voice, start, len, midi) ] in quarters from the bar, [ (tstamp, type, chord) ])] per bar"""
    sd = re.search(r'<scoreDef\b[^>]*>', x).group(0)
    alt, kind = M.key_alters(re.search(r'key\.sig="([^"]*)"', sd).group(1)); unit = int(re.search(r'meter\.unit="(\d+)"', sd).group(1))
    out = []
    for piece in re.finditer(r'<scoreDef\b[^>]*>|<measure\b.*?</measure>', x, re.S):
        if piece.group(0).startswith('<scoreDef'):   # a change of meter or (2026-12-01, E323) of key between bars
            u = re.search(r'meter\.unit="(\d+)"', piece.group(0)); k = re.search(r'key\.sig="([^"]*)"', piece.group(0))
            if u: unit = int(u.group(1))
            if k: alt = M.key_alters(k.group(1))[0]
            continue
        m = piece.group(0); notes = []
        for st in re.finditer(r'<staff n="(\d)">(.*?)</staff>', m, re.S):
            state = {}
            for ly in re.finditer(r'<layer n="(\d)">(.*?)</layer>', st.group(2), re.S):
                v = {('1', '1'): 'S', ('1', '2'): 'A', ('2', '1'): 'T', ('2', '2'): 'B'}[(st.group(1), ly.group(1))]
                pos = 0.0; scale = 1   # (2026-12-02, E68) inside <tuplet num="3" numbase="2"> a note lasts 2/3 of its written value
                for t in re.findall(r'<(?:note|rest|space|tuplet|/tuplet)\b[^>]*>', ly.group(2)):
                    if t.startswith('</tuplet'): scale = 1; continue
                    a = dict(re.findall(r'([\w.]+)="([^"]*)"', t))
                    if t.startswith('<tuplet'): scale = int(a.get('numbase', '2')) / int(a.get('num', '3')); continue
                    d = 4 / int(a['dur']) * (1.5 if a.get('dots') == '1' else 1) * scale
                    if t.startswith('<note'):
                        key = (a['pname'], a['oct'])
                        if a.get('accid') in ACC: state[key] = ACC[a['accid']]
                        al = ACC[a['accid.ges']] if a.get('accid.ges') in ACC else state.get(key, alt[a['pname']])   # the sound first, as the player
                        p = (int(a['oct']) + 1) * 12 + M.NAT_PC[a['pname']] + al
                        if a.get('tie') in ('m', 't') and notes and any(n[0] == v and n[3] == p and abs(n[1] + n[2] - pos) < 1e-6 for n in notes):
                            n = next(n for n in notes if n[0] == v and n[3] == p and abs(n[1] + n[2] - pos) < 1e-6); n[2] += d
                        else: notes.append([v, pos, d, p, a.get('tie') in ('m', 't')])
                    pos += d
        harms = [(float(h[0]), h[1], h[2]) for h in re.findall(r'<harm\b(?=[^>]*tstamp="([^"]*)")(?:[^>]*type="([^"]*)")?[^>]*>([^<]*)</harm>', m)]
        out.append((unit, notes, harms))
    return out, kind


def show(h, ref):
    x = open(os.path.join(ROOT, SH + h + '.mei'), encoding='utf8').read()
    voiced = x if 'type="parts"' in x else subprocess.run(['git', 'show', ref + ':' + SH + h + '.mei'], capture_output=True, text=True, cwd=ROOT).stdout
    vb, kind = bars_of(voiced); hb, _ = bars_of(x)
    names = FL if kind == 'f' else SHP
    nm = lambda p: names[p % 12] + str(p // 12 - 1)
    title = (re.search(r'<title[^>]*>([^<]+)', x) or re.search('', '')).group(1) if re.search(r'<title[^>]*>([^<]+)', x) else ''
    print('%s  %s  (key %s, %d bars)' % (h, title, re.search(r'key\.sig="([^"]*)"', x).group(1), len(vb)))
    for i, ((unit, notes, harms), (_, _, hh)) in enumerate(zip(vb, hb)):
        q = lambda ts: (ts - 1) * 4 / unit
        hn = [(t, c) for t, ty, c in hh if ty in ('', 'medium')] if 'type="parts"' not in x else [(t, c) for t, ty, c in hh if ty == 'medium']
        ours = [(t, c) for t, ty, c in harms if ty == '']
        print('bar %d   hymnal.net: %s   | named: %s' % (i + 1, ', '.join('%g %s' % tc for tc in hn) or '-', ', '.join('%g %s' % tc for tc in ours) or '-'))
        onsets = sorted({round(n[1], 3) for n in notes})
        for o in onsets:
            snd = {v: [n for n in notes if n[0] == v and n[1] <= o + 1e-6 < n[1] + n[2]] for v in 'SATB'}
            cells = []
            for v in 'SATB':
                ns = snd[v]
                cells.append((nm(ns[0][3]) + ('' if abs(ns[0][1] - o) < 1e-6 else '~')) if ns else '-')
            ps = [n[3] for v in 'SATB' for n in snd[v]]
            ch = M.chord_name(ps, kind, 0) if len({p % 12 for p in ps}) >= 2 else ''
            print('   %-5g %-6s %-6s %-6s %-6s %s' % (1 + o * unit / 4, *cells, ch or ''))


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; ref = 'classic/sheets'
    if '--ref' in sys.argv: ref = sys.argv[sys.argv.index('--ref') + 1]; args.remove(ref)
    for h in args: show(h, ref)
