# C195, from the printed Chinese hymnal (photo 2026-12-28). The page and our sheet are both in A-flat; the melodies are the same note for
# note. "j" below is the page's dotted eighth and sixteenth on one repeated note.
SHIFT = 0


def j(a, b=None):
    return '%s/.75 %s/.25' % (a, b or a)


LINE2 = (j('F4') + ' ' + j('F4', 'Db4') + ' C4 ' + j('F4'), j('Ab3') + ' ' + j('Ab3') + ' Ab3 ' + j('Ab3'),
         j('Db3') + ' ' + j('Db3') + ' Ab2 ' + j('Db3'))                       # bars 7 and 15: "應我的求告, 聖靈"
END = 'Eb4/.5 Eb4/1.5 Db4 Db4', 'Ab3/.5 Ab3/1.5 G3 G3', 'Eb3/.5 Eb3/1.5 Eb3 Eb3'     # bars 8 and 16: "顯在我心"
ALTO = [bar(j('Ab3', 'C4')), bar('C4 C4 C4 ' + j('Eb4')), bar(j('F4'), j('F4', 'Db4'), 'C4', j('C4')),
        bar(j('C4', 'Db4'), j('C4', 'Db4'), 'Eb4 Eb4'), bar('Eb4/3', j('G4')), bar('Ab4 Ab4 Eb4', j('Eb4')), bar(LINE2[0]),
        bar(END[0]), bar('C4/3', j('C4')), bar('Eb4/.5 Eb4/1.5 Eb4 Db4'), bar('C4/3', j('C4')), bar('Eb4/.5 Eb4/1.5 Eb4 Eb4'),
        bar('Eb4/3', j('Eb4', 'F4')), bar(j('Ab4'), j('Ab4', 'F4'), 'Eb4', j('Eb4')), bar(LINE2[0]), bar(END[0]), bar('C4/3')]
TENOR = [bar(j('Eb3')), bar('Ab3 Ab3 Ab3', j('Ab3')), bar(j('Ab3'), j('Ab3'), 'Ab3', j('Ab3')),
         bar(j('Ab3'), j('Ab3'), 'Ab3 Ab3'), bar('G3/3', j('G3')), bar('C4 C4 Ab3', j('Ab3')), bar(LINE2[1]), bar(END[1]),
         bar('Ab3/3', j('Eb3')), bar('Ab3/.5 Ab3/1.5 Ab3 G3'), bar('Ab3/3', j('Eb3')), bar('Ab3/.5 Ab3/1.5 Ab3 Ab3'),
         bar('G3/3', j('C4', 'Db4')), bar(j('C4', 'B3'), j('C4', 'Db4'), 'C4', j('Ab3')), bar(LINE2[1]), bar(END[1]), bar('Ab3/3')]
BASS = [bar(j('Ab2')), bar('Ab2 Ab2 Ab2', j('Ab2', 'C3')), bar(j('Db3'), j('Db3'), 'Ab2', j('Ab2')),
        bar(j('Ab2'), j('Ab2'), 'Ab2 C3'), bar('Eb3/3', j('Eb3')), bar('Ab3 Ab3 Ab2', j('C3')), bar(LINE2[2]), bar(END[2]),
        bar('Ab2/3', j('Ab2')), bar('Ab2/.5 Ab2/1.5 Eb3 Eb3'), bar('Ab2/3', j('Ab2')), bar('Ab2/.5 Ab2/1.5 C3 Eb3'),
        bar('Eb3/3', j('Ab3')), bar(j('Ab3'), j('Ab3'), 'Ab3', j('Ab2', 'C3')), bar(LINE2[2]), bar(END[2]), bar('Ab2/3')]
