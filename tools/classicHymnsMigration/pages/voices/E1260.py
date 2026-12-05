# E1260 from the printed page (photo 2026-12-02), page key C major; piano style: stabs on beats 2 and 4 = alto/tenor, left hand = bass (+ its upper octave note as tenor)
SHIFT = 0
_A1 = [bar('r G3 r G3'), bar('r C4 r E4'), bar('r E4 r C4'), bar('r E4 r E4')]
_T1 = [bar('C3 E3 r E3'), bar('C3 G3 B2 C4'), bar('A2 C4 r A3'), bar('A2 C4 r C4')]
_B1 = [bar('C2 r G2 r'), bar('C2/2 B1/2'), bar('A1 r E2 r'), bar('A1 r E2 r')]
_A2 = [bar('r G4 r G4'), bar('r G4 r F4'), bar('r G4 r G4'), bar('r G4 r G4')]
_T2 = [bar('C3 E4 r E4'), bar('B2 F4 G2 B3'), bar('C3 E4 r E4'), bar('r E4 r E4')]
_B2 = [bar('C2 r G2 r'), bar('B1 r G1 r'), bar('C2 r A3/2'), bar('G3/2 E3/2')]
_A3 = [bar('r F4 r F4'), bar('r A4 r F4'), bar('r E4 r F#4'), bar('r G4 r G4')]
_T3 = [bar('F3 C4 C3 C4'), bar('F3 F4 C3 C4'), bar('E3 C4 Eb3 C4'), bar('D3 F4 C3 E4')]
_B3 = [bar('F2 r C2 r'), bar('F2 r C2 r'), bar('E2/2 Eb2/2'), bar('D2/2 C2/2')]
ALTO = _A1 + _A2 + _A3 + [
    bar('r D4 r F#4'), bar('r A4 r A4'), bar('F4/2 D4/2'), bar('B3/2 B3/2'),
] + _A1 + _A2 + _A3 + [
    bar('C4/1.5 G4/.5 F#4 G4'), bar('B3/1.5 G4/.5 F#4 G4'), bar('G4/4'), bar('G4 r G5 r'),
]
TENOR = _T1 + _T2 + _T3 + [
    bar('A2 C4 r C4'), bar('r F#4 r F4'), bar('B3/2 B3/2'), bar('G3/2 G3/2'),
] + _T1 + _T2 + _T3 + [
    bar('E3/1.5 G3/.5 F#3 G3'), bar('D3/1.5 G3/.5 F#3 G3'), bar('E4/4'), bar('E4 r E5 r'),
]
BASS = _B1 + _B2 + _B3 + [
    bar('A1 r D2 r'), bar('A2 r D2 r'), bar('G2/2 G2/2'), bar('G2/2 G2/2'),
] + _B1 + _B2 + _B3 + [
    bar('G2/1.5 G3/.5 F#3 G3'), bar('G2/1.5 G3/.5 F#3 G3'), bar('C2 r/.5 G3/.5 F#3 G3'), bar('C3 r C2 r'),
]
