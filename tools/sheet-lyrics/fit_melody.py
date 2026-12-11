#!/usr/bin/env python3
"""Puts a Chinese hymn's words on the English four-part sheet it shares its tune with, by matching the two melodies.

  python3 tools/sheet-lyrics/fit_melody.py --lead lead.mei --hymn C27 [--sheet E29] [--write]

lead.mei is a lead sheet of the Chinese hymn (one staff, the Chinese words under the notes: the tune as the Chinese
hymn sings it). The tool reads the melody of the English sheet (first layer of its first staff) and of the lead sheet as
a row of notes (tied notes are one), compares the steps from note to note (so a different key does not matter) and puts
each Chinese syllable on the English note that sounds at the same place. English notes that start a syllable where the
Chinese holds the note get a hold (0). Writes sheetLyrics/<hymn>.json and, for the simplified twin (--twin Z27), its
converted copy. It refuses (nothing written) when a Chinese syllable cannot be placed or two fall on one note: then the
melodies differ (a repeated phrase, other notes) and the hymn keeps its own lead sheet.

Needs HYMNS_DB (a database built from sqlite/hymns.sql) for the title, the category and the other stanzas."""
import argparse, difflib, json, os, sqlite3, sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(ROOT, 'app/src/main/assets')
DB = os.environ.get('HYMNS_DB') or os.path.join(ASSETS, 'hymns.sqlite')
X = '{http://www.music-encoding.org/ns/mei}'
ID = '{http://www.w3.org/XML/1998/namespace}id'
PN = 'cdefgab'


def events(path):
    """[(first note id, diatonic step, syllable or None)] of the melody; a tied note continues the one before"""
    root = ET.parse(path).getroot()
    tied = {t.get('endid').lstrip('#') for t in root.iter(X + 'tie') if t.get('endid')}
    out = []
    for m in root.iter(X + 'measure'):
        for st in m.findall(X + 'staff'):
            if st.get('n') != '1':
                continue
            for ly in st.findall(X + 'layer'):
                if ly.get('n') != '1':
                    continue
                for n in ly.iter(X + 'note'):
                    if n.get('grace') or (n.get(ID) in tied and out):
                        continue
                    s = n.find('.//' + X + 'syl')
                    out.append((n.get(ID), int(n.get('oct')) * 7 + PN.index(n.get('pname')), s.text if s is not None else None))
    return out


def match(lead, eng):
    dl = [lead[i + 1][1] - lead[i][1] for i in range(len(lead) - 1)]
    de = [eng[i + 1][1] - eng[i][1] for i in range(len(eng) - 1)]
    mp = {}
    for a, b, n in difflib.SequenceMatcher(None, dl, de, autojunk=False).get_matching_blocks():
        for k in range(n + 1):
            if a + k < len(lead) and b + k < len(eng):
                mp[a + k] = b + k
    return mp


def words(db, hid, sheet_parent, syl):
    r = db.execute('select first_stanza_line, main_category, sub_category from hymns where _id=?', (hid,)).fetchone()
    st = db.execute('select no, text from stanza where parent_hymn=? order by n_order', (hid,)).fetchall()
    return dict(hymn=hid, parent=sheet_parent, quality='hand', adjust=dict(hold=0, merge=0), title=r[0],
                subtitle='%s－%s' % (r[1], r[2]) if r[2] else r[1], syl=syl,
                verses=[dict(label=n if n.endswith('.') else n + '.', lines=[l for l in t.split('<br/>') if l.strip()])
                        for n, t in st[1:]])


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--lead', required=True)
    ap.add_argument('--hymn', required=True)
    ap.add_argument('--sheet', help='the English sheet (default: the nearest forebear of the hymn that has one)')
    ap.add_argument('--twin', help='the simplified twin (Z27 for C27): gets the converted overlay too')
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()
    db = sqlite3.connect(DB)
    sheet = a.sheet
    if not sheet:
        cur = db.execute('select parent_hymn from hymns where _id=?', (a.hymn,)).fetchone()[0]
        while cur and not os.path.exists(os.path.join(ASSETS, 'sheetMei', cur + '.mei')):
            r = db.execute('select parent_hymn from hymns where _id=?', (cur,)).fetchone()
            cur = r[0] if r else None
        sheet = cur
    if not sheet:
        sys.exit('no English sheet to fit on')
    lead = events(a.lead)
    eng = events(os.path.join(ASSETS, 'sheetMei', sheet + '.mei'))
    mp = match(lead, eng)
    unplaced = [e[2] for i, e in enumerate(lead) if e[2] and i not in mp]
    syl, dup = {}, 0
    for i, (nid, step, text) in enumerate(lead):
        if text and i in mp:
            k = eng[mp[i]][0]
            dup += k in syl
            syl[k] = syl.get(k, '') + text
    print('%s on %s: %d melody notes against %d, %d syllables, %d unplaced, %d doubled' %
          (a.hymn, sheet, len(lead), len(eng), sum(1 for e in lead if e[2]), len(unplaced), dup))
    if unplaced or dup:
        sys.exit('the melodies differ: keep the lead sheet (unplaced: %s)' % ''.join(unplaced))
    root = ET.parse(os.path.join(ASSETS, 'sheetMei', sheet + '.mei')).getroot()
    for n in root.iter(X + 'note'):
        if n.find('.//' + X + 'syl') is not None and n.get(ID) not in syl:
            syl[n.get(ID)] = 0       # the English syllable's note is held over by the Chinese
    out = {a.hymn: words(db, a.hymn, sheet, syl)}
    if a.twin:
        import opencc
        cv = opencc.OpenCC('t2s')
        simple = lambda t: ''.join(c if c in '著藉' else cv.convert(c) for c in t)
        out[a.twin] = words(db, a.twin, sheet, {k: (simple(v) if v else v) for k, v in syl.items()})
    if a.write:
        for h, d in out.items():
            with open(os.path.join(ASSETS, 'sheetLyrics', h + '.json'), 'w', encoding='utf8') as f:
                json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
            print('wrote sheetLyrics/%s.json' % h)


if __name__ == '__main__':
    main()
