"""Tests of chord_edits.py, on copies of the sheets in a temporary folder (the real ly/ and sheetMei/ are not touched).

    python3 tools/test_chord_edits.py            the cases below
    python3 tools/test_chord_edits.py --corpus   also: every bar of every sheet rewritten with its own chords gives back
                                                 the same MEI (checks how chords and spacers are written, on all of them)
"""
import json
import os
import re
import shutil
import sys
import tempfile
from fractions import Fraction as F

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chord_edits as C  # noqa: E402

REAL_LY, REAL_MEI, NS_POLISH = C.LY_DIR, C.MEI_DIR, C.A.HERE
passed = failed = 0


def test(name, fn):
    global passed, failed
    try:
        fn()
        passed += 1
        print('  ok   ' + name)
    except Exception as e:  # noqa: BLE001
        failed += 1
        print('  FAIL %s\n       %s: %s' % (name, type(e).__name__, e))


def sandbox(*hymns):
    d = tempfile.mkdtemp(prefix='chord-edits-')
    for sub in ('ly', 'mei', 'edits', 'medium', 'hard'):
        os.makedirs(os.path.join(d, sub))
    for h in hymns:
        shutil.copy(os.path.join(REAL_LY, h + '.ly'), os.path.join(d, 'ly'))
        shutil.copy(os.path.join(REAL_MEI, h + '.mei'), os.path.join(d, 'mei'))
        for sub in ('medium', 'hard'):
            if os.path.exists(os.path.join(NS_POLISH, sub, h + '.txt')):
                shutil.copy(os.path.join(NS_POLISH, sub, h + '.txt'), os.path.join(d, sub))
    C.LY_DIR, C.MEI_DIR, C.EDITS_DIR = (os.path.join(d, s) for s in ('ly', 'mei', 'edits'))
    C.A.MEI_DIR, C.A.MED_DIR, C.A.HARD_DIR = (os.path.join(d, s) for s in ('mei', 'medium', 'hard'))
    return d


def export(path, sheets):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'format': 'hymns-chord-edits', 'v': 1, 'sheets': {h: {'bars': b} for h, b in sheets.items()}}, f)
    return path


def harms(hymn, bar):
    mei = open(os.path.join(C.MEI_DIR, hymn + '.mei'), encoding='utf-8').read()
    return [(float(b), t) for b, t in C.mei_bars(mei)[bar - 1]]


def chords_now(hymn, bar):
    text = open(os.path.join(C.LY_DIR, hymn + '.ly'), encoding='utf-8').read()
    return [(float(b), t) for b, t in C.bar_info(text)[bar - 1]['chords']]


def quiet(fn, *a):
    out = sys.stdout
    sys.stdout = open(os.devnull, 'w')
    try:
        return fn(*a)
    finally:
        sys.stdout.close()
        sys.stdout = out


