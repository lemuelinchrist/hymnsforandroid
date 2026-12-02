# E847 (I long for fellowship in spirit), from the printed page (photo 2026-12-02); the page is in D (two sharps), same key as our sheet
# (spelled as printed: A-sharp in bar 8, G-sharp in bar 5)
SHIFT = 0
ALTO = [
    bar('F#4/2 F#4 F#4'),
    bar('D4 D4 C#4 C#4'),
    bar('E4/2 D4/2'),
    bar('D4/2 C#4 B3/.5 C#4/.5'),
    bar('D4 F#4 D4 D4'),
    bar('D4/2 C#4/2'),   # (a slur from D to C-sharp under the whole note E)
    bar('D4/2 F#4 F#4'),
    bar('D4 D4 C#4 D4'),
    bar('C#4/2 D4/2'),
    bar('D4/2 D4 B3/.5 C#4/.5'),
    bar('D4 D4 D4 C#4'),
    bar('D4/4'),   # (printed as two whole-note heads side by side: unison with the soprano)
]
TENOR = [
    bar('A3/2 A3 C#4'),
    bar('B3 B3 A3 A3'),
    bar('A3/2 A3/2'),
    bar('F#3/2 F#3 E3'),
    bar('A3 C#4 B3 B3'),
    bar('A3/4'),
    bar('F#3 B3 A3 C#4'),
    bar('B3 B3 A#3 B3'),   # (beat 3: a sharp before the A, so A-sharp)
    bar('A3/2 A3/2'),
    bar('B3/2 A3 G3'),
    bar('A3 F#3 B3 G3'),
    bar('F#3/4'),
]
BASS = [
    bar('D3/2 F#3 F#3'),
    bar('G3 G2 A2/1.5 G2/.5'),
    bar('F#2/2 F#2/2'),
    bar('B2/2 A2 G2'),
    bar('F#2 F#2 G2 G#2'),   # (beat 4: a sharp before the G, a leading note to the A of bar 6)
    bar('A2/4'),
    bar('B2/2 F#3 F#3'),
    bar('G3 G2 G2 G2'),
    bar('G3/2 F#3/2'),
    bar('G3/2 F#3 E3'),
    bar('D3 F#2 G2 A2'),
    bar('D3/4'),
]
