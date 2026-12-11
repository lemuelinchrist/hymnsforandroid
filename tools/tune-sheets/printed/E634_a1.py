# E634 (Cross of Christ, lead onward), "Second tune" of the printed hymnal (page photo e75b5f6f, the straight scan), Eb major 4/4, 24 bars:
# verse 1 (12 bars), "We are victors only..." (4 bars), chorus (8 bars). Pitches from print_heads.py on the straight scan (soprano of bars 1-4 matches
# the tune code 33333222321), whole notes and ties by eye / pixel probes. Beats are (quarters, S, A, T, B[, syllable]); the page has no chord symbols.
HYMN = 'E634'; SHEET = 'E634_a1'; NAME = 'Printed hymnal'; KEY = '3f'; METER = (4, 4); BPM = 100
BARS = [
 # verse, line 1-2
 [(1,'G4','Eb4','Bb3','Eb3','Cross'),(1,'G4','Eb4','Bb3','Eb3','of'),(1,'G4','Eb4','C4','C3','Christ!'),(1,'G4','Eb4','C4','C3','lead')],
 [(2,'G4','Eb4','A3','F3','on-'),(2,'F4','Eb4','A3','F3','-ward,')],
 [(1,'F4','D4','Bb3','Bb2','Thro\''),(1,'F4','D4','Bb3','Bb2','the'),(1,'G4','D4','Bb3','Bb2','ho-'),(1,'F4','D4','Ab3','Bb2','-ly')],
 [(4,'Eb4','Eb4','G3','Eb3','war;')],
 [(1,'C5','Eb4','Ab3','Ab2','In'),(1,'C5','Eb4','Ab3','Ab3','this'),(1,'Eb5','Eb4','C4','Ab3','sign'),(1,'C5','Eb4','Ab3','Ab3','we')],
 [(2,'C5','Eb4','Ab3','Ab3','con-'),(2,'Bb4','Eb4','Bb3','G3','-quer')],
 [(1,'A4','F4','C4','F3','Now'),(1,'A4','F4','C4','F3','and'),(1,'G4','Eb4','Bb3','F3','ev-'),(1,'F4','Eb4','A3','F3','-er-')],
 [(4,'Bb4','D4','Bb3','Bb2','-more.')],
 [(1,'D5','F4','Bb3','Bb2','Not'),(1,'D5','F4','Bb3','Bb2','of'),(1,'C5','F4','Bb3','Bb2','man'),(1,'Bb4','F4','Bb3','D3','the')],
 [(2,'Eb5','G4','Bb3','Eb3','pow-'),(2,'Bb4','G4','Eb4','Eb3','-er,')],
 [(1,'D5','G4','Bb3','G3','Not'),(1,'D5','G4','Bb3','G3','to'),(1,'D5','F#4','A3','D3','man'),(1,'D5','A4','C4','D3','the')],
 [(4,'D5','G4','Bb3','G3','fame;')],
 # "We are victors only, in our Leader's name."
 [(1,'Eb5','F4','A3','F3','We'),(1,'Eb5','F4','A3','F3','are'),(1,'D5','F4','Bb3','F3','vic-'),('.5~','C5','F4','C4','F3','-tors'),(.5,'C5','F4','Eb4','F3',None)],
 [(1,'F5','Bb4','D4','Bb3','on-'),(1,'D5','F4','Bb3','Bb2',None),(1,'Bb4','F4','Bb3','D3','-ly'),(1,'C5','Eb4','G3','Eb3',None)],
 [(1,'D5','F4','F3','F3','In'),(1,'D5','F4','Bb3','F3','our'),(1.5,'C5','F4','A3','F3','Lead-'),(.5,'Bb4','Eb4','A3','F3','-er\'s')],
 [(3,'Bb4','D4','Bb3','Bb2','name.'),(1,'Ab4','D4','Bb3','Bb2',None)],
 # chorus
 [(1,'G4','Eb4','Bb3','Eb3','Cross'),(1,'G4','Eb4','Bb3','Bb2','of'),(1,'G4','Eb4','Bb3','Eb3','Christ!'),(1,'G4','Eb4','Bb3','Bb2','lead')],
 [(2,'Ab4','F4','Bb3','F3','on-'),(2,'Ab4','F4','Bb3','Bb2','-ward,')],
 [(1,'Bb4','Eb4','Bb3','G3','Thro\''),(1,'Bb4','Eb4','G3','Eb3','the'),(1,'Bb4','Eb4','Bb3','G3','ho-'),(1,'B4','Eb4','G3','Eb3','-ly')],
 [('1~','C5','Eb4','Ab3','Ab3','war;'),('1~','C5','Eb4','Ab3','Eb3',None),('1~','C5','Eb4','Ab3','C3',None),(1,'C5','Eb4','Ab3','Ab2',None)],
 [(1,'Eb5','Eb4','C4','Ab2','In'),(1,'Eb5','Eb4','C4','Ab2','this'),(1,'D5','Eb4','Bb3','Bb2','sign'),('.5~','C5','Eb4','Ab3','C3','we'),(.5,'C5','Eb4','Ab3','D3',None)],
 [('1~','Bb4','Eb4','G3','Eb3','con-'),(1,'Bb4','D4','Bb3','F3',None),(1,'Bb4','Db4','Bb3','G3','-quer'),('.5~','Ab4','C4','C4','Ab3',None),(.5,'Ab4','F4','Bb3','Ab3',None)],
 [(1,'G4','Eb4','Bb3','Bb3','Now'),(1,'G4','Eb4','Bb3','Bb2','and'),(1.5,'F4','D4','Ab3','Bb2','ev-'),(.5,'Eb4','Eb4','Ab3','Bb2','-er-')],
 [(4,'Eb4','Eb4','G3','Eb3','-more.')],
]
S, A, T, B = [], [], [], []
for _b in BARS:
    s_ = []; a_ = []; t_ = []; b_ = []
    for d, ps, pa, pt, pb, syl in _b:
        tie = d.endswith('~') if isinstance(d, str) else False
        dd = float(str(d).rstrip('~'))
        s_.append('%s/%g%s%s' % (ps, dd, '~' if tie else '', (':' + syl) if syl else ''))
        a_.append('%s/%g' % (pa, dd)); t_.append('%s/%g' % (pt, dd)); b_.append('%s/%g' % (pb, dd))
    S.append(' '.join(s_)); A.append(bar(' '.join(a_))); T.append(bar(' '.join(t_))); B.append(bar(' '.join(b_)))
