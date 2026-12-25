#!/usr/bin/env python3
"""Safe, playback-identical note-notation simplification for NS LilyPond lead sheets.

Cleans up cluttered tied subdivisions and split rests inside a measure (never crossing
barlines or hiding the mid-bar boundary in 4/4 or 6/8), automatically skipping any NS sheet
referenced by sheetLyrics/*.json overlays so translation note-ID mappings remain 100% intact.

Patterns simplified (within one measure, same pitch, tied):
  4/4: p16~ p16 -> p8, p8~ p8 (within half-bar) -> p4, p8~ p4 / p4~ p8 (within half-bar) -> p4.,
       p8~ p2 (beat 1.5..4) -> p4.~ p4 (exposes beat 3), p4~ p4 (beats 1-2 or 3-4) -> p2,
       p2~ p4 (beats 1-3) -> p2., p2~ p2 (whole bar) -> p1; r8 r8 -> r4, r4 r4 (beats 1-2/3-4) -> r2.
  3/4: p16~ p16 -> p8, p8~ p8 -> p4, p8~ p4 / p4~ p8 -> p4., p4~ p4 -> p2, p4~ p2 -> p2., r8 r8 -> r4.
  6/8: p16~ p16 -> p8, p8~ p8 / p8~ p4 / p4~ p8 (within each dotted-quarter half) -> p4 / p4.,
       p4.~ p4. (whole bar) -> p2., r8 r8 (start of half) -> r4.

Usage:
  python3 tools/ns-polish/clean_notes.py [--write] [--ids NS19 NS858 ...]
"""
from fractions import Fraction as F
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
LY_DIR = os.path.join(ROOT, 'tools', 'svg-to-lilypond', 'ly', 'piano')
MEI_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetMei')
SL_DIR = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'sheetLyrics')

sys.path.insert(0, os.path.join(ROOT, 'tools', 'svg-to-lilypond', 'tools'))
import ly_to_mei  # noqa: E402
import arrange_ns  # noqa: E402

NOTE_FULL = re.compile(
    r'^([a-g](?:isis|eses|is|es|s)?)([\',]*)(\d+)(\.*)([~\[\]()\\]*)(.*)$'
)
REST_FULL = re.compile(r'^r(\d+)(\.*)$')


def overlay_parents() -> set[str]:
    parents = set()
    if not os.path.isdir(SL_DIR):
        return parents
    for fn in os.listdir(SL_DIR):
        if not fn.endswith('.json'):
            continue
        try:
            d = json.load(open(os.path.join(SL_DIR, fn), encoding='utf8'))
            p = d.get('parent')
            if p:
                parents.add(p)
        except Exception:
            pass
    return parents


def tok_dur(tok: str) -> F | None:
    m = NOTE_FULL.match(tok)
    if not m:
        m2 = re.match(r'^([rsR])(\d+)(\.*)', tok)
        if not m2:
            return None
        d = int(m2.group(2))
        dots = len(m2.group(3))
        val = F(1, d)
        return val * (2 - F(1, 2 ** dots))
    d = int(m.group(3))
    dots = len(m.group(4))
    val = F(1, d)
    return val * (2 - F(1, 2 ** dots))


def parse_pitch_tok(tok: str):
    m = NOTE_FULL.match(tok)
    if not m:
        return None
    return m.group(1) + m.group(2), int(m.group(3)), len(m.group(4)), m.group(5), m.group(6)


def parse_rest_tok(tok: str):
    m = REST_FULL.match(tok)
    if not m:
        return None
    return int(m.group(1)), len(m.group(2))


def strip_beam(art: str) -> str:
    return art.replace('[', '').replace(']', '')


def merge_art(a1: str, a2: str, keep_tie_out: bool) -> str:
    """The marks of two tied notes written as one: every slur that ends or starts on either note is kept, except one
    that starts on the first and ends on the second (it has no length any more)."""
    out = ''
    for o, c in (('\\(', '\\)'), ('(', ')')):
        x1, x2 = (a1, a2) if o != '(' else (re.sub(r'\\[()]', '', a1), re.sub(r'\\[()]', '', a2))
        inside = min(x1.count(o), x2.count(c))
        out += c * (x1.count(c) + x2.count(c) - inside) + o * (x1.count(o) - inside + x2.count(o))
    if keep_tie_out and '~' in a2:
        out += '~'
    return out


