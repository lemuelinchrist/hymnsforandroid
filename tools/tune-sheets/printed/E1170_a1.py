# E1170 (The Lord is my Shepherd forever), the printed hymnal tune (hymnal pp. 1170, two photos), Eb major 3/4: verse 1 and the whole chorus,
# read from the photos (print_heads.py pitches; rhythm, ties and words by eye). Bars are written as beats: (quarters, S, A, T, B[, syllable]).
HYMN = 'E1170'; SHEET = 'E1170_a1'; NAME = 'Printed hymnal'; KEY = '3f'; METER = (3, 4); BPM = 96
TUNE = '315131353133253'
U = lambda p: (1, p, p)           # not used
BARS = [
 # verse (page 1)
 [(1,'G4','Eb4','G3','Eb3','The')],
 [(1,'Eb4','Eb4','G3','Eb3','Lord'),(1,'Bb3','Bb3','Ab3','F3','is'),(1,'Eb4','Eb4','Bb3','G3','my')],
 [(1,'G4','Eb4','Bb3','Eb3','Shep-'),(1,'Eb4','Eb4','G3','Eb3','-herd'),(1,'G4','Eb4','Bb3','Eb3','for-')],
 [(3,'Bb4','Eb4','Bb3','G3','-ev-')],
 [(2,'G4','Eb4','Bb3','Eb3','-er,'),(1,'Eb4','Eb4','Bb3','Eb3','He')],
 [(1,'G4','Eb4','Bb3','Eb3','mak-'),(1,'G4','Eb4','Bb3','Eb3','-eth'),(1,'F4','D4','Ab3','Eb3','me')],
 [(1,'Bb4','Eb4','Bb3','Eb3','down'),(1,'G4','Eb4','Bb3','D3',None),(1,'Eb4','Eb4','C4','C3','to')],
 [('3~','F4','D4','Bb3','Bb2','lie,')],
 [(2,'F4','D4','Bb3','Bb2',None),(1,'Eb4','Eb4','Bb3','G2','He')],
 [(1,'G4','Eb4','Bb3','Eb3','leads'),(1,'Bb4','Eb4','G3','Eb3','me'),(1,'G4','G4','Bb3','Eb3','be-')],
 [(1,'Ab4','F4','Bb3','D3','-side'),(1,'Ab4','F4','Bb3','D3','the'),(1,'Ab4','G4','Bb3','Eb3','still')],
 [(3,'C5','Ab4','C4','Ab2','wa-')],
 [(2,'Eb5','Ab4','C4','C3','-ters'),(1,'C5','Ab4','Eb4','C3','O')],
 [(1,'Bb4','G4','Eb4','Bb2','how'),(1,'G4','Eb4','Bb3','Bb2','He'),(1,'Eb4','Eb4','G3','Bb2','does')],
 [(2,'G4','Eb4','Bb3','Bb2','sat-'),(1,'F4','D4','Ab3','Bb2','-is-')],
 [('3~','Eb4','Eb4','G3','Eb3','-fy!')],
 [(2,'Eb4','Eb4','G3','Eb3',None),(.5,'Eb4','Eb4','G3','Eb3','Sure-'),(.5,'F4','D4','Ab3','Eb3','-ly')],
 # chorus, first time (page 1)
 [(1,'G4','Eb4','Bb3','Eb3','good-'),(1,'Bb4','Eb4','G3','Eb3','-ness'),(1,'C5','Eb4','Ab3','Eb3','and')],
 [(1,'Bb4','G4','Bb3','Eb3','mer-'),(1,'G4','Eb4','Bb3','Eb3','-cy'),(1,'Bb4','G4','Bb3','Eb3','shall')],
 [(2,'Ab4','F4','C4','F3','fol-'),(1,'G4','Eb4','C4','F3','-low')],
 [(2,'F4','D4','D4','Bb2','me'),(.5,'F4','F4','D4','Bb2','All'),(.5,'G4','G4','D4','Bb2','the')],
 [(2,'Ab4','F4','C4','F3','days,'),(.5,'Ab4','F4','C4','F3','all'),(.5,'G4','Eb4','F4','F3','the')],
 [(1,'F4','D4','D4','Bb2','days'),(1,'Eb4','Eb4','C4','C3','of'),(1,'F4','F4','Bb3','D3','my')],
 [('3~','G4','Eb4','Bb3','Eb3','life;')],
 [(2,'G4','Eb4','Bb3','Eb3',None),(.5,'G4','G4','Bb3','Eb3','Sure-'),(.5,'Ab4','F4','Bb3','Eb3','-ly')],
 # chorus, second time
 [(1,'Bb4','Eb4','G3','Eb3','good-'),(1,'C5','Eb4','Ab3','Eb3','-ness'),(1,'Bb4','G4','Bb3','Eb3','and')],
 [(1,'G4','G4','Bb3','Bb2','mer-'),(1,'Eb4','Eb4','G3','Bb2','-cy'),(1,'G4','Eb4','Bb3','Bb2','shall')],
 [(2,'Eb5','Ab4','Ab3','C3','fol-'),(1,'D5','Bb4','C4','C3','-low')],
 # page 2
 [(2,'C5','Ab4','C4','Ab2','me'),(.5,'C5','Ab4','C4','Ab2','All'),(.5,'C5','Ab4','D4','Ab2','the')],
 [(1,'Bb4','G4','Eb4','Bb2','days,'),(1,'G4','Eb4','Bb3','Bb2','all'),(1,'Eb4','Eb4','G3','Bb2','the')],
 [(1,'G4','Eb4','Bb3','Bb2','days'),(1,'G4','Eb4','Bb3','Bb2','of'),(1,'F4','D4','Ab3','Bb2','my')],
 [('3~','Eb4','Eb4','G3','Eb3','life')],
 [(3,'Eb4','Eb4','G3','Eb3',None)],
 [(1,'Bb4','Eb4','G3','Eb3','And'),(1,'Bb4','Eb4','G3','Eb3','I'),(1,'C5','Eb4','Ab3','Eb3','shall')],
 [(1,'Bb4','Eb4','G3','Bb2','dwell'),(1,'G4','Eb4','Bb3','Bb2','in'),(1,'Bb4','G4','Eb4','Bb2','the')],
 [(1,'Ab4','F4','C4','F3','house'),(1,'Ab4','F4','C4','F3','of'),(1,'G4','Eb4','C4','F3','the')],
 [(2,'F4','F4','D4','Bb2','Lord'),(1,'Eb4','Eb4','Bb3','Bb2','for-')],
 [(3,'G4','Eb4','Bb3','Eb3','-ev-')],
 [(3,'Bb4','Eb4','Bb3','G3','-er,')],
 [(1,'Bb4','Eb4','Eb4','G3','And'),(1,'Bb4','Bb4','Eb4','G3','I'),(1,'C5','Ab4','Eb4','Ab3','shall')],
 [(1,'Bb4','G4','Eb4','Eb3','feast'),(1,'G4','Eb4','Bb3','Eb3','at'),(1,'Bb4','Eb4','G3','Eb3','the')],
 [(2,'Ab4','F4','Ab3','F3','ta-'),(1,'G4','Eb4','Bb3','F3','-ble')],
 [(2,'F4','D4','Bb3','Bb2','spread'),(1,'Eb4','Eb4','Bb3','Bb2','for')],
 [(3,'G4','Eb4','Bb3','Bb2','me;')],
 [(2,'F4','F4','Bb3','D3',None),(.5,'Eb4','Eb4','Bb3','Eb3','Sure-'),(.5,'F4','D4','Bb3','Eb3','-ly')],
 [(1,'G4','Eb4','Bb3','Eb3','good-'),(1,'Bb4','G4','Eb4','Eb3','-ness'),(1,'C5','Ab4','Eb4','Eb3','and')],
 [(1,'Bb4','G4','Eb4','Bb2','mer-'),(1,'G4','Eb4','Bb3','Bb2','-cy'),(1,'Bb4','Eb4','G3','Bb2','shall')],
 [(2,'Eb5','Ab4','Ab3','C3','fol-'),(1,'D5','Ab4','Bb3','Bb2','-low')],
 [(2,'C5','Ab4','C4','Ab2','me'),(.5,'C5','Ab4','Eb4','Ab2','All'),(.5,'C5','Ab4','Eb4','Ab2','the')],
 [(1,'Bb4','G4','Eb4','Eb3','days,'),(1,'G4','Eb4','Bb3','Eb3','all'),(1,'Eb4','Eb4','G3','Eb3','the')],
 [(1,'G4','Eb4','Bb3','Bb2','days'),(1,'G4','Eb4','Bb3','Bb2','of'),(1,'F4','D4','Ab3','Bb2','my')],
 [('3~','Eb4','Eb4','G3','Eb3','life.')],
 [(2,'Eb4','Eb4','G3','Eb3',None)],
]
def _fmt(p, d, extra=''):
    return '%s/%s%s' % (p, ('%g' % d), extra)
