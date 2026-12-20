"""Lists the half bars of a lead sheet that the recording may sing as a quarter-note triplet (three notes in two beats),
for the ear to decide: make_sheet.py snaps every onset to an eighth and cannot write one.

usage: triplets.py <song dir> [...] [--ratio 0.85]

Reads leadsheet.json (where the bars are), syllables.json (align_words.py), pitch.npz and beats.npy. Each syllable's onset
is its aligned time, or the voice onset after it (as make_sheet.py takes it). A half bar (beat 1 or 3) is a candidate
when exactly three onsets fall in it, the first near its start, the second at least 0.55 beats in, and the first gap is
short against the next two: gap1 / (gap2 + gap3) < --ratio (0.5 for a triplet sung exactly, 1.0 for a quarter and two
eighths; at least 0.4, which is two eighths and a quarter).
A sheet that has triplets ("tp") is measured too: how many the list finds, and how many other half bars it flags.

What it is worth (2026-12-20, the 17 triplets of five corrected sheets: BF523, BF589, BF613, BF624, bf370): the
singers put both rhythms in between (the second and third notes of a written triplet came at 0.86 and 1.39 beats on
average, of a written quarter and two eighths at 0.89 and 1.37; the aligner's error is about 0.25 beat), so timing
alone cannot decide: it found 9 of the 17, and flagged 14 other half bars of 301, several of which measure like a
triplet and were written straight by choice. Use it as a list of places to listen to. Stronger: a candidate that both
passes of a repeated part flag, or a melodic figure flagged each time it comes back (BF367: "King-dom of God", "Sown as
a seed", "Let us go forth", 7 times)."""
import json, re, sys, difflib
import numpy as np
from pathlib import Path

norm = lambda w: re.sub(r'[^a-z0-9]', '', (w or '').lower())


class Song:
    def __init__(self, d):
        d = Path(d); self.name = d.name
        self.beats = np.load(d / 'beats.npy'); self.bi = np.arange(len(self.beats))
        P = np.load(d / 'pitch.npz'); self.pt = P['t']
        self.pv = P['voiced'] if 'voiced' in P.files else P['conf'] >= 0.5
        self.syl = json.load(open(d / 'syllables.json'))
        sheet = json.load(open(d / 'leadsheet.json')); self.pk = sheet.get('pickup', 0)
        self.notes, pos = [], 0
        for n in sheet['notes']: self.notes.append((pos, n)); pos += n['d']
        self.total = pos
        sung = [(i, norm(n['w'][0])) for i, (p, n) in enumerate(self.notes) if n.get('w') and n['w'][0] and not n.get('tie')]
        sm = difflib.SequenceMatcher(None, [norm(x['syl']) for x in self.syl], [w for _, w in sung], autojunk=False)
        self.match = {sung[b.b + k][0]: b.a + k for b in sm.get_matching_blocks() for k in range(b.size)}

    def beat(self, t): return float(np.interp(t, self.beats, self.bi))

    def offset_at(self, pos, k=6):
        """recording beat minus sheet beat near the sheet position pos (sixteenths): the median of the nearest matched
        syllables, so rests the user added between parts do not shift the rest"""
        near = sorted((abs(self.notes[i][0] - pos), self.beat(self.syl[j]['start']) - self.notes[i][0] / 4)
                      for i, j in self.match.items())[:k]
        return float(np.median([x[1] for x in near])) if near else None

    def onsets(self):
        """each syllable's onset in recording beats: the voice onset when it is within 0.3 s of the aligned time"""
        out = []
        for j, x in enumerate(self.syl):
            a = x['start']; b = self.syl[j + 1]['start'] if j + 1 < len(self.syl) else a + 0.6
            i0, i1 = np.searchsorted(self.pt, a), np.searchsorted(self.pt, b)
            v = np.arange(i0, i1)[self.pv[i0:i1]]
            out.append(self.beat(self.pt[v[0]] if len(v) and self.pt[v[0]] - a < 0.3 else a))
        return np.array(out)


def candidate(xs, ratio):
    """xs: onsets in beats from a half bar's start -> (ratio, the onsets used) when it may be a triplet, else None"""
    inb = [x for x in xs if -0.3 <= x < 1.75]; nxt = [x for x in xs if 1.75 <= x < 2.5]
    if len(inb) != 3 or not nxt or abs(inb[0]) > 0.3 or inb[1] < 0.55: return None
    g = np.diff(inb + nxt[:1]); f = g[0] / (g[1] + g[2])
    return (f, inb + nxt[:1]) if 0.4 <= f < ratio else None


def main():
    args = sys.argv[1:]; ratio = 0.85
    if '--ratio' in args: i = args.index('--ratio'); ratio = float(args[i + 1]); del args[i:i + 2]
    tot = [0, 0, 0]
    for d in args:
        S = Song(d); on = S.onsets(); tps = {p for p, n in S.notes if n.get('tp')}
        found = other = 0; P = S.pk % 8
        while P < S.total:
            if any(abs(p - P) <= 8 and i in S.match for i, (p, n) in enumerate(S.notes)):
                B = round(P / 4 + S.offset_at(P)); r = candidate(list(on - B), ratio); truth = P in tps
                if r or truth:
                    bar = (P - S.pk) // 16 + 1 if P >= S.pk else 0
                    words = ' '.join(n['w'][0] for p, n in S.notes if P <= p < P + 8 and n.get('w') and n['w'][0])
                    tag = ('triplet, found' if r else 'triplet, MISSED') if truth else 'candidate'
                    print(f"{S.name:8} bar {bar:3}{'' if (P - S.pk) % 16 == 0 else '½':1}  {words:28} {tag:15} "
                          + (f"ratio {r[0]:.2f}  onsets " + ' '.join(f'{x:+.2f}' for x in r[1]) if r else ''))
                    found += bool(r and truth); other += bool(r and not truth)
            P += 8
        if tps: print(f'{S.name:8} found {found} of {len(tps)} written triplets, {other} other candidates')
        tot[0] += found; tot[1] += len(tps); tot[2] += other
    if len(args) > 1 and tot[1]: print(f'total    found {tot[0]} of {tot[1]} written triplets, {tot[2]} other candidates')


if __name__ == '__main__':
    main()
