#!/usr/bin/env python3
"""A first draft of hand-made Medium chords, to be read and corrected by hand: usage  python3 medium_draft.py <hymn> [...]  (writes medium/<hymn>.txt,
or prints it with --print). The draft takes the Original chords of each bar and leaves out what a Medium player does not need:
passing and inversion-only chords, short chords between longer ones, sevenths that are not dominant. It keeps the chords that change the harmony on a
strong beat or last long, the dominants (V, V7, secondary dominants), every chord of the last two bars, and slash basses that are a first inversion or a
cadential 6/4. The number of changes in a bar stays near what the sheet's own Medium has (at least two). In a stretch of six or more beats on one
chord, a first inversion is added where the four voices have the third in the bass. See medium/README.md."""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
MEI = os.environ.get('MEDIUM_MEI') or os.path.join(ROOT, 'app/src/main/assets/sheetMei'); OUT = os.environ.get('MEDIUM_OUT') or os.path.join(ROOT, 'tools/classicHymnsMigration/medium')   # (MEDIUM_MEI, MEDIUM_OUT: medium_segments.py's stretches)
NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}; ALT = {'♭': -1, '♯': 1, 'b': -1, '#': 1}
SH = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']; FL = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']
CH = re.compile(r'^([A-G])([♭♯b#]?)(.*?)(?:/([A-G])([♭♯b#]?))?$')
FIFTHS = {'f': -1, 's': 1}

def parse(t):
    m = CH.match(t.strip())
    if not m: return None
    pc = (NAT[m[1]] + ALT.get(m[2], 0)) % 12; q = m[3]
    hd = bool(re.match(r'(ø|m7♭5|m7b5)', q))   # half-diminished: a diminished triad with a minor seventh
    kind = 'd' if hd or re.match(r'(dim|°)', q) else 'a' if re.match(r'(aug|\+)', q) else 'm' if re.match(r'm(?![aA]j)', q) else 'M'
    sev = bool(re.search(r'7', q)) and not re.search(r'[mM]aj7|M7', q)
    bass = None if not m[4] else (NAT[m[4]] + ALT.get(m[5], 0)) % 12
    return dict(root=m[1] + m[2], pc=pc, kind=kind, sev=sev, hd=hd, bass=bass, bassn=(m[4] or '') + (m[5] or ''), text=t.strip())
def tones(c):
    sev = (() if not c['sev'] else (9,) if c['kind'] == 'd' and not c.get('hd') else (10,))   # °7: a diminished seventh
    return {(c['pc'] + i) % 12 for i in ({'M': (0, 4, 7), 'm': (0, 3, 7), 'd': (0, 3, 6), 'a': (0, 4, 8)}[c['kind']] + sev)}
def third(c): return (c['pc'] + (3 if c['kind'] in 'md' else 4)) % 12
def fifth(c): return (c['pc'] + (6 if c['kind'] == 'd' else 8 if c['kind'] == 'a' else 7)) % 12
def name(c, slash=True, sev=None):
    if c.get('hd'): s = c['root'] + 'm7♭5'
    else:
        s = c['root'] + ('m' if c['kind'] == 'm' else '°' if c['kind'] == 'd' else '+' if c['kind'] == 'a' else '')
        if c['sev'] if sev is None else sev: s += '7'
    return s + ('/' + c['bassn'] if slash and c['bassn'] else '')

def pitch(n, key):
    a = dict(re.findall(r'([\w.:]+)="([^"]*)"', n))
    if 'pname' not in a: return None
    base = NAT[a['pname'].upper()]; acc = a.get('accid.ges') or a.get('accid')
    d = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'ff': -2}.get(acc) if acc is not None else None
    if d is None:
        d = 0 if a.get('xml:id', '').startswith('v') else keyalter(a['pname'].upper(), key)
    return (base + d) % 12
def keyalter(p, key):
    n = int(re.match(r'\d+', key).group(0)) if key != '0' else 0
    if n == 0: return 0
    order = 'BEADGCF' if key.endswith('f') else 'FCGDAEB'
    return (-1 if key.endswith('f') else 1) if p in order[:n] else 0

