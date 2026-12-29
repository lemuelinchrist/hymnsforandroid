# C255, from the printed Chinese hymnal (photos 2026-12-29). Page and sheet in A-flat; the melodies are the same note for note.
# The printed triplets that fill the two breaths (bars 9 and 13) are the alto's.
SHIFT = 0
CHORUS = (bar('G4 F4 Eb4 Db4'), bar('Bb3 G3 Ab3 G3'), bar('Eb3 Eb3 Eb3 Eb3'))
ANSWER = (bar('C4/.75 Db4/.25 Eb4/.75 C4/.25 C4 C4'), bar('Ab3/.75 Ab3/.25 Ab3/.75 Ab3/.25 Ab3 Ab3'), bar('Ab2/.75 Ab2/.25 Ab2/.75 Ab2/.25 Ab2 Ab2'))
ALTO = [bar('Eb4/.5 D4/.75 Eb4/.25'), bar('F4 Eb4 Eb4 Db4'), bar('C4 C4/2 C4/.75 C4/.25'), bar('Db4 Db4 Db4 F4'),
        bar('Eb4/2~ Eb4/.5 Eb4/.5 D4/.75 Eb4/.25'), bar('F4 Eb4 G4 G4'), bar('F4/.75 F4/.25 F4/2 Ab4/.75 Ab4/.25'), bar('G4 G4 Ab4 Ab4'),
        bar('G4/3 Eb4/t G4/t Bb4/t'), CHORUS[0], ANSWER[0], bar('Db4/.75 Db4/.25 Db4/.75 Db4/.25 Db4 Db4'),
        bar('C4/.75 C4/.25 C4/.75 C4/.25 C4 Ab4/t Bb4/t C5/t'), CHORUS[0], ANSWER[0],
        bar('Db4/.75 Db4/.25 Db4/.75 Db4/.25 Db4 Db4'), bar('C4/2~ C4/.5')]
TENOR = [bar('Ab3/.5 Ab3/.75 Ab3/.25'), bar('G3 Bb3 Ab3 G3'), bar('Ab3 Ab3/2 Ab3/.75 Eb3/.25'), bar('Eb3 F3 G3 G3'),
         bar('Ab3/2~ Ab3/.5 Ab3/.5 Ab3/.75 Ab3/.25'), bar('G3 Bb3 Eb4 Db4'), bar('C4/.75 C4/.25 C4/2 D4/.75 D4/.25'), bar('Eb4 Eb4 D4 Bb3'),
         bar('Bb3/3 r'), CHORUS[1], ANSWER[1], bar('G3/.75 Ab3/.25 Bb3/.75 Ab3/.25 G3 G3'),
         bar('Ab3/.75 Ab3/.25 Eb3/.75 F3/.25 Ab3 r'), CHORUS[1], ANSWER[1],
         bar('G3/.75 Ab3/.25 Bb3/.75 Ab3/.25 G3 Eb3'), bar('Eb3/2~ Eb3/.5')]
BASS = [bar('Ab2/.5 Ab2/.75 Ab2/.25'), bar('Eb3 Eb3 Eb3 Eb3'), bar('Ab2 Ab2/2 Ab2/.75 Ab2/.25'), bar('Bb2 Bb2 Eb3 Eb3'),
        bar('Ab2/2~ Ab2/.5 Ab2/.5 Ab2/.75 Ab2/.25'), bar('Eb3 Eb3 Eb3 Eb3'), bar('F3/.75 G3/.25 Ab3/2 F3/.75 F3/.25'), bar('G3 Eb3 Bb2 Bb2'),
        bar('Eb3/3 r'), CHORUS[2], ANSWER[2], bar('Eb3/.75 Eb3/.25 Eb3/.75 Eb3/.25 Eb3 Eb3'),
        bar('Ab2/.75 Ab2/.25 Ab2/.75 Ab2/.25 Ab2 r'), CHORUS[2], ANSWER[2],
        bar('Eb3/.75 Eb3/.25 Eb3/.75 Eb3/.25 Eb3 Eb3'), bar('Ab2/2~ Ab2/.5')]
