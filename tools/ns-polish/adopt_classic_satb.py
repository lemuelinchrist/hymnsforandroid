#!/usr/bin/env python3
"""Upgrade NS hymns sharing a tune with Classic English 4-part SATB hymns (E1–E1360).

Copies the donor E* four-part MEI sheet (all four voices, Original + Medium chords, hands
metadata) into app/src/main/assets/sheetMei/NS<n>.mei, swaps in the NS hymn's title/subtitle
and <back> verses, aligns the NS verse-1 syllables onto the donor soprano notes by key-invariant
melody-step matching, cleans conflicting slurs/chorus markers, remaps any sheetLyrics/*.json
overlays pointing to the NS hymn, and removes the now-redundant lead-sheet Hard/Medium txt files.

Only adopts sheets with a 100% lossless syllable fit (0 unplaced syllables, 0 collisions, every word on its beat, see
`word_drift`). A word that fell on the second of two repeated notes goes back to the first (`settle_words`).

The lead sheets are read from BASE_REV, the last version that had them; a sheet that has four voices already is left alone
(some were corrected by hand after the fit) unless its hymn is named on the command line.

Usage:
  python3 tools/ns-polish/adopt_classic_satb.py [--write] [NS1 NS151 ...]
"""
import difflib
import io
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile
import xml.etree.ElementTree as ET
from fractions import Fraction as F

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MEI_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetMei')
SL_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetLyrics')
HARD_DIR = os.path.join(HERE, 'hard')
MED_DIR = os.path.join(HERE, 'medium')

X = '{http://www.music-encoding.org/ns/mei}'
ID = '{http://www.w3.org/XML/1998/namespace}id'
PN = 'cdefgab'
BASE_REV = 'v5.16'


def load_master_meis(group: str = 'NS') -> dict[str, str]:
    out = {}
    rev = 'v5.17' if group == 'BF' else BASE_REV
    r = subprocess.run(
        ['git', 'archive', rev, '--', 'app/src/main/assets/sheetMei'],
        capture_output=True, cwd=ROOT, check=True,
    )
    pat = re.compile(rf'^{re.escape(group)}\d.*\.mei$')
    with tarfile.open(fileobj=io.BytesIO(r.stdout), mode='r:') as tf:
        for mem in tf.getmembers():
            base = os.path.basename(mem.name)
            if pat.match(base):
                f = tf.extractfile(mem)
                if f:
                    xml = f.read().decode('utf8')
                    if '<identifier type="kind">chords</identifier>' not in xml:
                        out[base[:-4]] = xml
    return out


def parse_soprano(xml_str: str):
    """Return (ks, has_chorus, [(nid, step, verses_xml_list, has_c_label)]). Tied continuations skipped."""
    root = ET.fromstring(xml_str)
    sd = root.find('.//' + X + 'scoreDef')
    ks = sd.get('key.sig', '0') if sd is not None else '0'
    tied = {t.get('endid').lstrip('#') for t in root.iter(X + 'tie') if t.get('endid')}
    has_chorus = bool(re.search(r'<label>\(C\)</label>|<dir\b[^>]*>.*?Chorus.*?</dir>', xml_str, re.I | re.S))

    # Extract raw <verse ...>...</verse> strings keyed by note xml:id so exact formatting/attributes survive
    note_verses: dict[str, list[str]] = {}
    for nm in re.finditer(r'<note\b([^>]*?)(?:/>|>(.*?)</note>)', xml_str, re.S):
        idm = re.search(r'xml:id="([^"]+)"', nm.group(1))
        if not idm or not nm.group(2):
            continue
        vs = re.findall(r'<verse\b[^>]*>.*?</verse>', nm.group(2), re.S)
        # Strip any old eol="1" so mark_lines.py marks fresh line ends cleanly
        vs = [re.sub(r'\s+eol="1"', '', v) for v in vs]
        if vs:
            note_verses[idm.group(1)] = vs

    events = []
    for m in root.iter(X + 'measure'):
        for st in m.findall(X + 'staff'):
            if st.get('n', '1') != '1':
                continue
            for ly in st.findall(X + 'layer'):
                if ly.get('n', '1') != '1':
                    continue
                for n in ly.iter(X + 'note'):
                    if n.get('grace'):
                        continue
                    nid = n.get(ID)
                    vs = note_verses.get(nid, [])
                    if nid in tied and events and not vs:      # (a tie with a syllable on its end is sung: a note of its own)
                        continue
                    step = int(n.get('oct')) * 7 + PN.index(n.get('pname'))
                    has_c = any('<label>(C)</label>' in v for v in vs)
                    events.append((nid, step, vs, has_c))
    return ks, has_chorus, events


