#!/usr/bin/env python3
"""Printed hymnal's Alphabetical Index of Tunes (pp. 1160-1163): raw.txt -> printed_tunes.tsv, and a check against our tune codes.

raw.txt holds, per page column, the tune names and the number groups in the same order (zipped by order, since the photos are curved).
printed_tunes.tsv: tune name, hymn (E<n>), which (the number in brackets of the index: 1 or 2 = the hymn's first or second printed tune, empty if
the hymn has one tune), page.
Usage: python3 build.py [--db path/to/hymns.sqlite]   (writes printed_tunes.tsv and prints the report)
"""
import re, sqlite3, sys, collections, os
here = os.path.dirname(os.path.abspath(__file__))
rows = []
blocks = re.split(r'^\[(\d+-\d)\]\n', open(os.path.join(here, 'raw.txt')).read(), flags=re.M)[1:]
for i in range(0, len(blocks), 2):
    page = blocks[i]; b = blocks[i + 1]
    names = re.search(r'NAMES: (.*)', b).group(1).split('; ')
    nums = re.search(r'NUMS: (.*)', b).group(1).split(' | ')
    assert len(names) == len(nums), (page, len(names), len(nums))
    for nm, ns in zip(names, nums):
        if ns.strip() == '-': continue
        for tok in ns.split(','):
            m = re.fullmatch(r'(\d+)(?:\((\d)\))?', tok.strip())
            assert m, (page, nm, tok)
            rows.append((nm, 'E' + m.group(1), m.group(2) or '', page))
with open(os.path.join(here, 'printed_tunes.tsv'), 'w') as f:
    f.write('tune\thymn\twhich\tpage\n')
    for r in rows: f.write('\t'.join(r) + '\n')
print(len(rows), 'entries,', len({r[0] for r in rows}), 'tune names')
db = sys.argv[sys.argv.index('--db') + 1] if '--db' in sys.argv else None
if not db: sys.exit()
c = sqlite3.connect(db)
code = dict(c.execute("select _id, tune from hymns where _id like 'E%'"))
first = dict(c.execute("select _id, first_stanza_line from hymns where _id like 'E%'"))
byh = collections.defaultdict(list)
for nm, h, w, p in rows: byh[h].append((nm, w))
print('\nHymns of 1..1080 missing from the index:', [n for n in range(1, 1081) if 'E%d' % n not in byh])
print('Hymns with two printed tunes:', sum(1 for h, v in byh.items() if len(v) > 1))
print('\nTune rows whose hymns (leaving out bracketed ones) disagree on our tune code:')
bytune = collections.defaultdict(list)
for nm, h, w, p in rows: bytune[nm].append((h, w))
for nm, hs in bytune.items():
    codes = collections.defaultdict(list)
    for h, w in hs:
        if h in code: codes[code[h]].append(h + ('(%s)' % w if w else ''))
    if len(codes) > 1: print(' ', nm, dict(codes))

print('\nHymns with two printed tunes, and which one our sheet has (compared with the hymn\'s tune-mates in the index; "?" = no mate to compare):')
def same(a, b):
    n = min(len(a), len(b), 9)
    return n >= 6 and a[:n] == b[:n]
two = []
for h, v in sorted(byh.items(), key=lambda kv: int(kv[0][1:])):
    if len(v) < 2 or h not in code: continue
    res = []
    for nm, w in v:
        mates = [m for m, mw in bytune[nm] if m != h and m in code and (mw == '' or mw == w or True)]
        mates = [m for m in mates]
        match = [m for m in mates if same(code[m], code[h])]
        res.append('%s%s %s' % (nm, '(%s)' % w if w else '', 'OURS (like %s)' % ','.join(match[:3]) if match else ('differs' if mates else '?')))
    two.append((h, res))
    print(' ', h, ' | '.join(res))
