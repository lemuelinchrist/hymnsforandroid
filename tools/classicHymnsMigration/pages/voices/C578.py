# C578, from the printed Chinese hymnal (photo 2026-12-27): staff in four parts with the melody in jianpu above it, D major, 3/8 (33 bars). We
# had no sheet of it: the melody and the words of sheetMei/C578.mei are the page's too. NS544 is the same tune in 6/8 with voices of its own;
# they differ from the page in a few tenor notes only (the page is followed). Fermatas on the page: bars 9, 17, 25 and 33.
SHIFT = 0
_A = ['D4 E4/.5', 'F#4 F#4/.5', 'G4 A4/.5', 'B4 G4/.5', 'F#4 D4/.5', 'D4/.5 C#4/.5 D4/.5']
_T = ['A3 A3/.5', 'A3 D4/.5', 'D4 D4/.5', 'D4 D4/.5', 'D4 A3/.5', 'A3/.5 G3/.5 F#3/.5']
_B = ['D3 D3/.5', 'D3 D3/.5', 'G3 G3/.5', 'G3 G3/.5', 'D3 D3/.5', 'D3 D3/.5']
def _b(x): return [bar(k) for k in x]
# line 1 (pickup, 1-8 of the page), line 2, line 3, line 4; the last bar of a line and the next line's pickup make one bar
ALTO = _b(['D4/.5'] + _A + ['C#4 D4/.5', 'C#4 D4/.5'] + _A + ['D4 C#4/.5', 'D4 F#4/.5',
          'F#4 G4/.5', 'A4 G4/.5', 'F#4 D4/.5', 'F#4 F#4/.5', 'F#4 G4/.5', 'A4 G4/.5', 'F#4 D4/.5', 'C#4 D4/.5'] + _A + ['D4 C#4/.5', 'D4'])
TENOR = _b(['F#3/.5'] + _T + ['A3 A3/.5', 'A3 F#3/.5'] + _T + ['A3 G3/.5', 'F#3 A3/.5',
          'A3 A3/.5', 'A3 D4/.5', 'D4 A3/.5', 'A3 A3/.5', 'A3 A3/.5', 'A3 D4/.5', 'D4 A3/.5', 'A3 F#3/.5'] + _T + ['A3 G3/.5', 'F#3'])
BASS = _b(['D3/.5'] + _B + ['A2 A2/.5', 'A2 D3/.5'] + _B + ['A2 A2/.5', 'D3 D3/.5',
          'D3 E3/.5', 'F#3 G3/.5', 'D3 D3/.5', 'D3 D3/.5', 'D3 E3/.5', 'F#3 G3/.5', 'D3 D3/.5', 'A2 D3/.5'] + _B + ['A2 A2/.5', 'D3'])
