# E1148, from the printed page (photo 2026-12-02); the page is in B-flat (2 flats), 4/4, piano style (the lowest note of each bass-staff stack is the bass, the stack's top the tenor)
SHIFT = 0
ALTO = [
    bar('D4/.5 F4/.5'),
    bar('Eb4/.75 Eb4/.25 Eb4/.5 Eb4/.5 Eb4/.5 C4/.5 C4/.5 Eb4/.5'),
    bar('D4/.75 D4/.25 C#4/.5 C#4/.5 D4 D4/.5 D4/.5'),   # (soprano F4 held; alto moves D4 D4 C#4 C#4 D4: a sharp before the C, as printed; "We can" D4 D4)
    bar('Eb4/.75 Eb4/.25 Eb4/.5 F4/.5 E4/.5 E4/.5 E4/.5 E4/.5'),   # (a natural sign before the E in the 5th column: E natural to the end of the bar)
    bar('Eb4/.75 F4/.25 A4/.5 G4/.5 F4/.5 Eb4/.5 D4/.5 Eb4/.5'),   # (soprano C5 held 3 beats, alto moves under it)
    bar('F4/.75 F4/.25 Fb4/.5 Eb4/.5 D4 A4/.5 Bb4/.5'),   # (a flat sign before the F in the 3rd column, as printed = E natural; last two columns alto in unison with the soprano)
    bar('Eb4/.75 Eb4/.25 Eb4/.5 Eb4/.5 Eb4 Eb4/.5 Eb4/.5'),
    bar('Eb4/.75 Eb4/.25 Eb4/.5 Eb4/.5 Eb4 Eb4/.5 Eb4/.5'),   # (the 5th-6th columns are one quarter note)
    bar('D4/3'),
]
TENOR = [
    bar('Bb3/.5 Bb3/.5'),
    bar('C4/.75 C4/.25 C4/.5 C4/.5 C4/.5 A3/.5 A3/.5 A3/.5'),   # (the reader's 3rd head in the first three stacks was a flag)
    bar('Bb3/.75 F3/.25 Bb3/.5 G3/.5 F3 Bb3/.5 A3/.5'),
    bar('G3/.75 A3/.25 Bb3/.5 B3/.5 C4/.5 Bb3/.5 A3/.5 G3/.5'),   # (B natural in the 4th column, a flat sign brings the B-flat back in the 6th)
    bar('A3/.75 A3/.25 C4/.5 Bb3/.5 A3 Bb3/.5 A3/.5'),
    bar('Bb3/.75 F3/.25 G3/.5 A3/.5 Bb3 D3/.5 D3/.5'),   # (last two columns: one head for tenor and bass = unison D3)
    bar('G3/.75 G3/.25 G3/.5 A3/.5 Bb3 Bb3/.5 A3/.5'),
    bar('F3/.75 A3/.25 C4/.5 Bb3/.5 A3 F3/.5 A3/.5'),   # (1st and 7th columns: one head = tenor and bass unison F3)
    bar('Bb3/3'),
]
BASS = [
    bar('Bb2/.5 D3/.5'),
    bar('F3/.75 F3/.25 F3/.5 F3/.5 F3/.5 F3/.5 F3/.5 F3/.5'),
    bar('Bb2/3 Bb2/.5 Bb2/.5'),
    bar('Eb3/.75 Eb3/.25 Eb3/.5 D3/.5 C3/.5 C3/.5 C3/.5 C3/.5'),
    bar('F3/3 F3/.5 F3/.5'),
    bar('Bb2/.75 Bb2/.25 Bb2/.5 Bb2/.5 Bb2 D3/.5 D3/.5'),
    bar('Eb3/.75 Eb3/.25 Eb3/.5 Eb3/.5 Eb3 Eb3/.5 F3/.5'),
    bar('F3/.75 F3/.25 F3/.5 F3/.5 F3 F3/.5 F3/.5'),
    bar('Bb2/3'),
]
