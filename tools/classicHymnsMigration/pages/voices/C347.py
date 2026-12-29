# C347, from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in C; our sheet writes it in double note values, two bars to
# the page's one, so the voices here are written as printed and halves() doubles and splits them. The page drops the last line an octave;
# the sheet's melody was lowered there by hand (bars 27-30), which a rebuild from the sheet before the voices must do again.
SHIFT = 0


def halves(page):
    """a page bar, as printed, as the two bars of our sheet: every note twice as long, split (and tied) at the middle"""
    out = [[], []]; t = 0.0
    for tok in page.split():
        tie = tok.endswith('~'); name, d = (tok.rstrip('~').split('/') + ['1'])[:2]; d = float(d)
        first = max(0.0, min(d, 2 - t)); second = d - first
        if first: out[0].append('%s/%g%s' % (name, first * 2, '~' if second and name != 'r' else '~' if tie and not second else ''))
        if second: out[1].append('%s/%g%s' % (name, second * 2, '~' if tie else ''))
        t += d
    return [bar(*h) for h in out]


ALTO = ['C4/.75 E4/.25 E4 C4/.75 G3/.25 G3', 'B3/.75 B3/.25 B3/.75 B3/.25 B3/2', 'C4/.75 E4/.25 E4 C4/.75 C4/.25 C4',
        'C4/.5 C4/.5 B3/.75 G3/.25 G3/2', 'C4/4', 'C4/4', 'C4/4', 'C4/3 D4/.75 D#4/.25', 'E4/.75 E4/.25 E4 B3/.75 B3/.25 C4',
        'C4/.75 C4/.25 B3/.75 B3/.25 B3 C4', 'C4/.75 E4/.25 D4 C4/.5 E4/.25 A4/.25 G#4', 'F4/.75 F4/.25 F4/.5 F4/.5 E4/2',
        'F4/.75 F4/.25 F4/.5 D4/.5 E4/2', 'A3/1.5 G#3/.5 A3 A3', 'G3/3.5']
TENOR = ['G3/.75 C4/.25 C4 G3/.75 F3/.25 E3', 'F3/.75 E3/.25 D3/.75 E3/.25 G3 A3/.75 G3/.25', 'G3/.75 G3/.25 G3 G#3/.75 G#3/.25 G#3',
         'A3/.5 A3/.5 G3/.75 F3/.25 E3/2', 'F3/.75 A3/.25 A3 G3/.5 E3/.5 F3', 'F3/.5 A3/.5 G3/.5 E3/.5 F3/2',
         'F3/.75 A3/.25 A3 G3/.5 E3/.5 F3', 'F3/.5 A3/.5 G3/.5 E3/.5 F3/2', 'G3/.75 C4/.25 C4 G#3/.75 G#3/.25 A3',
         'A3/.75 G3/.25 G3/.75 G3/.25 G3 A3/.75 Ab3/.25', 'G3/.75 G3/.25 G3 A3/.75 B3/.25 C4/.5 B3/.5',
         'A3/.75 A3/.25 A3/.5 C4/.5 C4/2', 'A3/.75 A3/.25 A3/.5 F3/.5 G3/2', 'A3/1.5 F3/.5 F3 F3', 'E3/3.5']
BASS = ['C3/.75 C3/.25 C3 C3/.75 C3/.25 C3', 'G2/.75 G2/.25 G2/.75 G2/.25 G2/2', 'C3/.75 C3/.25 C3 E3/.75 E3/.25 E3',
        'F3/.5 F3/.5 G3/.75 G2/.25 C3/2', 'F2/4', 'F2/4', 'F2/4', 'F2/4', 'C3/.75 C3/.25 C3 E3/.75 E3/.25 A3/.5 G3/.5',
        'F3/.75 E3/.25 D3/.75 E3/.25 F3/2', 'C3/.75 C3/.25 B2 A2/.5 A3/.25 F3/.25 E3', 'F3/.75 F3/.25 F3/.5 F3/.5 C3/2',
        'F3/.75 F3/.25 D3/.5 D3/.5 C3/2', 'F3/1.5 F3/.5 D3 D3', 'C3/3.5']
ALTO, TENOR, BASS = ([h for p in v for h in halves(p)] for v in (ALTO, TENOR, BASS))
