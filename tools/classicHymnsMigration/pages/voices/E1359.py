# E1359, from page 339 of the printed Chinese hymnal (photo 2026-12-29; C339 shows this sheet). The page is in D, our sheet in C
# (SHIFT -2); the melodies are the same note for note.
SHIFT = -2
def dot(a, b, c=None, d=None): return bar(a + '/.75', b + '/.25', *([c + '/.75', d + '/.25'] if c else []))
V1 = (bar('D4 D4 D4/.75 D4/.25 D4/.75 D4/.25'), bar('A3 A3 A3/.75 G3/.25 F#3/.75 F#3/.25'), bar('D3 D3 D3/.75 D3/.25 D3/.75 D3/.25'))
C1 = (bar(*(['G4/.75 G4/.25'] * 2), 'G4/.75 B4/.25 A4/.75 G4/.25'), bar(*(['D4/.75 D4/.25'] * 4)), bar(*(['G3/.75 G3/.25'] * 4)))
C2 = (bar('F#4/.75 F#4/.25 E4/.75 E4/.25 F#4 r'), bar('D4/.75 D4/.25 C#4/.75 C#4/.25 D4 r'), bar('D3/.75 D3/.25 A2/.75 A2/.25 D3 r'))
ALTO = [V1[0], bar('D4/3 r'), bar('C#4 C#4 C#4/.75 G4/.25 F#4/.75 C#4/.25'), bar('D4/3 r'), bar('F#4 F#4 F#4/.75 F#4/.25 F#4/.75 A4/.25'),
        bar('G4/3 r'), bar('F#4 F#4 E4/.75 E4/.25 G4/.75 G4/.25'), bar('F#4/3 r'), C1[0], C2[0], C1[0], C2[0],
        bar('F#4/.75 F#4/.25 F#4/.75 F#4/.25 F#4/1.5 F#4/.5'), bar('G4/.75 G4/.25 G4/.75 G4/.25 F#4/2'),
        bar('D4 D4 C#4/.75 C#4/.25 C#4/.75 C#4/.25'), bar('D4/3')]
TENOR = [V1[1], bar('A3/3 r'), bar('A3 A3 A3/.75 A3/.25 A3/.75 A3/.25'), bar('A3/3 r'), bar('D4 D4 D4/.75 D4/.25 A3/.75 D4/.25'),
         bar('D4/3 r'), bar('D4 D4 C#4/.75 C#4/.25 C#4/.75 A3/.25'), bar('A3/3 r'), C1[1], C2[1], C1[1], C2[1],
         bar('A3/.75 A3/.25 A3/.75 A3/.25 A3/1.5 D4/.5'), bar('D4/.75 D4/.25 D4/.75 D4/.25 D4/2'),
         bar('A3 A3 A3/.75 A3/.25 E3/.75 G3/.25'), bar('F#3/3')]
BASS = [V1[2], bar('D3/3 r'), bar('A2 A2 A2/.75 A2/.25 A2/.75 A2/.25'), bar('D3/3 r'), bar('D3 D3 D3/.75 D3/.25 D3/.75 F#3/.25'),
        bar('G3/3 r'), bar('A3 A3 A3/.75 A3/.25 A2/.75 A2/.25'), bar('D3/3 r'), C1[2], C2[2], C1[2], C2[2],
        bar('D3/.75 D3/.25 D3/.75 D3/.25 D3/1.5 D3/.5'), bar('G3/.75 G3/.25 G3/.75 G3/.25 D3/2'),
        bar('D3 D3 A2/.75 A2/.25 A2/.75 A2/.25'), bar('D3/3')]
