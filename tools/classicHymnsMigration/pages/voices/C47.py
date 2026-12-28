# C47, from the printed Chinese hymnal (photo 2026-12-28). The page is in C, our sheet in B-flat (SHIFT -2); the melodies are the same
# note for note. The sheet's barlines fall one beat before the page's (a one-beat pickup), so the tables below are the page's bars,
# cut to the sheet's at the end.
SHIFT = -2
A3 = 'G4/.75 F4/.25 F4 E4'          # the three voices of the first bar, used again
T3 = 'C4/.75 C4/.25 C4 C4'
B3 = 'C3/.75 C3/.25 C3 C3'
PAGE_A = [A3, 'F4 E4 C4', 'B3/.75 B3/.25 B3 B3', 'B3 C4/2',
          'G4/.75 F4/.25 F4 G4', 'G4 G4 G4', 'G#4/.75 G#4/.25 A4 E4', 'F#4 G4/2',
          'E4/.75 F4/.25 E4 D4', 'F4/.75 G4/.25 F4 E4', 'E4/.75 F4/.25 E4 D4', 'F4/.75 G4/.25 E4/2',
          A3, 'F4 E4 C4', 'C4/.75 C4/.25 C4 C4', 'B3 C4/2']
PAGE_T = [T3, 'C4 C4 G3', 'G3/.75 G3/.25 G3 G3', 'G3 G3/2',
          T3, 'D4 D4 B3', 'D4/.75 D4/.25 E4 C4', 'C4 B3/2',
          'C4/.75 C4/.25 C4 B3', 'G3/.75 G3/.25 G3 G3', 'C4/.75 C4/.25 C4 B3', 'G3 G3/2',
          T3, 'C4 C4 G3', 'E3/.75 F3/.25 G3 E3', 'F3 E3/2']
PAGE_B = [B3, 'F3 C3 C3', 'G2/.75 G2/.25 G2 G2', 'G2 C3/2',
          'C3/.75 C3/.25 C3 E3', 'G3 G3 G3', 'E3/.75 E3/.25 A3 A3', 'D3 G3/2',
          'C3/.75 C3/.25 C3 G3', 'G2/.75 G2/.25 G2 C3', 'C3/.75 C3/.25 C3 G3', 'G2 C3/2',
          B3, 'F3 C3 C3', 'C3/.75 C3/.25 C3 C3', 'G2 C3/2']


def cut(page):
    """the page's notes, cut into the sheet's bars (1 beat, fifteen of 3, the last of 2)"""
    notes = ' '.join(page).split(); out = []
    for length in [1] + [3] * 15 + [2]:
        got, t = [], 0.0
        while t < length:
            n = notes.pop(0); got.append(n); t += float((n.split('/') + ['1'])[1])
        assert t == length, got
        out.append(bar(*got))
    assert not notes, notes
    return out


ALTO, TENOR, BASS = cut(PAGE_A), cut(PAGE_T), cut(PAGE_B)
