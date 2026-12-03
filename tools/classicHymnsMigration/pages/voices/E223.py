# E223, from the printed page (photo 2026-12-02); the page is in G (one sharp)
SHIFT = -2
ALTO = [
    bar('D4/2 C4 E4/2 D4'),
    bar('D4/2 C4 B3/3'),
    bar('E4/2 C4 E4/2 C4'),
    bar('B3/2 D4 D4/3'),
    bar('D4/2 C4 E4/2 D4'),
    bar('E4/2 E4 C4/3'),
    bar('B3/2 D4 G4/2 D4'),
    bar('D4/2 C4 B3/3'),
    bar('G4/2 D4 G4/2 D4'),
    bar('D4/2 D4 D4/3'),
    bar('D#4/2 D#4 E4/2 E4'),   # sharp before the first D, lasts the bar
    bar('C#4/2 C#4 D4/3'),      # sharp before C, lasts the bar
    bar('D4/2 B3 D4/2 D4'),
    bar('D4/2 F4 E4/3'),        # natural before F (cancels the key's sharp)
    bar('D4/2 G4 G4/2 G4'),
    bar('G4/2 F#4 G4/3'),
]
TENOR = [
    bar('G3/2 G3 G3/2 G3'),
    bar('F#3/2 F#3 G3/3'),
    bar('G3/2 G3 G3/2 G3'),
    bar('G3/2 G3 F#3/3'),
    bar('G3/2 G3 G3/2 G3'),
    bar('G3/2 G3 G3/3'),
    bar('G3 D3 G3 B3/2 G3'),
    bar('F#3/2 F#3 G3/3'),
    bar('B3/2 G3 B3/2 G3'),
    bar('G3/2 F#3 F#3/3'),
    bar('F#3/2 B3 B3/2 B3'),
    bar('A3/2 A3 A3/3'),
    bar('G3/2 G3 F#3/2 F#3'),
    bar('G3/2 G3 G3/3'),
    bar('G3/2 G3 B3 D4 B3'),
    bar('D4/2 C4 B3/3'),
]
BASS = [
    bar('G2/2 G2 G2/2 G2'),
    bar('D3/2 D3 G2/3'),
    bar('C3/2 C3 C3/2 C3'),
    bar('G2/2 G2 D3/3'),
    bar('G2/2 G2 G2/2 G2'),
    bar('C3/2 C3 C3/3'),
    bar('G2/2 G2 G3/2 G3'),
    bar('D3/2 D3 G2/3'),
    bar('G3/2 G3 G3/2 G2'),
    bar('D3/2 D3 D3/3'),
    bar('B2/2 B2 E3/2 E3'),
    bar('A2/2 A2 D3/2 C3'),     # D3 half, then C natural (printed with a natural sign) on beat 6
    bar('B2/2 G2 D3/2 D3'),
    bar('G3/2 G2 C3/3'),
    bar('B2/2 C3 D3/2 E3'),
    bar('D3/2 D3 G2/3'),
]
