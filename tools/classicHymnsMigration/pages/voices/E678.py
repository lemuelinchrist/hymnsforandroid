# E678, from the printed page (photo 2026-12-02); the page is in C (no signs). The page is a piano setting: the bass staff often has 3 or 4 heads and
# the treble 3 in bars 7-8; reduced to alto/tenor/bass by keeping the lowest bass-staff head as bass, a chord tone not already sung as tenor, the
# second treble head as alto (bar 7 b4 F4 and bar 8 E4 chosen for the 7th resolving).
SHIFT = -2
ALTO = [
    bar('E4 E4/1.5 F4/.5 E4/.5 D4/.5'),
    bar('C4~ C4/2 r'),
    bar('E4 E4/1.5 F4/.5 E4/.5 B3/.5'),
    bar('C4~ C4/1.5 C4/.5 D4/.5 E4/.5'),
    bar('F4 F4/1.5 G4/.5 A4/.5 B4/.5'),
    bar('G4 G4/2 F#4'),
    bar('C5 C5/2 F4'),
    bar('E4/4'),
]
TENOR = [
    bar('C3 C4 G2 B3'),
    bar('C3 G3 C4 F4'),
    bar('C3 C4 G2 B3'),
    bar('C3 G3 C3 r'),
    bar('F3 C4 C4 A3/.5 Ab3/.5'),
    bar('G3 C4/2 D4'),
    bar('G3 C4 G2 B3'),
    bar('C4/4'),
]
BASS = [
    bar('C2 E3 G1 D3'),
    bar('C2 E3 G3 G3'),
    bar('C2 E3 G1 D3'),
    bar('C2 E3 C2 r'),
    bar('F2 F3 A3 A2/.5 Ab2/.5'),
    bar('G2 G3/2 A3'),
    bar('G2 G3 G1 G3'),
    bar('C3/4'),
]
