# E948, from the printed page (photo 2026-12-02); the page is in B-flat
SHIFT = -2
B1A = 'D4/.75 D4/.25 Eb4/.75 D4/.25 F4 D4'
B2A = 'Eb4/.75 Eb4/.25 Eb4/.75 F4/.25 G4/2'
B3A = 'F4/.75 F4/.25 F4/.75 F4/.25 F4/.75 F4/.25 F4/.75 Eb4/.25'
B1T = 'Bb3/.75 Bb3/.25 Bb3/.75 Bb3/.25 Bb3 Bb3'
B2T = 'G3/.75 G3/.25 Bb3/.75 Bb3/.25 Eb4/2'
B3T = 'C4/.75 Bb3/.25 A3/.75 G3/.25 F3/.75 A3/.25 C4/.75 C4/.25'
B1B = 'Bb2/.75 Bb2/.25 Bb2/.75 Bb2/.25 Bb2 Bb2'
B2B = 'Eb3/.75 Eb3/.25 Eb3/.75 Eb3/.25 Eb3/2'
B3B = 'F3/.75 F3/.25 F3/.75 F3/.25 F3/.75 F3/.25 F3/.75 F3/.25'
ALTO = [
    bar(B1A), bar(B2A), bar(B3A), bar('D4/3 r'),
    bar(B1A), bar(B2A), bar(B3A), bar('D4/3 r'),
    bar('F4 F4 F4/.75 F4/.25 F4/.75 Eb4/.25'),   # chorus
    bar('D4 G4 F#4/2'),   # F-sharp as printed (sharp sign before the half note)
    bar('G4 G4 E4/.75 E4/.25 E4/.75 E4/.25'),   # E natural as printed
    bar('F4 E4 F4 r'),   # natural sign printed before E
    bar(B1A), bar(B2A), bar(B3A), bar('D4/3'),
]
TENOR = [
    bar(B1T), bar(B2T), bar(B3T), bar('Bb3/3 r'),
    bar(B1T), bar(B2T), bar(B3T), bar('Bb3/3 r'),
    bar('Bb3 Bb3 A3/.75 C4/.25 Eb4/.75 C4/.25'),
    bar('Bb3 D4 D4/2'),
    bar('Bb3 Bb3 C4/.75 C4/.25 C4/.75 C4/.25'),
    bar('C4 Bb3 A3 r'),
    bar(B1T), bar(B2T), bar(B3T), bar('Bb3/3'),
]
BASS = [
    bar(B1B), bar(B2B), bar(B3B), bar('Bb2/3 r'),
    bar(B1B), bar(B2B), bar(B3B), bar('Bb2/3 r'),
    bar('Bb3 Bb3 F3/.75 F3/.25 F3/.75 F3/.25'),
    bar('G3 G3 D3/2'),
    bar('Eb3 Eb3 C3/.75 C3/.25 C3/.75 C3/.25'),
    bar('F3 C3 F3 r'),
    bar(B1B), bar(B2B), bar(B3B), bar('Bb2/3'),
]
