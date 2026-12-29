# E501, from page 382 of the printed Chinese hymnal (photo 2026-12-29; C382 shows this sheet). The page is in A-flat, our sheet in G
# (SHIFT -1); the melodies are the same note for note. The English printed hymnal sets another tune for 501 (E501_a1).
SHIFT = -1
def roll(low, a, b): return bar('r/.5', a + '/.5', b + '/.5', 'r/.5', a + '/.5', b + '/.5'), bar(low + '/1.5~', low + '/1.5')
I = roll('Ab2', 'Eb3', 'Ab3'); IV = roll('Db3', 'F3', 'Ab3'); V = roll('Eb3', 'G3', 'Bb3'); ii = roll('Bb2', 'F3', 'Bb3')
ALTO = [bar('C4/.5'), bar('C4/.5 Ab3/.5 Bb3/.5 C4/.5 C4/.5 Db4/.5'), bar('Eb4/1.5~ Eb4/.5 Db4/.5 C4/.5'),
        bar('F4 F4/.5 F4/.5 F4/.5 Db4/.5'), bar('C4/1.5 C4 Bb3/.25 C4/.25'), bar('Db4 Db4/.5 Db4 Db4/.5'), bar('C4 Db4/.5 Eb4 Eb4/.5'),
        bar('D4 Ab4/.5 G4 F4/.5'), bar('Eb4 F4/.5 G4/.5 Eb4/.75 Db4/.25'), bar('C4 C4/.5 C4 C4/.5'), bar('Db4 Db4/.5 Db4 Db4/.25 Db4/.25'),
        bar('F4 F4/.5 F4/.5 Eb4/.5 D4/.5'), bar('Eb4/1.5~ Eb4 C4/.25 Db4/.25'), bar('Eb4 Eb4/.5 E4 E4/.5'), bar('F4 Gb4/.5 F4 Db4/.5'),
        bar('C4/.75 C4/.25 C4/.5 Db4/.5 Db4/.75 Db4/.25'), bar('C4/1.5~ C4')]
TENOR = [bar('r/.5'), I[0], I[0], IV[0], bar('r/.5 Eb3/.5 Ab3/.5 r/1.5'), V[0], I[0], ii[0],
         bar('r/.5 Bb3/.5 Eb4/.5 Eb4/.5 Ab3/.75 G3/.25'), bar('Eb3 Eb3/.5 Eb3 Eb3/.5'), bar('Eb3 Eb3/.5 Bb3 G3/.25 G3/.25'),
         bar('G3 G3/.5 G3/.5 G3/.5 G3/.5'), bar('Ab3/1.5~ Ab3 Ab3/.5'), bar('Ab3 Ab3/.5 G3 C4/.5'), bar('C4 C4/.5 Db4 Ab3/.5'),
         bar('Ab3/.75 Ab3/.25 Ab3/.5 Bb3/.5 G3/.75 G3/.25'), bar('Ab3/1.5~ Ab3')]
BASS = [bar('r/.5'), I[1], I[1], IV[1], I[1], V[1], I[1], ii[1], bar('Eb3/1.5 Eb3/.5 Eb3'), bar('Ab2 Ab2/.5 Ab2 Ab2/.5'),
        bar('Bb2 Bb2/.5 Eb3 Eb3/.25 Eb3/.25'), bar('Eb3 Eb3/.5 Eb3/.5 Eb3/.5 Eb3/.5'), bar('Ab2/1.5~ Ab2 Ab2/.5'),
        bar('Ab2 Ab2/.5 C3 C3/.5'), bar('F3 Eb3/.5 Db3 Db3/.5'), bar('Eb3/.75 Eb3/.25 Eb3/.5 Eb3/.5 Eb3/.75 Eb3/.25'),
        bar('Ab2/1.5~ Ab2')]
