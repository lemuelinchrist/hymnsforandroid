# C243, from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in F; the melodies are the same note for note.
# The men answer in the chorus (rests in the tenor and bass), and alto and tenor climb under the held note of bar 13.
SHIFT = 0
ECHO = (bar('r C4/.75 C4/.25 C4 r'), bar('r F3/.75 F3/.25 F3 r'))
ALTO = [bar('C4/.5 C4/.5'), bar('C4/.5 C4/.5 C4/.5 C4/.5 D4/.5 C4/.5 C4/.5 C4/.5'), bar('C4/3 F4/.5 G4/.5'),
        bar('A4/.5 A4/.5 A4/.5 A4/.5 A4 G4/.5 F4/.5'), bar('E4/3 F4/.5 F4/.5'), bar('E4/.5 E4/.5 E4/.5 F4/.5 E4 E4/.5 E4/.5'),
        bar('F4/.5 F4/.5 F4/.5 C4/.5 C4 C4/.5 C4/.5'), bar('D4 D4/.5 D4/.5 C4/.5 C4/.5 C4/.75 C4/.25'), bar('C4/3 A4/.75 Bb4/.25'),
        bar('A4/3 F4/.75 G4/.25'), bar('F4/3 F4/.5 F4/.5'), bar('E4/.5 E4/.5 E4/.5 E4/.5 F4/.5 F4/.5 F4/.75 F4/.25'),
        bar('E4/.5 F4/.5 G4/.5 A4/.5 Bb4 A4/.75 Bb4/.25'), bar('A4/3 F4/.75 G4/.25'), bar('F4/3 C4/.5 C4/.5'),
        bar('C4/.5 C4/.5 F4/.5 G4/.5 F4/.5 F4/.5 E4/.75 E4/.25'), bar('F4/3')]
TENOR = [bar('A3/.5 A3/.5'), bar('A3/.5 A3/.5 A3/.5 A3/.5 Bb3/.5 Bb3/.5 Bb3/.5 Bb3/.5'), bar('A3/3 C4/.5 C4/.5'),
         bar('C4/.5 C4/.5 C4/.5 C4/.5 C4 C4/.5 C4/.5'), bar('C4/3 C4/.5 C4/.5'), bar('C4/.5 C4/.5 C4/.5 C4/.5 C4 C4/.5 C4/.5'),
         bar('C4/.5 C4/.5 C4/.5 Bb3/.5 A3 A3/.5 A3/.5'), bar('Bb3 Bb3/.5 Bb3/.5 G3/.5 G3/.5 G3/.75 G3/.25'), bar('A3/3 r'),
         ECHO[0], bar('r C4/.75 C4/.25 C4 C4/.5 C4/.5'), bar('C4/.5 C4/.5 C4/.5 C4/.5 B3/.5 B3/.5 B3/.75 B3/.25'),
         bar('G3/.5 A3/.5 Bb3/.5 C4/.5 C4 r'), ECHO[0], bar('r C4/.75 C4/.25 C4 A3/.5 A3/.5'),
         bar('A3/.5 A3/.5 A3/.5 D4/.5 C4/.5 C4/.5 C4/.75 Bb3/.25'), bar('A3/3')]
BASS = [bar('F3/.5 F3/.5'), bar('F3/.5 F3/.5 F3/.5 F3/.5 F3/.5 F3/.5 F3/.5 F3/.5'), bar('F3/3 F3/.5 F3/.5'),
        bar('F3/.5 F3/.5 F3/.5 F3/.5 F3 F3/.5 F3/.5'), bar('C3/3 F3/.5 F3/.5'), bar('G3/.5 G3/.5 G3/.5 F3/.5 C3 C3/.5 C3/.5'),
        bar('F3/.5 F3/.5 F3/.5 F3/.5 F3 F3/.5 F3/.5'), bar('Bb2 Bb2/.5 Bb2/.5 C3/.5 C3/.5 C3/.75 C3/.25'), bar('F3/3 r'),
        ECHO[1], bar('r F3/.75 F3/.25 F3 F3/.5 F3/.5'), bar('G3/.5 G3/.5 G3/.5 G3/.5 G3/.5 G3/.5 G3/.75 G3/.25'),
        bar('C3/3 r'), ECHO[1], bar('r F3/.75 F3/.25 F3 F3/.5 F3/.5'),
        bar('F3/.5 F3/.5 F3/.5 Bb2/.5 C3/.5 C3/.5 C3/.75 C3/.25'), bar('F3/3')]