ORIGINAL = {1: '1 E♭, 3 Cm', 2: '1 F7', 3: '1 B♭, 4 B♭7', 4: '1 E♭', 5: '1 A♭', 6: '1 A♭, 3 E♭/G', 7: '1 F, 3 E♭/F, 4 F7', 8: '1 B♭',
  9: '1 B♭, 4 B♭/D', 10: '1 E♭', 11: '1 Gm, 3 D, 4 D7', 12: '1 Gm', 13: '1 F7, 3 B♭/F, 4 F7', 14: '1 B♭, 3 B♭/D, 4 Cm', 15: '1 B♭/F, 3 F, 4 F7',
  16: '1 B♭, 4 B♭7', 17: '1 E♭', 18: '1 B♭7', 19: '1 E♭/G, 2 E♭', 20: '1 A♭', 21: '1 A♭, 3 B♭, 4 A♭/C', 22: '1 E♭, 2 B♭, 3 E♭7/G, 4 A♭',
  23: '1 E♭/B♭, 3 B♭7', 24: '1 E♭'}
MEDIUM = {1: '1 E♭, 3 Cm', 2: '1 F7', 3: '1 B♭', 4: '1 E♭', 5: '1 A♭', 6: '1 A♭, 3 E♭/G', 7: '1 F, 3 F7', 8: '1 B♭',
  9: '1 B♭', 10: '1 E♭', 11: '1 Gm, 3 D7', 12: '1 Gm', 13: '1 F7, 3 B♭', 14: '1 B♭, 4 Cm', 15: '1 B♭, 3 F7',
  16: '1 B♭, 4 B♭7', 17: '1 E♭', 18: '1 B♭7', 19: '1 E♭/G', 20: '1 A♭', 21: '1 A♭, 3 B♭', 22: '1 E♭, 3 A♭',
  23: '1 E♭, 3 B♭7', 24: '1 E♭'}
LABELS = {17: '(C)'}