def case_import():
    d = sandbox('BF175')
    f = export(os.path.join(d, 'x.json'), {'BF175': {
        '1': {'was': [[1, 'D']], 'chords': [[1, 'Bm']]},                                         # the pickup bar
        '3': {'was': [[1, 'Em']], 'chords': [[1, 'Em'], [2.5, 'A7']]},                          # a passing chord
        '5': {'was': [[1, 'G'], [4, 'A']], 'chords': [[1, 'G'], [4, 'Aadd9']]},                 # a written-out name
        '8': {'was': [[1, 'A'], [3, 'G']], 'chords': [[1, 'F♯dim'], [3, 'G']]},
        '4': {'was': [[1, 'Z9']], 'chords': [[1, 'C']]},                                         # changed since: refused
        '6': {'was': [[1, 'Bm']], 'chords': [[1, 'C7♯9']]},                                      # unknown chord: refused
    }})
    assert quiet(C.cmd_import, f, False) == 1, 'import should report the two refused bars'
    assert harms('BF175', 1) == [(1.0, 'Bm')], harms('BF175', 1)
    assert harms('BF175', 3) == [(1.0, 'Em'), (2.5, 'A7')], harms('BF175', 3)
    assert harms('BF175', 5) == [(1.0, 'G'), (4.0, 'Aadd9')], harms('BF175', 5)
    assert harms('BF175', 8) == [(1.0, 'F♯°'), (3.0, 'G')], harms('BF175', 8)
    assert harms('BF175', 4) == [(1.0, 'D/F♯')], 'bar 4 changed'
    ly = open(os.path.join(C.LY_DIR, 'BF175.ly'), encoding='utf-8').read()
    assert '\\markup { "Aadd9" } a4:5.9' in ly, 'add9 not named'
    stored = json.load(open(os.path.join(C.EDITS_DIR, 'BF175.json'), encoding='utf-8'))
    assert sorted(stored['bars'], key=int) == ['1', '3', '5', '8'], stored['bars'].keys()
    # the same file again: nothing to do, no new history entry
    quiet(C.cmd_import, f, False)
    again = json.load(open(os.path.join(C.EDITS_DIR, 'BF175.json'), encoding='utf-8'))
    assert len(again['history']) == 1, again['history']
    # a converter refresh puts the old .ly back: check sees it, apply puts the edits in again
    shutil.copy(os.path.join(REAL_LY, 'BF175.ly'), C.LY_DIR)
    assert quiet(C.cmd_apply, set(), True) == 1, 'check did not notice'
    assert quiet(C.cmd_apply, set(), False) == 0, 'apply failed'
    assert open(os.path.join(C.LY_DIR, 'BF175.ly'), encoding='utf-8').read() == ly, 'not the same .ly after apply'
    assert quiet(C.cmd_apply, set(), True) == 0, 'check after apply'
    shutil.rmtree(d)


def case_levels():
    """A lead sheet with Medium and Hard: the edit goes into medium/<id>.txt and the sheet's Medium chords, a triplet beat too."""
    d = sandbox('CH111')
    hard = lambda: re.findall(r'<harm [^>]*type="hard"[^>]*>[^<]*', C.sheet_text('CH111'))  # noqa: E731
    was, before = harms('CH111', 3), hard()
    other = [harms('CH111', b) for b in (1, 2, 4, 5)]
    want = [[1, 'Dm'], [2 + 1 / 3, 'Am7'], [3, 'G7']]
    f = export(os.path.join(d, 'x.json'), {'CH111': {'3': {'was': [[b, t] for b, t in was], 'chords': want},
                                                      '4': {'was': [[1, 'Z9']], 'chords': [[1, 'C']]}}})
    assert before and quiet(C.cmd_import, f, False) == 1, 'bar 4 should be refused'
    assert [(round(b, 2), t) for b, t in harms('CH111', 3)] == [(1.0, 'Dm'), (2.33, 'Am7'), (3.0, 'G7')], harms('CH111', 3)
    assert hard() == before, 'the Hard chords changed'
    assert [harms('CH111', b) for b in (1, 2, 4, 5)] == other, 'another bar changed'
    assert C.A.is_handmade(os.path.join(C.A.MED_DIR, 'CH111.txt')), 'derive would write over it'
    assert quiet(C.cmd_apply, set(), True) == 0, 'check after import'
    shutil.rmtree(d)


def case_voiced():
    d = sandbox('E8')
    old = C.sheet_text('E8')
    f = export(os.path.join(d, 'x.json'), {'E8': {'2': {'was': [[1, 'C']], 'chords': [[1, 'G']]}}})
    assert quiet(C.cmd_import, f, False) == 1 and C.sheet_text('E8') == old, 'a sheet with four voices should be refused'
    shutil.rmtree(d)


def own_chords(hymn):
    """A sheet whose chords are the ones of its .ly: one staff, no Medium and Hard set."""
    path = os.path.join(REAL_MEI, hymn + '.mei')
    s = open(path, encoding='utf-8').read() if os.path.exists(path) else 'staff n="2"'
    return not ('staff n="2"' in s or 'type="hard"' in s or 'type="source">Hymns For Android<' in s)


