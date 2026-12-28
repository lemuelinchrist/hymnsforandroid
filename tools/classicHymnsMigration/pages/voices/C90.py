# C90, from the printed Chinese hymnal (photo 2026-12-28). The page is in D, our sheet in C (SHIFT -2); the melodies are the same note
# for note. "看" is the melody alone and "哪" comes in voice by voice: rests as printed. The page's slurs are in the notes only.
SHIFT = -2
LINE_A = ['F#4 G4 A4 F#4', 'G4/2 G4/.5 B4/.5 A4/.5 G4/.5', 'F#4 E4 D4 C#4']
LINE_T = ['A3 A3 A3 D4', 'D4/3 D4', 'D4 A3 A3 G3']
LINE_B = ['D3 E3 F#3 D3', 'G3/3 G3', 'A3 A3 A2 A2']
ALTO = [bar('F#4')] + [bar(x) for x in LINE_A] + [bar('D4/2 r F#4')] + [bar(x) for x in LINE_A] + [
    bar('D4/2 r r'),                                                                             # 9: "身" and "看"
    bar('r/3 A4'), bar('A4 G4 A4 F#4'), bar('G4/3 E4'), bar('A4 G4 A4 F#4'),                     # 10-13
    bar('G4 B4 A4 G4'), bar('F#4 E4 D4 E4'), bar('D4/2 C#4/2'), bar('D4/3')]                     # 14-17
TENOR = [bar('D4')] + [bar(x) for x in LINE_T] + [bar('F#3/2 r D4')] + [bar(x) for x in LINE_T] + [
    bar('F#3/2 r r'),
    bar('r/3 E4'), bar('D4/2 A3 D4'), bar('C#4/2 E4 E4'), bar('D4/3 D4'),
    bar('D4/3 D4'), bar('D4 C#4 D4 B3'), bar('A3/2 A3 G3'), bar('F#3/3')]
BASS = [bar('D3')] + [bar(x) for x in LINE_B] + [bar('D3/2 r D3')] + [bar(x) for x in LINE_B] + [
    bar('D3/2 r r'),
    bar('r/3 A3/.5 G3/.5'), bar('F#3 E3 F#3 D3'), bar('A2/3 A3/.5 G3/.5'), bar('F#3 E3 F#3 D3'),
    bar('G3/3 G3'), bar('D3 E3 F#3 G3'), bar('A3/2 A2/2'), bar('D3/3')]