def fix_dangling_beams(bar_toks: list[str]) -> list[str]:
    opens = []
    out = list(bar_toks)
    for i, t in enumerate(out):
        if '[' in t and ']' in t:
            out[i] = t.replace('[', '').replace(']', '')
        elif '[' in t:
            opens.append(i)
        elif ']' in t:
            if opens:
                opens.pop()
            else:
                out[i] = t.replace(']', '')
    for i in opens:
        out[i] = out[i].replace('[', '')
    i = 0
    while i < len(out):
        if '[' in out[i]:
            j = i + 1
            while j < len(out) and ']' not in out[j]:
                j += 1
            if j < len(out):
                span = out[i:j + 1]
                bad = any(
                    (parse_pitch_tok(st) and parse_pitch_tok(st)[1] <= 4)
                    or re.match(r'^[rsR]', st)
                    for st in span
                )
                if bad:
                    out[i] = out[i].replace('[', '')
                    out[j] = out[j].replace(']', '')
                i = j + 1
                continue
        i += 1
    return out


def merged_duration_str(meter: str, pos: F, d1: F, d2: F) -> str | None:
    """Return simplified LilyPond duration string (e.g. '4', '4.', '2', '2.', '1') if safe in meter, else None."""
    tot = d1 + d2
    if meter == '4/4':
        if d1 == F(1, 16) and d2 == F(1, 16) and pos in (F(0), F(1, 16), F(1, 4), F(5, 16), F(1, 2), F(9, 16), F(3, 4), F(13, 16)):
            return '8'
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(1, 8), F(1, 2), F(5, 8)):
            return '4'
        if ((d1 == F(1, 8) and d2 == F(1, 4) and pos in (F(1, 8), F(5, 8)))
                or (d1 == F(1, 4) and d2 == F(1, 8) and pos in (F(0), F(1, 2)))):
            return '4.'
        if d1 == F(1, 4) and d2 == F(1, 4) and pos in (F(0), F(1, 2)):
            return '2'
        if d1 == F(1, 2) and d2 == F(1, 4) and pos == F(0):
            return '2.'
        if d1 == F(1, 2) and d2 == F(1, 2) and pos == F(0):
            return '1'
    elif meter == '3/4':
        if d1 == F(1, 16) and d2 == F(1, 16) and pos in (F(0), F(1, 16), F(1, 4), F(5, 16), F(1, 2), F(9, 16)):
            return '8'
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(1, 8), F(1, 4), F(3, 8), F(1, 2)):
            return '4'
        if ((d1 == F(1, 8) and d2 == F(1, 4) and pos in (F(1, 8), F(3, 8)))
                or (d1 == F(1, 4) and d2 == F(1, 8) and pos in (F(0), F(1, 4)))):
            return '4.'
        if d1 == F(1, 4) and d2 == F(1, 4) and pos in (F(0), F(1, 4)):
            return '2'
        if ((d1 == F(1, 4) and d2 == F(1, 2)) or (d1 == F(1, 2) and d2 == F(1, 4))) and pos == F(0):
            return '2.'
    elif meter == '6/8':
        if d1 == F(1, 16) and d2 == F(1, 16) and pos in (F(0), F(1, 8), F(1, 4), F(3, 8), F(1, 2), F(5, 8)):
            return '8'
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(3, 8)):
            return '4'
        if ((d1 == F(1, 8) and d2 == F(1, 4)) or (d1 == F(1, 4) and d2 == F(1, 8))) and pos in (F(0), F(3, 8)):
            return '4.'
        if d1 == F(3, 8) and d2 == F(3, 8) and pos == F(0):
            return '2.'
    return None