def align_events(lead, eng):
    """Return (mapping {lead_idx: eng_idx}, unplaced_syls, collisions) for lossless 1-to-1 syllable fit."""
    dl = [lead[i + 1][1] - lead[i][1] for i in range(len(lead) - 1)]
    de = [eng[i + 1][1] - eng[i][1] for i in range(len(eng) - 1)]
    sm = difflib.SequenceMatcher(None, dl, de, autojunk=False)
    mp: dict[int, int] = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n + 1):
            if a + k < len(lead) and b + k < len(eng):
                mp[a + k] = b + k

    def eval_map(m):
        used = {}
        unp = coll = 0
        for i, (_, _, vs, _) in enumerate(lead):
            if not vs:
                continue
            if i not in m:
                unp += 1
            else:
                tgt = m[i]
                if tgt in used:
                    coll += 1
                used[tgt] = i
        return unp, coll

    unp, coll = eval_map(mp)
    if unp == 0 and coll == 0:
        return mp, 0, 0

    # If exact same number of melody notes and high step similarity (>= 0.90), direct 1:1 note mapping is exact
    if len(lead) == len(eng) and sm.ratio() >= 0.90:
        direct = {i: i for i in range(len(lead))}
        return direct, 0, 0

    # If exact same number of syllable-bearing notes and high melody similarity (>= 0.90), map syllable slots 1:1
    l_syl = [i for i, x in enumerate(lead) if x[2]]
    e_syl = [i for i, x in enumerate(eng) if x[2]]
    if len(l_syl) == len(e_syl) and len(l_syl) > 0 and sm.ratio() >= 0.90:
        slot_mp = {li: ei for li, ei in zip(l_syl, e_syl)}
        return slot_mp, 0, 0

    return mp, unp, coll


def build_adopted_mei(ns_xml: str, e_xml: str, lead, eng, mp: dict[int, int], ns_has_chorus: bool) -> tuple[str, dict[str, str]]:
    """Copy 4-part E MEI with NS head, <back>, and mapped soprano syllables. Returns (new_xml, old_nid -> new_nid)."""
    # 1. Swap <meiHead> preserving donor E's hands / requiredFermata / parts identifiers
    ns_head = re.search(r'<meiHead>.*?</meiHead>', ns_xml, re.S).group(0)
    e_head = re.search(r'<meiHead>.*?</meiHead>', e_xml, re.S).group(0)
    extra_ids = ''.join(re.findall(r'<identifier type="(?:hands|requiredFermata|parts)">.*?</identifier>', e_head))
    # Strip any pre-existing hands/requiredFermata/parts from ns_head before inserting donor's
    ns_head = re.sub(r'<identifier type="(?:hands|requiredFermata|parts)">.*?</identifier>', '', ns_head)
    ns_head = ns_head.replace('</pubStmt>', extra_ids + '</pubStmt>', 1)
    out = e_xml.replace(e_head, ns_head, 1)

    # 2. Swap <back> (stanzas 2, 3, ...) from NS
    ns_back = re.search(r'<back>.*?</back>', ns_xml, re.S)
    out = re.sub(r'\s*<back>.*?</back>', '', out, flags=re.S)
    if ns_back:
        out = out.replace('</body>', '</body>\n' + ns_back.group(0), 1)

    # 3. Map target E soprano note id -> verses list, and build old_ns_nid -> new_e_nid map
    nid_to_verses: dict[str, list[str]] = {}
    old_to_new: dict[str, str] = {}
    chorus_target_nid: str | None = None
    for li, ei in mp.items():
        old_nid, _, vs, has_c = lead[li]
        new_nid = eng[ei][0]
        old_to_new[old_nid] = new_nid
        if vs:
            nid_to_verses[new_nid] = vs
            if has_c and chorus_target_nid is None:
                chorus_target_nid = new_nid

    # 4. Replace soprano (<staff n="1"><layer n="1">) verses
    def fix_note(m):
        full = m.group(0)
        idm = re.search(r'xml:id="([^"]+)"', full)
        if not idm:
            return full
        nid = idm.group(1)
        # Remove existing <verse> elements inside this note
        cleaned = re.sub(r'\s*<verse\b[^>]*>.*?</verse>', '', full, flags=re.S)
        vs = nid_to_verses.get(nid)
        if not vs:
            # Collapse empty <note ...></note> to <note .../>
            if re.match(r'^<note\b[^>]*>\s*</note>$', cleaned):
                return re.sub(r'>\s*</note>$', '/>', cleaned)
            return cleaned
        vs_block = '\n' + '\n'.join(vs)
        if cleaned.endswith('/>'):
            return cleaned[:-2] + '>' + vs_block + '</note>'
        return cleaned[:-len('</note>')] + vs_block + '</note>'

    def fix_layer(m):
        return re.sub(r'<note\b[^>]*?(?:/>|>.*?</note>)', fix_note, m.group(0), flags=re.S)

    out = re.sub(r'(?<=<staff n="1">)\s*<layer n="1">.*?</layer>', fix_layer, out, flags=re.S)

    # 5. Drop any donor <slur> on staff 1 whose startid and endid BOTH carry syllables now
    def fix_slur(m):
        tag = m.group(0)
        if 'staff="2"' in tag:
            return tag
        sm = re.search(r'startid="#([^"]+)"', tag)
        em = re.search(r'endid="#([^"]+)"', tag)
        if sm and em and sm.group(1) in nid_to_verses and em.group(1) in nid_to_verses:
            return ''
        return tag

    out = re.sub(r'\s*<slur\b[^>]*/?>', fix_slur, out)

    # 6. Align Chorus box <dir> with NS chorus presence
    has_e_chorus_dir = bool(re.search(r'<dir\b[^>]*>.*?Chorus.*?</dir>', out, re.I | re.S))
    if not ns_has_chorus and has_e_chorus_dir:
        out = re.sub(r'\s*<dir\b[^>]*>.*?Chorus.*?</dir>', '', out, flags=re.I | re.S)
    elif ns_has_chorus and not has_e_chorus_dir and chorus_target_nid:
        # Insert boxed Chorus <dir> in the measure containing chorus_target_nid
        dir_tag = f'\n<dir startid="#{chorus_target_nid}" place="above" staff="1"><rend rend="box" fontweight="bold">Chorus</rend></dir>'
        out = re.sub(
            rf'(<measure\b[^>]*>(?:(?!</measure>).)*?xml:id="{re.escape(chorus_target_nid)}"(?:(?!</measure>).)*?)(</measure>)',
            rf'\1{dir_tag}\2',
            out, count=1, flags=re.S,
        )

    return out, old_to_new


