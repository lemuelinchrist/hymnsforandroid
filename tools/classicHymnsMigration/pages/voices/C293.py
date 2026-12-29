# C293, from the printed Chinese hymnal (photos 2026-12-29; the first page was photographed upside down). The page is in E-flat, our
# sheet in D (SHIFT -1); the melodies are the same note for note.
SHIFT = -1
def five(s): a, b, c, d, f = s.split(); return bar(a + '/.5', b + '/.5', c + '/.5', d, f + '/.5')
def hold(s, rest=True): return bar(s + '/1.5~ ' + s + (' r/.5' if rest else ''))
def two(a, b): return bar(a + '/1.5 ' + b + ' r/.5')
C1 = (five('G4 Ab4 F4 G4 G4'), five('Eb4 Eb4 Eb4 Bb3 Bb3'), five('Eb3 Eb3 Eb3 Eb3 G3'))
C2 = (two('Ab4', 'F4'), two('Bb3', 'Bb3'), two('Bb3', 'Bb3'))
C3 = (five('F4 G4 Ab4 Ab4 Ab4'), five('Bb3 Bb3 Bb3 Bb3 Bb3'), five('Bb2 Bb2 Bb2 Bb2 Bb2'))
L5 = (five('Eb4 Eb4 Eb4 Eb4 Eb4'), five('Bb3 C4 Bb3 Bb3 Bb3'), five('Eb3 Eb3 Eb3 G3 Eb3'))
L7 = five('D4 Eb4 F4 Eb4 D4')
ALTO = [five('Eb4 Eb4 Eb4 Eb4 Eb4'), two('D4', 'D4'), five('D4 D4 D4 D4 D4'), hold('Eb4'),
        L5[0], two('Eb4', 'Eb4'), L7, hold('Eb4'), hold('Eb4'),
        C1[0], C2[0], C3[0], hold('G4'),
        five('E4 F4 G4 E4 E4'), two('F4', 'F4'), L7, hold('Eb4'),
        C1[0], C2[0], C3[0], hold('G4'),
        L5[0], two('Eb4', 'D4'), L7, hold('Eb4', False)]
TENOR = [five('G3 Ab3 G3 Bb3 G3'), two('Bb3', 'Bb3'), five('Bb3 Bb3 Bb3 Bb3 Bb3'), hold('Bb3'),
         L5[1], two('A3', 'A3'), five('Bb3 Bb3 Bb3 Bb3 Bb3'), hold('Bb3'), hold('G3'),
         C1[1], C2[1], C3[1], hold('Bb3'),
         five('C4 C4 C4 G3 C4'), two('C4', 'C4'), five('Bb3 Bb3 Bb3 Bb3 Bb3'), hold('Bb3'),
         C1[1], C2[1], C3[1], hold('Bb3'),
         L5[1], two('A3', 'Bb3'), five('Bb3 Bb3 Bb3 Bb3 Ab3'), hold('G3', False)]
BASS = [five('Eb3 Eb3 Eb3 Eb3 Eb3'), two('F3', 'Bb2'), five('Bb2 Bb2 Bb2 Bb2 Bb2'), hold('Eb3'),
        L5[2], two('F3', 'F3'), five('Bb2 Bb2 Bb2 Bb2 Bb2'), hold('Eb3'), hold('Eb3'),
        C1[2], C2[2], C3[2], hold('Eb3'),
        five('C3 C3 C3 C3 C3'), two('F3', 'F3'), five('Bb2 Bb2 Bb2 Bb2 Bb2'), hold('Eb3'),
        C1[2], C2[2], C3[2], hold('Eb3'),
        L5[2], two('F3', 'Bb2'), five('Bb2 Bb2 Bb2 Bb2 Bb2'), hold('Eb3', False)]
