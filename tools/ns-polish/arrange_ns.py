#!/usr/bin/env python3
"""NS lead-sheet Hard + Medium chord arranger, Medium deriver, and MEI injector.

Workflow:
  python3 tools/ns-polish/arrange_ns.py draft [--all | NS3 NS11 ...]   # draft Hard & Medium files
  python3 tools/ns-polish/arrange_ns.py derive [--all | NS3 NS11 ...]  # re-derive Medium from Original + Hard
  python3 tools/ns-polish/arrange_ns.py apply [--all | NS3 NS11 ...]   # write Medium (<harm>) + Hard (<harm type="hard">) into sheetMei
  python3 tools/ns-polish/arrange_ns.py medium [--dry-run] BF680 ...   # clean Medium polish (Pachelbel + 1st/2nd triad inversions, live Hard)
  python3 tools/ns-polish/arrange_ns.py check [--all | NS3 NS11 ...]   # validate chords, clashes, and music.js parsing
  python3 tools/ns-polish/arrange_ns.py view NS11                      # bar-by-bar inspection

Hand-crafted files: any hard/<id>.txt or medium/<id>.txt whose first line does NOT start with
`# <id>: draft` is treated as hand-crafted and never overwritten by `draft` or `derive`.
"""
import io
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MEI_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetMei')
HARD_DIR = os.path.join(HERE, 'hard')
MED_DIR = os.path.join(HERE, 'medium')
ORIG_DIR = os.path.join(HERE, 'orig')     # the original chords of sheets newer than BASE_REV (written by `draft`)
BASE_REV = 'v5.16'                        # last version whose NS/CH lead sheets had their original chords
BASE_REVS = (
    ('v5.16', re.compile(r'^(?:NS|CH)\d')),
    ('v5.17', re.compile(r'^BF\d')),
)

sys.path.insert(0, HERE)
from ns_music import (  # noqa: E402
    Bar, Chord, Sheet, chord_fits_cleanly, load_mei, melody_clash_score, parse_chord, span_notes,
)

_BASE_CACHE: dict[str, list[list[tuple[float, str]]]] | None = None


def all_group_ids(group: str = 'NS') -> list[str]:
    """Return all non-voiced melody lead-sheet MEI IDs for a hymn group (e.g. NS, CH, BF)."""
    pat = re.compile(rf'^{re.escape(group)}\d.*\.mei$')
    ids = []
    for f in os.listdir(MEI_DIR):
        if not pat.match(f):
            continue
        xml = open(os.path.join(MEI_DIR, f), encoding='utf8').read()
        if 'staff n="2"' in xml or '<identifier type="kind">chords</identifier>' in xml:
            continue
        ids.append(f[:-4])
    def sort_key(h):
        m = re.match(rf'^{re.escape(group)}(\d+)(.*)$', h)
        return (int(m.group(1)) if m else 999999, m.group(2) if m else h)
    return sorted(ids, key=sort_key)


def all_ns_ids() -> list[str]:
    return all_group_ids('NS')


def load_orig_sheet(hid: str) -> Sheet:
    return load_mei(os.path.join(MEI_DIR, hid + '.mei'), hid)


def _extract_harms(xml: str) -> list[list[tuple[float, str]]]:
    out = []
    for m in re.finditer(r'<measure\b.*?</measure>', xml, re.S):
        hs = []
        for a, t in re.findall(r'<harm([^>]*)>([^<]*)</harm>', m.group(0)):
            if 'type=' in a:
                continue
            tm = re.search(r'tstamp="([\d.]+)"', a)
            hs.append((round(float(tm.group(1)), 3) if tm else 1.0, t.strip()))
        hs.sort(key=lambda x: x[0])
        out.append(hs)
    return out


def load_all_base_chords() -> dict[str, list[list[tuple[float, str]]]]:
    """Read all original NS/CH (v5.16) and BF (v5.17) chords from git archive."""
    global _BASE_CACHE
    if _BASE_CACHE is not None:
        return _BASE_CACHE
    cache: dict[str, list[list[tuple[float, str]]]] = {}
    for rev, pat in BASE_REVS:
        r = subprocess.run(
            ['git', 'archive', rev, '--', 'app/src/main/assets/sheetMei'],
            capture_output=True, cwd=ROOT,
        )
        if r.returncode != 0:
            sys.exit(f'Cannot read the original chords from {rev} (git fetch --tags?): {r.stderr.decode()[:200]}')
        if r.stdout:
            with tarfile.open(fileobj=io.BytesIO(r.stdout), mode='r:') as tf:
                for mem in tf.getmembers():
                    base = os.path.basename(mem.name)
                    if base.endswith('.mei') and pat.match(base):
                        f = tf.extractfile(mem)
                        if f:
                            cache[base[:-4]] = _extract_harms(f.read().decode('utf8'))
    _BASE_CACHE = cache
    return cache


def get_base_chords(hid: str, sheet: Sheet) -> list[list[tuple[float, str]]]:
    path = os.path.join(ORIG_DIR, hid + '.txt')
    if os.path.exists(path):
        return read_chord_file(path, len(sheet.bars))
    base = load_all_base_chords().get(hid)
    if base is not None and len(base) == len(sheet.bars):
        return base
    if any(b.hard_chords for b in sheet.bars):
        raise SystemExit(f'{hid}: its original chords are not in {BASE_REV} nor in orig/{hid}.txt; the sheet now has Medium chords')
    return [b.chords for b in sheet.bars]


# ------------------------------------------------------------------ file I/O

def is_handmade(path: str) -> bool:
    if not os.path.exists(path):
        return False
    first = open(path, encoding='utf8').readline().strip()
    return not bool(re.match(r'^#\s*\S+:\s*draft\b', first))


def write_chord_file(path: str, header: str, bars_chords: list[list[tuple[float, str]]]):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    lines = [header]
    for i, cs in enumerate(bars_chords, 1):
        if cs:
            parts = ', '.join(f'{t:g} {c}' for t, c in cs)
            lines.append(f'{i}: {parts}')
    with open(path, 'w', encoding='utf8') as f:
        f.write('\n'.join(lines) + '\n')


def read_chord_file(path: str, n_bars: int) -> list[list[tuple[float, str]]]:
    out: list[list[tuple[float, str]]] = [[] for _ in range(n_bars)]
    for raw in open(path, encoding='utf8'):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        m = re.match(r'^(\d+):\s*(.*)$', line)
        if not m:
            continue
        bi = int(m.group(1)) - 1
        if 0 <= bi < n_bars:
            cs = []
            for item in m.group(2).split(','):
                item = item.strip()
                if not item:
                    continue
                im = re.match(r'^([\d.]+)\s+(.+)$', item)
                if im:
                    cs.append((round(float(im.group(1)), 3), im.group(2).strip()))
            cs.sort(key=lambda x: x[0])
            out[bi] = cs
    return out


# ------------------------------------------------------------------ musical helpers

def scale_pc(sheet: Sheet, semitones: int) -> int:
    return (sheet.tonic + semitones) % 12


def diatonic_chords(sheet: Sheet) -> list[Chord]:
    t = sheet.tonic
    if sheet.minor:
        return [
            Chord(t, 'm'),
            Chord((t + 2) % 12, 'm7♭5'),
            Chord((t + 3) % 12, ''),
            Chord((t + 5) % 12, 'm'),
            Chord((t + 7) % 12, '7'),
            Chord((t + 8) % 12, ''),
            Chord((t + 10) % 12, ''),
        ]
    return [
        Chord(t, ''),
        Chord((t + 2) % 12, 'm'),
        Chord((t + 4) % 12, 'm'),
        Chord((t + 5) % 12, ''),
        Chord((t + 7) % 12, ''),
        Chord((t + 9) % 12, 'm'),
    ]


def harmonize_empty_sheet(sheet: Sheet) -> list[list[tuple[float, str]]]:
    cands = diatonic_chords(sheet)
    out: list[list[tuple[float, str]]] = [[] for _ in sheet.bars]
    prev_root = None
    for i, bar in enumerate(sheet.bars):
        if bar.is_pickup or not span_notes(bar, 1.0, 1.0 + bar.length):
            continue
        is_last = (i >= len(sheet.bars) - 2 and not any(span_notes(b, 1.0, 1.0 + b.length) for b in sheet.bars[i + 1:]))
        if is_last:
            c = cands[0]
            out[i] = [(1.0, c.format(bar.fifths))]
            prev_root = c.root
            continue
        best = None
        for c in cands:
            sc = melody_clash_score(bar, 1.0, 1.0 + bar.length, c)
            if c.root == prev_root:
                sc += 0.35
            if i == len(sheet.bars) - 2 and c.root == scale_pc(sheet, 7):
                sc -= 0.4
            if i <= 1 and c.root == sheet.tonic:
                sc -= 0.4
            if best is None or sc < best[0]:
                best = (sc, c)
        if best:
            out[i] = [(1.0, best[1].format(bar.fifths))]
            prev_root = best[1].root
    return out


