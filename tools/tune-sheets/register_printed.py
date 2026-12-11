#!/usr/bin/env python3
"""Registers printed-tune sheets in extra_tunes.tsv and sqlite/hymns.sql (hymn_tunes rows), from their spec files (2026-12-07).
usage: python3 tools/tune-sheets/register_printed.py tools/tune-sheets/printed/E326_a1.py [...]
tune code = the printed tune's scale-degree string from classicHymnsMigration/printed_tunes/alt_tunes.tsv (or TUNE in the spec)."""
import csv, os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TSV = os.path.join(ROOT, 'tools/tune-sheets/extra_tunes.tsv'); SQL = os.path.join(ROOT, 'sqlite/hymns.sql')
alt = {r['hymn']: r for r in csv.DictReader(open(os.path.join(ROOT, 'tools/classicHymnsMigration/printed_tunes/alt_tunes.tsv'), encoding='utf8'), delimiter='\t')}
rows = open(TSV, encoding='utf8').read().splitlines(); sql = open(SQL, encoding='utf8').read()
for spec in sys.argv[1:]:
    g = {'bar': lambda *a: None}; exec(open(spec, encoding='utf8').read(), g)
    hymn, sheet, name = g['HYMN'], g['SHEET'], g['NAME']
    tune = g.get('TUNE') or alt[hymn]['tune_code']
    if not any(r.startswith(hymn + '\t' + sheet + '\t') for r in rows): rows.append('\t'.join([hymn, sheet, 'alternate', '1', tune, name]))
    line = "INSERT INTO hymn_tunes VALUES('%s','%s','alternate',1,'%s','%s');" % (hymn, sheet, tune, name.replace("'", "''"))
    if "'%s','%s'," % (hymn, sheet) not in sql:
        anchor = "INSERT INTO hymn_tunes VALUES('E1340','E1340_a1'"
        i = sql.index(anchor); j = sql.index('\n', i) + 1; sql = sql[:j] + line + '\n' + sql[j:]
    print('registered', sheet, tune, name)
open(TSV, 'w', encoding='utf8').write('\n'.join(rows) + '\n'); open(SQL, 'w', encoding='utf8').write(sql)
