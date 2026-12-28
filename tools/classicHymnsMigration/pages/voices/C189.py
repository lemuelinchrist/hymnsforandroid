# C189, from the printed Chinese hymnal (two photos, 2026-12-28). The page is in B-flat, our sheet in A-flat (SHIFT -2); the melodies are
# the same note for note. The page's repeat with two endings is written out in our sheet. In page 2's first bar the page dots the
# last tenor and bass notes (B-flat and D) although the bar is full without it: one beat here.
SHIFT = -2


def beat(a, b=None):
    """'x x/.75 x/.25 x/2' style lines of one note: the page's repeated chord in the rhythm quarter, dotted eighth, sixteenth"""
    b = b or a
    return '%s %s/.75 %s/.25' % (a, b, b)


S = 'D4 Bb3/.75 C4/.25 D4 Bb3/.75 C4/.25', 'D4 D4 F4/2'                        # alto of the first two bars
T = 'Bb3 F3/.75 F3/.25 Bb3 F3/.75 F3/.25', 'Bb3 Bb3 Bb3/2'
B = 'Bb2 Bb2/.75 Bb2/.25 Bb2 Bb2/.75 Bb2/.25', 'Bb2 Bb2 Bb2/2'
ALTO = [bar(S[0]), bar(S[1]), bar(beat('F4', 'Eb4'), 'Eb4/2'), bar(beat('Eb4', 'D4'), 'D4/2'),
        bar(S[0]), bar(S[1]), bar(beat('F4'), 'F4 Eb4'), bar('D4/4'),
        bar('Eb4 G4/.75 G4/.25 G4 Eb4'), bar('D4 D4 D4/2'), bar(beat('Eb4'), 'Eb4 Eb4'), bar('D4 Eb4 F4/2'),
        bar('Eb4 G4/.75 G4/.25 G4 Eb4'), bar('D4 D4 D4 F4'), bar(beat('E4'), 'E4 E4'), bar('F4/4'),
        bar(S[0]), bar('D4 D4 F4 r'), bar(beat('F4', 'Eb4'), 'Eb4 r'), bar(beat('Eb4', 'D4'), 'D4 r'),
        bar('D4 Bb3/.75 C4/.25 D4 F4/.75 F4/.25'), bar('Eb4 G4 G4/2'), bar(beat('F4'), 'F4 Eb4'), bar('D4/4')]
TENOR = [bar(T[0]), bar(T[1]), bar(beat('Bb3', 'A3'), 'A3/2'), bar(beat('Bb3'), 'Bb3/2'),
         bar(T[0]), bar(T[1]), bar(beat('A3'), 'Bb3 A3'), bar('Bb3/4'),
         bar('Bb3 Eb4/.75 Eb4/.25 Eb4 Bb3'), bar('Bb3 Bb3 Bb3/2'), bar('C4 A3/.75 A3/.25 A3 C4'), bar('Bb3 Bb3 Bb3/2'),
         bar('Bb3 Eb4/.75 Eb4/.25 Eb4 Bb3'), bar('Bb3 Bb3 Bb3 Bb3'), bar(beat('Bb3'), 'Bb3 Bb3'), bar('A3/4'),
         bar(T[0]), bar('Bb3 Bb3 Bb3 r'), bar(beat('Bb3', 'A3'), 'A3 r'), bar(beat('Bb3'), 'Bb3 r'),
         bar('Bb3 F3/.75 F3/.25 Bb3 Bb3'), bar('Bb3 C4 C4/2'), bar('Bb3 D4/.75 Eb4/.25 D4 C4'), bar('Bb3/4')]
BASS = [bar(B[0]), bar(B[1]), bar(beat('F3'), 'F3/2'), bar(beat('Bb2'), 'Bb2/2'),
        bar(B[0]), bar(B[1]), bar(beat('F3'), 'F3 F3'), bar('Bb2/4'),
        bar(beat('Eb3'), 'Eb3 Eb3'), bar('Bb2 Bb2 Bb2/2'), bar(beat('F3'), 'F3 F3'), bar('Bb2 Bb2 Bb2/2'),
        bar(beat('Eb3'), 'Eb3 Eb3'), bar('Bb2 Bb2 Bb2 Bb2'), bar(beat('C3'), 'C3 C3'), bar('F3 Eb3 D3 C3'),
        bar(B[0]), bar('Bb2 Bb2 Bb2 r'), bar(beat('F3'), 'F3 r'), bar(beat('Bb2'), 'Bb2 r'),
        bar('Bb2 Bb2/.75 Bb2/.25 Bb2 D3'), bar('Eb3 C3 C3/2'), bar(beat('F3'), 'F3 F3'), bar('Bb2/4')]