S, A, T, B = [], [], [], []
for bi, b in enumerate(BARS):
    s = []; a = []; t = []; bb = []
    for e in b:
        d, ps, pa, pt, pb, syl = e
        tie = d.endswith('~') if isinstance(d, str) else False
        dd = float(str(d).rstrip('~'))
        s.append('%s/%g%s%s' % (ps, dd, '~' if tie else '', (':' + syl) if syl else ''))
        a.append('%s/%g' % (pa, dd)); t.append('%s/%g' % (pt, dd)); bb.append('%s/%g' % (pb, dd))
    S.append(' '.join(s)); A.append(bar(' '.join(a))); T.append(bar(' '.join(t))); B.append(bar(' '.join(bb)))
# chords: bar numbers count the pickup as bar 1 (the page has no chord symbols; named from the four voices, fixed by hand)
ORIGINAL = {1: '1 E♭', 2: '2 Fm7, 3 E♭/G', 3: '1 E♭', 4: '1 E♭/G', 5: '1 E♭', 6: '1 E♭, 3 B♭7/E♭', 7: '1 E♭, 2 E♭/D, 3 Cm', 8: '1 B♭', 9: '3 E♭/G',
  10: '1 E♭', 11: '1 B♭7/D, 3 E♭', 12: '1 A♭', 13: '1 A♭/C', 14: '1 E♭/B♭', 15: '3 B♭7', 16: '1 E♭', 17: '1 E♭', 18: '1 E♭, 3 A♭/E♭', 19: '1 E♭',
  20: '1 Fm, 3 Fm7', 21: '1 B♭', 22: '1 Fm', 23: '1 B♭, 2 Cm, 3 B♭/D', 24: '1 E♭', 25: '1 E♭', 26: '1 E♭, 2 A♭/E♭, 3 E♭', 27: '1 E♭/B♭',
  28: '1 A♭/C, 3 Cm7', 29: '1 A♭', 30: '1 E♭/B♭', 31: '1 E♭/B♭, 3 B♭7', 32: '1 E♭', 34: '1 E♭, 3 A♭/E♭', 35: '1 E♭/B♭', 36: '1 Fm, 3 Fm7',
  37: '1 B♭, 3 E♭/B♭', 38: '1 E♭', 39: '1 E♭/G', 40: '1 E♭/G, 3 A♭', 41: '1 E♭', 42: '1 Fm, 3 E♭/F', 43: '1 B♭, 3 E♭/B♭', 44: '1 E♭/B♭',
  45: '1 B♭/D, 3 E♭', 46: '1 E♭, 3 A♭/E♭', 47: '1 E♭/B♭', 48: '1 A♭/C, 3 B♭7', 49: '1 A♭', 50: '1 E♭', 51: '1 E♭/B♭, 3 B♭7', 52: '1 E♭', 53: '1 E♭'}
