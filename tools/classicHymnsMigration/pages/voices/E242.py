# E167, from the printed page (photo 2026-12-02); the page is in A major (3 sharps)
SHIFT = -4   # E242: E167's tune a whole step lower (F; E167 is in G); its melody has even eighths where E167's page has dotted ones
ALTO = [
    bar('C#4'),
    bar('E4 E4/.5 E4/.5 E4 E4/.5 D4/.5'),
    bar('C#4/3 E4/.5 F#4/.5'),
    bar('G#4 G#4/.5 G#4/.5 G#4/.5 A4/.5 B4/.5 G#4/.5'),
    bar('A4/3 E4'),
    bar('E4 E4/.5 E4/.5 E4 B4/.5 A4/.5'),
    bar('G#4/3 E4'),
    bar('D4 F#4/.5 F#4/.5 E4/.5 D4/.5 C#4/.5 B3/.5'),
    bar('C#4/3'),
]
TENOR = [
    bar('A3'),
    bar('C#4 C#4/.5 C#4/.5 C#4/.5 B3/.5 A3/.5 G#3/.5'),
    bar('A3/3 B3'),
    bar('B3 E4/.5 E4/.5 E4 E4/.5 E4/.5'),   # (dotted eighth + sixteenth on beat 2, as in the bass; the reader had two quarters)
    bar('E4/3 C#4'),
    bar('B3 G#3/.5 A3/.5 B3/.5 C#4/.5 E4/.5 E4/.5'),
    bar('E4/3 A3'),
    bar('A3 A3/.5 A3/.5 A3/.5 G#3/.5 A3/.5 E3/.5'),   # (beat 1 and beat 2 are separate heads; the reader had joined them)
    bar('E3/3'),
]
BASS = [
    bar('A2'),
    bar('A2 C#3/.5 A2/.5 E3 E3/.5 E3/.5'),
    bar('A2/3 E3'),
    bar('E3 E3/.5 E3/.5 E3 E3/.5 E3/.5'),
    bar('A3/3 A3'),
    bar('G#3 E3/.5 F#3/.5 G#3/.5 A3/.5 B3/.5 C#4/.5'),
    bar('D4/3 C#3'),
    bar('D3 B2/.5 B2/.5 E3 E3/.5 E3/.5'),
    bar('A2/3'),
]
