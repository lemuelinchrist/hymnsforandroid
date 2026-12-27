# NS544 (Sweet Hour): the printed Chinese hymnal's voices, read in pages/voices/C578.py (the same tune, the same key and the same 67 melody
# notes, there in 3/8 as printed). NS544 is in 6/8: two bars of the page make one. Since 2026-12-27; before, the voices came from a MIDI.
SHIFT = 0
_c = {'bar': bar}; exec(open('pages/voices/C578.py', encoding='utf8').read(), _c)
def _pair(v): return [v[0]] + [v[k] + v[k + 1] for k in range(1, 33, 2)]
ALTO, TENOR, BASS = (_pair(_c[k]) for k in ('ALTO', 'TENOR', 'BASS'))