def find_bar(pred, limit=3345):
    for name in sorted(os.listdir(REAL_LY))[:limit]:
        hymn = name[:-3]
        text = open(os.path.join(REAL_LY, name), encoding='utf-8').read()
        try:
            bars = C.bar_info(text)
        except Exception:  # noqa: BLE001
            continue
        for i, b in enumerate(bars, 1):
            if pred(b, i) and own_chords(hymn):
                return hymn, i, b
    raise AssertionError('no such bar')


def edit_bar(hymn, n, bar, chords):
    d = sandbox(hymn)
    f = export(os.path.join(d, 'x.json'), {hymn: {str(n): {'was': [[float(b), t] for b, t in bar['chords']], 'chords': chords}}})
    assert quiet(C.cmd_import, f, False) == 0, 'import failed'
    got = harms(hymn, n)
    want = [(float(b), C.printed(t)) for b, t in chords]
    assert got == want, '%s bar %d: %s, wanted %s' % (hymn, n, got, want)
    shutil.rmtree(d)


def case_tuplet_bar():
    hymn, n, bar = find_bar(lambda b, i: '\\tuplet' in b['src'] and b['chords'] and b['length'] == 1 and b['den'] == 4)
    edit_bar(hymn, n, bar, [[1, 'C'], [2, 'Dm7'], [3, 'G7sus4'], [4, 'G7']])


def case_six_eight():
    hymn, n, bar = find_bar(lambda b, i: b['den'] == 8 and b['length'] == F(6, 8) and len(b['chords']) == 1)
    edit_bar(hymn, n, bar, [[1, 'Bm7♭5'], [4, 'E7'], [5.5, 'Am']])


def case_triplet_beat_refused():
    d = sandbox('BF175')
    f = export(os.path.join(d, 'x.json'), {'BF175': {'3': {'was': [[1, 'Em']], 'chords': [[1 + 1 / 3, 'A7']]}}})
    assert quiet(C.cmd_import, f, False) == 1, 'a beat inside a triplet should be refused'
    assert harms('BF175', 3) == [(1.0, 'Em')], 'bar changed'
    shutil.rmtree(d)


def corpus():
    """Every bar of every sheet that has its chords from the .ly, rewritten with its own chords: the MEI must come out the same."""
    C.LY_DIR, C.MEI_DIR = REAL_LY, REAL_MEI
    bad, n = [], 0
    for name in sorted(os.listdir(REAL_LY)):
        hymn = name[:-3]
        if not own_chords(hymn):
            continue
        text = open(os.path.join(REAL_LY, name), encoding='utf-8').read()
        try:
            bars = C.bar_info(text)
            new = text
            for b in reversed(bars):
                new = new[:b['start']] + C.new_bar_source(b, b['chords']) + new[b['end']:]
            old_mei = open(os.path.join(REAL_MEI, hymn + '.mei'), encoding='utf-8').read()
            C.check(hymn, old_mei, C.put_chords(old_mei, C.L.convert(new, hymn)[0], range(1, len(bars) + 1)), {})
            n += 1
        except Exception as e:  # noqa: BLE001
            bad.append('%s: %s' % (hymn, e))
    print('  corpus: %d sheets rewrite to the same MEI, %d do not' % (n, len(bad)))
    for b in bad[:20]:
        print('       ' + b)
    assert not bad, '%d sheets' % len(bad)


if __name__ == '__main__':
    test('pickup, passing chord, add9, dim; refused: changed bar, unknown chord; re-import; refresh + apply', case_import)
    test('a lead sheet with Medium and Hard chords', case_levels)
    test('a sheet with four voices is refused', case_voiced)
    test('a bar with triplets in the melody', case_tuplet_bar)
    test('a 6/8 bar (beats in eighths, half beats)', case_six_eight)
    test('a chord on a triplet beat is refused', case_triplet_beat_refused)
    if '--corpus' in sys.argv:
        test('every sheet', corpus)
    print('%d passed, %d failed' % (passed, failed))
    sys.exit(1 if failed else 0)