def next_chord_after(bars_chords: list[list[tuple[float, str]]], i: int) -> Chord | None:
    for j in range(i + 1, len(bars_chords)):
        if bars_chords[j]:
            return parse_chord(bars_chords[j][0][1])
    return None


def bass_step(b1: int, b2: int) -> bool:
    return (b2 - b1) % 12 in (1, 2, 10, 11)


def try_upgrade(bar: Bar, t0: float, t1: float, old_c: Chord, new_c: Chord, margin: float = 0.05) -> bool:
    old_sc = melody_clash_score(bar, t0, t1, old_c)
    new_sc = melody_clash_score(bar, t0, t1, new_c)
    return new_sc <= max(old_sc + margin, 0.35) and new_sc <= old_sc + 0.15


def is_minor_qual(q: str) -> bool:
    return q.startswith('m') and not q.startswith('maj')


# ------------------------------------------------------------------ Hard arranger

def draft_hard(sheet: Sheet, orig_bars: list[list[tuple[float, str]]]) -> list[list[tuple[float, str]]]:
    n = len(sheet.bars)
    if not any(orig_bars):
        orig_bars = harmonize_empty_sheet(sheet)

    work: list[list[tuple[float, str]]] = []
    for i, cs in enumerate(orig_bars):
        b = sheet.bars[i]
        row = []
        for t, txt in cs:
            c = parse_chord(txt)
            row.append((t, c.format(b.fifths) if c else txt))
        work.append(row)

    # 1. Pickup & leading-rest cleanup
    if n >= 2 and sheet.bars[0].is_pickup and len(work[0]) == 1 and not work[1]:
        c0 = parse_chord(work[0][0][1])
        if c0 and c0.root == sheet.tonic:
            work[1] = [(1.0, work[0][0][1])]
            work[0] = []
    if n >= 1 and len(work[0]) >= 2 and sheet.bars[0].events and sheet.bars[0].events[0].pc is None:
        if work[0][0][0] <= 1.05 and sheet.bars[0].events[0].dur >= 1.0:
            work[0] = work[0][1:]

    last_txt = None
    for i in range(n):
        b = sheet.bars[i]
        if not work[i]:
            continue
        if (
            len(work[i]) == 1
            and abs(work[i][0][0] - 1.0) < 0.05
            and work[i][0][1] == last_txt
            and not b.has_section_mark
            and i > 0 and bool(work[i - 1])
            and i < n - 1
        ):
            work[i] = []
            continue
        dedup = []
        for t, txt in work[i]:
            if not dedup or dedup[-1][1] != txt:
                dedup.append((t, txt))
        work[i] = dedup
        if work[i]:
            last_txt = work[i][-1][1]

    # 2. Fix genuine melody clashes on single-chord bars
    for i, b in enumerate(sheet.bars):
        if len(work[i]) != 1 or b.is_pickup:
            continue
        t0, txt = work[i][0]
        if abs(t0 - 1.0) > 0.05:
            continue
        c = parse_chord(txt)
        if not c:
            continue
        t_end = 1.0 + b.length
        sc = melody_clash_score(b, 1.0, t_end, c)
        mid = b.mid_beat
        if sc < 1.2:
            continue

        rel = (c.root - sheet.tonic) % 12
        if rel == 7 and not is_minor_qual(c.qual) and mid:
            candidates = [
                (Chord(c.root, '7sus4', c.bass), Chord(c.root, '7', c.bass)),
                (Chord(sheet.tonic, 'm' if sheet.minor else '', c.root), Chord(c.root, c.qual or '', None)),
                (Chord(scale_pc(sheet, 5), '', c.root), Chord(c.root, '', None)),
            ]
            best_pair = None
            for c1, c2 in candidates:
                s1 = melody_clash_score(b, 1.0, mid, c1) + melody_clash_score(b, mid, t_end, c2)
                if s1 + 0.8 < sc and (best_pair is None or s1 < best_pair[0]):
                    best_pair = (s1, c1, c2)
            if best_pair:
                _, c1, c2 = best_pair
                work[i] = [(1.0, c1.format(b.fifths)), (mid, c2.format(b.fifths))]
                continue

        if not sheet.minor and rel == 0 and c.bass == scale_pc(sheet, 7):
            vi7 = Chord(scale_pc(sheet, 9), 'm7', c.bass)
            if melody_clash_score(b, 1.0, t_end, vi7) + 0.8 < sc:
                work[i] = [(1.0, vi7.format(b.fifths))]
                continue

        if c.qual == '':
            c6 = Chord(c.root, '6', c.bass)
            if melody_clash_score(b, 1.0, t_end, c6) + 0.8 < sc:
                work[i] = [(1.0, c6.format(b.fifths))]
                continue

        if c.qual == '7':
            c9 = Chord(c.root, '9', c.bass)
            c13 = Chord(c.root, '13', c.bass)
            best_c = min((c9, c13), key=lambda x: melody_clash_score(b, 1.0, t_end, x))
            if melody_clash_score(b, 1.0, t_end, best_c) + 0.8 < sc:
                work[i] = [(1.0, best_c.format(b.fifths))]
                continue

    # 3. Break up long holds (2+ bars holding the same chord) and harmonize any un-chorded sections (e.g. NS223 bars 14-21)
    # First: if >= 4 consecutive bars at the end or after a section mark have no chords at all, harmonize them from melody
    empty_run = 0
    for idx_b in range(n + 1):
        is_empty = idx_b < n and not work[idx_b] and bool(span_notes(sheet.bars[idx_b], 1.0, 1.0 + sheet.bars[idx_b].length))
        if is_empty:
            empty_run += 1
        else:
            if empty_run >= 4:
                start_e = idx_b - empty_run
                sub = harmonize_empty_sheet(Sheet(sheet.hid, sheet.title, sheet.bars[start_e:idx_b], sheet.tonic, sheet.minor, sheet.fifths, sheet.bpm))
                for d_i, cs_e in enumerate(sub):
                    if cs_e:
                        work[start_e + d_i] = cs_e
            empty_run = 0

    i = 0
    while i < n:
        if not work[i]:
            i += 1
            continue
        j = i + 1
        while j < n and not work[j]:
            j += 1
        hold_len = j - i
        if hold_len >= 2 and j < n:
            base_c = parse_chord(work[i][-1][1])
            nxt_c = next_chord_after(work, j - 1)
            if base_c:
                for k in range(i + 1, j):
                    bk = sheet.bars[k]
                    if not span_notes(bk, 1.0, 1.0 + bk.length):
                        continue
                    rel = (base_c.root - sheet.tonic) % 12
                    cands: list[Chord] = []
                    if k == j - 1 and nxt_c:
                        if base_c.qual in ('', '7', 'maj7'):
                            third = (base_c.root + 4) % 12
                            fifth = (base_c.root + 7) % 12
                            if not sheet.minor and rel == 0 and (nxt_c.root - sheet.tonic) % 12 == 5:
                                cands.append(Chord(base_c.root, '7', third))
                                cands.append(Chord(base_c.root, '', third))
                            if bass_step(third, nxt_c.eff_bass):
                                cands.append(Chord(base_c.root, base_c.qual, third))
                            if bass_step(fifth, nxt_c.eff_bass):
                                cands.append(Chord(base_c.root, base_c.qual, fifth))
                        elif base_c.qual in ('m', 'm7'):
                            third = (base_c.root + 3) % 12
                            fifth = (base_c.root + 7) % 12
                            sev = (base_c.root + 10) % 12
                            if bass_step(sev, nxt_c.eff_bass):
                                cands.append(Chord(base_c.root, 'm7', sev))
                            if bass_step(third, nxt_c.eff_bass):
                                cands.append(Chord(base_c.root, 'm7', third))
                            if bass_step(fifth, nxt_c.eff_bass):
                                cands.append(Chord(base_c.root, 'm7', fifth))
                    if not sheet.minor and rel == 0:
                        cands.extend([
                            Chord(base_c.root, 'maj7', None),
                            Chord(base_c.root, '', (base_c.root + 4) % 12),
                            Chord(scale_pc(sheet, 5), '', sheet.tonic),
                            Chord(scale_pc(sheet, 9), 'm7', None),
                        ])
                    elif rel == 7 and not is_minor_qual(base_c.qual):
                        cands.extend([
                            Chord(base_c.root, '7', None),
                            Chord(base_c.root, '7', (base_c.root + 4) % 12),
                        ])
                    elif base_c.qual in ('m', 'm7'):
                        cands.extend([
                            Chord(base_c.root, 'm7', (base_c.root + 10) % 12),
                            Chord(base_c.root, 'm7', (base_c.root + 3) % 12),
                            Chord(base_c.root, 'm7', None),
                        ])
                    elif base_c.qual == '':
                        cands.extend([
                            Chord(base_c.root, 'maj7', None),
                            Chord(base_c.root, '', (base_c.root + 4) % 12),
                            Chord(base_c.root, '', (base_c.root + 7) % 12),
                        ])
                    for cand in cands:
                        prev_s = work[k - 1][-1][1] if work[k - 1] else ''
                        if cand.format(bk.fifths) == prev_s:
                            continue
                        if chord_fits_cleanly(bk, 1.0, 1.0 + bk.length, cand, max_clash=0.45):
                            work[k] = [(1.0, cand.format(bk.fifths))]
                            break
        i = j

    # 4. Detect Pachelbel / descending-bass scale patterns
    if not sheet.minor:
        for i in range(n - 3):
            if not all(len(work[i + d]) == 1 for d in range(4)):
                continue
            cs = [parse_chord(work[i + d][0][1]) for d in range(4)]
            if not all(cs):
                continue
            rels = [(c.root - sheet.tonic) % 12 for c in cs]
            if rels == [0, 7, 9, 4]:
                c_v = Chord(cs[1].root, cs[1].qual, scale_pc(sheet, 11))
                c_iii = Chord(cs[3].root, cs[3].qual, sheet.tonic)
                if try_upgrade(sheet.bars[i + 1], 1.0, 1.0 + sheet.bars[i + 1].length, cs[1], c_v):
                    work[i + 1] = [(1.0, c_v.format(sheet.bars[i + 1].fifths))]
                if try_upgrade(sheet.bars[i + 3], 1.0, 1.0 + sheet.bars[i + 3].length, cs[3], c_iii):
                    work[i + 3] = [(1.0, c_iii.format(sheet.bars[i + 3].fifths))]
            if i + 5 < n and rels[2] == 9 and rels[3] == 4:
                c4 = parse_chord(work[i + 4][0][1]) if len(work[i + 4]) == 1 else None
                c5 = parse_chord(work[i + 5][0][1]) if len(work[i + 5]) == 1 else None
                if c4 and c5 and (c4.root - sheet.tonic) % 12 == 5 and (c5.root - sheet.tonic) % 12 == 0:
                    c_i3 = Chord(c5.root, c5.qual, scale_pc(sheet, 4))
                    if try_upgrade(sheet.bars[i + 5], 1.0, 1.0 + sheet.bars[i + 5].length, c5, c_i3):
                        work[i + 5] = [(1.0, c_i3.format(sheet.bars[i + 5].fifths))]

    # 5. Enrich chord voicings, 2-chord inversions, single-chord walks, and plagal endings
    for i, b in enumerate(sheet.bars):
        if b.is_pickup or not work[i]:
            continue
        is_final_bar = (i == n - 1) or (i == n - 2 and not work[n - 1])
        is_penultimate = (i == n - 2 and bool(work[n - 1]))
        t_end = 1.0 + b.length
        mid = b.mid_beat
        nxt = next_chord_after(work, i)

        # 5a. Rich Hard voicings + stepwise slash-basses even on multi-chord bars!
        upgraded = []
        for idx, (t, txt) in enumerate(work[i]):
            c = parse_chord(txt)
            if not c or is_final_bar:
                upgraded.append((t, txt))
                continue
            seg_end = work[i][idx + 1][0] if idx + 1 < len(work[i]) else t_end
            next_c = parse_chord(work[i][idx + 1][1]) if idx + 1 < len(work[i]) else nxt
            rel = (c.root - sheet.tonic) % 12
            notes_here = span_notes(b, t, seg_end)
            notes_pcs = {e.pc for e, _ in notes_here}
            new_c = c

            if not sheet.minor:
                # ii -> ii9 (if melody has 9th) or ii7; vi -> vi7; iii -> iii7
                if rel in (2, 4, 9) and c.qual == 'm':
                    if rel == 2 and (c.root + 2) % 12 in notes_pcs and try_upgrade(b, t, seg_end, c, Chord(c.root, 'm9', c.bass)):
                        new_c = Chord(c.root, 'm9', c.bass)
                    elif try_upgrade(b, t, seg_end, c, Chord(c.root, 'm7', c.bass)):
                        new_c = Chord(c.root, 'm7', c.bass)
                # IV -> IVmaj7 (when melody has maj7, or 2nd half of song without sustained root) or IVadd9
                elif rel == 5 and c.qual == '' and c.bass is None:
                    has_maj7 = (c.root + 11) % 12 in notes_pcs
                    has_9 = (c.root + 2) % 12 in notes_pcs
                    has_root = any(e.pc == c.root and ov >= 1.0 for e, ov in notes_here)
                    if has_maj7 and try_upgrade(b, t, seg_end, c, Chord(c.root, 'maj7', None)):
                        new_c = Chord(c.root, 'maj7', None)
                    elif has_9 and try_upgrade(b, t, seg_end, c, Chord(c.root, 'add9', None)):
                        new_c = Chord(c.root, 'add9', None)
                    elif i >= n // 3 and not has_root and try_upgrade(b, t, seg_end, c, Chord(c.root, 'maj7', None)):
                        new_c = Chord(c.root, 'maj7', None)
                # I -> Iadd9 when melody has 2nd (9th) cleanly, or Imaj7 in 2nd half when melody has 7th
                elif rel == 0 and c.qual == '' and c.bass is None and i > 1:
                    if (c.root + 11) % 12 in notes_pcs and not any(e.pc == c.root and ov >= 1.0 for e, ov in notes_here):
                        if try_upgrade(b, t, seg_end, c, Chord(c.root, 'maj7', None)):
                            new_c = Chord(c.root, 'maj7', None)
                    elif (c.root + 2) % 12 in notes_pcs and try_upgrade(b, t, seg_end, c, Chord(c.root, 'add9', None)):
                        new_c = Chord(c.root, 'add9', None)
                # V7 -> V9 or V13 when melody has 9th or 13th!
                elif rel == 7 and c.qual == '7':
                    if (c.root + 9) % 12 in notes_pcs and try_upgrade(b, t, seg_end, c, Chord(c.root, '13', c.bass)):
                        new_c = Chord(c.root, '13', c.bass)
                    elif (c.root + 2) % 12 in notes_pcs and try_upgrade(b, t, seg_end, c, Chord(c.root, '9', c.bass)):
                        new_c = Chord(c.root, '9', c.bass)
                # V -> V7/3 before I, or V/7 before vi on multi-chord / 3/4 bars!
                elif rel == 7 and c.qual == '' and c.bass is None and next_c:
                    nrel = (next_c.root - sheet.tonic) % 12
                    if nrel == 0 and len(work[i]) >= 2 and try_upgrade(b, t, seg_end, c, Chord(c.root, '7', None)):
                        new_c = Chord(c.root, '7', None)
                    elif nrel == 9 and try_upgrade(b, t, seg_end, c, Chord(c.root, '', scale_pc(sheet, 11))):
                        new_c = Chord(c.root, '', scale_pc(sheet, 11))
                # Stepwise bass inversion on last chord of a multi-chord bar (or 3/4 bar)
                if new_c.bass is None and next_c and (len(work[i]) >= 2 or b.count == 3):
                    nrel = (next_c.root - sheet.tonic) % 12
                    if rel == 0 and nrel == 5 and next_c.eff_bass == scale_pc(sheet, 5):
                        q_try = '7' if i >= n // 2 else new_c.qual
                        cand = Chord(new_c.root, q_try, scale_pc(sheet, 4))
                        if try_upgrade(b, t, seg_end, new_c, cand):
                            new_c = cand
                    elif rel == 9 and nrel == 5 and new_c.qual in ('m', 'm7') and next_c.eff_bass == scale_pc(sheet, 5):
                        cand = Chord(new_c.root, 'm7', (new_c.root + 10) % 12)
                        if try_upgrade(b, t, seg_end, new_c, cand):
                            new_c = cand
            else:
                if rel == 5 and c.qual == 'm':
                    if try_upgrade(b, t, seg_end, c, Chord(c.root, 'm7', c.bass)):
                        new_c = Chord(c.root, 'm7', c.bass)
                elif rel == 2 and c.qual == '°':
                    if try_upgrade(b, t, seg_end, c, Chord(c.root, 'm7♭5', c.bass)):
                        new_c = Chord(c.root, 'm7♭5', c.bass)
                elif rel == 7 and c.qual == '':
                    if try_upgrade(b, t, seg_end, c, Chord(c.root, '7', c.bass)):
                        new_c = Chord(c.root, '7', c.bass)
                elif rel == 0 and c.qual == 'm' and c.bass is None and next_c and len(work[i]) >= 2:
                    nrel = (next_c.root - sheet.tonic) % 12
                    if nrel == 5 and i >= n // 2 and try_upgrade(b, t, seg_end, c, Chord(c.root, '7', scale_pc(sheet, 4))):
                        new_c = Chord(c.root, '7', scale_pc(sheet, 4))

            upgraded.append((t, new_c.format(b.fifths)))
        work[i] = upgraded

        # 5b. Final plagal gospel tag (IV/1 -> iv/1 -> I) on penultimate bar
        if is_penultimate and mid and not sheet.minor:
            fin = parse_chord(work[n - 1][0][1]) if work[n - 1] else None
            if fin and fin.root == sheet.tonic:
                c = parse_chord(work[i][0][1])
                # Case 1: penultimate bar is IV/1 (e.g. Db/Ab -> Db/Ab, Dbm/Ab -> Ab)
                if len(work[i]) == 1 and c and (c.root - sheet.tonic) % 12 == 5 and c.bass == sheet.tonic and c.qual == '':
                    iv_min = Chord(c.root, 'm', sheet.tonic)
                    if chord_fits_cleanly(b, mid, t_end, iv_min, max_clash=0.2):
                        work[i] = [(1.0, c.format(b.fifths)), (mid, iv_min.format(b.fifths))]
                        continue
                # Case 2: penultimate bar is already [1:I, mid:IV/1] (e.g. G, C/G | G) -> add iv/1 on last beat!
                if len(work[i]) == 2 and b.count in (3, 4) and b.length >= b.count - 0.05:
                    c2 = parse_chord(work[i][1][1])
                    last_beat = float(b.count)
                    if c2 and (c2.root - sheet.tonic) % 12 == 5 and c2.bass == sheet.tonic and c2.qual == '' and work[i][1][0] < last_beat - 0.5:
                        iv_min = Chord(c2.root, 'm', sheet.tonic)
                        if chord_fits_cleanly(b, last_beat, t_end, iv_min, max_clash=0.2):
                            work[i].append((last_beat, iv_min.format(b.fifths)))
                            continue
                # Case 3: penultimate bar holds I over tonic (e.g. G/1~ | G/2. R/4) -> [1:I, 3:IV/1, 4:iv/1]
                if len(work[i]) == 1 and c and c.root == sheet.tonic and c.bass is None and b.count == 4 and b.length >= 3.95:
                    iv_maj = Chord(scale_pc(sheet, 5), '', sheet.tonic)
                    iv_min = Chord(scale_pc(sheet, 5), 'm', sheet.tonic)
                    if chord_fits_cleanly(b, 3.0, 4.0, iv_maj, max_clash=0.15) and chord_fits_cleanly(b, 4.0, t_end, iv_min, max_clash=0.15):
                        work[i] = [(1.0, c.format(b.fifths)), (3.0, iv_maj.format(b.fifths)), (4.0, iv_min.format(b.fifths))]
                        continue

        # 5c. Single-chord full-bar movement (bass walks, secondary dominants, sus4->maj, ii-V)
        # Only walk into the next bar if the next bar actually has a chord (avoid stranding an empty bar on a passing bass)
        if len(work[i]) != 1 or is_final_bar or i + 1 >= n or not work[i + 1]:
            continue
        nxt = parse_chord(work[i + 1][0][1])
        if not nxt:
            continue
        t0, txt = work[i][0]
        if abs(t0 - 1.0) > 0.05:
            continue
        c = parse_chord(txt)
        if not c:
            continue
        rel = (c.root - sheet.tonic) % 12
        nxt_rel = (nxt.root - sheet.tonic) % 12

        split = mid if mid is not None else (3.0 if b.count == 3 and b.unit == 4 and b.length >= 2.95 else None)
        if split is None:
            continue

        second_cands: list[Chord] = []
        first_override: Chord | None = None

        if not sheet.minor:
            if rel == 0 and nxt_rel == 5 and c.bass is None:
                if i >= n // 3:
                    second_cands.append(Chord(c.root, '7', scale_pc(sheet, 4)))
                second_cands.append(Chord(c.root, '', scale_pc(sheet, 4)))
            elif rel == 0 and nxt_rel == 9 and c.bass is None:
                second_cands.append(Chord(scale_pc(sheet, 7), '', scale_pc(sheet, 11)))
                second_cands.append(Chord(c.root, 'maj7', scale_pc(sheet, 11)))
            elif rel == 0 and nxt_rel == 2 and c.bass is None:
                second_cands.append(Chord(scale_pc(sheet, 9), '7', scale_pc(sheet, 1)))
                second_cands.append(Chord(c.root, '', scale_pc(sheet, 4)))
            elif rel == 7 and nxt_rel == 9 and c.bass is None:
                second_cands.append(Chord(scale_pc(sheet, 4), '7', scale_pc(sheet, 8)))
            elif rel == 7 and nxt_rel == 5 and c.bass is None and b.count == 4:
                second_cands.append(Chord(sheet.tonic, '7', scale_pc(sheet, 4)))
            elif rel == 9 and nxt_rel == 5 and c.qual in ('m', 'm7') and c.bass is None:
                second_cands.append(Chord(c.root, 'm7', (c.root + 10) % 12))
            elif rel == 5 and nxt_rel == 7 and c.bass is None and b.count == 4:
                second_cands.append(Chord(scale_pc(sheet, 2), 'm7', None))
                second_cands.append(Chord(c.root, '', scale_pc(sheet, 9)))
            elif rel == 2 and nxt_rel == 7 and c.qual in ('m', 'm7', 'm9') and c.bass is None and b.count == 4:
                second_cands.append(Chord(c.root, 'm7', (c.root + 10) % 12))
            elif rel == 7 and nxt_rel == 0 and c.bass is None and b.count == 4:
                if nxt.eff_bass == sheet.tonic:
                    c_sus = Chord(c.root, '7sus4', None)
                    c_v7 = Chord(c.root, '7', None)
                    c_v73 = Chord(c.root, '7', scale_pc(sheet, 11))
                    if chord_fits_cleanly(b, 1.0, split, c_sus, max_clash=0.35):
                        if chord_fits_cleanly(b, split, t_end, c_v73, max_clash=0.35):
                            first_override = c_sus
                            second_cands.append(c_v73)
                        elif chord_fits_cleanly(b, split, t_end, c_v7, max_clash=0.35):
                            first_override = c_sus
                            second_cands.append(c_v7)
                    if not second_cands:
                        second_cands.append(c_v73)
                        if c.qual == '':
                            second_cands.append(c_v7)
        else:
            if rel == 0 and nxt_rel == 5 and c.bass is None:
                if i >= n // 2:
                    second_cands.append(Chord(sheet.tonic, '7', scale_pc(sheet, 4)))
                second_cands.append(Chord(sheet.tonic, 'm', scale_pc(sheet, 3)))
            elif rel == 0 and (nxt_rel == 8 or nxt.eff_bass == scale_pc(sheet, 8)) and c.bass is None:
                second_cands.append(Chord(sheet.tonic, 'm', scale_pc(sheet, 10)))
            elif rel == 5 and (nxt_rel == 7 or nxt.eff_bass == scale_pc(sheet, 7)) and c.bass is None:
                second_cands.append(Chord(c.root, 'm7', scale_pc(sheet, 8)))
            elif rel == 8 and nxt_rel == 7 and c.bass is None:
                second_cands.append(Chord(scale_pc(sheet, 2), 'm7♭5', None))

        for cand2 in second_cands:
            c1 = first_override or c
            if cand2 == c1:
                continue
            if chord_fits_cleanly(b, 1.0, split, c1, max_clash=0.4) and chord_fits_cleanly(b, split, t_end, cand2, max_clash=0.35):
                old_sc = melody_clash_score(b, 1.0, t_end, c)
                new_sc = melody_clash_score(b, 1.0, split, c1) + melody_clash_score(b, split, t_end, cand2)
                if new_sc <= old_sc + 0.15:
                    work[i] = [(1.0, c1.format(b.fifths)), (split, cand2.format(b.fifths))]
                    break

    # 6. Final-cadence guard: never end a song on a hanging slash bass or embellished tonic
    # unless the original sheet explicitly ended that way.
    orig_last = next((parse_chord(row[-1][1]) for row in reversed(orig_bars) if row), None)
    last_i = next((idx for idx in range(n - 1, -1, -1) if work[idx]), None)
    if last_i is not None:
        t_last, txt_last = work[last_i][-1]
        c_last = parse_chord(txt_last)
        if c_last is not None:
            fixed_last = c_last
            if orig_last is None or orig_last.bass is None:
                if fixed_last.bass is not None:
                    fixed_last = Chord(fixed_last.root, fixed_last.qual, None)
            if orig_last is not None and orig_last.root == sheet.tonic and orig_last.qual in ('', 'm') and orig_last.bass is None:
                if fixed_last.root == sheet.tonic:
                    fixed_last = Chord(sheet.tonic, orig_last.qual, None)
            if fixed_last != c_last:
                work[last_i][-1] = (t_last, fixed_last.format(sheet.bars[last_i].fifths))

    return work


