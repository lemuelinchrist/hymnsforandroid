# E287, from the printed page (photo 2026-12-02); the page is in A-flat
SHIFT = 0
ALTO = [
    bar('C4 C4 F4 C4'),
    bar('C4 Db4 C4/2'),
    bar('Db4/2 Db4/2'),   # (the page also has an F4 head beside the Db4 on beat 3; the lowest head is taken as the alto)
    bar('Db4 F4 Eb4/2'),
    bar('C4/2 Gb4 F4'),   # (beat 3: Gb4 and Eb4 both printed; Gb4 kept for the Ab7)
    bar('F4/2 Eb4 D4'),
    bar('Db4/4'),
    bar('Db4/2 C4/2'),    # (the page prints extra heads G4 and Eb4 on beat 1 and Eb4 on beat 3)
]
TENOR = [
    bar('Ab3 G3 F3 G3'),
    bar('Ab3 F3 Eb3/2'),
    bar('Ab3/4'),
    bar('Bb3 Ab3 G3/2'),
    bar('Ab3/3 F3'),
    bar('F3 Bb3 Bb3 Ab3'),
    bar('G3 Ab3 Bb3 Ab3'),
    bar('G3/2 Ab3/2'),
]
BASS = [
    bar('Ab2/4'),
    bar('Ab2/4'),   # (tied from bar 1)
    bar('Db3 C3 Bb2 Db3'),
    bar('Eb3/4'),
    bar('Ab2/3 A2'),
    bar('Bb2/2 Bb2/2'),
    bar('Eb3/4'),
    bar('Eb3/2 Ab2/2'),   # (beat 1 tied from bar 7)
]
