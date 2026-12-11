#!/usr/bin/env python3
"""Verify sheetMei, sheetLyrics, and hymns.sheet consistency (Step 1 of FEATURE_MULTIPLE_TUNES.md).

Checks:
  1. Every sheetLyrics/<id>.json names a `parent` whose sheetMei/<parent>.mei exists.
  2. Every note xml:id referenced in `syl`, `labels`, `eol`, and `dirs` exists in sheetMei/<parent>.mei.
  3. Every <note> in sheetMei/<parent>.mei that carries a verse n="1" <syl> is covered in `syl`
     (either as a syllable or 0 for held/melisma), so no head-sheet syllable leaks through.
  4. If the `hymns` table has a `sheet` column, every non-empty `hymns.sheet` points to an existing
     sheetMei/<sheet>.mei, and every sheetLyrics/<id>.json's `parent` agrees with the hymn's resolved sheet.

Usage:
  python3 tools/tune-sheets/verify.py
  python3 tools/tune-sheets/verify.py --check-mei E8 E50   # verify only lyrics pointing to these sheet(s)
"""
import argparse
import glob
import json
import os
import sqlite3
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DB_PATH = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'hymns.sqlite')
MEI_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetMei')
LYRICS_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetLyrics')

MEI_NS = 'http://www.music-encoding.org/ns/mei'
XMLID = '{http://www.w3.org/XML/1998/namespace}id'
NS = {'m': MEI_NS}