# ------------------------------------------------------------------ Medium deriver

MED_QUAL_MAP = {
    'm9': 'm7',
    'maj9': 'maj7',
    '9': '7',
    '11': 'sus4',
    'm11': 'm7',
    '13': '7',
    '7sus4': 'sus4',
    'add9': '',
    'm7♭5': 'm',
    'm6': 'm',
    '6': '',
}


def is_diatonic(chord: Chord, sheet: Sheet) -> bool:
    rel = (chord.root - sheet.tonic) % 12
    qm = is_minor_qual(chord.qual)
    if sheet.minor:
        return (rel in (0, 5) and qm) or (rel in (3, 7, 8, 10) and not qm) or (rel == 2 and chord.qual in ('°', 'm7♭5'))
    return (rel in (0, 5, 7) and not qm) or (rel in (2, 4, 9) and qm)


def simplify_qual_for_medium(c: Chord, orig_c: Chord | None, bar: Bar | None = None, t0: float = 1.0, t1: float = 5.0) -> Chord:
    if orig_c and orig_c.root == c.root and orig_c.qual == c.qual:
        return c
    if c.qual == 'maj7' and bar is not None:
        # Keep maj7 in Medium only if melody actually sings the major 7th; otherwise keep clean triad
        notes_pcs = {e.pc for e, _ in span_notes(bar, t0, t1)}
        if (c.root + 11) % 12 not in notes_pcs:
            return Chord(c.root, '', c.bass)
    if c.qual in MED_QUAL_MAP:
        if c.qual == 'm7♭5' and orig_c and orig_c.root == (c.root + 3) % 12:
            return Chord(orig_c.root, 'm', c.bass if c.bass != c.root else None)
        return Chord(c.root, MED_QUAL_MAP[c.qual], c.bass)
    return c