def load(h):
    x = open(os.path.join(MEI, h + '.mei'), encoding='utf8').read()
    key = re.search(r'key\.sig="([^"]*)"', x).group(1); count = int(re.search(r'meter\.count="(\d+)"', x).group(1)); unit = int(re.search(r'meter\.unit="(\d+)"', x).group(1))
    bars = []; keys = [(k.start(), k.group(1)) for k in re.finditer(r'key\.sig="([^"]*)"', x)]
    for m in re.finditer(r'<measure\b[^>]*>(.*?)</measure>', x, re.S):
        bkey = [k for p, k in keys if p < m.start()][-1]   # the key of this bar (E323, E879, E924 change key)
        b = m.group(1); O = []; H = []
        for a, t in re.findall(r'<harm([^>]*)>([^<]*)</harm>', b):
            ts = float(re.search(r'tstamp="([\d.]+)"', a).group(1)); (H if 'type="medium"' in a else O).append((ts, t.strip()))
        voices = []
        for s in re.findall(r'<staff\b.*?</staff>', b, re.S):
            for l in re.findall(r'<layer\b.*?</layer>', s, re.S):
                t = 0.0; ev = []; carry = {}
                for n in re.findall(r'<(?:note|rest|chord|space)\b[^>]*>', l):   # (a space keeps the time moving: E1003's alto)
                    a = dict(re.findall(r'([\w.:]+)="([^"]*)"', n)); d = 4.0 / int(a.get('dur', '4')); d *= 1.5 if a.get('dots') == '1' else 1
                    p = None
                    if n.startswith('<note'):
                        k = (a.get('pname'), a.get('oct'))
                        if a.get('accid'): carry[k] = a['accid']   # a written accidental holds to the end of the bar
                        elif not a.get('accid.ges') and k in carry: n = n.replace('<note', '<note accid.ges="%s"' % carry[k], 1)
                        p = pitch(n, bkey)
                    ev.append((t, d, p)); t += d
                voices.append(ev)
        bars.append(dict(O=sorted(O), H=sorted(H), voices=voices, tup='<tuplet' in b, key=bkey))
    meters = set(re.findall(r'meter\.count="(\d+)"\s+meter\.unit="(\d+)"', x))
    return dict(key=key, count=count, unit=unit, bars=bars, keychange=len({k for _, k in keys}) > 1, meterchange=len(meters) > 1)

def at(ev, t):
    for s, d, p in ev:
        if s <= t + 1e-6 < s + d - 1e-6: return p
    return None

