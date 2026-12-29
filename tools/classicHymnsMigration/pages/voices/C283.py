# C283, from the printed Chinese hymnal (photos 2026-12-29). Page and sheet in G; the melodies are the same note for note.
# Where the page's bass staff holds a chord and runs a line above it (bars 4, 8, 12, 16), the tenor takes the moving line.
SHIFT = 0
A = (bar('B3 B3/.5 B3/.5 C4 C4'), bar('D3 D3/.5 D3/.5 D3 F#3'))
B = bar('G2 G2/.5 G2/.5 A2 D3')
E = (bar('C#4 C#4/.5 C#4/.5 C#4 C#4'), bar('A3 B3/.5 C#4/.5 A3 G3'), bar('A2 A2/.5 A2/.5 A2 A2'))
ALTO = [A[0], bar('B3/2 C4/2'), A[0], bar('B3/4'), bar('B3 B3/.5 B3/.5 B3 B3'), bar('B3 E4 Eb4 D4'), E[0], bar('D4 C#4 C4/2'),
        A[0], bar('B3/1.5 C4/.5 C4/2'), A[0], bar('D4/4'), bar('E4 E4/.5 E4/.5 Eb4 Eb4'), bar('D4/2 D4/2'), E[0], bar('C4/4'),
        bar('D4 D4/.5 D4/.5 D4 D4'), bar('F#4 F#4/.5 F#4/.5 G4/2'), bar('G4 G4/.5 G4/.5 E4/.5 E4/.5 C#4/.5 C#4/.5'), bar('G4 G4 F#4/2'),
        bar('D4 D4/.5 D4/.5 D4 D4'), bar('F#4 F#4/.5 F#4/.5 G4 F#4'), bar('F4 F4/.5 F4/.5 E4/.5 E4/.5 C#4/.5 C#4/.5'), bar('D4 C4 B3/2')]
TENOR = [A[1], bar('G3/2 F#3 D3'), A[1], bar('G3 F#3 E3 D3'), bar('D3 D3/.5 D3/.5 D#3 D#3'), bar('E3/2 B3/2'), E[1], bar('F#3 G3 A3/2'),
         A[1], bar('D3/1.5 E3/.5 F#3 E3/.5 D3/.5'), A[1], bar('G3 G3 F#3 F3'), bar('C4 C4/.5 C4/.5 G3 G3'), bar('G3/2 G3/2'), E[1],
         bar('F#3 A3 D4 D3'),
         bar('D4 C4/.5 B3/.5 B3 A3'), bar('D4 D4/.5 D4/.5 D4/2'), bar('B3 E4/.5 D4/.5 C4/.5 C4/.5 C#4/.5 C#4/.5'), bar('C#4 C#4 D4/.5 C#4/.5 C4'),
         bar('B3 C4/.5 B3/.5 B3 A3'), bar('A3 D4/.5 D4/.5 D4/2'), bar('B3 A3/.5 B3/.5 C4/.5 G3/.5 A3/.5 G3/.5'),
         bar('G3/.5 E3/.5 F#3/.5 D3/.5 D3/2')]
BASS = [B, bar('G2 E3 D3/2'), B, bar('G2/4'), bar('G2 G2/.5 G2/.5 G2 G2'), bar('G2/2 G2/2'), E[2], bar('D3 E3 F#3 D3'),
        B, bar('G2/2 D3/2'), bar('G2 G2/.5 G2/.5 A2 A2'), bar('B2/4'), bar('E3 E3/.5 E3/.5 C3 C3'), bar('B2/2 Bb2/2'), E[2], bar('D3/4'),
        bar('G3 G3/.5 G3/.5 D3 D3'), bar('D3 D3/.5 D3/.5 G3/2'), bar('G3 G3/.5 G3/.5 C4/.5 C4/.5 A3/.5 A3/.5'), bar('A2 A2 D3/2'),
        bar('G3 G3/.5 G3/.5 D3 D3'), bar('D3 D4/.5 C4/.5 B3/2'), bar('G3 G3/.5 G3/.5 C3/.5 C3/.5 A2/.5 A2/.5'), bar('D3 D3 G2/2')]
