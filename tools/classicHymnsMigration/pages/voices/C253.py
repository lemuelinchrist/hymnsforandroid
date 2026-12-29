# C253, from the printed Chinese hymnal (photo 2026-12-29). The page is in A-flat, our sheet in G (SHIFT -1); the melodies are the same
# note for note.
SHIFT = -1
UP = bar('Ab3/.5 Ab3/.5 Ab3/.5 Ab3/.5 Ab3 Ab3'); LOW = bar('Ab2/.5 Ab2/.5 Ab2/.5 Ab2/.5 Ab2 Ab2')
ALTO = [bar('Eb4/.5 Eb4/.5 D4/.5 Eb4/.5 F4 Eb4'), bar('D4 D4 D4/2'), bar('Eb4/.5 F4/.5 F#4/.5 G4/.5 G4 Eb4'), bar('Eb4/2 Eb4 r'),
        bar('C4/.5 Eb4/.5 D4/.5 Eb4/.5 F4 Eb4'), bar('D4 D4 D4/2'), bar('Eb4/.5 Eb4/.5 Eb4/.5 Eb4/.5 Eb4 Db4'), bar('C4/3 r'),
        bar('C4 C4 C4 Eb4'), bar('Eb4/2 Eb4 r'), bar('G4 G4 G4 G4'), bar('Ab4/3 r'),
        bar('C4 C4 C4 Eb4'), bar('F4/2 Db4 r'), bar('Eb4/.5 Eb4/.5 Eb4/.5 Eb4/.5 Eb4 Db4'), bar('C4/3')]
TENOR = [UP, bar('Ab3 Ab3 Ab3/2'), bar('Bb3/.5 Bb3/.5 Bb3/.5 Bb3/.5 Bb3 G3'), bar('Ab3/2 G3 r'),
         UP, bar('Ab3 Ab3 Ab3/2'), bar('Bb3/.5 G3/.5 G3/.5 Bb3/.5 Ab3 G3'), bar('Ab3/3 r'),
         bar('Ab3 Ab3 Ab3 Ab3'), bar('G3/2 Bb3 r'), bar('Bb3 Eb4 Bb3 Eb4'), bar('Eb4/3 r'),
         bar('Ab3 Ab3 Ab3 Ab3'), bar('Ab3/2 Bb3 r'), bar('Bb3/.5 Bb3/.5 G3/.5 Bb3/.5 Ab3 G3'), bar('Ab3/3')]
BASS = [LOW, bar('Bb2 Bb2 Bb2/2'), bar('Eb3/.5 Eb3/.5 Eb3/.5 Eb3/.5 Eb3 Eb3'), bar('Eb3/2 Eb3 r'),
        LOW, bar('Bb2 Bb2 Bb2/2'), bar('Eb3/.5 Eb3/.5 Eb3/.5 Eb3/.5 Eb3 Eb3'), bar('Ab2/3 r'),
        bar('Ab2 Ab2 Ab2 C3'), bar('Bb2/2 Eb3 r'), bar('Eb3 Eb3 Eb3 Eb3'), bar('Ab3/3 r'),
        bar('Ab2 Ab2 Ab2 C3'), bar('Db3/2 Db3 r'), bar('Eb3/.5 Eb3/.5 Eb3/.5 Eb3/.5 Eb3 Eb3'), bar('Ab2/3')]
