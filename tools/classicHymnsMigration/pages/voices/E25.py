# E25, from the printed page (photo 2026-12-02); the page is in A-flat (four flats), same key as our sheet
SHIFT = 0
ALTO = [
    bar('Eb4/.5 Eb4/.5 Eb4/.5'),
    bar('Eb4/.75 C4/.25 Db4/.5 Eb4/.5 Eb4/.5 Db4/.5'),
    bar('Db4 Eb4/2'),   # (beats 2-3: unison whole note with the soprano; the reader missed it)
    bar('Eb4 Eb4 Eb4/.5 C4/.5'),   # (C4: the lone eighth at the end of the first system)
    bar('Db4/1.5 Eb4/.5 Eb4/.5 Eb4/.5'),
    bar('Eb4/.75 C4/.25 Db4/.5 Eb4/.5 Eb4/.5 Db4/.5'),
    bar('Db4 C4/2'),
    bar('C4 Eb4/1.5 Db4/.5'),   # (beat 2: E-flat under the soprano's A-flat, a fourth below; the reader had A-flat)
    bar('Eb4/3'),   # (dotted whole note under the soprano's G and A-flat; the reader had D-flat)
    bar('Eb4 D4 Eb4'),   # (D natural on beat 2)
    bar('F4/2 Eb4'),   # (whole note F4 under the soprano's B-flat; the reader had E-flat)
    bar('Eb4/.5 Eb4/.5 D4 D4'),   # (D natural, sign before the first)
    bar('Eb4 C4 Db4'),   # (cautionary flat before the last D: D-flat)
    bar('C4 Db4 Eb4/.5 E4/.5'),   # (E natural on the last eighth)
    bar('F4/1.5 F4/.5 Eb4/.5 Db4/.5'),
    bar('C4 Eb4/1.5 Db4/.5'),   # (beat 1: C4 as the MIDI and the cadential six-four say; three heads are stacked there)
    bar('Db4 C4/2'),   # (final chord is a fermata'd short note on the page; held as our sheet's two beats)
]
TENOR = [
    bar('C4/.5 C4/.5 Db4/.5'),
    bar('C4/.75 Ab3/.25 Ab3/.5 Ab3/.5 Ab3/.5 Ab3/.5'),
    bar('Ab3 C4 Db4'),
    bar('Eb4 Db4 C4/.5 Ab3/.5'),   # (beat 1: E-flat above the bass's C4, both on ledger lines above the bass staff)
    bar('Ab3 G3/.5 Db4/.5 Db4/.5 Db4/.5'),   # (beat 1 is a half note, then a G3 eighth)
    bar('C4/.75 Ab3/.25 Ab3/.5 Ab3/.5 Ab3/.5 Ab3/.5'),
    bar('Ab3/3'),   # (dotted whole note held through the bar)
    bar('Ab3 C4/1.5 Bb3/.5'),
    bar('Db4 C4/2'),
    bar('Bb3 Ab3 G3/.5 C4/.5'),
    bar('Bb3 Ab3 G3'),
    bar('G3/.5 G3/.5 Ab3 Ab3'),
    bar('G3 Ab3 Bb3'),
    bar('Ab3 F3/.5 G3/.5 Ab3'),
    bar('Ab3/1.5 F3/.5 G3/.5 Ab3/.5'),
    bar('Ab3 C4/1.5 Bb3/.5'),
    bar('Bb3 Ab3/2'),
]
BASS = [
    bar('Ab3/.5 Ab3/.5 Ab3/.5'),
    bar('Ab3/.75 Ab2/.25 Bb2/.5 C3/.5 Db3/.5 F3/.5'),
    bar('Ab3/2 Bb3'),
    bar('C4 Bb3 Ab3'),   # (beat 1: C4 is the lower of two heads on ledger lines; the reader had E-flat4 and a long B-flat3)
    bar('Eb3/1.5 Eb3/.5 F3/.5 G3/.5'),
    bar('Ab3/.75 Ab2/.25 Bb2/.5 C3/.5 Db3/.5 F3/.5'),
    bar('Ab3 Ab2 C3'),   # (the reader had short notes; the tenor holds the A-flat3 while the bass moves)
    bar('Eb3 Eb3/1.5 Eb3/.5'),
    bar('Eb3 Ab3/2'),
    bar('G3 F3 Eb3'),
    bar('D3/2 Eb3'),   # (whole note D3, natural sign before it)
    bar('Bb2/.5 Bb2/.5 Bb2 Bb2'),   # (the reader had A-flat3 for the last beat)
    bar('Eb3/3'),   # (dotted whole note)
    bar('Ab2 Bb2 C3'),
    bar('Db3/1.5 Db3/.5 Db3/.5 Db3/.5'),
    bar('Eb3/2 Eb3'),   # (whole note E-flat3 on beats 1-2)
    bar('Eb3 Ab2/2'),
]
