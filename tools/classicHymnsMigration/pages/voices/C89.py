# C89, from the printed Chinese hymnal (photo 2026-12-28). The page is in B-flat, our sheet in G (SHIFT -3); the melodies are the same
# note for note. The page's slurs are in the notes only. In the last chord the bass staff has D4, B-flat 3 and B-flat 2: the tenor
# takes the D (the third), the bass the low B-flat.
SHIFT = -3
ALTO = [
    bar('F4'), bar('F4/2 F4 Eb4 F4 F4'), bar('F4 Eb4 D4 C4 D4 Eb4'), bar('D4 C4 D4 C4/2 E4'),     # 1-4
    bar('E4 D4 E4 F4/2 F4'), bar('F4/2 F4 G4/2 G4'), bar('G4 A4 G4 F#4 G4 A4'),                   # 5-7
    bar('G4/2 E4 F4 G4 A4'), bar('Bb4/3~ Bb4/2'),                                               # 8-9
]
TENOR = [
    bar('D4'), bar('Bb3 D4 Eb4 Bb3/2 A3'), bar('Bb3 C4 D4 Eb4 D4 A3'), bar('Bb3 F3 G3 F3 G3 Bb3'),
    bar('Bb3/3 A3/2 C4'), bar('Bb3 D4 C4 B3/2 Bb3'), bar('C4/2 C4 A3/2 D4'),
    bar('D4/2 Bb3 Bb3/2 Eb4'), bar('D4/3~ D4/2'),
]
BASS = [
    bar('Bb3'), bar('Bb3/2 A3 G3 F3 Eb3'), bar('D3 C3 Bb2 A2 Bb2 C3'), bar('Bb2 A2 G2 C3/2 C3'),
    bar('C3/3 F3/2 A3'), bar('Bb3/2 Ab3 G3/2 F3'), bar('Eb3/2 C3 D3 E3 F#3'),
    bar('G3/2 G3 F3/2 F3'), bar('Bb2/3~ Bb2/2'),
]
