# C107, from the printed Chinese hymnal (photo 2026-12-28). The page is in B-flat, our sheet in A-flat (SHIFT -2); the melodies are the
# same note for note.
SHIFT = -2
ALTO_1 = bar('D4 D4 Bb3 D4'), bar('F4 F4 F4/2')                        # "耶穌已經出墓來", used again at bars 5-6 and 13-14
TENOR_1 = bar('Bb3 Bb3 F3 Bb3'), bar('Bb3 A3 Bb3/2')
BASS_1 = bar('Bb2 Bb2 Bb2 Bb2'), bar('D3 F3 Bb3/2')
ALTO = [*ALTO_1, bar('F4 F#4 G4 E4'), bar('F4 F4 F4/2'),
        *ALTO_1, bar('F4 F4 E4 E4'), bar('F4 Eb4 D4/2'),
        bar('F4 F4 Ab4 Ab4'), bar('G4 G4 Eb4/2'), bar('E4 E4 E4 E4'), bar('E4 E4 F4 Eb4'),
        *ALTO_1, bar('F4 F4 E4 E4'), bar('F4 Eb4 D4/2')]
TENOR = [*TENOR_1, bar('Bb3 C4 Bb3 Bb3'), bar('Bb3 A3 A3/2'),
         *TENOR_1, bar('A3 A3 Bb3 Bb3'), bar('Bb3 A3 Bb3/2'),
         bar('Bb3 Bb3 Bb3 Bb3'), bar('Bb3 Bb3 Bb3/2'), bar('Bb3 Bb3 Bb3 Bb3'), bar('Bb3 Bb3 A3/2'),
         *TENOR_1, bar('A3 A3 Bb3 Bb3'), bar('Bb3 A3 Bb3/2')]
BASS = [*BASS_1, bar('Bb3 A3 G3 G3'), bar('F3 F3 F3/2'),
        *BASS_1, bar('F3 F3 G3 G3'), bar('F3 F3 Bb2/2'),
        bar('Bb3 Bb3 Bb2 Bb2'), bar('Eb3 Eb3 Eb3/2'), bar('C3 C3 C3 C3'), bar('C3 C3 F3/2'),
        *BASS_1, bar('F3 F3 G3 G3'), bar('F3 F3 Bb2/2')]