def merged_rest_str(meter: str, pos: F, d1: F, d2: F) -> str | None:
    if meter == '4/4':
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(1, 4), F(1, 2), F(3, 4)):
            return 'r4'
        if d1 == F(1, 4) and d2 == F(1, 4) and pos in (F(0), F(1, 2)):
            return 'r2'
    elif meter == '3/4':
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(1, 4), F(1, 2)):
            return 'r4'
    elif meter == '6/8':
        if d1 == F(1, 8) and d2 == F(1, 8) and pos in (F(0), F(3, 8)):
            return 'r4'
        if ((d1 == F(1, 4) and d2 == F(1, 8)) or (d1 == F(1, 8) and d2 == F(1, 4))) and pos in (F(0), F(3, 8)):
            return 'r4.'
    return None


def clean_song_ly(txt: str) -> tuple[str, int]:
    """Return (new_txt, num_simplifications). Returns (txt, 0) if skipped or unchanged."""
    g_m = re.search(r'global\s*=\s*\{(.*?)\n\}', txt, re.S)
    if not g_m:
        return txt, 0
    tm = re.search(r'\\time\s+(\d+/\d+)', g_m.group(1))
    if not tm or tm.group(1) not in ('4/4', '3/4', '6/8'):
        return txt, 0
    meter = tm.group(1)
    expected_bar_dur = {'4/4': F(1), '3/4': F(3, 4), '6/8': F(3, 4)}[meter]

    mel_m = re.search(r'(melody\s*=\s*\{\n)(.*?)(\n\})', txt, re.S)
    if not mel_m:
        return txt, 0
    mel_body = mel_m.group(2)
    if '\\time ' in mel_body or '<<' in mel_body:
        return txt, 0

    verse_blocks = []
    for vname in ly_to_mei.VERSE_NAMES:
        vm = re.search(rf'({vname}\s*=\s*\\lyricmode\s*\{{\n)(.*?)(\n\}})', txt, re.S)
        if vm:
            verse_blocks.append((vname, vm))
    if not verse_blocks:
        return txt, 0

    mtoks = ly_to_mei.tokens(mel_body)
    bars: list[list[str]] = [[]]
    for t in mtoks:
        if t == '|':
            bars.append([])
        else:
            bars[-1].append(t)

    # Count ALL pitched notes in melody (including inside \tuplet { ... })
    def count_notes_in_toks(toks):
        return sum(1 for t in toks if parse_pitch_tok(t) is not None)

    total_notes_before = count_notes_in_toks(mtoks)
    verse_data = []
    for vname, vm in verse_blocks:
        ltoks = ly_to_mei.tokens(vm.group(2))
        note_lidx = []
        i = 0
        while i < len(ltoks):
            t = ltoks[i]
            if t == '\\set':
                i += 4
                continue
            if t in ('--', '__'):
                i += 1
                continue
            note_lidx.append(i)
            i += 1
        if len(note_lidx) != total_notes_before:
            return txt, 0
        verse_data.append((vname, vm, ltoks, note_lidx))

    changes = 0
    drop_note_indices: set[int] = set()
    swap_note_indices: list[tuple[int, int]] = []
    new_bars: list[list[str]] = []

    note_idx = 0
    for btoks in bars:
        # If this individual bar contains a tuplet, leave the bar untouched and advance note_idx accurately!
        if any(t == '\\tuplet' for t in btoks):
            note_idx += count_notes_in_toks(btoks)
            new_bars.append(btoks)
            continue

        bar_dur = sum((tok_dur(t) or F(0)) for t in btoks)
        is_full_bar = (bar_dur == expected_bar_dur)
        pos = F(0)
        out_b: list[str] = []
        k = 0
        while k < len(btoks):
            t = btoks[k]
            # Try rest merge first
            r1 = parse_rest_tok(t)
            if r1 is not None:
                d1 = tok_dur(t)
                assert d1 is not None
                if is_full_bar and k + 1 < len(btoks):
                    r2 = parse_rest_tok(btoks[k + 1])
                    if r2 is not None:
                        d2 = tok_dur(btoks[k + 1])
                        assert d2 is not None
                        mr = merged_rest_str(meter, pos, d1, d2)
                        if mr:
                            out_b.append(mr)
                            pos += d1 + d2
                            k += 2
                            changes += 1
                            continue
                out_b.append(t)
                pos += d1
                k += 1
                continue

            p1 = parse_pitch_tok(t)
            if p1 is None:
                d0 = tok_dur(t)
                if d0 is not None:
                    pos += d0
                out_b.append(t)
                k += 1
                continue

            d1 = tok_dur(t)
            assert d1 is not None
            if is_full_bar and '~' in p1[3] and not p1[4] and k + 1 < len(btoks):
                t2 = btoks[k + 1]
                p2 = parse_pitch_tok(t2)
                if p2 is not None and p2[0] == p1[0] and not p2[4]:
                    d2 = tok_dur(t2)
                    assert d2 is not None
                    n1_idx = note_idx
                    n2_idx = note_idx + 1

                    # Special 4/4 pattern (no note dropped): p8~ p2 at beat 1.5 -> p4.~ p4
                    if meter == '4/4' and p1[1] == 8 and p1[2] == 0 and p2[1] == 2 and p2[2] == 0 and pos == F(1, 8):
                        out_b.append(f'{p1[0]}4.{strip_beam(p1[3])}')
                        out_b.append(f'{p2[0]}4{strip_beam(p2[3])}')
                        pos += d1 + d2
                        note_idx += 2
                        k += 2
                        changes += 1
                        continue

                    mdur = merged_duration_str(meter, pos, d1, d2)
                    if mdur:
                        ok = True
                        need_swap = False
                        for _, _, ltoks, nlidx in verse_data:
                            s1 = ltoks[nlidx[n1_idx]]
                            s2 = ltoks[nlidx[n2_idx]]
                            if s1 != '_' and s2 != '_':
                                ok = False
                                break
                            if s1 == '_' and s2 != '_':
                                need_swap = True
                        if ok:
                            art = merge_art(p1[3], p2[3], keep_tie_out=True)
                            out_b.append(f'{p1[0]}{mdur}{art}')
                            drop_note_indices.add(n2_idx)
                            if need_swap:
                                swap_note_indices.append((n1_idx, n2_idx))
                            pos += d1 + d2
                            note_idx += 2
                            k += 2
                            changes += 1
                            continue

            out_b.append(t)
            pos += d1
            note_idx += 1
            k += 1

        new_bars.append(fix_dangling_beams(out_b))

    if changes == 0:
        return txt, 0

    first = new_bars[0]
    prefix = []
    while first and first[0] in ('\\clef', 'treble', '\\global'):
        prefix.append(first.pop(0))
    prefix_lines = []
    if '\\clef' in prefix:
        prefix_lines.append('  \\clef treble')
    if '\\global' in prefix:
        prefix_lines.append('  \\global')
    body_str = ' | '.join(' '.join(b) for b in new_bars)
    new_mel = '\n'.join(prefix_lines + ['  ' + body_str])
    new_txt = txt[:mel_m.start()] + mel_m.group(1) + new_mel + mel_m.group(3) + txt[mel_m.end():]

    for vname, _, ltoks, nlidx in verse_data:
        lt = list(ltoks)
        for keep_i, drop_i in swap_note_indices:
            if lt[nlidx[keep_i]] == '_' and lt[nlidx[drop_i]] != '_':
                lt[nlidx[keep_i]] = lt[nlidx[drop_i]]
                lt[nlidx[drop_i]] = '_'
        drop_lidx = {nlidx[i] for i in drop_note_indices}
        rebuilt = [tok for idx, tok in enumerate(lt) if idx not in drop_lidx]
        vm2 = re.search(rf'({vname}\s*=\s*\\lyricmode\s*\{{\n)(.*?)(\n\}})', new_txt, re.S)
        if not vm2:
            return txt, 0
        new_txt = new_txt[:vm2.start()] + vm2.group(1) + '  ' + ' '.join(rebuilt) + vm2.group(3) + new_txt[vm2.end():]

    return new_txt, changes


