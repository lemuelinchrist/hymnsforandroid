#!/usr/bin/env python3
"""Fill the held bars of a Medium (2026-12-12, the reader: "we need more walks"): run from tools/classicHymnsMigration,
    python3 tools/medium_fill_holds.py [--dry] <hymn> ...   (rewrites medium/<hymn>.txt, hand-made files too; see medium/README.md)
In every bar where Medium has no chord of its own (not the last bar), one chord goes on the bar's first beat (or, when the melody
does not fit there, on its middle strong beat): an inversion of the chord that holds (1st, 2nd, or the 7th of a seventh chord), or
the key's V inside a stretch of I. Only where the Original holds that chord, and only with the melody note there a chord tone.
The bass is chosen to step into the next chord's bass and away from the bass before it (a walk), first inversions first."""
import sys, re
sys.path.insert(0, 'tools'); import medium_view as V
from medium_walk_invwalk import same_orig, mel_at, spell_from, orig_at
MD = V.MD
FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']; SH = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']


def bass_of(c): return c['bass'] if c['bass'] is not None else c['pc']
def dist(a, b): return min((a - b) % 12, (b - a) % 12)


def name(c, tonic, names, bs, kind):
    if kind == 'V':
        root = names[(tonic + 7) % 12]
        return root if bs == (tonic + 7) % 12 else root + '/' + spell_from(root, bs)
    base = re.match(r'[A-G][♭♯]?', c['text']).group(0) if re.match(r'[A-G][♭♯]?', c['text']) else names[c['pc']]
    nm = base + ('m' if c['kind'] == 'm' else '') + ('7' if c['sev'] else '')
    return nm if bs == c['pc'] else nm + '/' + spell_from(base, bs)


def run(h, write=True):
    S = MD['load'](h); plan = V.medium(h); count = S['count']; n = len(S['bars'])
    if S.get('keychange') or S.get('meterchange'): return []   # (medium_segments.py fills these stretch by stretch)   # a sheet that changes key is made by hand (the key's V would be the first key's)
    kn = int(re.match(r'\d+', S['key']).group(0)) if S['key'] != '0' else 0
    tonic = (kn * 7 if S['key'].endswith('s') else -kn * 7) % 12 if kn else 0
    names = SH if S['key'].endswith('s') else FL
    compound = S['unit'] == 8 and count % 3 == 0
    mids = [4] if (compound and count == 6) else [4, 7, 10] if (compound and count == 12) else [3] if count == 4 else [4] if count == 6 else [2] if count == 2 else [3] if count == 3 else []
    added = []
    for b in range(2, n):   # not the first bar (the opening chord) nor the last
        if plan.get(b): continue
        bar = S['bars'][b - 1]
        if not bar['voices'] or not any(p is not None for _, _, p in bar['voices'][0]): continue
        flat = sorted(((bb - 1) * count + ts - 1, MD['parse'](c), c) for bb, r in plan.items() for ts, c in r)
        before = [f for f in flat if f[0] < (b - 1) * count]; after = [f for f in flat if f[0] > (b - 1) * count]
        if not before or not after or not before[-1][1] or not after[0][1]: continue
        c = before[-1][1]; nc = after[0][1]
        if c['kind'] not in 'Mm': continue
        pb = bass_of(c); nb = bass_of(nc)
        # the bass before, if a chord was added in the bar before (walk on from it)
        scored = []
        for ts in [1] + mids:
            x = (b - 1) * count + ts - 1
            if x >= after[0][0] - 1 + 1e-6: continue
            if not same_orig(S, x, after[0][0], c): continue
            m = mel_at(S, x)
            q = 4.0 / S['unit']; vs = bar['voices']
            pset = {MD['at'](v, (ts - 1) * q) for v in vs[:4]} - {None} if len(vs) >= 4 else set()
            def agrees(r, kind3):   # (the review: E392 bar 2, a V over the voices' D♭ chord) the voices sound the chord's root, or its third and another tone
                tn = {r, (r + kind3) % 12, (r + 7) % 12}
                return len(pset) < 3 or r in pset or ((r + kind3) % 12 in pset and len(pset & tn) >= 2)
            cands = []
            tones = MD['tones'](c)
            third = (c['pc'] + (3 if c['kind'] == 'm' else 4)) % 12; fifth = (c['pc'] + 7) % 12; sev = (c['pc'] + 10) % 12
            for bs, w in ((c['pc'], 0), (third, 1.5), (fifth, 0.3), (sev, 0.8)):
                if bs == sev and not c['sev']: continue
                if m is not None and m not in tones: continue
                cands.append((bs, w, c, None))
            o = orig_at(S, x)
            if c['pc'] == tonic and c['kind'] == 'M' and o and (o['pc'], o['kind']) == (tonic, 'M') and nc['pc'] in (tonic, (tonic + 5) % 12):
                vt = [(tonic + 7) % 12, (tonic + 11) % 12, (tonic + 2) % 12]
                if m is None or m in vt:
                    for bs, w in (((tonic + 7) % 12, 0.6), ((tonic + 11) % 12, 1.2), ((tonic + 2) % 12, 0.4)):
                        cands.append((bs, w, None, 'V'))
            for bs, w, cc, kind in cands:
                if bs == pb: continue
                if not (agrees((tonic + 7) % 12, 4) if kind == 'V' else agrees(c['pc'], 3 if c['kind'] == 'm' else 4)): continue
                sc = w + (3 if 0 < dist(bs, nb) <= 2 else 0) + (1.5 if 0 < dist(bs, pb) <= 2 else 0) - (1 if dist(bs, nb) == 0 else 0) - (0.5 if ts != 1 else 0)
                if bs == fifth and cc is not None and not (0 < dist(bs, nb) <= 2): sc -= 2   # a 2nd inversion only as a passing bass
                scored.append((sc, ts, bs, cc, kind))
        old = {(w, why) for w, _, why in V.check(h, S, plan)}
        pick = None
        for sc, ts, bs, cc, kind in sorted(scored, key=lambda z: (-z[0], z[1])):
            if sc < 1: break
            txt = name(c, tonic, names, bs, kind)
            trial = {k: list(v) for k, v in plan.items()}; trial.setdefault(b, []).append((ts, txt))
            if {(w, why) for w, _, why in V.check(h, S, trial)} <= old: pick = (ts, txt); break   # no new clash with the melody, here or where the chord goes on sounding
        if not pick: continue
        ts, txt = pick
        plan.setdefault(b, []).append((ts, txt)); added.append((b, ts, txt))
    if write and added:
        L = open(f'medium/{h}.txt', encoding='utf8').read().split('\n')
        head = [l for l in L if l.startswith('#')]
        note = '# held bars filled by medium_fill_holds.py (inversions, the key\'s V in a stretch of I, the bass stepping into the next chord)'
        if note not in head: head.append(note)
        open(f'medium/{h}.txt', 'w', encoding='utf8').write('\n'.join(head + ['%d: %s' % (bb, ', '.join('%g %s' % z for z in sorted(r))) for bb, r in sorted(plan.items())]) + '\n')
    return added


if __name__ == '__main__':
    for h in [x for x in sys.argv[1:] if not x.startswith('--')]:
        a = run(h, '--dry' not in sys.argv)
        print(h, len(a), ' '.join('%d:%g %s' % z for z in a))
