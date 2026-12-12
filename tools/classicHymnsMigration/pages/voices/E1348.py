# E1348, from the printed page (two photos 2026-12-12); the page is in F major, like our sheet (SHIFT 0).
# Read by eye from the system pictures of pages/read_page.py and zooms of the touching heads: the reader's pitches were right, its
# rhythm was not (it timed the voices by our melody's eighths, which the page does not have).
# Alto = 2nd voice of the treble staff, tenor = upper voice of the bass staff, bass = lower voice. The page's soprano is not kept:
# hymnal.net's melody stays. Where they differ the page is noted in LESSONS: bar 14 beat 4 (page G4, melody A4).
SHIFT = 0
ALTO = [
    bar('C4'),                          # 1 pickup
    bar('C4 C4 C4 C4'),                 # 2
    bar('D4 D4 D4 D4'),                 # 3
    bar('D4/3 D4'),                     # 4
    bar('E4/3 E4'),                     # 5
    bar('G4 F4 E4 D4'),                 # 6
    bar('F4 E4 D4 D4'),                 # 7
    bar('D4/3 D4'),                     # 8
    bar('C4 D4 E4 C4'),                 # 9
    bar('F4 F4 F4 F4'),                 # 10
    bar('Eb4 Eb4 Eb4 Eb4'),             # 11
    bar('D4/3 D4'),                     # 12
    bar('Db4/3 Db4'),                   # 13
    bar('C4 C4 C4 C4'),                 # 14
    bar('D4 D4 D4 D4'),                 # 15
    bar('D4/3 D4'),                     # 16
    bar('D4 F4 E4 C4'),                 # 17
    bar('C4 C4 C4 C4'),                 # 18
    bar('D4 D4 D4 D4'),                 # 19
    bar('D4/3 D4'),                     # 20
    bar('E4/3 E4'),                     # 21
    bar('G4 F4 E4 D4'),                 # 22
    bar('F4 E4 D4 D4'),                 # 23
    bar('D4/3 D4'),                     # 24
    bar('C4 D4 E4 C4'),                 # 25
    bar('F4 F4 F4 F4'),                 # 26
    bar('Eb4 Eb4 Eb4 Eb4'),             # 27
    bar('D4/3 D4'),                     # 28
    bar('Db4/2 Db4 Db4'),               # 29
    bar('C4 C4 C4 C4'),                 # 30
    bar('D4 D4 D4 D4'),                 # 31
    bar('D4/2 D4 D4'),                  # 32
    bar('D4 F4 E4 C4'),                 # 33
    bar('C4/4'),                        # 34
    bar('C4/3'),                        # 35
]
TENOR = [
    bar('C3'),
    bar('A3 A3 A3 A3'),
    bar('A3 A3 A3 A3'),
    bar('Bb3/3 Bb3'),
    bar('Bb3/3 Bb3'),
    bar('C4 C4 C4 C4'),
    bar('D4 D4 A3 A3'),
    bar('Bb3 A3 G3 Bb3'),
    bar('Bb3 Bb3/2 C3'),
    bar('C4 C4 C4 C4'),
    bar('C4 C4 C4 C4'),
    bar('Bb3/3 Bb3'),
    bar('Bb3/3 Bb3'),
    bar('A3 A3 A3 A3'),
    bar('A3 A3 A3 A3'),
    bar('Bb3/2 Bb3 Bb3'),
    bar('Bb3 A3 G3 C3'),
    bar('A3 A3 A3 A3'),
    bar('A3 A3 A3 A3'),
    bar('Bb3/3 Bb3'),
    bar('Bb3/3 Bb3'),
    bar('C4 C4 C4 C4'),
    bar('D4 D4 A3 A3'),
    bar('Bb3 A3 G3 Bb3'),
    bar('Bb3 Bb3/2 C3'),
    bar('C4 C4 C4 C4'),
    bar('C4 C4 C4 C4'),
    bar('Bb3/3 Bb3'),
    bar('Bb3/2 Bb3 Bb3'),
    bar('A3 A3 A3 A3'),
    bar('A3 A3 A3 A3'),
    bar('Bb3/2 Bb3 Bb3'),
    bar('Bb3 A3 G3 Bb3'),
    bar('A3/4'),
    bar('A3/3'),
]
BASS = [
    bar('C3'),
    bar('F3 E3 D3 C3'),
    bar('D3 C3 Bb2 A2'),
    bar('G2 A2 Bb2 D3'),
    bar('C3 D3 E3 C3'),
    bar('F3 F3 F3 F3'),
    bar('D3 D3 D3 C3'),
    bar('Bb2/3 G2'),
    bar('C3 C3/2 C3'),
    bar('A3 A3 A3 F3'),
    bar('A3 A3 A3 F3'),
    bar('C4 Bb3 A3 G3'),
    bar('Bb3 Ab3 G3 F3'),
    bar('F3 F3 E3 E3'),
    bar('D3 D3 D3 D3'),
    bar('G2 D3 G3 F3'),
    bar('C3/3 C3'),
    bar('F3 E3 D3 C3'),
    bar('D3 C3 Bb2 A2'),
    bar('G2 A2 Bb2 D3'),
    bar('C3 D3 E3 C3'),
    bar('F3 F3 F3 F3'),
    bar('D3 D3 D3 C3'),
    bar('Bb2/3 G2'),
    bar('C3 C3/2 C3'),
    bar('A3 A3 A3 F3'),
    bar('A3 A3 A3 F3'),
    bar('C4 Bb3 A3 G3'),
    bar('Bb3 Ab3 G3 F3'),
    bar('F3 F3 E3 E3'),
    bar('D3 D3 C3 C3'),
    bar('Bb2 F3 G3 F3'),
    bar('C3/2 C3/2'),
    bar('F3/4'),
    bar('F3/3'),
]
