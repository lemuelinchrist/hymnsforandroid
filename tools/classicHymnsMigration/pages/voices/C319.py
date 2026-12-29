# C319, from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in A-flat; the melodies are the same note for note.
SHIFT = 0
UP = (bar('Eb4/.75 Db4/.25'), bar('Ab3/.75 Eb3/.25'), bar('Ab2/.75 Ab2/.25'))
def a(i, *more): return [UP[i]] + list(more)
A1 = (bar('C4/1.5 Eb4/.5 F4/.75 Db4/.25'), bar('Eb3/1.5 Ab3/.5 Ab3/.75 Ab3/.25'), bar('Ab2/1.5 C3/.5 Db3/.75 Db3/.25'))
A2 = (bar('C4/2 C4/.5 C4/.5'), bar('Ab3/2 Ab3/.5 Ab3/.5'), bar('Ab2/2 Ab2/.5 Ab2/.5'))
A3 = (bar('Db4/.25 F4/.75 Eb4/.25 Eb4/.75 Eb4/.75 Eb4/.25'), bar('Ab3/.25 Ab3/.75 Ab3/.25 Ab3/.75 Ab3/.75 G3/.25'),
      bar('Db3/.25 Db3/.75 C3/.25 C3/.75 Eb3/.75 Eb3/.25'))
ALTO = [UP[0], A1[0], A2[0], A3[0], bar('Eb4/2 Eb4/.75 Db4/.25'), A1[0], A2[0], A3[0], bar('C4/2 Eb4/.75 Eb4/.25'),
        bar('Ab4/2 Ab4/.75 Ab4/.25'), bar('Ab4/2 Ab4/.75 Eb4/.25'), bar('Eb4/1.5 Eb4/.5 Eb4/.5 Eb4/.5'), bar('Eb4/2 Eb4/.75 Db4/.25'),
        A1[0], A2[0], A3[0], bar('C4/2')]
TENOR = [UP[1], A1[1], A2[1], A3[1], bar('G3/2 Ab3/.75 Eb3/.25'), A1[1], A2[1], A3[1], bar('Ab3/2 C4/.75 Db4/.25'),
         bar('Eb4/.5 Eb4/.5 Eb4 Eb4/.75 Bb3/.25'), bar('C4/.5 C4/.5 C4 Eb4/.75 Db4/.25'), bar('C4/1.5 Ab3/.5 G3/.5 Ab3/.5'),
         bar('G3/2 Ab3/.75 Eb3/.25'), A1[1], A2[1], A3[1], bar('Ab3/2')]
BASS = [UP[2], A1[2], A2[2], A3[2], bar('Eb3/2 Ab2/.75 Ab2/.25'), A1[2], A2[2], A3[2], bar('Ab2/2 Ab3/.75 Ab3/.25'),
        bar('Ab3/.5 Ab3/.5 Ab3 Ab3/.75 Ab3/.25'), bar('Ab3/.5 Ab3/.5 Ab3 Eb3/.75 C3/.25'), bar('Ab2/1.5 C3/.5 Bb2/.5 Ab2/.5'),
        bar('Eb3/2 Ab2/.75 Ab2/.25'), A1[2], A2[2], A3[2], bar('Ab2/2')]
