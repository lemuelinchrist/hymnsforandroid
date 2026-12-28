# C206, from the printed Chinese hymnal (photo 2026-12-28). The page and our sheet are both in G; the melodies are the same note for
# note.
SHIFT = 0
LINE1 = 'D4/1.5 D4/.5 E4/.5 E4/.5 C4/.5 C4/.5', 'G3/1.5 G3/.5 G3/.5 G3/.5 G3/.5 G3/.5', 'G2/1.5 G2/.5 C3/.5 C3/.5 C3/.5 E3/.5'
LINE2 = 'B3/2 B3 D4/.5 D4/.5', 'G3/2 G3 G3/.5 G3/.5', 'G3/2 G3 B2/.5 B2/.5'
CLOSE = 'D4/1.5 D4/.5 D4 D4/.5 C4/.5', 'F#3/1.5 A3/.5 G3 F#3', 'D3/1.5 D3/.5 D3 D3'
ALTO = [bar('B3'), bar(LINE1[0]), bar(LINE2[0]), bar('D4/1.5 D4/.5 D4 D4'), bar('D4/3 D4'), bar(LINE1[0]), bar(LINE2[0]),
        bar(CLOSE[0]), bar('B3/3 B3'), bar('D4/1.5 D4/.5 D4/.5 D4/.5 D4/.5 D4/.5'), bar('B3/2 D4 D4/.5 D4/.5'),
        bar('D4/1.5 D4/.5 C#4 C#4'), bar('D4/3 D4'), bar(LINE1[0]), bar(LINE2[0]), bar(CLOSE[0]), bar('B3/3')]
TENOR = [bar('G3'), bar(LINE1[1]), bar(LINE2[1]), bar('F#3/1.5 G3/.5 A3 G3'), bar('F#3/3 F#3'), bar(LINE1[1]), bar(LINE2[1]),
         bar(CLOSE[1]), bar('G3/3 G3'), bar('F#3/1.5 C4/.5 B3/.5 A3/.5 G3/.5 F#3/.5'), bar('G3/2 G3 G3/.5 G3/.5'),
         bar('F#3/1.5 F#3/.5 G3 G3'), bar('F#3/3 F#3'), bar(LINE1[1]), bar(LINE2[1]), bar(CLOSE[1]), bar('G3/3')]
BASS = [bar('G2'), bar(LINE1[2]), bar(LINE2[2]), bar('D3/1.5 D3/.5 D3 D3'), bar('D3/3 D3'), bar(LINE1[2]), bar(LINE2[2]),
        bar(CLOSE[2]), bar('G2/3 G2'), bar('D3/1.5 D3/.5 D3/.5 D3/.5 D3/.5 D3/.5'), bar('G2/2 G2 G2/.5 G2/.5'),
        bar('A2/1.5 A2/.5 A2 E3'), bar('D3/3 D3'), bar(LINE1[2]), bar(LINE2[2]), bar(CLOSE[2]), bar('G2/3')]
