# E1022 (I've tried in vain a thousand ways) and E844 (Lord, speak Thy Word: the same tune, page and sheet), from the printed page (photo 2026-12-02); the page is in E-flat
# NOTE: the page is a piano setting, not four printed voices. Right hand (treble staff) = three heads under the melody's stem: soprano, then
# the middle head (ALTO) and the lowest head (TENOR, often hanging below the staff); where only two heads are printed (bar 8 beats 2-3, bar 9)
# the one lower head serves alto and tenor (unison). Left hand (bass staff) = a bass eighth, a higher eighth, then two chords of two notes:
# BASS is the lowest note of each of these four (the chords' upper notes G3/E-flat3 etc. are left out).
SHIFT = -3
ALTO = [
    bar('G4/.5 G4/.75 F4/.25'),
    bar('Eb4/1.5 G4/.5 G4/.75 F4/.25'),
    bar('Eb4/1.5 G4/.5 G4/.5 G4/.5'),
    bar('Ab4/1.5 Ab4/.5 G4/.75 F4/.25'),   # (the last sixteenth: A natural over F, a natural sign before the soprano and the lowest head)
    bar('G4/1.5 G4/.5 G4/.75 F4/.25'),
    bar('Eb4/1.5 G4/.5 G4/.75 G4/.25'),   # (the last sixteenth: B natural in soprano and lowest head)
    bar('Ab4/1.5 C5/.5 Bb4/.5 Ab4/.5'),
    bar('G4/1.5 Eb4/.5 Eb4/.5 D4/.5'),
    bar('Eb4/1.5'),
]
TENOR = [
    bar('Eb4/.5 Bb3/.75 Ab3/.25'),
    bar('G3/1.5 Eb4/.5 Bb3/.75 Ab3/.25'),
    bar('G3/1.5 Bb3/.5 C4/.5 Eb4/.5'),
    bar('D4/1.5 C4/.5 Bb3/.75 A3/.25'),
    bar('Bb3/1.5 Eb4/.5 Bb3/.75 Ab3/.25'),
    bar('G3/1.5 Eb4/.5 Bb3/.75 B3/.25'),
    bar('C4/1.5 Eb4/.5 D4/.5 C4/.5'),
    bar('Bb3/1.5 Eb4/.5 Eb4/.5 D4/.5'),   # (beats 2-3: only one head under the melody, alto and tenor in unison)
    bar('Eb4/1.5'),   # (two heads only: unison with the alto)
]
BASS = [
    bar('Eb2/1.5'),   # (the pickup: the left hand rests; Eb2 only so the bar adds up)
    bar('Eb2/.5 Bb2/.5 Eb3 Bb2'),
    bar('Eb2/.5 Bb2/.5 Eb3 Bb2'),
    bar('F2/.5 Bb2/.5 D3 Bb2'),
    bar('Eb2/.5 Bb2/.5 Eb3 Bb2'),
    bar('Eb2/.5 Bb2/.5 Eb3 Bb2'),
    bar('Ab2/.5 C3/.5 Eb3 C3'),
    bar('Bb1/.5 Bb2/.5 Eb3 Bb2'),
    bar('Eb2/1.5'),
]
