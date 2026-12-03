#!/usr/bin/env python3
"""Mark sheets as made by this app: adds <identifier type="source">Hymns For Android</identifier> to the pubStmt
(the viewer shows hymnal.net as the source when a sheet names none). Usage: mark_source.py [--write] [ids...]
With no ids: every hymn of polished.tsv (the sheets whose four voices were rebuilt here)."""
import sys, os
M = os.path.join(os.path.dirname(__file__), '../../../app/src/main/assets/sheetMei/')
args = [a for a in sys.argv[1:] if a != '--write']
ids = args or sorted({l.split('\t')[0] for l in open(os.path.join(os.path.dirname(__file__), '../polished.tsv')) if l.strip()})
n = 0
for h in ids:
    p = M + h + '.mei'
    if not os.path.exists(p): continue
    x = open(p, encoding='utf-8').read()
    if 'type="source"' in x or '</pubStmt>' not in x: continue
    x = x.replace('</pubStmt>', '<identifier type="source">Hymns For Android</identifier></pubStmt>', 1)
    n += 1
    if '--write' in sys.argv: open(p, 'w', encoding='utf-8').write(x)
print(n, 'sheets', 'marked' if '--write' in sys.argv else 'would be marked')