def draft(h):
    S = load(h); n = len(S['bars']); count, unit = S['count'], S['unit']; q = 4.0 / unit   # quarter beats per ts unit
    # events: absolute position in ts units from the start
    ev = []; prev = None
    kn = int(re.match(r'\d+', S['key']).group(0)) if S['key'] != '0' else 0
    tonic = (kn * 7 if S['key'].endswith('s') else -kn * 7) % 12 if kn else 0
    for i, b in enumerate(S['bars']):
        for ts, t in b['O']:
            c = parse(t)
            if c: ev.append(dict(bar=i, ts=ts, abs=i * count + ts - 1, c=c, text=t))
    for k, e in enumerate(ev):
        nxt = ev[k + 1]['abs'] if k + 1 < len(ev) else n * count; e['dur'] = (nxt - e['abs']) * q
        p = ev[k - 1]['c'] if k else None; nx = ev[k + 1]['c'] if k + 1 < len(ev) else None; c = e['c']
        e['dom'] = (c['sev'] and c['kind'] == 'M') or (nx is not None and c['kind'] == 'M' and (nx['pc'] - c['pc']) % 12 == 5 and nx['kind'] in 'Mm')
        strong = e['ts'] == 1 or (count == 4 and e['ts'] == 3) or (count == 6 and unit == 4 and e['ts'] == 4) or (count in (6, 9) and unit == 8 and e['ts'] in (1, 4, 7))
        e['cad64'] = c['bass'] is not None and c['bass'] == fifth(c) and nx is not None and nx['pc'] == (c['pc'] + 7) % 12 and nx['kind'] in 'Mm'
        e['res'] = p is not None and k > 0 and ev[k - 1]['dom'] and (c['pc'] - p['pc']) % 12 == 5; e['strong'] = strong; e['last'] = e['bar'] >= n - 2
        seventh = c['bass'] is not None and c['bass'] == (c['pc'] + 10) % 12 and c['sev']
        e['neighbor'] = (p is not None and nx is not None and p['pc'] == nx['pc'] and p['kind'] == nx['kind'] and p['pc'] != c['pc'] and e['dur'] <= 1.5 and not e['last']
                         and not (c['sev'] and c['kind'] == 'M' and not seventh) and not strong and not (e['ts'] == count and (e['dom'] or (c['kind'] == 'M' and ((c['pc'] - tonic) % 12) in (5, 7))))) or (seventh and e['dur'] <= 1.5 and not e['last'])
        weak = c['bass'] is not None and c['bass'] not in (third(c),) and not e['cad64']
        res_strong = nx is not None and k + 1 < len(ev) and (ev[k + 1]['ts'] == 1 or (count == 4 and ev[k + 1]['ts'] == 3)) and (nx['pc'] - c['pc']) % 12 in (5, 0, 7) and (ev[k + 1]['abs'] - e['abs']) * q <= 1.5
        if e['dom'] and not (strong or e['dur'] >= 2 or res_strong) or (e['dom'] and weak and not strong): e['dom'] = False
        e['score'] = 3 * strong + 2 * e['dom'] + min(e['dur'], 3) + (3 if e['cad64'] else 0)
    for k, e in enumerate(ev):
        nx = ev[k + 1] if k + 1 < len(ev) else None
        e['span'] = e['dur'] + (nx['dur'] if nx and (nx['c']['pc'], nx['c']['kind']) == (e['c']['pc'], e['c']['kind']) and nx['c']['sev'] and not e['c']['sev'] and e['ts'] == 1 else 0)   # E♭ then E♭7 lasts as long as both (E1177 bar 22: the downbeat's E♭ stays)
    beat = 1.5 if (unit == 8 and count % 3 == 0) else (2.0 if (unit == 4 and count == 6) else 1.0)   # quarters: the beat a Medium chord should last (6/4: a half, E1048 bar 3)
    def select(drop):
        """(2026-12-12, the review: a new harmony on a strong beat always stays, however short: E850 bar 10's Gm) (2026-12-12, "more movement") every Original chord that lasts a beat or more, plus the dominants, resolutions, cadential 6/4s, the
        first chord and the last two bars; what goes: chords shorter than a beat, and a repeat of the chord in effect"""
        cur = None; res = {}
        for e in ev:
            c = e['c']; same = cur is not None and cur['pc'] == c['pc'] and cur['kind'] == c['kind'] and cur['bass'] == c['bass'] and cur['sev'] == c['sev']   # (C to C7 is a change: E250 bar 3)
            change = cur is not None and (cur['pc'], cur['kind']) != (c['pc'], c['kind']) and c['kind'] not in 'da'
            ok = id(e) not in drop and not same and ((e['strong'] and change) or e['span'] >= beat - 1e-6 or e['last'] or e is ev[0] or ((e['dom'] or e['res'] or e['cad64']) and e['dur'] >= 0.5))
            if ok: res.setdefault(e['bar'], []).append(e); cur = c
        return res
    chosen = select(set()); drop = set()
    for _ in range(3):
        before = len(drop)
        for i, es in chosen.items():
            b = S['bars'][i]; cap = max(3, len(b['H'])) + sum(1 for e in es if e['dom'])
            if len(es) > cap and i < n - 2:
                keepers = sorted(es, key=lambda e: -(e['score'] + (10 if e['dom'] else 0) + (10 if e['dur'] >= 2 else 0)))[:cap]
                drop |= {id(e) for e in es if e not in keepers}
        if len(drop) == before: break
        chosen = select(drop)
    last = next((parse(t) for b in reversed(S['bars']) for _, t in reversed(b['O']) if parse(t)), None)
    homes = [tonic] + ([(tonic + 9) % 12] if last and last['kind'] == 'm' and last['pc'] == (tonic + 9) % 12 else [])   # a minor key ends on the relative minor
    out = {}; cur = None
    for i in range(n):
        row = []
        for e in chosen.get(i, []):
            c = e['c']; keepslash = c['bass'] is not None
            if c['kind'] == 'd':
                home = next((t for t in homes if c['pc'] == (t + 11) % 12), None)
                if home is not None:   # on the leading tone it is the key's V7 (G♯° in A or in A minor: E7/G♯), which Medium may have
                    dn = (FL if S['key'].endswith('f') else SH)[(home + 7) % 12]
                    c = dict(c, root=dn, pc=(home + 7) % 12, kind='M', sev=True, hd=False, bass=c['pc'], bassn=(c['bassn'] or c['root']) if (c['bass'] if c['bass'] is not None else c['pc']) == c['pc'] else c['root'], text=dn + '7/' + c['root'])
                    keepslash = True
                else: continue   # (2026-12-12, the reader: no diminished or augmented chords in Medium) the chord before goes on
            vs = S['bars'][i]['voices']
            ps = [at(v, (e['ts'] - 1) * q) for v in vs[:4]] if len(vs) >= 4 else []
            pset = {p for p in ps if p is not None}
            if c['kind'] == 'a':
                c = dict(c, kind='M', text=re.sub(r'(\+|aug)', '', c['text'])); keepslash = keepslash and c['bass'] in tones(c)   # E+ is played as E
                if pset and c['pc'] not in pset and len(pset) != 3: continue   # (the review) an augmented chord the voices do not sound: the chord before goes on (with three notes in the voices, theirs, below: E1151 bar 6's F minor)
            if c['sev'] and len(pset) >= 2 and c['pc'] not in pset and fifth(c) not in pset and (c['pc'] - tonic) % 12 not in (0, 2, 4, 5, 7, 9, 11): continue   # a seventh chord with neither root nor fifth in the voices is a diminished chord (C♯7/E♯ in C: F and B)
            if len(pset) == 3 and c['pc'] not in pset and (c['pc'] - tonic) % 12 not in (0, 2, 4, 5, 7, 9, 11) and any(pset == {r, (r + 3) % 12, (r + 6) % 12} for r in pset): continue   # a chord from outside the key over a diminished triad in the voices (E1005 bar 14: G♯ B F under C♯7/E♯ in C) is a diminished chord: the chord before goes on (E515's E7/B, a V of V without its root, stays)
            if len(pset) == 3 and c['pc'] not in pset:   # the voices sound another full triad on this beat (E1105 bar 7: E♭ G B♭ under the Original's A♭): theirs
                for r in sorted(pset):
                    for kd, iv in (('M', 4), ('m', 3)):
                        if pset == {r, (r + iv) % 12, (r + 7) % 12}:
                            nm = (FL if S['key'].endswith('f') else SH)[r]; bs = ps[3] if ps[3] is not None else r
                            c = dict(root=nm, pc=r, kind=kd, sev=False, hd=False, bass=None if bs == r else bs, bassn='' if bs == r else (FL if S['key'].endswith('f') else SH)[bs], text=nm + ('m' if kd == 'm' else ''))
                            keepslash = bs != r
            txt = name(c, keepslash, sev=c['sev'] and (c['kind'] in 'Md' or (keepslash and c['bass'] == (c['pc'] + 10) % 12) or (ps and ps[0] == (c['pc'] + 10) % 12)))   # (and a 7th the melody sings: E1046 bar 13's Am7)   # dominant and diminished sevenths stay, and a 7th in the bass (Am7/G, not Am/G)
            if keepslash and c['bass'] not in tones(dict(c, sev=False)) and c['bass'] not in tones(c): txt = c['text']   # a pedal or a 7th in the bass (A7/D, Cmaj7/B): the Original's own name
            if txt != cur: row.append((e['ts'], txt)); cur = txt
        if row: out[i + 1] = row
    # first inversion in long stretches
    if unit == 4:
        flat = []   # (abs ts, bar index, ts, text)
        for i in range(n):
            for ts, t in out.get(i + 1, []): flat.append((i * count + ts - 1, i, ts, t))
        for k, (a, i, ts, t) in enumerate(flat):
            end = flat[k + 1][0] if k + 1 < len(flat) else n * count
            c = parse(t)
            if c is None or end - a < 6 or c['bass'] is not None or c['sev'] or S['bars'][i]['tup']: continue
            for pos in range(int(a) + 1, int(end)):
                bi, bt = divmod(pos, count)
                if bi >= n or bt not in (2, 3) and count == 4 or (count == 3 and bt != 2): continue
                if any(x[0] == pos for x in flat): continue
                vs = S['bars'][bi]['voices']
                if len(vs) < 4 or not S['bars'][bi]['O'] and False: continue
                ps = [at(v, bt * 1.0) for v in vs[:4]]
                if None in ps or ps[3] != third(c) or not all(p in tones(c) for p in ps): continue
                bassn = SH[third(c)] if 's' in S['key'] or S['key'] == '0' else FL[third(c)]
                row = out.setdefault(bi + 1, []); row.append((bt + 1, name(c, False, sev=False) + '/' + bassn)); row.sort(); break
    return S, out

