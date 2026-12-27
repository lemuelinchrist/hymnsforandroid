# C28, from the printed Chinese hymnal (photo 2026-12-27): staff in four parts with the melody in jianpu above it; the page is in C like our
# sheet (SHIFT 0) and its melody is our sheet's note for note. Read by eye from zooms. Fermatas on the page: bar 16 beat 3, bar 21 beat 3, bar 23.
SHIFT = 0
ALTO = [
    bar('C4 C4 D4 D4'), bar('E4 E4 C4/2'), bar('E4/3 E4'), bar('G4 D4 G4 G4'),              # 1-4
    bar('G4 E4 G4 F#4'), bar('G4/3 E4'), bar('E4 E4 C4 C4'), bar('A3 B3 C4/2'),              # 5-8
    bar('C4 C4 D4 D4'), bar('E4 E4 C4/2'), bar('E4/3 E4'), bar('G4 D4 G4 G4'),              # 9-12
    bar('G4 E4 G4 F#4'), bar('G4/3 E4'), bar('E4 E4 C4 C4'), bar('A3 B3 C4 E4'),             # 13-16
    bar('D4 C4 C4 B3'), bar('A3 C4 A3 B3'), bar('C4/3 E4'),                                  # 17-19
    bar('F4 F4 E4 E4'), bar('G4 G4/.5 F4/.5 E4 E4'), bar('G4 E4/.5 D4/.5 C4 C4'), bar('A3 B3 C4/2'),   # 20-23
]
TENOR = [
    bar('E3 G3 G3 B3'), bar('C4 B3 A3/2'), bar('C4/3 C4'), bar('C4 B3 C4 C4'),
    bar('G3 A3 B3 A3'), bar('B3/3 C4'), bar('C4 B3 A3 G3'), bar('F3 G3 E3/2'),
    bar('E3 G3 G3 B3'), bar('C4 B3 A3/2'), bar('C4/3 C4'), bar('C4 B3 C4 C4'),
    bar('G3 A3 B3 A3'), bar('B3/3 C4'), bar('C4 B3 A3 G3'), bar('F3 G3 E3 C4'),
    bar('B3 A3 G3 G3/.5 F3/.5'), bar('E3/.5 G3/.5 G3 F3/2'), bar('G3/3 C4'),
    bar('C4 G3 G3 C4'), bar('C4 B3 C4 C4'), bar('C4 B3 A3 A3'), bar('F3 G3 E3/2'),
]
BASS = [
    bar('C3 C3 B2 G2'), bar('C3 E3 F3/2'), bar('C3/3 C3'), bar('E3 G3/.5 F3/.5 E3/.5 D3/.5 C3'),
    bar('B2 A2 G2 D3'), bar('G3/3 C3'), bar('A2 E3 F3 C3'), bar('D3 G2 C3/2'),
    bar('C3 C3 B2 G2'), bar('C3 E3 F3/2'), bar('C3/3 C3'), bar('E3 G3/.5 F3/.5 E3/.5 D3/.5 C3'),
    bar('B2 A2 G2 D3'), bar('G3/3 C3'), bar('A2 E3 F3 C3'), bar('D3 G2 C3 C3'),
    bar('G2 A2 C3 G2'), bar('A2/.5 G2/.5 C3 D3/2'), bar('C3/3 C3'),
    bar('F3 D3 C3 A3'), bar('G3 G2 C3 C3'), bar('E3 E3 F3 A2'), bar('D3 G2 C3/2'),
]
