# C409, from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in F; the melodies are the same note for note.
SHIFT = 0
def row(a, t, b): return (bar(a), bar(t), bar(b))
R2 = row('C4 C4/.5 C4 F4/.5', 'A3 A3/.5 A3/.5 Bb3/.5 C4/.5', 'F3 F3/.5 F3 F3/.5')
R4 = row('F4 F4/.5 E4 E4/.5', 'C4 C4/.5 Bb3 Bb3/.5', 'C4 C4/.5 C3 C3/.5')
R10 = row('F4 F4/.5 C4 D4/.5', 'A3 C4/.5 F3 F3/.5', 'F3 F3/.5 F3 Bb2/.5')
ROWS = [row('C4/.5', 'A3/.5', 'F3/.5'), R2, row('F4/1.5 F4 F4/.5', 'A3/1.5 C4 C4/.5', 'F3/1.5 F3 A3/.5'), R4,
        row('F4/1.5~ F4 C4/.5', 'A3/1.5~ A3 A3/.5', 'F3/1.5~ F3 F3/.5'), R2,
        row('F4 F4/.5 F4 F4/.5', 'A3 A3/.5 C4 C4/.5', 'F3 F3/.5 F3 A3/.5'), R4,
        row('F4/1.5~ F4 F4/.5', 'A3/1.5~ A3 C4/.5', 'F3/1.5~ F3 F3/.5'), R10,
        row('D4 D4/.5 D4 D4/.5', 'Bb3 Bb3/.5 Bb3 A3/.5', 'Bb2 Bb2/.5 Bb2 D3/.5'), R2,
        row('E4/1.5~ E4 F4/.5', 'C4/1.5~ C4 C4/.5', 'C3/1.5~ C3 F3/.5'), R10,
        row('D4/1.5 D4 D4/.5', 'Bb3/1.5 Bb3 Bb3/.5', 'Bb2/1.5 Bb2 Bb2/.5'), row('C4/1.5 E4/1.5', 'A3/1.5 Bb3/1.5', 'C3/1.5 C3/1.5'),
        row('F4/1.5~ F4', 'A3/1.5~ A3', 'F3/1.5~ F3')]
ALTO, TENOR, BASS = ([r[i] for r in ROWS] for i in range(3))
