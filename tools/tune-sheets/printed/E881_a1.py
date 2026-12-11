# E881 (We rest on Thee), the printed second tune (hymnal p. 881, second page of the scan), G major 4/4, 16 bars, no pickup (the first bar starts with a half note)
HYMN = 'E881'; SHEET = 'E881_a1'; NAME = 'Safe Keeping'
KEY = '1s'; METER = (4, 4); BPM = 110
S = [
    'D4/2:We G4:rest A4:on', 'B4/3:Thee, B4:our', 'C5:Shield C5:and G4:our A4:De-', 'B4/2:fend- B4/2:-er;',
    'A4/2:We G#4:go G#4:not', 'A4/3:forth A4:a-', 'A4:lone F#4:a- G4:-gainst E4:the', 'D4/4:foe;',
    'D4/2:Strong E4:in F#4:Thy', 'G4/3:strength, G4:safe', 'A4:in A4:Thy B4:keep- B4:-ing', 'D5/2:ten- C5/2:-der,',
    'C5/2:We B4:rest A4:on', 'E4/3:Thee, G4:and', 'G4:in F#4:Thy E4:Name F#4:we', 'G4/4:go.',
]
A = [
    bar('D4/2 D4 D4'), bar('G4/3 G4'), bar('G4 G4 G4 G4'), bar('G4/2 D4/2'),
    bar('D4/2 D4 D4'), bar('D4/3 D4'), bar('D4 D4 D4 C#4'), bar('D4/2 C4/2'),
    bar('B3/2 C4 D4'), bar('D4/3 D4'), bar('D4 F#4 G4 F4'), bar('E4/2 E4/2'),
    bar('E4/2 E4 E4'), bar('C4/3 E4'), bar('D4 D4 D4 C4'), bar('B3/4'),
]
T = [
    bar('B3/2 B3 C4'), bar('D4/3 D4'), bar('E4 E4 E4 Eb4'), bar('D4/2 B3/2'),
    bar('D4/2 B3 B3'), bar('A3/3 F#3'), bar('F#3 A3 E3 G3'), bar('F#3/4'),
    bar('G3/2 G3 A3'), bar('G3/3 G3'), bar('F#3 A3 G3 G3'), bar('G3/2 C4/2'),
    bar('C4/2 D4 C4'), bar('G3/3 C4'), bar('B3 A3 G3 A3'), bar('G3/4'),
]
B = [
    bar('G3/2 G3 G3'), bar('G3/3 G3'), bar('G3 G3 G3 G3'), bar('G3/2 G3/2'),
    bar('F#3/2 E#3 E#3'), bar('F#3/3 F#3'), bar('A2 A2 A2 A2'), bar('D3/4'),
    bar('G2/2 C3 C3'), bar('B2/3 B2'), bar('D3 D3 G3 G3'), bar('C3/2 C3 B2'),
    bar('A2/2 G#2 A2'), bar('C3/3 A2'), bar('D3 D3 D3 D3'), bar('G2/4'),
]
ORIGINAL = {1: '1 G', 2: '1 G', 3: '1 C/G, 4 A°7/G', 4: '1 G', 5: '1 D/F♯, 3 E♯°7', 6: '1 D/F♯', 7: '1 D/A, 3 A7sus4, 4 A7', 8: '1 D, 3 D7',
            9: '1 G, 3 C, 4 D7/C', 10: '1 G/B', 11: '1 D, 3 G, 4 G7', 12: '1 C, 4 C/B', 13: '1 Am, 3 E7/G♯, 4 Am', 14: '1 C, 4 Am7', 15: '1 G/D, 2 D, 3 G/D, 4 D7', 16: '1 G'}
MEDIUM = {1: '1 G', 2: '1 G', 3: '1 C/G', 4: '1 G', 5: '1 D/F♯, 3 E7', 6: '1 D/F♯', 7: '1 D/A, 4 A7', 8: '1 D, 3 D7',
          9: '1 G, 3 C, 4 D7/C', 10: '1 G/B', 11: '1 D, 3 G, 4 G7', 12: '1 C', 13: '1 Am, 3 E7/G♯, 4 Am', 14: '1 C, 4 Am', 15: '1 G/D, 2 D, 4 D7', 16: '1 G'}
SLURS = [('A', 8, 1, 3)]   # bar 8: the alto D4 to C4 is slurred on 'foe;' (the C is the alto's, the soprano holds D4)
