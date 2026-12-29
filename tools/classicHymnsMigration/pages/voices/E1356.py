# E1356, from page 377 of the printed Chinese hymnal (photo 2026-12-29; C377 shows this sheet). The page is in B-flat, our sheet in
# A-flat (SHIFT -2); the melodies are the same note for note.
SHIFT = -2
def q(s): return bar(*[n + '/' + d for n, d in zip(s.split(), ['.75', '.25'] * 4)])
ALTO = [bar('F4 F4', 'F4/.75 F4/.25 F4/.75 Eb4/.25'), bar('D4 G4 F#4/2'), bar('G4 G4', 'E4/.75 F4/.25 E4/.75 E4/.25'),
        bar('F4 E4 F4 r'), bar('D4/.75 D4/.25 Eb4/.75 D4/.25 F4 D4'), bar('Eb4/.75 Eb4/.25 Eb4/.75 F4/.25 G4/2'),
        q('F4 F4 F4 F4 F4 F4 F4 Eb4'), bar('D4/3')]
TENOR = [bar('Bb3 Bb3', 'A3/.75 C4/.25 Eb4/.75 C4/.25'), bar('Bb3 D4 D4/2'), bar('Bb3 Bb3', 'C4/.75 C4/.25 C4/.75 C4/.25'),
         bar('C4 Bb3 A3 r'), bar('Bb3/.75 Bb3/.25 Bb3/.75 Bb3/.25 Bb3 Bb3'), bar('G3/.75 G3/.25 Bb3/.75 Bb3/.25 Eb4/2'),
         q('C4 Bb3 A3 G3 F3 A3 C4 C4'), bar('Bb3/3')]
BASS = [bar('Bb3 Bb3', 'F3/.75 F3/.25 F3/.75 F3/.25'), bar('G3 G3 D3/2'), bar('Eb3 Eb3', 'C3/.75 C3/.25 C3/.75 C3/.25'),
        bar('F3 C3 F3 r'), bar('Bb2/.75 Bb2/.25 Bb2/.75 Bb2/.25 Bb2 Bb2'), bar('Eb3/.75 Eb3/.25 Eb3/.75 Eb3/.25 Eb3/2'),
        q('F3 F3 F3 F3 F3 F3 F3 F3'), bar('Bb2/3')]