def soprano_bars(xml: str):
    """Per bar the first voice's notes and rests: [onset as a fraction of the bar's meter, length, step or None, id, words]."""
    root = ET.fromstring(xml)
    sd = root.find('.//' + X + 'scoreDef')
    whole = F(int(sd.get('meter.count')), int(sd.get('meter.unit')))
    bars = []
    for m in root.iter(X + 'measure'):
        row, pos = [], F(0)

        def walk(e, scale):
            nonlocal pos
            for c in e:
                g = c.tag[len(X):]
                if g == 'tuplet':
                    walk(c, scale * F(int(c.get('numbase')), int(c.get('num'))))
                elif g == 'beam':
                    walk(c, scale)
                elif g in ('note', 'rest', 'space') and not c.get('grace'):
                    ln = F(1, int(c.get('dur'))) * (2 - F(1, 2 ** int(c.get('dots', '0')))) * scale
                    step = int(c.get('oct')) * 7 + PN.index(c.get('pname')) if g == 'note' else None
                    words = {v.get('n'): ''.join(''.join(s.itertext()) for s in v.findall(X + 'syl')).strip('\u2800 ')
                             for v in c.findall(X + 'verse')}
                    row.append([pos / whole, ln / whole, step, c.get(ID), {k: w for k, w in words.items() if w}])
                    pos += ln

        staff = next(s for s in m.findall(X + 'staff') if s.get('n', '1') == '1')
        walk(staff.find(X + 'layer'), F(1))
        bars.append(row)
    return bars


def settle_words(xml: str, lead_xml: str) -> tuple[str, dict[str, str]]:
    """A word that stands on the second of two notes of one pitch, while the lead sheet sings it where the first one starts,
    goes to the first, and the second is tied to it. Returns (xml, {note the words left: note they are on now})."""
    new, lead = soprano_bars(xml), soprano_bars(lead_xml)
    moved: dict[str, str] = {}
    if len(new) != len(lead):
        return xml, moved
    for row, was in zip(new, lead):
        starts = {(r[0], w) for r in was for w in r[4].values()}
        for a, b in zip(row, row[1:]):
            if a[2] is None or a[2] != b[2] or a[4] or not b[4]:
                continue
            if any((a[0], w) in starts and (b[0], w) not in starts for w in b[4].values()):
                xml = move_words(xml, b[3], a[3])
                moved[b[3]] = a[3]
    return xml, moved


