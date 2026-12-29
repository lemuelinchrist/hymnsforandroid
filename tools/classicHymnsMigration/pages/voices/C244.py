# C244, from the printed Chinese hymnal (photos 2026-12-29). The page is in G, our sheet in F (SHIFT -2); the melodies are the same note
# for note.
SHIFT = -2
ONE = (bar('D4/.5 D4/.5 D4/.5 G4/.75 D4/.25 D4/.5'), bar('B3/.5 B3/.5 B3/.5 D4/.75 C4/.25 B3/.5'), bar('G3/.5 G3/.5 G3/.5 G3/.75 G3/.25 G3/.5'))
ALTO = [bar('D4/.5'), ONE[0], bar('E4/.5 C4/.5 C4/.5 B3 D4/.5'), ONE[0], bar('G4/.5 G4/.5 G4/.5 F#4 G4/.5'),
        bar('G4/.75 G4/.25 G4/.5 G4/.5 D4/.5 D4/.5'), bar('E4/.5 E4/.5 C4/.5 E4 G4/.5'), bar('G4/.5 G4/.75 G4/.25 G4/.5 G4/.75 F#4/.25'),
        bar('D4/1.5~ D4 G4/.5'), bar('G4 G4/.5 G4/1.5'), bar('G4/.5 G4/.5 G4/.5 G4 G4/.5'), bar('G4/.5 D4/.5 D4/.5 G4/.5 D4/.5 E4/.5'),
        bar('F#4/1.5~ F#4 C4/.5'), bar('B3/.5 B3/.5 B3/.5 D4/.5 D4/.5 D4/.5'), bar('E4/.5 C4/.5 C4/.5 B3 G4/.5'),
        bar('G4/.25 G4/.75 G4/.5 G4/.5 G4/.5 F#4/.5'), bar('D4/1.5~ D4')]
TENOR = [bar('B3/.5'), ONE[1], bar('C4/.5 G3/.5 G3/.5 G3 B3/.5'), ONE[1], bar('C#4/.5 C#4/.5 C#4/.5 D4 D4/.5'),
         bar('B3/.75 B3/.25 B3/.5 D4/.5 C4/.5 G3/.5'), bar('C4/.5 C4/.5 G3/.5 C4 E4/.5'), bar('D4/.5 D4/.75 B3/.25 D4/.5 D4/.75 C4/.25'),
         bar('B3/1.5~ B3 D4/.5'), bar('B3 B3/.5 B3 B3/.5'), bar('C4/.5 B3/.5 D4/.5 B3 E4/.5'), bar('D4/.5 C4/.5 B3/.5 D4/.5 D4/.5 C#4/.5'),
         bar('D4/1.5 A3 F#3/.5'), bar('G3/.5 D3/.5 D3/.5 G3/.5 F#3/.5 G3/.5'), bar('G3/.5 G3/.5 G3/.5 G3 B3/.5'),
         bar('B3/.25 D4/.75 B3/.5 D4/.5 D4/.5 C4/.5'), bar('B3/1.5~ B3')]
BASS = [bar('G3/.5'), ONE[2], bar('C3/.5 C3/.5 E3/.5 G3 G3/.5'), ONE[2], bar('E3/.5 E3/.5 E3/.5 D3 G3/.5'),
        bar('G3/.75 G3/.25 G3/.5 G3/.5 G3/.5 G3/.5'), bar('C3/.5 C3/.5 C3/.5 C3 C3/.5'), bar('D3/.5 D3/.75 D3/.25 D3/.5 D3/.75 D3/.25'),
        bar('G3/1.5~ G3 G3/.5'), bar('G3 G3/.5 G3 G3/.5'), bar('G3/.5 G3/.5 G3/.5 G3 G3/.5'), bar('G3/.5 G3/.5 G3/.5 G3/.5 F#3/.5 E3/.5'),
        bar('D3/1.5~ D3 D3/.5'), bar('G2/.5 G2/.5 G2/.5 G2/.5 A2/.5 B2/.5'), bar('C3/.5 C3/.5 E3/.5 G3 G3/.5'),
        bar('G3/.25 G3/.75 G3/.5 D3/.5 D3/.5 D3/.5'), bar('G2/1.5~ G2')]
