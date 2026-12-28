# C136, from the printed Chinese hymnal (photo 2026-12-28). The page is in G, our sheet in F (SHIFT -2); the melodies are the same note
# for note. The page prints verse and chorus on the same notes between repeat signs; our sheet writes them out.
SHIFT = -2
def both(p0, lines, last):
    """the page's pickup, seven full bars and half bar, sung twice"""
    return [bar(p0)] + [bar(x) for x in lines] + [bar(last, p0)] + [bar(x) for x in lines] + [bar(last)]


ALTO = both('B3/1.5', ['D4/.5 C4/.5 B3/.5 C4 C4/.5', 'B3/1.5 G4/1.5', 'G4 G4/.5 F#4 G4/.5', 'F#4/1.5 G4/1.5',
                       'G4 G4/.5 D4 F4/.5', 'E4 E4/.5 E4/.5 C4/.5 B3/.5', 'D4/.5 C4/.5 B3/.5 C4 C4/.5'], 'B3/1.5')
TENOR = both('G3/1.5', ['G3 G3/.5 A3 F#3/.5', 'G3/1.5 B3/1.5', 'B3/.5 D4/.5 C#4/.5 D4 D4/.5', 'D4/1.5 B3/1.5',
                        'B3/.5 D4/.5 D4/.5 B3/.5 C4/.5 D4/.5', 'C4 C4/.5 G3 G3/.5', 'G3/.5 F#3/.5 G3/.5 A3 F#3/.5'], 'G3/1.5')
BASS = both('G2/1.5', ['G2 G2/.5 D3 D3/.5', 'G2/1.5 G3/1.5', 'G3 E3/.5 D3 D3/.5', 'D3/1.5 G3/1.5',
                       'G3 G3/.5 G3 G3/.5', 'C3 C3/.5 C3 G2/.5', 'D3 D3/.5 D3 D3/.5'], 'G2/1.5')
