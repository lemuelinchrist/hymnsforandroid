# C273, from the printed Chinese hymnal (photo 2026-12-29). The page is in A-flat, our sheet in F (SHIFT -3); the melodies are the same
# note for note.
SHIFT = -3
def e(s): return bar(*[n + '/.5' for n in s.split()])
ALTO = [e('Eb4 C4 Db4 Eb4 Db4 C4'), bar('F4/.5 Eb4/.5 Db4/.5 C4/1.5'), e('C4 C4 Db4 Eb4 F4 Eb4'), bar('Eb4/.5 Db4/.5 C4/.5 Eb4/1.5'),
        e('Eb4 Ab4 Bb4 Eb4 D4 Eb4'), bar('C5/.5 Bb4/.5 Ab4/.5 F4/1.5'), e('F4 Eb4 Db4 C4 Eb4 Eb4'), bar('Db4/.75 C4/.25 Db4/.5 C4/1.5'),
        e('C5 Ab4 Bb4 C5 Eb4 Db4'), e('F4 Eb4 F4 F4 F4 Db4'), e('Bb3 Eb4 Db4 Eb4 F4 Eb4'), bar('C5/.75 Bb4/.25 Ab4/.5 Db4/1.5'),
        e('Eb5 Ab4 Bb4 C5 Eb4 Db4'), e('F4 Eb4 F4 F4 F4 Db4'), e('C4 C4 Db4 Eb4 F4 Eb4'), bar('Eb4 Db4/.5 C4/1.5')]
TENOR = [e('Ab3 Ab3 G3 Ab3 G3 Ab3'), bar('Ab3/.5 Ab3/.5 Ab3/.5 Ab3/1.5'), e('Ab3 Eb3 G3 Ab3 Eb3 Ab3'), bar('Ab3/.5 G3/.5 F3/.5 G3/1.5'),
         bar('C4/1.5 Ab3/.5 Ab3/.5 Ab3/.5'), bar('C4/.5 Bb3/.5 Ab3/.5 Db4/1.5'), e('Ab3 Ab3 Ab3 Ab3 Ab3 Ab3'), bar('G3/.75 F3/.25 G3/.5 Ab3/1.5'),
         e('Ab3 Ab3 G3 Ab3 Ab3 Ab3'), bar('Ab3/.5 Ab3/.5 Ab3/.5 Ab3/1.5'), bar('Ab3 G3/.5 Ab3/.5 Ab3/.5 Ab3/.5'), bar('Ab3/.75 Ab3/.25 Ab3/.5 G3/1.5'),
         e('Ab3 Ab3 G3 Ab3 Ab3 Ab3'), bar('Ab3/.5 Ab3/.5 Ab3/.5 Ab3/1.5'), e('Ab3 Ab3 G3 Ab3 Ab3 Ab3'), bar('Ab3 G3/.5 Eb3/1.5')]
BASS = [e('Ab2 Eb3 Eb3 Ab2 Eb3 F3'), bar('Db3/.5 Db3/.5 Db3/.5 Ab2/1.5'), e('Ab2 Eb3 G3 Ab2 Eb3 Ab3'), bar('Ab3/.5 G3/.5 F3/.5 Db3/1.5'),
        e('Eb3 C3 Db3 Ab3 Ab3 Ab3'), bar('Eb3/1.5 Db3/1.5'), e('Db3 Db3 Db3 Ab2 Eb3 Ab3'), bar('Eb3/.75 Db3/.25 Eb3/.5 Ab2/1.5'),
        e('Ab2 Db3 G3 Ab2 Db3 Ab3'), bar('Db3/.5 Db3/.5 Db3/.5 Db3/1.5'), bar('Eb3 Eb3/.5 Ab2/.5 Ab2/.5 Ab2/.5'), bar('Ab2/.75 Ab2/.25 Ab3/.5 Eb3/1.5'),
        e('Ab2 Eb3 Eb3 Ab2 Eb3 Ab3'), bar('Db3/.5 Db3/.5 Db3/.5 Db3/1.5'), e('Ab2 Eb3 Eb3 Ab3 Ab3 Ab3'), bar('C3 Eb3/.5 Ab2/1.5')]
