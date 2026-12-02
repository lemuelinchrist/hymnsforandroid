# E80, from the printed page (photo 2026-12-02); the page is in D major (2 sharps)
SHIFT = -2
ALTO = [
    bar('D4'),
    bar('D4 D4 E4 D4'),
    bar('F#4/3 F#4'),
    bar('G4 D4 C#4 D4'),
    bar('C#4/3 C#4'),
    bar('D4 D4 F#4 E4'),
    bar('E4 E4 E4 F#4'),   # (G#4 in the soprano carries the sharp; the alto E4 has none: first read as E-flat by the reader)
    bar('E4/3 D4'),
    bar('C#4/3 D4'),
    bar('D4/2 G4/2'),
    bar('F#4/3 D4'),
    bar('C#4 D4 D4 D4'),
    bar('D4 G4 F#4 E4'),
    bar('F#4/2 E4 G4'),
    bar('F#4/3'),
]
TENOR = [
    bar('F#3'),
    bar('A3 F#3 A3 A3'),
    bar('D4/3 D4'),
    bar('D4 A3 A3 A3'),
    bar('A3/3 A3'),
    bar('A3 F#3 D4 C#4'),
    bar('B3 G#3 A3 A3'),   # (G#3 beat 2: the sharp before it in the bass staff)
    bar('A3/2 G#3/2'),   # (second half: sharp sign before the chord, on the G3 space)
    bar('A3/3 F#3'),
    bar('G3/2 A3/2'),
    bar('B3/3 A3'),
    bar('A3 A3 G3 F#3'),
    bar('G3 A3 A3 B3'),
    bar('A3/2 A3/2'),
    bar('A3/3'),
]
BASS = [
    bar('D3'),
    bar('D3 D3 C#3 D3'),
    bar('B3/3 A3'),
    bar('G3 F#3 E3 D3'),
    bar('A2/3 A2'),
    bar('D3 D3 B2 C#3/.5 D3/.5'),
    bar('E3 E3/.5 D3/.5 C#3 D3'),   # (beat 2 eighths E3 D3; first read as E-flat)
    bar('E3/2 E3/2'),
    bar('A2/3 D3'),
    bar('G3/2 E3/2'),
    bar('B2/3 F#3'),
    bar('E3 D3 B2 D3'),
    bar('G3 E3 F#3 G3'),
    bar('A3/2 A2/2'),
    bar('D3/3'),   # (final chord: lower head on the D3 line, the reader had A3)
]