def fill_static(S, out, over=()):
    """(2026-12-12, the reader: "add chords that fit the harmony and melody, but sparingly") where the chords hold the home chord (I of a major
    key) for a bar and a half or more, one IV, vi or ii is put on a strong beat in the middle of the stretch for half a bar (a bar in 3/4),
    when every melody note on its beats and every long note under it is one of its tones; then the home chord comes back. Not in the last two
    bars, not in a minor hymn (one that ends on the relative minor). Returns [(bar, ts, chord)] of what it put in."""
    n = len(S['bars']); count, unit = S['count'], S['unit']; q = 4.0 / unit; key = S['key']
    kn = int(re.match(r'\d+', key).group(0)) if key != '0' else 0
    tonic = (kn * 7 if key.endswith('s') else -kn * 7) % 12 if kn else 0
    names = FL if key.endswith('f') else SH
    flat = [(i * count + ts - 1, t) for i in range(n) for ts, t in out.get(i + 1, [])]
    if not flat: return []
    last = parse(flat[-1][1])
    if last is None or last['pc'] != tonic or last['kind'] != 'M': return []   # a minor hymn, or one that ends elsewhere: left alone
    compound = unit == 8 and count % 3 == 0
    half = count / 2 if count % 2 == 0 and not (compound and count == 6) else count   # 4/4: two beats, 3/4: the bar, 6/8: half the bar
    if compound and count == 6: half = 3
    span_min = max(6 / q, 1.5 * count)   # at least six quarters and a bar and a half
    cands = [((tonic + 5) % 12, 'M'), ((tonic + 9) % 12, 'm'), ((tonic + 2) % 12, 'm')]   # IV, vi, ii
    mel = S['bars']
    def melody_at(abs_ts):
        bi, t = divmod(abs_ts, count); bi = int(bi)
        if bi >= n or not mel[bi]['voices']: return None
        return at(mel[bi]['voices'][0], t * q)
    def notes_in(a, b):   # melody notes that start in [a, b) and last a quarter or more
        res = []
        for bi in range(int(a // count), min(n, int(b // count) + 1)):
            for st, d, p in (mel[bi]['voices'][0] if mel[bi]['voices'] else []):
                pos = bi * count + st / q
                if a - 1e-6 <= pos < b - 1e-6 and d >= 1 - 1e-6 and p is not None: res.append(p)
        return res
    def lower_at(beats):   # pitch classes of alto, tenor and bass on these beats (four-part sheets): a fill must agree with them
        res = []
        for x in beats:
            bi, t = divmod(x, count); bi = int(bi)
            vs = mel[bi]['voices'] if bi < n else []
            if len(vs) < 4: continue
            res += [p % 12 for p in (at(v, t * q) for v in vs[1:]) if p is not None]
        return res
    added = []
    for k, (a, t) in enumerate(flat):
        end = flat[k + 1][0] if k + 1 < len(flat) else n * count
        end = min(end, (n - 2) * count)
        c = parse(t)
        if c is None or c['pc'] != tonic or c['kind'] != 'M' or c['sev'] or end - a < span_min: continue
        mid = (a + end) / 2; best = None
        for s0 in sorted({x * half for x in range(int(a // half) + 1, int(end // half) + 1)}, key=lambda x: (x % count > 1e-6, abs(x + half / 2 - mid))):   # a bar's first beat first (the same place in repeated lines)
            if s0 <= a or s0 + half > end - 1e-6 or int(s0 // count) == 0: continue
            if int(s0 // count) + 1 in over or int((s0 + half) // count) + 1 in over: continue   # a bar fixed by hand in overrides.txt
            if s0 + half < end - 1e-6 and end - (s0 + half) < 1 / q: continue   # the home chord should come back for a beat or more
            beats = [s0 + j / q for j in range(int(half * q)) ]
            ms = [melody_at(x) for x in beats] + notes_in(s0, s0 + half)
            if any(m is None for m in ms[:1]): continue
            low = lower_at(beats)
            for root, kind in cands:
                tn = {(root + i) % 12 for i in ((0, 4, 7) if kind == 'M' else (0, 3, 7))}
                if all(m is None or m in tn for m in ms) and all(v in tn for v in low): best = (s0, root, kind); break   # (E1240 bar 9: not Fm where the voices hold A♭)
            if best: break
        if not best: continue
        s0, root, kind = best
        bi, ts = divmod(s0, count); bi = int(bi); ts = ts + 1
        txt = names[root] + ('m' if kind == 'm' else '')
        row = out.setdefault(bi + 1, []); row.append((ts, txt))
        e0 = s0 + half
        if e0 < end - 1e-6 or (k + 1 < len(flat) and abs(flat[k + 1][0] - e0) > 1e-6):
            bj, tj = divmod(e0, count); bj = int(bj)
            back = t   # what comes back after the fill: the Original's chord at that point (E335 bar 15: B, not the home chord)
            for bb in range(min(bj, n - 1), -1, -1):
                os_ = [x for x in mel[bb]['O'] if bb < bj or x[0] <= tj + 1 + 1e-6]
                if os_: back = os_[-1][1]; break
            if bj < n: out.setdefault(bj + 1, []).append((tj + 1, back))
        out[bi + 1].sort()
        if e0 < n * count: out.setdefault(int(e0 // count) + 1, []).sort()
        added.append((bi + 1, ts, txt))
    return added

def fmt(row): return ', '.join('%s %s' % (('%g' % ts), t) for ts, t in row)
def main():
    a = sys.argv[1:]; pr = '--print' in a; a = [x for x in a if not x.startswith('--')]
    for h in a:
        f = os.path.join(OUT, h + '.txt')
        if not pr and '--force' not in sys.argv and os.path.exists(f) and 'draft from the Original chords' not in open(f, encoding='utf8').readline():
            print('%s SKIPPED: medium/%s.txt is hand-made (no draft header); --force to redraft it' % (h, h)); continue
        if load(h)['meterchange']:
            print('%s SKIPPED: its meter changes (medium_segments.py drafts it stretch by stretch)' % h); continue
        if len(set(re.findall(r'key\.sig="([^"]*)"', open(os.path.join(MEI, h + '.mei'), encoding='utf8').read()))) > 1:
            print('%s SKIPPED: its key changes (made by hand)' % h); continue
        S, out = draft(h); over = set()
        for l in (open(os.path.join(OUT, 'overrides.txt'), encoding='utf8').read().split('\n') if os.path.exists(os.path.join(OUT, 'overrides.txt')) else []):
            m = re.match(r'(E\d+) (\d+): ?(.*)$', l)
            if m and m[1] == h: out[int(m[2])] = [(float(c.split()[0]), c.strip().split(None, 1)[1]) for c in m[3].split(',') if c.strip()] if m[3].strip() != '-' else []; over.add(int(m[2]))
        filled = fill_static(S, out, over) if '--fill' in sys.argv else []   # (off since 2026-12-12: the reader takes no chord the Original does not have)   # after the overrides, and never in an overridden bar
        lines = ['# %s: draft from the Original chords (medium_draft.py), to be checked by hand' % h] + (['# melody-fit chords (not in the voices): ' + ', '.join('bar %d beat %g %s' % f for f in filled)] if filled else []) + ['%d: %s' % (b, fmt(r)) for b, r in sorted(out.items()) if r]
        if pr: print('\n'.join(lines))
        else: open(os.path.join(OUT, h + '.txt'), 'w', encoding='utf8').write('\n'.join(lines) + '\n')
main()