def derive_medium(
    sheet: Sheet,
    orig_bars: list[list[tuple[float, str]]],
    hard_bars: list[list[tuple[float, str]]],
) -> list[list[tuple[float, str]]]:
    """Derive clean Medium chords from (Original, Hard).

    Keeps original harmonic skeleton + Hard's clash fixes, hold-breakers, warm 7ths, and
    gentle diatonic bass walks, while filtering out Hard's aggressive secondary dominants,
    modal interchange (major<->minor flips like IV->iv or i->V7/iv), chromatic walks,
    weak-beat passing chords, and 9th/11th/13th/6th/add9 colors.
    """
    n = len(sheet.bars)
    out: list[list[tuple[float, str]]] = [[] for _ in range(n)]

    for i, b in enumerate(sheet.bars):
        ocs = [(t, parse_chord(txt), txt) for t, txt in orig_bars[i]]
        hcs = [(t, parse_chord(txt), txt) for t, txt in hard_bars[i]]
        if not hcs:
            continue

        orig_roots = {c.root for _, c, _ in ocs if c}
        orig_chords = [c for _, c, _ in ocs if c]
        orig_by_root = {c.root: c for _, c, _ in ocs if c}
        t_end = 1.0 + b.length

        kept: list[tuple[float, Chord]] = []
        dropped_late = False
        for idx, (t, hc, htxt) in enumerate(hcs):
            if hc is None:
                continue
            seg_end = hcs[idx + 1][0] if idx + 1 < len(hcs) else t_end

            orig_match = None
            for ot, oc, _ in ocs:
                if oc and abs(ot - t) < 0.5:
                    orig_match = oc
                    break

            # Drop weak-beat (beat 4 in 4/4) added passing chords not in original
            if b.count == 4 and t >= 3.9 and not orig_match:
                dropped_late = True
                continue

            # Check if Hard flipped the mode on an original root (e.g., IV -> iv Dbm/Ab, i -> E7/G#, C -> Cm6)
            same_root_orig = orig_by_root.get(hc.root)
            mode_flip = (
                same_root_orig is not None
                and not orig_match
                and (is_minor_qual(same_root_orig.qual) != is_minor_qual(hc.qual))
            )
            if mode_flip:
                dropped_late = True
                continue

            new_root = (hc.root not in orig_roots) if orig_roots else (idx > 0 and not is_diatonic(hc, sheet))

            if new_root and not orig_match:
                # Allow beat-1 clash fix (e.g. B7 replacing Am over D#, Bm7/A replacing D/A, Db/Ab -> Ab)
                fixes_clash = False
                if abs(t - 1.0) < 0.05 and orig_chords:
                    old_sc = melody_clash_score(b, 1.0, seg_end, orig_chords[0])
                    new_sc = melody_clash_score(b, 1.0, seg_end, hc)
                    if old_sc >= 1.2 and new_sc + 0.6 < old_sc:
                        fixes_clash = True
                # Allow gentle diatonic V/7 walk (I -> V/7 -> vi) on mid-bar
                is_gentle_v7_walk = (
                    not sheet.minor
                    and idx > 0
                    and (hc.root - sheet.tonic) % 12 == 7
                    and hc.bass == scale_pc(sheet, 11)
                    and hc.qual == ''
                )
                # Allow IV/1 plagal pedal on penultimate bar (Medium gets IV/1, Hard gets IV/1 -> iv/1)
                is_plagal_iv = (
                    not sheet.minor
                    and i == n - 2
                    and (hc.root - sheet.tonic) % 12 == 5
                    and hc.bass == sheet.tonic
                    and not is_minor_qual(hc.qual)
                )
                if fixes_clash or is_gentle_v7_walk or is_plagal_iv:
                    kept.append((t, simplify_qual_for_medium(hc, orig_match, b, t, seg_end)))
                else:
                    dropped_late = True
                    continue
            else:
                # If Hard flipped mode ON beat 1 (e.g., E7/G# on beat 3 of Em bar was caught above,
                # or Em -> E7/G# at beat 1), revert to original quality if not fixing a clash
                # (a bar that itself goes from major to minor on one root has both: the original chord at this beat counts)
                mc = simplify_qual_for_medium(hc, orig_match, b, t, seg_end)
                if orig_match is not None and orig_match.root == hc.root:
                    same_root_orig = orig_match
                if same_root_orig and is_minor_qual(same_root_orig.qual) != is_minor_qual(mc.qual):
                    if melody_clash_score(b, t, seg_end, same_root_orig) < 1.2:
                        mc = same_root_orig
                # Drop aggressive 3rd-inversion dominants (V7/b7 like B7/A) or V7/5 (B7/F#) not in original
                if mc.bass is not None and not (orig_match and orig_match.bass == mc.bass):
                    bass_iv = (mc.bass - mc.root) % 12
                    if mc.qual == '7' and bass_iv in (7, 10):
                        mc = Chord(mc.root, mc.qual, None)
                    # Also strip Hard's secondary-dominant 7th on I/3 if original was plain I (e.g. F -> F/A in Medium, F7/A in Hard)
                    if not sheet.minor and (mc.root - sheet.tonic) % 12 == 0 and mc.qual == '7' and same_root_orig and same_root_orig.qual == '':
                        mc = Chord(mc.root, '', mc.bass)
                kept.append((t, mc))

        # If we kept a sus4 on beat 1 and dropped Hard's beat-3 chord (e.g., NS11 bar 8 Eb7sus4 F7sus4),
        # resolve the sus4 cleanly to the plain triad on mid_beat!
        if dropped_late and len(kept) == 1 and kept[0][1].qual == 'sus4' and b.mid_beat:
            c0 = kept[0][1]
            kept.append((b.mid_beat, Chord(c0.root, '', c0.bass)))

        if not kept and ocs and ocs[0][1]:
            if hcs and hcs[0][1]:
                kept.append((hcs[0][0], simplify_qual_for_medium(hcs[0][1], ocs[0][1])))
            else:
                kept.append((ocs[0][0], ocs[0][1]))

        row = []
        for t, mc in kept:
            s = mc.format(b.fifths)
            if not row or row[-1][1] != s:
                row.append((t, s))
        out[i] = row

    return out