def keep_sheet_data(hid: str, old: str):
    """A sheet written again from its .ly has only what the .ly knows: put back the <identifier>s it had (hands, ...),
    any richer <back> verses block, and its Medium and Hard chords (ly_to_mei itself keeps the tempo; mark_lines, run at
    the end, the line ends)."""
    path = os.path.join(MEI_DIR, hid + '.mei')
    new = open(path, encoding='utf8').read()
    changed = False
    ids = [m.group(0) for m in re.finditer(r'<identifier type="([^"]+)">[^<]*</identifier>', old)
           if m.group(1) not in ('hymn', 'number')]
    if ids:
        new = new.replace('</pubStmt>', ''.join(ids) + '</pubStmt>', 1)
        changed = True
    old_back = re.search(r'<back>.*?</back>', old, re.S)
    new_back = re.search(r'<back>.*?</back>', new, re.S)
    if old_back and (not new_back or len(old_back.group(0)) > len(new_back.group(0))):
        if new_back:
            new = new[:new_back.start()] + old_back.group(0) + new[new_back.end():]
        else:
            new = new.replace('</body>', '</body>\n' + old_back.group(0), 1)
        changed = True
    if changed:
        open(path, 'w', encoding='utf8').write(new)
    if os.path.exists(os.path.join(arrange_ns.MED_DIR, hid + '.txt')):
        arrange_ns.cmd_apply([hid], quiet=True)


