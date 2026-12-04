# E917 from the printed page (photo 2026-12-02); the page is in A major (3 sharps)
SHIFT = -2
ALTO = [
    bar('E4 F#4/.75 D4/.25 C#4/1.5 A3/.5'),
    bar('E4/.5 F#4/.5 G#4/.5 A4/.5 A4 G#4'),
    bar('E4 E4/.75 E4/.25 E4/1.5 E4/.5'),
    bar('E4/.5 E4/.5 D#4/.75 D#4/.25 E4/2'),   # (D-sharp: the sharp before the dotted head holds for the 16th)
    bar('E4 F#4/.75 D4/.25 C#4/1.5 A3/.5'),
    bar('E4/.5 F#4/.5 G#4/.5 A4/.5 A4 G#4'),
    bar('G#4 G#4/.75 G#4/.25 A4/.5 E4/.5 F#4/.5 D4/.5'),
    bar('C#4 D4 C#4/2'),
    bar('C#4/2 C#4 E4'),
    bar('E4/.75 D4/.25 D4/.75 D4/.25 D4/2'),
    bar('D#4/2 D#4 F#4'),   # (D-sharp: sharp printed before the first head, holds for the bar)
    bar('F#4/.75 E4/.25 E4/.75 E4/.25 E4/2'),
    bar('E4/.5 E4/.5 F#4/.5 G#4/.5 A4/.75 A4/.25 A4/.5 A4/.5'),   # (the 16th is the same head as the dotted one, not D4)
    bar('A4 G#4 F#4 E4/.5 G4/.5'),   # (G natural, printed)
    bar('G4 F#4/.5 D4/.5 C#4 E4'),   # (G natural printed again; beat 4 E4)
    bar('D4/2 C#4/2'),
]
TENOR = [
    bar('A3 A3/.75 A3/.25 A3/1.5 E3/.5'),
    bar('E3/.5 F#3/.5 G#3/.5 A3/.5 A3 G#3'),
    bar('G#3 G#3/.75 G3/.25 G#3/1.5 G#3/.5'),   # (the 16th is F double sharp = G3, as the MIDI has it)
    bar('A3/.5 C#4/.5 B3/.75 A3/.25 G#3/2'),
    bar('A3 A3/.75 A3/.25 A3/1.5 E3/.5'),
    bar('E3/.5 F#3/.5 G#3/.5 A3/.5 E4 E4'),
    bar('E4 E4/.75 E4/.25 E4/.5 C#4/.5 D4/.5 A3/.5'),
    bar('A3 B3/.5 E3/.5 E3/2'),
    bar('A3/2 E3 A3'),
    bar('A3/.75 A3/.25 A3/.75 A3/.25 A3/2'),
    bar('B3/2 F#3 B3'),
    bar('B3/.75 B3/.25 B3/.75 B3/.25 B3/2'),
    bar('E3/.5 E3/.5 F#3/.5 G#3/.5 A3/.75 A3/.25 A3/.5 E4/.5'),
    bar('E4 E4 A3 A3/.5 A3/.5'),
    bar('A3 A3/.5 A3/.5 A3 B3'),
    bar('G#3/2 A3/2'),
]
BASS = [
    bar('A2 D3/.75 D3/.25 A2/1.5 A2/.5'),
    bar('E3/.5 F#3/.5 G#3/.5 A3/.5 E3 E3'),
    bar('E3 E3/.75 E3/.25 E3/1.5 E3/.5'),
    bar('A2/.5 A2/.5 B2/.75 B2/.25 E3/2'),
    bar('A2 D3/.75 D3/.25 A2/1.5 A2/.5'),
    bar('E3/.5 F#3/.5 G#3/.5 A3/.5 E3 E3'),
    bar('E3 E3/.75 E3/.25 A3/.5 A3/.5 D3/.5 D3/.5'),
    bar('E3 E3 A2/2'),
    bar('A2/2 A2 C#3'),
    bar('D3/.75 D3/.25 D3/.75 D3/.25 D3/2'),
    bar('B2/2 B2 D#3'),   # (D-sharp: the sharp is printed before the head in the bass staff)
    bar('E3/.75 E3/.25 E3/.75 E3/.25 E3/2'),
    bar('E3/.5 E3/.5 F#3/.5 G#3/.5 A3/.75 A3/.25 A3/.5 A3/.5'),
    bar('E3 E3 A3 A3/.5 C#3/.5'),
    bar('D3 D3/.5 D3/.5 E3 E3'),
    bar('E3/2 A2/2'),
]