# ------------------------------------------------------------------ MEI injection

def inject_mei(hid: str, med_bars: list[list[tuple[float, str]]], hard_bars: list[list[tuple[float, str]]]):
    path = os.path.join(MEI_DIR, hid + '.mei')
    xml = open(path, encoding='utf8').read()
    idx = [-1]

    def repl_measure(m):
        idx[0] += 1
        i = idx[0]
        body = m.group(0)
        body = re.sub(r'\s*<harm\b[^>]*>[^<]*</harm>', '', body)
        tags = []
        if i < len(med_bars):
            for t, c in med_bars[i]:
                tags.append(f'<harm staff="1" tstamp="{t:g}" place="above">{c}</harm>')
        if i < len(hard_bars):
            for t, c in hard_bars[i]:
                tags.append(f'<harm staff="1" tstamp="{t:g}" place="above" type="hard">{c}</harm>')
        if tags:
            insert = '\n                  ' + '\n                  '.join(tags) + '\n               '
            body = re.sub(r'\s*</measure>$', insert + '</measure>', body)
        return body

    new_xml = re.sub(r'<measure\b.*?</measure>', repl_measure, xml, flags=re.S)
    if idx[0] + 1 != len(med_bars):
        raise ValueError(f'{hid}: measure count mismatch ({idx[0] + 1} vs {len(med_bars)})')
    with open(path, 'w', encoding='utf8') as f:
        f.write(new_xml)