def main():
    write = '--write' in sys.argv
    group = 'NS'
    ids = []
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == '--group' and i + 1 < len(args):
            group = args[i + 1]
            i += 2
        elif args[i].startswith('-'):
            i += 1
        else:
            ids.append(args[i])
            i += 1
    if not ids:
        ids = sorted(
            f[:-3] for f in os.listdir(LY_DIR)
            if f.startswith(group) and f.endswith('.ly') and f != group + '.ly'
            and re.match(rf'^{re.escape(group)}\d', f[:-3])
        )
    protected = overlay_parents()
    changed_ids = []
    total_changes = 0
    skipped_overlay = 0

    for hid in ids:
        if hid in protected:
            skipped_overlay += 1
            continue
        ly_path = os.path.join(LY_DIR, hid + '.ly')
        if not os.path.exists(ly_path):
            continue
        orig = open(ly_path, encoding='utf8').read()
        # Run up to 2 passes inside the same song (e.g. r8 r8 -> r4 then r4 r4 -> r2)
        cur = orig
        tot = 0
        for _ in range(2):
            nxt, n = clean_song_ly(cur)
            if n == 0:
                break
            cur = nxt
            tot += n
        if tot > 0:
            if write:
                open(ly_path, 'w', encoding='utf8').write(cur)
                mei_path = os.path.join(MEI_DIR, hid + '.mei')
                old_mei = open(mei_path, encoding='utf8').read() if os.path.exists(mei_path) else ''
                r = subprocess.run(
                    [sys.executable, os.path.join(ROOT, 'tools', 'svg-to-lilypond', 'tools', 'ly_to_mei.py'),
                     ly_path, '-o', mei_path],
                    capture_output=True, text=True,
                )
                if r.returncode != 0:
                    open(ly_path, 'w', encoding='utf8').write(orig)
                    print(f'REVERT {hid}: ly_to_mei failed: {r.stderr.strip()[:120]}')
                    continue
                keep_sheet_data(hid, old_mei)
            changed_ids.append((hid, tot))
            total_changes += tot

    print(f'Scanned {len(ids)} {group} .ly files (skipped {skipped_overlay} with sheetLyrics overlays): '
          f'{len(changed_ids)} files simplified ({total_changes} additional cleanups)')
    if changed_ids:
        top = sorted(changed_ids, key=lambda x: -x[1])[:20]
        print('Top simplified:', ', '.join(f'{h}({n})' for h, n in top))

    if write and changed_ids:
        hids = [h for h, _ in changed_ids]
        r = subprocess.run(
            [sys.executable, os.path.join(ROOT, 'tools', 'sheet-lines', 'mark_lines.py'), '--write'] + hids,
            capture_output=True, text=True, cwd=ROOT,
        )
        print('mark_lines:', r.stdout.strip(), r.stderr.strip())


if __name__ == '__main__':
    main()
