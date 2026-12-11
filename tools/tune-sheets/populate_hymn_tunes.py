#!/usr/bin/env python3
"""Create and populate the `hymn_tunes` table in app/src/main/assets/hymns.sqlite.

Sources (merged idempotently):
  1. Curated alternate & non-BF new tunes from tools/tune-sheets/extra_tunes.tsv
  2. All existing BF New Tunes (new_tune = 1, hymn_group = 'BF', parent_hymn set) that have a
     sheetMei/<BFid>.mei file, ordered by BF number per parent hymn.

After running with --write, export back to sqlite/hymns.sql:
  ./gradlew :sqlite:exportSql
"""
import argparse
import collections
import csv
import glob
import os
import re
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DB_PATH = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'hymns.sqlite')
MEI_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetMei')
EXTRA_TSV = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extra_tunes.tsv')

SHEET_ID_RE = re.compile(r'^[A-Z]{1,3}[0-9]+(?:_[a-z][0-9]+)?$')

DDL = """
CREATE TABLE IF NOT EXISTS "hymn_tunes" (
    "hymn_id" TEXT NOT NULL,
    "sheet" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ord" INTEGER NOT NULL,
    "tune" TEXT,
    "name" TEXT,
    PRIMARY KEY ("hymn_id", "sheet")
);
CREATE INDEX IF NOT EXISTS hymn_tunes_hymn on hymn_tunes (hymn_id, ord);
CREATE INDEX IF NOT EXISTS hymn_tunes_tune on hymn_tunes (tune);
"""


def load_extra(meis, valid_hymns):
    rows = []
    if not os.path.exists(EXTRA_TSV):
        return rows
    with open(EXTRA_TSV, encoding='utf-8', newline='') as f:
        for i, r in enumerate(csv.DictReader(f, delimiter='\t'), 2):
            hid = (r.get('hymn_id') or '').strip()
            if not hid or hid.startswith('#'):
                continue
            sheet = (r.get('sheet') or '').strip()
            kind = (r.get('kind') or '').strip()
            ord_s = (r.get('ord') or '').strip()
            tune = (r.get('tune') or '').strip() or None
            name = (r.get('name') or '').strip() or None
            if hid not in valid_hymns:
                sys.exit(f'{EXTRA_TSV}:{i}: unknown hymn_id {hid!r}')
            if sheet not in meis:
                sys.exit(f'{EXTRA_TSV}:{i}: missing sheetMei/{sheet}.mei')
            if not SHEET_ID_RE.match(sheet):
                sys.exit(f'{EXTRA_TSV}:{i}: invalid sheet id {sheet!r}')
            if kind not in ('alternate', 'new'):
                sys.exit(f'{EXTRA_TSV}:{i}: kind must be alternate or new, got {kind!r}')
            rows.append((hid, sheet, kind, int(ord_s), tune, name))
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--write', action='store_true', help='Modify app/src/main/assets/hymns.sqlite in place')
    ap.add_argument('--db', default=DB_PATH, help='Path to SQLite database')
    args = ap.parse_args()

    meis = {os.path.basename(p)[:-4] for p in glob.glob(os.path.join(MEI_DIR, '*.mei'))}
    con = sqlite3.connect(args.db)
    valid_hymns = {r[0] for r in con.execute('select _id from hymns')}

    extra = load_extra(meis, valid_hymns)
    seen = {(r[0], r[1]) for r in extra}
    max_ord = collections.defaultdict(int)
    for hid, sheet, kind, ord_, tune, name in extra:
        max_ord[(hid, kind)] = max(max_ord[(hid, kind)], ord_)

    bf_rows = []
    for bf_id, parent, tune in con.execute(
        "select _id, parent_hymn, tune from hymns "
        "where new_tune = 1 and hymn_group = 'BF' and parent_hymn is not null and parent_hymn != '' "
        "order by parent_hymn, cast(no as integer)"
    ):
        if bf_id not in meis or parent not in valid_hymns:
            continue
        if (parent, bf_id) in seen:
            continue
        seen.add((parent, bf_id))
        max_ord[(parent, 'new')] += 1
        t = (tune or '').strip() or None
        bf_rows.append((parent, bf_id, 'new', max_ord[(parent, 'new')], t, None))

    all_rows = extra + bf_rows
    parents = {r[0] for r in all_rows}
    alts = sum(1 for r in all_rows if r[2] == 'alternate')
    news = sum(1 for r in all_rows if r[2] == 'new')
    print(f'hymn_tunes: {len(all_rows)} rows across {len(parents)} parent hymns ({alts} alternate, {news} new)')

    if args.write:
        con.executescript(DDL)
        con.execute('DELETE FROM hymn_tunes')
        con.executemany(
            'INSERT INTO hymn_tunes (hymn_id, sheet, kind, ord, tune, name) VALUES (?, ?, ?, ?, ?, ?)',
            all_rows,
        )
        con.commit()
        print(f'Updated {args.db}')
    con.close()


if __name__ == '__main__':
    main()