# ------------------------------------------------------------------ Tune groups

def ns_tune_groups(ids: list[str]) -> dict[str, list[str]]:
    db = sqlite3.connect(':memory:')
    db.executescript(open(os.path.join(ROOT, 'sqlite', 'hymns.sql'), encoding='utf8').read())
    id_set = set(ids)
    groups: dict[str, list[str]] = {}
    for hid, tune in db.execute("SELECT _id, ifnull(tune, '') FROM hymns WHERE ifnull(tune, '') != ''").fetchall():
        if hid in id_set:
            key = tune or hid
            groups.setdefault(key, []).append(hid)
    seen = {h for hs in groups.values() for h in hs}
    for hid in ids:
        if hid not in seen:
            groups[hid] = [hid]
    return groups


def propagate_handmade_tunemates(ids: list[str]):
    """Copy hand-made Hard files to tune-mates that share the exact same key and bar count."""
    copied = 0
    for _, mates in ns_tune_groups(ids).items():
        if len(mates) < 2:
            continue
        donor = next((h for h in mates if is_handmade(os.path.join(HARD_DIR, h + '.txt'))), None)
        if not donor:
            continue
        d_sheet = load_orig_sheet(donor)
        d_chords = read_chord_file(os.path.join(HARD_DIR, donor + '.txt'), len(d_sheet.bars))
        for m in mates:
            if m == donor or is_handmade(os.path.join(HARD_DIR, m + '.txt')):
                continue
            m_sheet = load_orig_sheet(m)
            if m_sheet.fifths == d_sheet.fifths and len(m_sheet.bars) == len(d_sheet.bars):
                write_chord_file(
                    os.path.join(HARD_DIR, m + '.txt'),
                    f'# {m}: hand-made hard (same tune as {donor})',
                    d_chords,
                )
                copied += 1
    if copied:
        print(f'Propagated hand-made hard files to {copied} tune-mate(s)')


# ------------------------------------------------------------------ CLI commands

def cmd_draft(ids: list[str], force: bool = False, from_sheet: bool = False):
    os.makedirs(HARD_DIR, exist_ok=True)
    os.makedirs(MED_DIR, exist_ok=True)
    load_all_base_chords()
    propagate_handmade_tunemates(ids)
    drafted_h = drafted_m = skipped_h = skipped_m = 0

    for hid in ids:
        sheet = load_orig_sheet(hid)
        if from_sheet:
            if any(b.hard_chords for b in sheet.bars):
                raise SystemExit(f'{hid}: --from-sheet refused because the sheet already has <harm type="hard">')
            orig = [b.chords for b in sheet.bars]
            write_chord_file(os.path.join(ORIG_DIR, hid + '.txt'), f'# {hid}: original chords ({sheet.title})', orig)
        else:
            orig = get_base_chords(hid, sheet)
            if hid not in load_all_base_chords() and not os.path.exists(os.path.join(ORIG_DIR, hid + '.txt')):
                write_chord_file(os.path.join(ORIG_DIR, hid + '.txt'), f'# {hid}: original chords ({sheet.title})', orig)

        h_path = os.path.join(HARD_DIR, hid + '.txt')
        m_path = os.path.join(MED_DIR, hid + '.txt')

        if force or not is_handmade(h_path):
            hard = draft_hard(sheet, orig)
            write_chord_file(h_path, f'# {hid}: draft hard ({sheet.title})', hard)
            drafted_h += 1
        else:
            hard = read_chord_file(h_path, len(sheet.bars))
            skipped_h += 1

        if force or not is_handmade(m_path):
            med = derive_medium(sheet, orig, hard)
            write_chord_file(m_path, f'# {hid}: draft medium from hard ({sheet.title})', med)
            drafted_m += 1
        else:
            skipped_m += 1

    print(f'Drafted {drafted_h} hard (kept {skipped_h} hand-made), {drafted_m} medium (kept {skipped_m} hand-made)')


def cmd_derive(ids: list[str], force: bool = False):
    load_all_base_chords()
    derived = skipped = 0
    for hid in ids:
        h_path = os.path.join(HARD_DIR, hid + '.txt')
        m_path = os.path.join(MED_DIR, hid + '.txt')
        if not os.path.exists(h_path):
            continue
        if not force and is_handmade(m_path):
            skipped += 1
            continue
        sheet = load_orig_sheet(hid)
        orig = get_base_chords(hid, sheet)
        hard = read_chord_file(h_path, len(sheet.bars))
        med = derive_medium(sheet, orig, hard)
        write_chord_file(m_path, f'# {hid}: draft medium from hard ({sheet.title})', med)
        derived += 1
    print(f'Derived {derived} medium files (kept {skipped} hand-made)')