def load_mei_ids(sid, cache):
    if sid not in cache:
        path = os.path.join(MEI_DIR, f'{sid}.mei')
        if not os.path.exists(path):
            cache[sid] = None
            return None
        root = ET.parse(path).getroot()
        all_ids = set()
        note_ids = set()
        syl_ids = set()
        for el in root.iter():
            eid = el.get(XMLID)
            if not eid:
                continue
            all_ids.add(eid)
            if el.tag == '{%s}note' % MEI_NS:
                note_ids.add(eid)
                for v in el.findall('m:verse', NS):
                    if v.get('n') == '1' and v.find('m:syl', NS) is not None:
                        syl_ids.add(eid)
        cache[sid] = (all_ids, note_ids, syl_ids)
    return cache[sid]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--check-mei', nargs='*', help='Only check lyrics files pointing to these sheet id(s)')
    args = ap.parse_args()
    only = set(args.check_mei) if args.check_mei else None

    cache = {}
    errors = []
    checked = 0

    for path in sorted(glob.glob(os.path.join(LYRICS_DIR, '*.json'))):
        hid = os.path.basename(path)[:-5]
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        parent = data.get('parent')
        if only and parent not in only:
            continue
        checked += 1
        if not parent:
            errors.append(f'{hid}.json: missing parent')
            continue
        info = load_mei_ids(parent, cache)
        if info is None:
            errors.append(f'{hid}.json: parent sheet {parent}.mei does not exist')
            continue
        all_ids, note_ids, syl_ids = info
        syl_keys = set((data.get('syl') or {}).keys())
        extra = syl_keys - note_ids
        missing = syl_ids - syl_keys
        if extra:
            errors.append(f'{hid}.json -> {parent}: {len(extra)} unknown note id(s) in syl: {sorted(extra)[:5]}')
        if missing:
            errors.append(f'{hid}.json -> {parent}: {len(missing)} syllabled note(s) uncovered: {sorted(missing)[:5]}')
        for field in ('labels', 'eol'):
            if field in data:
                keys = set(data[field].keys() if isinstance(data[field], dict) else data[field])
                bad = keys - note_ids
                if bad:
                    errors.append(f'{hid}.json -> {parent}: unknown note id(s) in {field}: {sorted(bad)[:5]}')
        if 'dirs' in data:
            bad = set(data['dirs'].keys()) - all_ids
            if bad:
                errors.append(f'{hid}.json -> {parent}: unknown id(s) in dirs: {sorted(bad)[:5]}')

    # Check hymns.sheet and hymn_tunes tables if present
    if not only and os.path.exists(DB_PATH):
        con = sqlite3.connect(DB_PATH)
        meis = {os.path.basename(p)[:-4] for p in glob.glob(os.path.join(MEI_DIR, '*.mei'))}
        tables = {r[0] for r in con.execute("select name from sqlite_master where type='table'")}
        cols = {r[1] for r in con.execute('pragma table_info(hymns)')}
        if 'sheet' in cols:
            sheet_map = {}
            for hid, sh in con.execute("select _id, sheet from hymns where sheet is not null and sheet != ''"):
                sheet_map[hid] = sh
                if sh not in meis:
                    errors.append(f'DB hymns.sheet: {hid} -> {sh}.mei does not exist')
            for path in sorted(glob.glob(os.path.join(LYRICS_DIR, '*.json'))):
                hid = os.path.basename(path)[:-5]
                if hid in sheet_map:
                    with open(path, encoding='utf-8') as f:
                        parent = json.load(f).get('parent')
                    if parent != sheet_map[hid]:
                        errors.append(f'{hid}.json parent={parent} != DB hymns.sheet={sheet_map[hid]}')
        # a words file must fit the sheet its hymn really shows: a hymn without a sheet of its own shows its parent's
        # (the first one up the parent chain). A words file fitted to another sheet puts words on notes it does not have.
        parent_of = dict(con.execute("select _id, parent_hymn from hymns"))
        info = {r[0]: ((r[1] or '').strip(), r[2]) for r in con.execute("select _id, tune, new_tune from hymns")}

        def own_tune(hid):
            # a child with another tune (or a New Tune of an old hymn) does not show its parent's sheet; the app finds one
            par = parent_of.get(hid)
            if par not in info:
                return False
            (a, an), (b, bn) = info[hid], info[par]
            if an == 1 and bn != 1:
                return True
            return bool(a and b and a != '0' and b != '0' and a != b and not a.startswith(b) and not b.startswith(a))
        mei_ids = {}
        for path in sorted(glob.glob(os.path.join(LYRICS_DIR, '*.json'))):
            hid = os.path.basename(path)[:-5]
            with open(path, encoding='utf-8') as f:
                data = json.load(f)
            if data.get('alt') or hid in meis or hid not in parent_of or own_tune(hid):
                continue
            shown, seen = parent_of.get(hid), set()
            while shown and shown not in meis and shown not in seen:
                seen.add(shown)
                shown = parent_of.get(shown)
            if not shown or shown not in meis or shown == data.get('parent'):
                continue
            loaded = load_mei_ids(shown, mei_ids)
            ids = loaded[0] if loaded else None
            fields = list(data.get('syl', {})) + list(data.get('syl2', {}))
            missing = [i for i in fields if ids is not None and i not in ids]
            if missing:
                errors.append(f'{hid}.json is fitted to {data.get("parent")} but the hymn shows {shown}.mei: '
                              f'{len(missing)} note id(s) missing there, e.g. {missing[:2]}')
        if 'hymn_tunes' in tables:
            hymn_ids = {r[0] for r in con.execute('select _id from hymns')}
            ht_count = 0
            for hid, sh, kind, ord_, tune in con.execute('select hymn_id, sheet, kind, ord, tune from hymn_tunes'):
                ht_count += 1
                if hid not in hymn_ids:
                    errors.append(f'DB hymn_tunes: unknown hymn_id {hid}')
                if sh not in meis:
                    errors.append(f'DB hymn_tunes: {hid} -> {sh}.mei does not exist')
                if kind not in ('alternate', 'new'):
                    errors.append(f'DB hymn_tunes: {hid}/{sh} invalid kind {kind!r}')
            print(f'Checked {ht_count} hymn_tunes rows')
        con.close()

    print(f'Checked {checked} sheetLyrics files; errors: {len(errors)}')
    for e in errors[:50]:
        print('  ERROR:', e)
    if len(errors) > 50:
        print(f'  ... and {len(errors) - 50} more')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
