# C313, from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in F; the melodies are the same note for note.
SHIFT = 0
VERSE = (bar('A3 A3 C4 C4'), bar('F3 F3 G3 A3'), bar('F2 F2 C3 C3'))
SECOND = (bar('C4/1.5 C4/.5 C4 D4'), bar('E3/1.5 F3/.5 E3 G3'), bar('C3/1.5 C3/.5 C3 G2'))
THIRD = (bar('D4 C4 C4 C4'), bar('G3/2 A3 Bb3'), bar('Bb2 C3 C3 C3'))
ALTO = [bar('C4'), VERSE[0], SECOND[0], THIRD[0], bar('C4/3 F4'), bar('F4/1.5 G4/.5 F4 G4'), bar('F4/1.5 F4/.5 F4 G4'), bar('E4/2 D4 B3'),
        bar('C4/3 C4'), VERSE[0], SECOND[0], THIRD[0], bar('C4/3 F4'), bar('F4/1.5 E4/.5 E4 E4'), bar('E4/1.5 D4/.5 D4 D4'),
        bar('C#4/2 D4 D4'), bar('C#4/3 D4'), bar('F4/1.5 E4/.5 E4 E4'), bar('E4/1.5 D4/.5 D4 D4'), bar('C4/2 C4 C4'), bar('C4/3')]
TENOR = [bar('F3'), VERSE[1], SECOND[1], THIRD[1], bar('A3/3 C4'), bar('C4/1.5 C4/.5 C4 C#4'), bar('D4/1.5 D4/.5 D4 C4'), bar('C4/2 B3 G3'),
         bar('E3/3 F3'), VERSE[1], SECOND[1], THIRD[1], bar('A3/3 Bb3'), bar('Bb3/1.5 G3/.5 G3 A3'), bar('A3/1.5 A3/.5 A3 G3'),
         bar('E3 A3 A3 G3'), bar('A3/3 F3'), bar('Bb3/1.5 G3/.5 G3 A3'), bar('A3/1.5 A3/.5 A3 G3'), bar('F3 Bb3 A3 G3'), bar('A3/3')]
BASS = [bar('F2'), VERSE[2], SECOND[2], THIRD[2], bar('F3/3 F3'), bar('F3/1.5 F3/.5 F3 E3'), bar('D3/1.5 D3/.5 D3 E3'), bar('C3/2 G3 G2'),
        bar('C3/3 F2'), VERSE[2], SECOND[2], THIRD[2], bar('F3/3 Bb2'), bar('Bb2/1.5 C3/.5 C3 A2'), bar('A2/1.5 D3/.5 D3 G2'),
        bar('A2/2 D3 Bb2'), bar('A2/3 Bb2'), bar('Bb2/1.5 C3/.5 C3 A2'), bar('A2/1.5 D3/.5 D3 G2'), bar('C3/2 C3 C3'), bar('F3/3')]