def draft_clean_medium(sheet: Sheet, orig_bars: list[list[tuple[float, str]]]) -> list[list[tuple[float, str]]]:
    """Clean Medium polish for 1-staff lead sheets (when Hard is generated live by enrich.js):
    keeps original chord skeleton + Pachelbel descending bass + smooth 1st/2nd triad inversions
    and triad-inversion hold-breakers. No added maj7, m7, 9/13, sus4, or secondary dominants."""
    n = len(sheet.bars)
    work: list[list[tuple[float, str]]] = []
    for i, cs in enumerate(orig_bars):
        b = sheet.bars[i]
        row = []
        for t, txt in cs:
            c = parse_chord(txt)
            row.append((t, c.format(b.fifths) if c else txt))
        work.append(row)

    # 1. Pachelbel descending bass (I - V/7 - vi - iii/1 - IV - I/3)
    if not sheet.minor:
        for i in range(n - 3):
            if not all(len(work[i + d]) == 1 for d in range(4)):
                continue
            cs = [parse_chord(work[i + d][0][1]) for d in range(4)]
            if not all(cs):
                continue
            rels = [(c.root - sheet.tonic) % 12 for c in cs]
            if rels == [0, 7, 9, 4]:
                if cs[1].bass is None:
                    cv = Chord(cs[1].root, cs[1].qual, scale_pc(sheet, 11))
                    if try_upgrade(sheet.bars[i + 1], 1.0, 1.0 + sheet.bars[i + 1].length, cs[1], cv):
                        work[i + 1] = [(1.0, cv.format(sheet.bars[i + 1].fifths))]
                if cs[3].bass is None:
                    ciii = Chord(cs[3].root, cs[3].qual, sheet.tonic)
                    if try_upgrade(sheet.bars[i + 3], 1.0, 1.0 + sheet.bars[i + 3].length, cs[3], ciii):
                        work[i + 3] = [(1.0, ciii.format(sheet.bars[i + 3].fifths))]
            if i + 5 < n and rels[2] == 9 and rels[3] == 4 and len(work[i + 4]) == 1 and len(work[i + 5]) == 1:
                c4 = parse_chord(work[i + 4][0][1])
                c5 = parse_chord(work[i + 5][0][1])
                if c4 and c5 and (c4.root - sheet.tonic) % 12 == 5 and (c5.root - sheet.tonic) % 12 == 0 and c5.bass is None:
                    ci3 = Chord(c5.root, c5.qual, scale_pc(sheet, 4))
                    if try_upgrade(sheet.bars[i + 5], 1.0, 1.0 + sheet.bars[i + 5].length, c5, ci3):
                        work[i + 5] = [(1.0, ci3.format(sheet.bars[i + 5].fifths))]

    # 2. Break 2+ bar holds (not final cadence) with 1st or 2nd inversions only
    i = 0
    while i < n:
        if not work[i]:
            i += 1
            continue
        j = i + 1
        while j < n and not work[j]:
            j += 1
        if j - i >= 2 and j < n:
            base_c = parse_chord(work[i][-1][1])
            nxt_c = next_chord_after(work, j - 1)
            if base_c and base_c.qual in ('', 'm', '7'):
                for k in range(i + 1, j):
                    bk = sheet.bars[k]
                    if not span_notes(bk, 1.0, 1.0 + bk.length):
                        continue
                    third = (base_c.root + (3 if base_c.qual == 'm' else 4)) % 12
                    fifth = (base_c.root + 7) % 12
                    cands: list[Chord] = []
                    if k == j - 1 and nxt_c:
                        if bass_step(third, nxt_c.eff_bass):
                            cands.append(Chord(base_c.root, base_c.qual, third))
                        if bass_step(fifth, nxt_c.eff_bass):
                            cands.append(Chord(base_c.root, base_c.qual, fifth))
                    cands.append(Chord(base_c.root, base_c.qual, third))
                    cands.append(Chord(base_c.root, base_c.qual, fifth))
                    prev_s = work[k - 1][-1][1] if work[k - 1] else ''
                    for cand in cands:
                        s = cand.format(bk.fifths)
                        if s == prev_s:
                            continue
                        if chord_fits_cleanly(bk, 1.0, 1.0 + bk.length, cand, max_clash=0.45):
                            work[k] = [(1.0, s)]
                            break
        i = j

    # 3. Smooth 1st & 2nd triad inversions on multi-chord and single-chord bars (no added 7ths/maj7s)
    for i, b in enumerate(sheet.bars):
        if b.is_pickup or not work[i]:
            continue
        is_final_bar = (i == n - 1) or (i == n - 2 and not work[n - 1])
        if is_final_bar:
            continue
        t_end = 1.0 + b.length
        mid = b.mid_beat
        nxt = next_chord_after(work, i)

        if len(work[i]) >= 2 or b.count == 3:
            upgraded = []
            for idx, (t, txt) in enumerate(work[i]):
                c = parse_chord(txt)
                if not c or c.bass is not None:
                    upgraded.append((t, txt))
                    continue
                seg_end = work[i][idx + 1][0] if idx + 1 < len(work[i]) else t_end
                next_c = parse_chord(work[i][idx + 1][1]) if idx + 1 < len(work[i]) else nxt
                nc = c
                if next_c and not sheet.minor:
                    rel = (c.root - sheet.tonic) % 12
                    nrel = (next_c.root - sheet.tonic) % 12
                    if rel == 0 and c.qual == '' and nrel == 5 and next_c.eff_bass == scale_pc(sheet, 5):
                        cand = Chord(c.root, '', scale_pc(sheet, 4))
                        if try_upgrade(b, t, seg_end, c, cand):
                            nc = cand
                    elif rel == 7 and c.qual in ('', '7') and nrel == 9 and next_c.eff_bass == scale_pc(sheet, 9):
                        cand = Chord(c.root, c.qual, scale_pc(sheet, 11))
                        if try_upgrade(b, t, seg_end, c, cand):
                            nc = cand
                upgraded.append((t, nc.format(b.fifths)))
            work[i] = upgraded

        if len(work[i]) != 1 or i + 1 >= n or not work[i + 1]:
            continue
        nxt_b = parse_chord(work[i + 1][0][1])
        if not nxt_b:
            continue
        t0, txt = work[i][0]
        if abs(t0 - 1.0) > 0.05:
            continue
        c = parse_chord(txt)
        if not c or c.bass is not None:
            continue
        split = mid if mid is not None else (3.0 if b.count == 3 and b.unit == 4 and b.length >= 2.95 else None)
        if split is None:
            continue
        rel = (c.root - sheet.tonic) % 12
        nxt_rel = (nxt_b.root - sheet.tonic) % 12
        cands2: list[Chord] = []
        if not sheet.minor:
            if rel == 0 and c.qual == '' and nxt_rel == 5:
                cands2.append(Chord(c.root, '', scale_pc(sheet, 4)))
            elif rel == 0 and c.qual == '' and nxt_rel == 9:
                cands2.append(Chord(scale_pc(sheet, 7), '', scale_pc(sheet, 11)))
            elif rel == 0 and c.qual == '' and nxt_rel == 2:
                cands2.append(Chord(c.root, '', scale_pc(sheet, 4)))
            elif rel == 5 and c.qual == '' and nxt_rel == 7 and b.count == 4:
                cands2.append(Chord(c.root, '', scale_pc(sheet, 9)))
            elif rel == 7 and c.qual in ('', '7') and nxt_rel == 9:
                cands2.append(Chord(c.root, c.qual, scale_pc(sheet, 11)))
            elif rel == 7 and c.qual in ('', '7') and nxt_rel == 0 and b.count == 4 and nxt_b.eff_bass == sheet.tonic:
                cands2.append(Chord(c.root, c.qual, scale_pc(sheet, 11)))
        else:
            if rel == 0 and c.qual == 'm' and nxt_rel == 5:
                cands2.append(Chord(c.root, 'm', scale_pc(sheet, 3)))
            elif rel == 0 and c.qual == 'm' and (nxt_rel == 8 or nxt_b.eff_bass == scale_pc(sheet, 8)):
                cands2.append(Chord(c.root, 'm', scale_pc(sheet, 7)))

        for cand2 in cands2:
            if cand2 == c:
                continue
            if chord_fits_cleanly(b, 1.0, split, c, max_clash=0.4) and chord_fits_cleanly(b, split, t_end, cand2, max_clash=0.35):
                old_sc = melody_clash_score(b, 1.0, t_end, c)
                new_sc = melody_clash_score(b, 1.0, split, c) + melody_clash_score(b, split, t_end, cand2)
                if new_sc <= old_sc + 0.15:
                    work[i] = [(1.0, c.format(b.fifths)), (split, cand2.format(b.fifths))]
                    break

    # 4. Final-cadence guard: never end on an added hanging slash bass or embellished tonic
    orig_last = next((parse_chord(row[-1][1]) for row in reversed(orig_bars) if row), None)
    last_i = next((idx for idx in range(n - 1, -1, -1) if work[idx]), None)
    if last_i is not None:
        t_last, txt_last = work[last_i][-1]
        c_last = parse_chord(txt_last)
        if c_last is not None:
            fixed = c_last
            if (orig_last is None or orig_last.bass is None) and fixed.bass is not None:
                fixed = Chord(fixed.root, fixed.qual, None)
            if orig_last and orig_last.root == sheet.tonic and orig_last.qual in ('', 'm') and orig_last.bass is None and fixed.root == sheet.tonic:
                fixed = Chord(sheet.tonic, orig_last.qual, None)
            if fixed != c_last:
                work[last_i][-1] = (t_last, fixed.format(sheet.bars[last_i].fifths))

    return work


