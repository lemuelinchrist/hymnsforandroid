# C68, from the printed Chinese hymnal (photo 2026-12-28). The page is in A, our sheet in A-flat (SHIFT -1, the same letters); the
# melodies are the same note for note. The chorus is printed once with two endings and then two more lines; the sheet writes it out.
# The page's last chord has three notes in the bass staff (A2 E3 A3): the tenor takes the A.
SHIFT = -1
STEPS = 0
C1A = bar('C#4/.5 C#4/.5 C#4/.75 D4/.25 E4/2'); C1T = bar('A3/.5 A3/.5 E3/.75 E3/.25 A3/2'); C1B = bar('A2/.5 A2/.5 A2/.75 A2/.25 A2/2')
C2A = bar('F#4/.5 F#4/.5 F#4/.75 D4/.25 C#4/2'); C2T = bar('A3/.5 A3/.5 A3/.75 A3/.25 A3/2'); C2B = bar('D3/.5 D3/.5 D3/.75 D3/.25 A2/2')
H2A = bar('F#4/1.5 D4/.5 D4/.5 C#4/1.5'); H2T = bar('A3/1.5 A3/.5 A3/.5 A3/1.5'); H2B = bar('D3/1.5 D3/.5 A2/.5 A2/1.5')
ALTO = [
    bar('C#4'), bar('C#4 C#4 E4/1.5 E4/.5'), bar('F#4 D4 C#4/1.5 C#4/.5'), bar('C#4 C#4 E4 E4'), bar('E4/2 E4/2'),     # 1-5
    bar('E4 D4 C#4 D4'), bar('E4 E4 F#4/1.5 D4/.5'), bar('C#4 C#4 E4 D4'), bar('C#4/3 r'),                              # 6-9
    C1A, C2A, bar('C#4/.5 C#4/.5 E4/.75 E4/.25 E4 E4/.75 D4/.25'), bar('E4/3 r'),                                       # 10-13
    C1A, C2A, bar('C#4/.5 C#4/.5 E4/.75 E4/.25 E4 D4/.75 D4/.25'), bar('C#4/3 r'),                                      # 14-17
    bar('E4/1.5 D4/.5 D4/.5 C#4/1.5'), H2A, bar('C#4/.5 C#4/.5 E4/.75 E4/.25 E4 E4/.75 E4/.25'), bar('E4/3 r'),         # 18-21
    bar('E4/1.5 D4/.5 D4/.5 C#4/1.5'), H2A, bar('C#4/.5 C#4/.5 E4/.75 F#4/.25 E4 D4/.75 D4/.25'), bar('C#4/3'),         # 22-25
]
TENOR = [
    bar('A3'), bar('A3 E3 A3/1.5 A3/.5'), bar('A3 A3 A3/1.5 A3/.5'), bar('A3 A3 A3 A3'), bar('G#3/2 B3/2'),
    bar('A3 G#3 A3 G#3'), bar('A3 A3 A3/1.5 A3/.5'), bar('A3 A3 A3 G#3'), bar('A3/3 r'),
    C1T, C2T, bar('A3/.5 A3/.5 A3/.75 G#3/.25 A3 B3/.75 B3/.25'), bar('G#3/3 r'),
    C1T, C2T, bar('A3/.5 A3/.5 A3/.75 G#3/.25 A3 G#3/.75 G#3/.25'), bar('A3/3 r'),
    bar('A3/1.5 A3/.5 A3/.5 A3/1.5'), H2T, bar('A3/.5 A3/.5 A3/.75 G#3/.25 A3 B3/.75 A3/.25'), bar('G#3/3 r'),
    bar('A3/1.5 G#3/.5 G#3/.5 A3/1.5'), H2T, bar('A3/.5 A3/.5 A3/.75 A3/.25 A3 G#3/.75 G#3/.25'), bar('A3/3'),
]
BASS = [
    bar('A2'), bar('A2 A2 A2/1.5 C#3/.5'), bar('D3 D3 A2/1.5 A2/.5'), bar('A2 A2 A2 C#3'), bar('E3/2 E3/2'),
    bar('A3 E3 F#3 E3'), bar('A3 C#3 D3/1.5 D3/.5'), bar('E3 E3 E3 E3'), bar('A2/3 r'),
    C1B, C2B, bar('A2/.5 A2/.5 C#3/.75 E3/.25 A3 G#3/.75 F#3/.25'), bar('E3/3 r'),
    C1B, C2B, bar('A2/.5 A2/.5 C#3/.75 E3/.25 A3 E3/.75 E3/.25'), bar('A2/3 r'),
    bar('A2/1.5 A2/.5 A2/.5 A2/1.5'), H2B, bar('A2/.5 A2/.5 C#3/.75 E3/.25 A3 G#3/.75 A3/.25'), bar('E3/3 r'),
    bar('A2/1.5 E3/.5 E#3/.5 F#3/1.5'), H2B, bar('A2/.5 A2/.5 C#3/.75 D3/.25 E3 E3/.75 E3/.25'), bar('A2/3'),
]
