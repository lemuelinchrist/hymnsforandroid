# E91, from the printed page (photo 2026-12-02); the page is in F major (one flat)
# Rests of a lower voice are held by the note next to them (bar 1 pickup; the opening eighth rest of bars 2-3, 5-8, 14... and the pickup rests of bar 5).
SHIFT = 0
ALTO = [
    bar('A3/.5 A3/.75 Bb3/.25'),
    bar('C4/2 C4/.5 Eb4/.5 D4/.75 Db4/.25'),
    bar('C4/3 F4'),
    bar('E4/2 E4/.5 E4/.5 E4/.5 D4/.5'),
    bar('C4/2 C4/.5 A3/.5 A3/.75 Bb3/.25'),
    bar('C4/2 C4/.5 Eb4/.5 Eb4/.75 Eb4/.25'),
    bar('D4/3 D4'),
    bar('C4/1.5 A3/.5 Bb3/1.5 Bb3/.5'),
    bar('A3/3 F4'),
    bar('D4/3 F4'),
    bar('F4/3 F4'),
    bar('F4/1.5 D4/.5 F4 F4'),
    bar('E4/.5 E4/.5 D4/.5 Db4/.5 C4 E4'),
    bar('F4/1.5 F4/.5 E4/.5 E4/.5 Eb4/.5 Eb4/.5'),
    bar('D4 F4/2 D4'),
    bar('C4/.25 F4/.75 F4/.5 F4/.5 F4/.5 B3/.5 Bb3/.5 Bb3/.5'),
    bar('A3/2 A3/.5'),
]
TENOR = [
    bar('C3/1.5'),   # (pickup: the left hand rests; C3 only so the bar adds up)
    bar('C3 F3/.5 G3/.5 A3 F3'),   # (beat 1: eighth rest, held as C3)
    bar('C3 F3/.5 G3/.5 A3 C4'),
    bar('E3 G3/.5 Bb3/.5 C4/2'),   # (eighth rest on beat 1 held as E3; quarter rest on beat 4 held as C4)
    bar('C3 F3/.5 G3/.5 A3/2'),   # (A3 held over the next line's pickup, where the left hand rests)
    bar('C3 F3/.5 G3/.5 A3 A3'),
    bar('F3 G3/.5 F3/.5 Bb3 F3'),
    bar('F3/2 E3/1.5 G3/.5'),
    bar('F3/3 F3'),
    bar('F3/.5 F3/.5 G3/.5 F3/.5 Bb3 D4'),
    bar('C4/3 C4'),
    bar('B3/1.5 B3/.5 B3 B3'),   # (natural B printed on beat 1, lasts the bar)
    bar('Bb3/3 C4'),
    bar('C4/1.5 C4/.5 C4/.5 C4/.5 A3/.5 A3/.5'),
    bar('Bb3/3 G#3'),
    bar('A3/.25 C4/.75 D4/.5 C4/.5 B3/.5 G3/.5 E3/.5 G3/.5'),
    bar('F3/2 F3/.5'),   # (unison with the bass, stems up and down on one head)
]
BASS = [
    bar('F2/1.5'),   # (pickup: the left hand rests; F2 only so the bar adds up)
    bar('F2/3 Bb2'),
    bar('F2/3 F3'),
    bar('C3/3 C3'),
    bar('F2/4'),
    bar('F2/3 F3'),
    bar('Bb2/3 Bb2'),
    bar('C3/2 C3/2'),
    bar('F2/3 F3'),
    bar('Bb2/3 Bb2'),
    bar('F3/.5 C3/.5 F3/.5 G3/.5 A3 F3'),
    bar('D3/1.5 G3/.5 D3 G2'),
    bar('C3/.5 C3/.5 D3/.5 Eb3/.5 E3 C3'),
    bar('F3/1.5 F3/.5 G3/.5 G3/.5 F3/.5 F3/.5'),
    bar('Bb2/3 B2'),   # (natural B2 on beat 4, printed)
    bar('C3/.25 C3/.75 Bb2/.5 C3/.5 D3/.5 D3/.5 C3/.5 E3/.5'),
    bar('F3/2 F3/.5'),
]