def note_tag(xml: str, nid: str):
    return re.search(rf'<note\b[^>]*xml:id="{re.escape(nid)}"[^>]*?(?:/>|>.*?</note>)', xml, re.S)


def move_words(xml: str, src: str, dst: str) -> str:
    """The verses of note `src` go to the note `dst` just before it (one pitch), and the two are tied."""
    m = note_tag(xml, src)
    verses = re.findall(r'\s*<verse\b[^>]*>.*?</verse>', m.group(0), re.S)
    bare = m.group(0)
    for v in verses:
        bare = bare.replace(v, '', 1)
    bare = re.sub(r'>\s*</note>$', '/>', bare)
    xml = xml[:m.start()] + bare + xml[m.end():]
    d = note_tag(xml, dst)
    tag = d.group(0)
    tag = tag[:-2] + '>' + ''.join(verses) + '</note>' if tag.endswith('/>') else tag[:-7] + ''.join(verses) + '</note>'
    xml = xml[:d.start()] + tag + xml[d.end():]
    return tie_notes(xml, dst, src)


def tie_notes(xml: str, a: str, b: str) -> str:
    """Tie note a to note b, written in a's bar; a slur between the two is taken out."""
    xml = re.sub(rf'\s*<slur\b(?=[^>]*startid="#{re.escape(a)}")(?=[^>]*endid="#{re.escape(b)}")[^>]*/>', '', xml)
    end = xml.index('</measure>', note_tag(xml, a).start())
    return xml[:end] + f'<tie startid="#{a}" endid="#{b}"/>\n' + xml[end:]


def word_drift(xml: str, lead_xml: str, most: F = F(1, 6)) -> list[str]:
    """The words of verse 1 that are missing, or not where the lead sheet sings them (further off than `most` of a bar: a
    classic tune's own rhythm may differ a little, a fit that slipped by a note does not come back)."""
    def words(s):
        return [(i + float(r[0]), r[4]['1']) for i, row in enumerate(soprano_bars(s)) for r in row if '1' in r[4]]
    new, lead = words(xml), words(lead_xml)
    if [w for _, w in new] != [w for _, w in lead]:
        return [f'{len(lead)} words, {len(new)} in the new sheet']
    if len(soprano_bars(xml)) != len(soprano_bars(lead_xml)):
        return []
    return [f'bar {int(b) + 1} {w}' for (a, w), (b, _) in zip(lead, new) if abs(a - b) > most]


def remap_overlays(ns_hid: str, old_to_new: dict[str, str], valid_e_nids: set[str], write: bool) -> list[str]:
    updated = []
    for fn in sorted(os.listdir(SL_DIR)):
        if not fn.endswith('.json'):
            continue
        p = os.path.join(SL_DIR, fn)
        d = json.load(open(p, encoding='utf8'))
        if d.get('parent') != ns_hid:
            continue
        new_syl = {}
        missing = []
        for old_k, val in d.get('syl', {}).items():
            nk = old_to_new.get(old_k)
            if nk and nk in valid_e_nids:
                new_syl[nk] = val
            else:
                missing.append(old_k)
        if missing:
            raise ValueError(f'Overlay {fn} on {ns_hid}: unmapped note IDs {missing}')
        d['syl'] = new_syl
        if write:
            with open(p, 'w', encoding='utf8') as f:
                json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
        updated.append(fn[:-5])
    return updated


