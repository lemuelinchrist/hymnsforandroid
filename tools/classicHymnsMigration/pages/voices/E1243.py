# E1243, from the printed page (photo 2026-12-02); the page is in A-flat (4 flats). A piano page: alto = the right hand's lower head, tenor = the left hand's top note, bass = its lowest (a chord's middle note left out). Bar 7 is the page's 3-beat verse ending + the 1-beat chorus pick-up (4 beats together); the last bar is 3 beats as printed.
SHIFT = 0
ALTO = [
    bar('C4/.5 Eb4/.5'),
    bar('C4 C4/.5 C4/.5 C4/.5 F4/.5 C4/.5 Eb4/.5'),
    bar('C4 C4/.5 C4/.5 C4 C4/.5 C4/.5'),
    bar('Db4 Db4/.5 Db4/.5 Bb4/.5 Ab4/.5 F4/.5 Eb4/.5'),
    bar('C4 C4/.5 C4/.5 C4 F4/.5 F4/.5'),
    bar('Db4 Db4/.5 Db4/.5 Db4/.5 Db4/.5 F4/.5 Eb4/.5'),
    bar('C4/.5 C4/.5 C4/.5 C4/.5 C4 C4/.5 Eb4/.5'),   # page: 3 beats (F e, F e, F e, Eb e, F q) | double bar | pick-up C e, Eb e
    bar('C4 C4/.5 C4/.5 C4/.5 C4/.5 C4/.5 Eb4/.5'),
    bar('C4 C4/.5 C4/.5 Db4 Ab3/.5 Bb3/.5'),
    bar('C4/.5 Bb3/.5 Ab3/.5 F3/.5 Bb3/.5 Ab3/.5 G3/.5 Eb3/.5'),   # (page: the lower head of the right hand, an octave under the melody; the melody's 7th note is G4 on the page)
    bar('C4 C4/.5 C4/.5 C4 F4/.5 F4/.5'),
    bar('Db4/.5 Db4/.5 Db4/.5 Db4/.5 Db4/.5 Db4/.5 F4/.5 Eb4/.5'),
    bar('C4 C4 C4'),   # 3 beats as printed (the sheet adds a beat's rest)
]
TENOR = [
    bar('C3/.5 Eb3/.5'),
    bar('F3 G3 Ab3/2'),
    bar('F3 G3 Ab3/2'),
    bar('Bb3 Ab3 G3/2'),
    bar('F3 G3 Ab3/2'),
    bar('Bb3 Ab3 G3/2'),
    bar('F3 G3 Ab3 r'),
    bar('F3 Ab3 Ab3/2'),
    bar('F3 Ab3 Bb3 r'),
    bar('F3 Ab3 Bb2 Bb3'),
    bar('F3 G3 Ab3 r'),
    bar('Bb3 Bb3 Bb3/2'),
    bar('Ab3 G3 F3'),
]
BASS = [
    bar('C3/.5 Eb3/.5'),
    bar('F2 C3 C3/2'),
    bar('F2 C3 C3/2'),
    bar('Bb2 Bb2 Bb2/2'),
    bar('F2 C3 C3/2'),
    bar('Bb2 Bb2 Bb2/2'),
    bar('F2 C3 C3 r'),
    bar('F2 Eb3 D3/2'),
    bar('F2 Eb3 Bb2 r'),
    bar('F2 C3 Bb1 Eb3'),
    bar('F2 C3 C3 r'),
    bar('Bb2 Bb2 F3/2'),
    bar('C3 C3 F2'),
]
