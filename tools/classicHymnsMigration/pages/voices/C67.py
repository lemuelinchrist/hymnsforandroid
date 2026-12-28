# C67, from the printed Chinese hymnal (photo 2026-12-28). The page is in G, our sheet in F (SHIFT -2); the melodies are the same note
# for note. The page repeats its first eight bars (two lines of words); the sheet writes them twice, and they come back after the chorus.
SHIFT = -2
VA = [bar('D4 G4'), bar('D4 G4'), bar('F#4 F#4/.5 G4/.5'), bar('A4/.5 G4/.5 F#4'),
      bar('D4/1.5 D4/.5'), bar('C4 C4'), bar('D4 C4'), bar('B3/2')]
VT = [bar('B3/.5 C4/.5 D4'), bar('B3/.5 C4/.5 D4'), bar('D4 D4'), bar('D4 D4'),
      bar('G3/1.5 G3/.5'), bar('G3/.5 A3/.5 A3'), bar('B3 A3'), bar('G3/2')]
VB = [bar('G3 G3'), bar('G3 G3'), bar('D3 D3'), bar('F#3/.5 G3/.5 D3/.5 C3/.5'),
      bar('B2/1.5 B2/.5'), bar('C3 A2'), bar('D3 D3'), bar('G2/2')]
ALTO = VA + VA + [
    bar('G4/1.5 G4/.5'), bar('G4 G4'), bar('G4 F#4'), bar('A4/.5 G4/.5 F#4'),
    bar('G4/1.5 G4/.5'), bar('G4 G4'), bar('G4 G4'), bar('F#4/2')] + VA
TENOR = VT + VT + [
    bar('B3/1.5 C4/.5'), bar('B3 D4'), bar('C#4 D4'), bar('D4 D4'),
    bar('B3/1.5 C4/.5'), bar('B3 D4'), bar('C#4 C#4'), bar('D4/2')] + VT
BASS = VB + VB + [
    bar('G3/1.5 G3/.5'), bar('G3 G3'), bar('E3 D3'), bar('F#3/.5 G3/.5 D3'),
    bar('G3/1.5 G3/.5'), bar('G3 G3'), bar('E3 E3'), bar('D3/2')] + VB
