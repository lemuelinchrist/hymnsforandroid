# C239, from the printed Chinese hymnal (photo 2026-12-28). The page is in B-flat, our sheet in A-flat (SHIFT -2); the melodies are the
# same note for note. The page's rests are in all the voices.
SHIFT = -2
SIX = 'G4/2 Eb4 G4', 'Bb3/2 Bb3 Bb3', 'Eb3/2 Eb3 Eb3'                          # "耶穌, 神" and the like
AGAIN = 'D4/1.5 D4/.5 F4 F4', 'Bb3/1.5 Bb3/.5 Bb3 Bb3', 'Bb2/1.5 Bb2/.5 Bb2 D3'  # "使祂替我受"
FREE = 'F4 D4 F4 Eb4', 'Bb3 Bb3 Bb3 A3', 'D3 Bb2 F3 F3'                          # "我全人釋", "我罪債清"
ALTO = [bar('F4'), bar('D4/1.5 D4/.5 F4 F4'), bar(SIX[0]), bar('F4 F4 F4 F4'), bar('F4/2 r F4'), bar(AGAIN[0]), bar(SIX[0]),
        bar(FREE[0]), bar('D4/2 r F4'), bar('F4/1.5 F4/.5 F4 F4'), bar('F4/2 F4 F4'), bar('Eb4 F4 G4 G4'), bar('F4/3 F4'),
        bar(AGAIN[0]), bar(SIX[0]), bar(FREE[0]), bar('D4/2')]
TENOR = [bar('F3'), bar('F3/1.5 F3/.5 Bb3 Bb3'), bar(SIX[1]), bar('Bb3 Bb3 A3 Bb3'), bar('A3/2 r A3'), bar(AGAIN[1]), bar(SIX[1]),
         bar(FREE[1]), bar('Bb3/2 r F3'), bar('A3/1.5 A3/.5 G3 A3'), bar('Bb3/2 Bb3 Bb3'), bar('Bb3 Bb3 Bb3 Eb4'), bar('D4/2 C4 A3'),
         bar(AGAIN[1]), bar(SIX[1]), bar(FREE[1]), bar('Bb3/2')]
BASS = [bar('F3'), bar('Bb2/1.5 Bb2/.5 Bb2 D3'), bar(SIX[2]), bar('D3 D3 C3 Bb2'), bar('F3/2 r F3'), bar(AGAIN[2]), bar(SIX[2]),
        bar(FREE[2]), bar('Bb2/2 r F3'), bar('F3/1.5 F3/.5 F3 F3'), bar('Bb3/2 Bb3 Bb3/.5 A3/.5'), bar('G3 F3 Eb3 C3'),
        bar('F3/3 F3'), bar(AGAIN[2]), bar(SIX[2]), bar(FREE[2]), bar('Bb2/2')]
