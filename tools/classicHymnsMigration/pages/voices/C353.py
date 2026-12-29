# C353, from the printed Chinese hymnal (photos 2026-12-29). The page is in A, our sheet in A-flat (SHIFT -1); the melodies are the same
# note for note.
SHIFT = -1
STEPS = 0
def row(a, t, b): return (bar(a), bar(t), bar(b))
R1 = row('C#4 C#4/.5 C#4/.5 A3/.5 C#4/.5', 'A3 A3/.5 A3/.5 E3/.5 A3/.5', 'A2 A2/.5 A2 A2/.5')
R2 = row('E4 C#4/.5 C#4/1.5', 'C#4 A3/.5 E3/1.5', 'A2 A2/.5 A2/1.5')
R3 = row('D4 D4/.5 D4 C#4/.5', 'G#3 G#3/.5 G#3 A3/.5', 'E3 E3/.5 E3 A3/.5')
R4 = row('E4 E4/.5 E4/1.5', 'A3 E3/.5 E3/1.5', 'A2 A2/.5 A2/1.5')
R6 = row('E4 C#4/.5 C#4 E4/.5', 'C#4 A3/.5 E3 A3/.5', 'A2 A2/.5 A2 A2/.5')
R7 = row('D4 F#4/.5 E4 D4/.5', 'F#3 A3/.5 A3 G#3/.5', 'D3 D3/.5 E3 E3/.5')
R8 = row('C#4/1.5~ C#4/1.5', 'A3/1.5~ A3/1.5', 'A2/1.5~ A2/1.5')
R17 = row('E4/1.5 D4/.5 D4/.5 D4/.5', 'A3 E3/.5 F#3/.5 F#3/.5 A3/.5', 'A2/1.5 D3/.5 D3/.5 D3/.5')
VERSE = [R1, R2, R3, R4, R1, R6, R7, R8]
ROWS = VERSE + VERSE + [R17, row('C#4/1.5 C#4/1.5', 'A3 E3/.5 E3/1.5', 'A2/1.5 A2/1.5'),
                        row('D4/1.5 D4/.5 C#4/.5 E4/.5', 'G#3/1.5 G#3/.5 A3/.5 G#3/.5', 'E3/1.5 E3/.5 E3/.5 E3/.5'),
                        row('E4/1.5 C#4/1.5', 'A3/1.5 E3/1.5', 'A3/1.5 A2/1.5'), R17,
                        row('C#4/1.5 C#4 E4/.5', 'A3/1.5 A3 A3/.5', 'A2/1.5 A2 A2/.5'),
                        row('D#4 D#4/.5 E4 D4/.5', 'A3 A3/.5 A3 G#3/.5', 'B2 B2/.5 E3 E3/.5'), R8]
ALTO, TENOR, BASS = ([r[i] for r in ROWS] for i in range(3))
