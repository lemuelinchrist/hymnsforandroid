# E1357, from page 242 of the printed Chinese hymnal (photo 2026-12-29; C242 shows this sheet). The page is in D-flat, our sheet in D
# (SHIFT +1); the melodies are the same note for note. The page is not four-part: an alto under the melody and a rolling left hand, no
# tenor.
SHIFT = 1
STEPS = 0
def roll(s, end='r'): a, b, c, d = s.split(); return bar(a + '/.5', b + '/.5', c + '/.5', d + '/.5', end + '/1')
I = roll('Db2 Ab2 Db3 F3'); V = roll('Ab2 Eb3 Gb3 C4')
NO = bar('r/3')
ALTO = [bar('F4/.5'), bar('F4/1.5~ F4/.5 Db4/.5 Gb4/.5'), bar('F4/1.5~ F4/.5 Eb4/.5 Db4/.5'), bar('Eb4/1.5~ Eb4/.5 Db4/.5 C4/.5'),
        bar('Db4/1.5~ Db4 F4/.5'), bar('F4/1.5~ F4/.5 Db4/.5 Gb4/.5'), bar('F4/1.5~ F4 F4/.5'), bar('F4/.5 F4/.5 F4/.5 F4/.5 F4/.5 F4/.5'),
        bar('Gb4 Gb4/.5 Gb4 Ab4/.5'), bar('Gb4/.5 Gb4/.5 Gb4/.5 Bb4/.5 Ab4/.5 Gb4/.5'), bar('F4/.5 F4/.5 Db4/.5 F4/1.5~'),
        bar('F4/1.5~ F4 F4/.5'), bar('Eb4/1.5~ Eb4/.5 Db4/.5 C4/.5'), bar('Db4/1.5~ Db4/.5 Eb4/.5 Db4/.5'), bar('C4/1.5~ C4/.5 Db4/.5 C4/.5'),
        bar('Db4/1.5~ Db4')]
TENOR = [bar('r/.5')] + [NO] * 14 + [bar('r/2.5')]
BASS = [bar('r/.5'), I, I, V, I, I, I, I, V, roll('Gb2 Db3 Gb3 Bb3'), bar('Db2/.5 Ab2/.5 Db3/.5 F3/1.5'), I, V, I, V,
        bar('Db2/.5 Ab2/.5 Db3/.5 F3/.5 Db2/.5')]
