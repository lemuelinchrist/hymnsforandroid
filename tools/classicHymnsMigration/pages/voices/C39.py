# C39, from the printed Chinese hymnal (photo 2026-12-27): staff in four parts with the melody in jianpu above it; the page is in D like our
# sheet (SHIFT 0) and its melody is our sheet's note for note. Read by eye from zooms. Bar 5: a printed natural, the alto's C natural; bar 6 has
# the C sharp again, printed as a reminder (accid="s" in the sheet, by hand: build_page.py leaves a note of the key unmarked). Fermata on the page: bar 8, the E. Tenor and bass share one note in bar 5 beat 3 (G) and bar 15 (A).
SHIFT = 0
ALTO = [
    bar('F#4 D4 C#4'), bar('D4/2 F#4'), bar('G4/2 G4'), bar('G4 F#4/2'),                     # 1-4
    bar('D4 C4 B3'), bar('A3 C#4 D4/.5 F#4/.5'), bar('E4/2 D4'), bar('D4 C#4 C#4'),          # 5-8
    bar('D4/2 C#4'), bar('D4/2 F#4'), bar('G4/2 G4'), bar('G4/2 G4'),                        # 9-12
    bar('F#4 E4 D4'), bar('F#4 G4 D4'), bar('D4/2 C#4'), bar('D4/3'),                        # 13-16
]
TENOR = [
    bar('D4 A3 G3'), bar('F#3/2 D4'), bar('D4/2 C#4/.5 D4/.5'), bar('D4/3'),
    bar('F#3 A3 G3'), bar('F#3 A3 A3'), bar('A3/2 A3'), bar('A3/2 A3'),
    bar('A3/2 A3'), bar('A3/2 D4'), bar('D4/2 C#4/.5 B3/.5'), bar('B3 C#4 D4'),
    bar('D4/2 A3'), bar('D4/2 B3'), bar('A3/2 G3'), bar('F#3/3'),
]
BASS = [
    bar('D3 D3 A2'), bar('D3/2 D3'), bar('G3/2 G3'), bar('D3/3'),
    bar('D3 F#3 G3'), bar('D3 A2 D3'), bar('C#3/2 D3'), bar('A2/2 G3'),
    bar('F#3 D3 G3'), bar('F#3/2 D3'), bar('G3/2 G3'), bar('G3/2 G3'),
    bar('D3/2 D3'), bar('D3 G3 G3'), bar('A3/2 A2'), bar('D3/3'),
]
