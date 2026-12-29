# C1002 (printed as 附2), from the printed Chinese hymnal (photo 2026-12-29). Page and sheet in A-flat; our sheet writes it in double note
# values, two bars to the page's one, so the voices here are written as printed and halves() doubles and splits them.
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


def pickup(a, b): return [bar('%s/.5' % a, '%s/.5' % b)]


A1 = 'C4/.5 C4/.25 C4/.25 C4/.5 C4/.25 C4/.25 Db4/.5 Db4/.25 Db4/.25 F4/.25 F4/.75'
T1 = 'Ab3/.5 Ab3/.25 Ab3/.25 Eb3/.5 Eb3/.25 Ab3/.25 Ab3/.5 Ab3/.25 Ab3/.25 Ab3/.25 Ab3/.75'
B1 = 'Ab2/.5 Ab2/.25 Ab2/.25 Ab2/.5 Ab2/.25 Ab2/.25 Db3/.5 Db3/.25 Db3/.25 Db3/.25 Db3/.75'
ALTO = [A1, 'Eb4 Db4/.75 Db4/.25 C4/1.5 Ab3/.25 Bb3/.25', A1, 'Eb4 Db4/.75 Db4/.25 C4/1.5 r/.5',
        'C4 Eb4/.75 Eb4/.25 Eb4/.5 Eb4/.25 Eb4/.25 Eb4/.5 Eb4/.5', 'Eb4 Eb4/.75 Eb4/.25 Eb4/.5 Eb4/.25 Eb4/.25 Eb4/.5 Eb4/.5',
        'Eb4 Ab4/.75 Eb4/.25 F4/.5 F4/.25 F4/.25 F4/.5 Bb4/.5', 'Eb4 Eb4/.75 Eb4/.25 Eb4/1.5']
TENOR = [T1, 'Ab3 G3/.75 G3/.25 Ab3/1.5 Eb3/.25 Eb3/.25', T1, 'Ab3 G3/.75 G3/.25 Ab3/1.5 r/.5',
         'Ab3 Ab3/.75 Ab3/.25 G3/.5 G3/.25 Bb3/.25 Bb3/.5 G3/.5', 'Bb3 G3/.75 Bb3/.25 Ab3/.5 Ab3/.25 G3/.25 Ab3/.5 C4/.5',
         'C4 Eb4/.75 C4/.25 Db4/.5 Db4/.25 A3/.25 Bb3/.5 Bb3/.5', 'C4 Db4/.75 Db4/.25 C4/1.5']
BASS = [B1, 'Eb3 Eb3/.75 Eb3/.25 Ab2/1.5 Ab2/.25 Ab2/.25', B1, 'Eb3 Eb3/.75 Eb3/.25 Ab2/1.5 r/.5',
        'Ab2 Ab2/.75 C3/.25 Eb3/.5 Eb3/.25 Eb3/.25 Eb3/.5 Eb3/.5', 'Eb3 Eb3/.75 Db3/.25 C3/.5 C3/.25 Eb3/.25 Ab3/.5 Ab3/.5',
        'Ab3 Ab3/.75 Ab3/.25 Db3/.5 Db3/.25 C3/.25 Bb2/.5 Db3/.5', 'Eb3 Eb3/.75 Eb3/.25 Ab2/1.5']
ALTO = pickup('Ab3', 'Bb3') + [h for p in ALTO for h in halves(p)]
TENOR = pickup('Eb3', 'Eb3') + [h for p in TENOR for h in halves(p)]
BASS = pickup('Ab2', 'Ab2') + [h for p in BASS for h in halves(p)]