def cmd_medium(ids: list[str], dry_run: bool = False):
    """Apply clean Medium polish (Pachelbel + 1st/2nd triad inversions, no static Hard) to 1-staff lead sheets
    and sync any matching .ly file so chord_edits.py stays consistent."""
    ly_dir = os.path.join(ROOT, 'tools', 'svg-to-lilypond', 'ly', 'piano')
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'svg-to-lilypond', 'tools'))
    import chord_edits as CE  # noqa: E402

    improved = bars_changed = ly_synced = skipped = 0
    for hid in ids:
        mei_path = os.path.join(MEI_DIR, hid + '.mei')
        if not os.path.exists(mei_path):
            continue
        xml = open(mei_path, encoding='utf8').read()
        if 'staff n="2"' in xml or '<identifier type="kind">chords</identifier>' in xml:
            skipped += 1
            continue
        sheet = load_orig_sheet(hid)
        orig = [b.chords for b in sheet.bars]
        med = draft_clean_medium(sheet, orig)
        diffs = [i for i in range(len(med)) if med[i] != orig[i]]
        if not diffs:
            continue
        improved += 1
        bars_changed += len(diffs)
        if dry_run:
            print(f'  {hid}: {len(diffs)} bar(s) -> ' + ', '.join(f'b{i+1}:{med[i]}' for i in diffs[:4]))
            continue
        inject_mei(hid, med, [[] for _ in med])
        ly_path = os.path.join(ly_dir, hid + '.ly')
        if os.path.exists(ly_path) and 'type="source">Hymns For Android<' not in xml:
            ly_txt = open(ly_path, encoding='utf8').read()
            try:
                lb = CE.bar_info(ly_txt)
                if len(lb) == len(med):
                    new_ly = ly_txt
                    changed_ly = False
                    for bi in range(len(lb) - 1, -1, -1):
                        want = [(CE.as_fraction(t), c) for t, c in med[bi]]
                        if lb[bi]['chords'] != want:
                            new_ly = new_ly[:lb[bi]['start']] + CE.new_bar_source(lb[bi], want) + new_ly[lb[bi]['end']:]
                            changed_ly = True
                    if changed_ly:
                        open(ly_path, 'w', encoding='utf8').write(new_ly)
                        ly_synced += 1
            except Exception as e:
                print(f'  WARN {hid}.ly not synced: {e}')
    mode = 'Would improve' if dry_run else 'Improved'
    print(f'{mode} {improved}/{len(ids)} sheets ({bars_changed} bars, {ly_synced} .ly synced, {skipped} voiced/chords-only skipped)')


def cmd_apply(ids: list[str], quiet: bool = False):
    applied = 0
    for hid in ids:
        h_path = os.path.join(HARD_DIR, hid + '.txt')
        m_path = os.path.join(MED_DIR, hid + '.txt')
        if not (os.path.exists(h_path) and os.path.exists(m_path)):
            continue
        sheet = load_orig_sheet(hid)
        med = read_chord_file(m_path, len(sheet.bars))
        hard = read_chord_file(h_path, len(sheet.bars))
        inject_mei(hid, med, hard)
        applied += 1
    if not quiet:
        print(f'Applied Medium + Hard chords to {applied} MEI files')


def cmd_check(ids: list[str]):
    load_all_base_chords()
    all_chords = set()
    orig_clashes = med_clashes = hard_clashes = 0
    zero_med = []
    zero_hard = []
    bad_parse = []
    same_count = 0

    for hid in ids:
        sheet = load_orig_sheet(hid)
        orig = get_base_chords(hid, sheet)
        h_path = os.path.join(HARD_DIR, hid + '.txt')
        m_path = os.path.join(MED_DIR, hid + '.txt')
        if not (os.path.exists(h_path) and os.path.exists(m_path)):
            continue
        med = read_chord_file(m_path, len(sheet.bars))
        hard = read_chord_file(h_path, len(sheet.bars))
        if not any(med):
            zero_med.append(hid)
        if not any(hard):
            zero_hard.append(hid)
        if med == hard:
            same_count += 1

        for label, bars_cs in (('med', med), ('hard', hard)):
            for bi, cs in enumerate(bars_cs):
                for t, txt in cs:
                    all_chords.add(txt)
                    if parse_chord(txt) is None:
                        bad_parse.append((hid, label, bi + 1, txt))

        def count_bar_clashes(bars_cs):
            tot = 0
            for bi, b in enumerate(sheet.bars):
                cs = bars_cs[bi]
                for idx, (t, txt) in enumerate(cs):
                    c = parse_chord(txt)
                    if not c:
                        continue
                    end = cs[idx + 1][0] if idx + 1 < len(cs) else 1.0 + b.length
                    if melody_clash_score(b, t, end, c) >= 1.5:
                        tot += 1
            return tot

        orig_clashes += count_bar_clashes(orig)
        med_clashes += count_bar_clashes(med)
        hard_clashes += count_bar_clashes(hard)

    node_script = (
        "const M = require('./tools/lead-sheet-editor/music.js');"
        "const list = JSON.parse(process.argv[1]);"
        "const bad = list.filter(c => !M.chordInfo(c));"
        "console.log(JSON.stringify(bad));"
    )
    r = subprocess.run(
        ['node', '-e', node_script, json.dumps(sorted(all_chords))],
        capture_output=True, text=True, cwd=ROOT, check=True,
    )
    musicjs_bad = json.loads(r.stdout.strip())

    print(f'Checked {len(ids)} sheets ({len(all_chords)} unique chord symbols):')
    print(f'  Clashes (>=1.5): orig={orig_clashes}  medium={med_clashes}  hard={hard_clashes}')
    print(f'  Medium == Hard: {same_count} sheets ({len(ids) - same_count} have distinct Hard vs Medium)')
    print(f'  Empty medium: {len(zero_med)}, Empty hard: {len(zero_hard)}')
    print(f'  Unparsed by ns_music.py: {len(bad_parse)} {bad_parse[:10]}')
    print(f'  Unparsed by music.js: {len(musicjs_bad)} {musicjs_bad[:10]}')
    if bad_parse or musicjs_bad or zero_med or zero_hard:
        sys.exit(1)


def cmd_view(ids: list[str]):
    load_all_base_chords()
    for hid in ids:
        sheet = load_orig_sheet(hid)
        orig = get_base_chords(hid, sheet)
        h_path = os.path.join(HARD_DIR, hid + '.txt')
        m_path = os.path.join(MED_DIR, hid + '.txt')
        med = read_chord_file(m_path, len(sheet.bars)) if os.path.exists(m_path) else [b.chords for b in sheet.bars]
        hard = read_chord_file(h_path, len(sheet.bars)) if os.path.exists(h_path) else [b.hard_chords for b in sheet.bars]
        print(f'=== {hid}: {sheet.title} (fifths={sheet.fifths}, minor={sheet.minor}) ===')
        for i, b in enumerate(sheet.bars):
            o_s = ', '.join(f'{t:g}:{c}' for t, c in (orig[i] if i < len(orig) else [])) or '·'
            m_s = ', '.join(f'{t:g}:{c}' for t, c in med[i]) or '·'
            h_s = ', '.join(f'{t:g}:{c}' for t, c in hard[i]) or '·'
            print(f'  b{i + 1:2d} | O:{o_s:18s} | M:{m_s:20s} | H:{h_s:24s}')


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    cmd = args[0]
    rest = args[1:]
    force = '--force' in rest
    from_sheet = '--from-sheet' in rest
    dry_run = '--dry-run' in rest
    use_all = '--all' in rest
    group = 'NS'
    ids = []
    i = 0
    while i < len(rest):
        if rest[i] == '--group' and i + 1 < len(rest):
            group = rest[i + 1]
            i += 2
        elif rest[i].startswith('-'):
            i += 1
        else:
            ids.append(rest[i])
            i += 1
    if use_all or (cmd in ('draft', 'derive', 'apply', 'check') and not ids):
        ids = all_group_ids(group)

    if cmd == 'draft':
        cmd_draft(ids, force=force, from_sheet=from_sheet)
    elif cmd == 'derive':
        cmd_derive(ids, force=force)
    elif cmd == 'apply':
        cmd_apply(ids)
    elif cmd == 'medium':
        cmd_medium(ids, dry_run=dry_run)
    elif cmd == 'check':
        cmd_check(ids)
    elif cmd == 'view':
        cmd_view(ids)
    else:
        sys.exit(f'Unknown command: {cmd}\n{__doc__}')


if __name__ == '__main__':
    main()