MEDIUM = {1: '1 E♭', 2: '3 E♭/G', 3: '1 E♭', 4: '1 E♭/G', 5: '1 E♭', 6: '1 E♭, 3 B♭7', 7: '1 E♭, 3 Cm', 8: '1 B♭', 9: '3 E♭/G',
  10: '1 E♭', 11: '1 B♭/D, 3 E♭', 12: '1 A♭', 13: '1 A♭/C', 14: '1 E♭/B♭', 15: '3 B♭7', 16: '1 E♭', 17: '1 E♭', 18: '1 E♭, 3 A♭', 19: '1 E♭',
  20: '1 Fm', 21: '1 B♭', 22: '1 Fm', 23: '1 B♭, 2 Cm', 24: '1 E♭', 25: '1 E♭', 26: '1 E♭, 2 A♭', 27: '1 E♭/B♭', 28: '1 A♭', 29: '1 A♭',
  30: '1 E♭/B♭', 31: '1 E♭, 3 B♭7', 32: '1 E♭', 34: '1 E♭, 3 A♭', 35: '1 E♭/B♭', 36: '1 Fm', 37: '1 B♭, 3 E♭/B♭', 38: '1 E♭', 39: '1 E♭/G', 40: '1 E♭/G, 3 A♭',
  41: '1 E♭', 42: '1 Fm', 43: '1 B♭', 44: '1 E♭/B♭', 45: '1 B♭/D, 3 E♭', 46: '1 E♭, 3 A♭', 47: '1 E♭/B♭', 48: '1 A♭/C, 3 B♭7', 49: '1 A♭', 50: '1 E♭',
  51: '1 E♭/B♭, 3 B♭7', 52: '1 E♭', 53: '1 E♭'}
LABELS = {17: '(C)'}