def main():
    write = '--write' in sys.argv
    group = 'NS'
    only_ids = set()
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == '--group' and i + 1 < len(args):
            group = args[i + 1]
            i += 2
        elif args[i].startswith('-'):
            i += 1
        else:
            only_ids.add(args[i])
            i += 1

    db = sqlite3.connect(':memory:')
    db.executescript(open(os.path.join(ROOT, 'sqlite', 'hymns.sql'), encoding='utf8').read())

    master_src = load_master_meis(group)

    # Load all 4-part Classic English (E1-E1360) sheets indexed by tune code
    e_by_tune: dict[str, list[tuple[str, str, str, bool, list]]] = {}
    for hid, no, tune in db.execute(
        "SELECT _id, no, ifnull(tune,'') FROM hymns WHERE hymn_group='E' AND ifnull(tune,'') != '' ORDER BY CAST(no AS INTEGER)"
    ):
        if not (str(no).isdigit() and int(no) <= 1360):
            continue
        p = os.path.join(MEI_DIR, hid + '.mei')
        if not os.path.exists(p):
            continue
        xml = open(p, encoding='utf8').read()
        if 'staff n="2"' not in xml:
            continue
        ks, has_ch, evs = parse_soprano(xml)
        e_by_tune.setdefault(tune, []).append((hid, xml, ks, has_ch, evs))

    adopted = []
    skipped = []
    remapped_overlays = []

    for hid, tune in db.execute(
        "SELECT _id, ifnull(tune,'') FROM hymns WHERE hymn_group=? AND ifnull(tune,'') != '' ORDER BY CAST(no AS INTEGER)",
        (group,),
    ):
        if only_ids and hid not in only_ids:
            continue
        if tune not in e_by_tune or hid not in master_src:
            continue
        if not only_ids and 'staff n="2"' in open(os.path.join(MEI_DIR, hid + '.mei'), encoding='utf8').read():
            continue
        ns_xml = master_src[hid]
        n_ks, n_ch, lead = parse_soprano(ns_xml)

        best = None
        for eid, e_xml, e_ks, e_ch, eng in e_by_tune[tune]:
            mp, unp, coll = align_events(lead, eng)
            score = (
                unp + coll,
                0 if n_ch == e_ch else 1,
                0 if n_ks == e_ks else 1,
                abs(len(lead) - len(eng)),
            )
            if best is None or score < best[0]:
                best = (score, eid, e_xml, e_ks, eng, mp, unp, coll)

        _, eid, e_xml, e_ks, eng, mp, unp, coll = best
        if unp > 0 or coll > 0:
            if write:
                mp_path = os.path.join(MEI_DIR, hid + '.mei')
                s = open(mp_path, encoding='utf8').read()
                tag = '<identifier type="hands">dynamic/chorale/half rh=1:beat</identifier>'
                if 'type="hands"' not in s:
                    s = s.replace('</pubStmt>', tag + '</pubStmt>', 1)
                    with open(mp_path, 'w', encoding='utf8') as f:
                        f.write(s)
            skipped.append((hid, eid, unp, coll, len(lead), len(eng)))
            continue

        new_xml, old_to_new = build_adopted_mei(ns_xml, e_xml, lead, eng, mp, n_ch)
        new_xml, moved = settle_words(new_xml, ns_xml)
        old_to_new = {k: moved.get(v, v) for k, v in old_to_new.items()}
        drift = word_drift(new_xml, ns_xml)
        if drift:
            skipped.append((hid, eid, 'words off their beat', drift[:4], len(lead), len(eng)))
            continue
        # Validate XML well-formedness immediately
        root_check = ET.fromstring(new_xml)
        valid_e_nids = {n.get(ID) for n in root_check.iter(X + 'note') if n.get(ID)}

        ov = remap_overlays(hid, old_to_new, valid_e_nids, write=write)
        remapped_overlays.extend((hid, o) for o in ov)

        if write:
            with open(os.path.join(MEI_DIR, hid + '.mei'), 'w', encoding='utf8') as f:
                f.write(new_xml)
            for d in (HARD_DIR, MED_DIR):
                fp = os.path.join(d, hid + '.txt')
                if os.path.exists(fp):
                    os.remove(fp)

        adopted.append((hid, eid, n_ks, e_ks))

    print(f'Adopted 4-part Classic E SATB sheets: {len(adopted)} {group} hymns (remapped {len(remapped_overlays)} overlays: {remapped_overlays})')
    print(f'Skipped (kept as lead sheet due to syllable/repeat diff): {len(skipped)}')
    for row in skipped:
        print('  SKIP:', row)
    key_changes = [(h, e, nk, ek) for h, e, nk, ek in adopted if nk != ek]
    if key_changes:
        print(f'Key adopted from E donor ({len(key_changes)}): {key_changes}')

    if write and adopted:
        hids = [h for h, _, _, _ in adopted]
        r = subprocess.run(
            [sys.executable, os.path.join(ROOT, 'tools', 'sheet-lines', 'mark_lines.py'), '--write'] + hids,
            capture_output=True, text=True, cwd=ROOT,
        )
        print('mark_lines:', r.stdout.strip(), r.stderr.strip())


if __name__ == '__main__':
    main()
