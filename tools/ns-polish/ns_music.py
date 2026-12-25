#!/usr/bin/env python3
"""Shared music-theory, MEI parsing, chord spelling, and melody-fit helpers for NS lead sheets."""
from dataclasses import dataclass, field
import os
import re
import xml.etree.ElementTree as ET

MEI_NS = 'http://www.music-encoding.org/ns/mei'
XML_ID = '{http://www.w3.org/XML/1998/namespace}id'
NS = {'m': MEI_NS}

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
ALT = {'♯': 1, '#': 1, '♭': -1, 'b': -1, '𝄪': 2, '𝄫': -2, '': 0}
SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']

# Key-aware preferred note spellings for every major/minor key signature (-6..+6 fifths)
KEY_SPELL = {
    -6: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'C♭'],
    -5: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'],
    -4: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'],
    -3: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
    -2: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
    -1: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
     0: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
     1: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
     2: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
     3: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
     4: ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
     5: ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
     6: ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
}

KEY_ACC = {
    -6: {'b': -1, 'e': -1, 'a': -1, 'd': -1, 'g': -1, 'c': -1},
    -5: {'b': -1, 'e': -1, 'a': -1, 'd': -1, 'g': -1},
    -4: {'b': -1, 'e': -1, 'a': -1, 'd': -1},
    -3: {'b': -1, 'e': -1, 'a': -1},
    -2: {'b': -1, 'e': -1},
    -1: {'b': -1},
     0: {},
     1: {'f': 1},
     2: {'f': 1, 'c': 1},
     3: {'f': 1, 'c': 1, 'g': 1},
     4: {'f': 1, 'c': 1, 'g': 1, 'd': 1},
     5: {'f': 1, 'c': 1, 'g': 1, 'd': 1, 'a': 1},
     6: {'f': 1, 'c': 1, 'g': 1, 'd': 1, 'a': 1, 'e': 1},
}

CHORD_RE = re.compile(r'^([A-G])([♯#♭b𝄪𝄫]?)(.*?)(?:/([A-G])([♯#♭b𝄪𝄫]?))?$')

QUALITY_IVS = {
    '': (0, 4, 7),
    'm': (0, 3, 7),
    '7': (0, 4, 7, 10),
    'm7': (0, 3, 7, 10),
    'maj7': (0, 4, 7, 11),
    'sus4': (0, 5, 7),
    'sus2': (0, 2, 7),
    '7sus4': (0, 5, 7, 10),
    '6': (0, 4, 7, 9),
    'm6': (0, 3, 7, 9),
    '9': (0, 2, 4, 7, 10),
    'm9': (0, 2, 3, 7, 10),
    'maj9': (0, 2, 4, 7, 11),
    'add9': (0, 2, 4, 7),
    '11': (0, 4, 5, 7, 10),
    'm11': (0, 3, 5, 7, 10),
    '13': (0, 4, 7, 9, 10),
    '°': (0, 3, 6),
    'dim': (0, 3, 6),
    '°7': (0, 3, 6, 9),
    'dim7': (0, 3, 6, 9),
    'm7♭5': (0, 3, 6, 10),
    'm7b5': (0, 3, 6, 10),
    '+': (0, 4, 8),
    'aug': (0, 4, 8),
}


@dataclass(frozen=True)
class Chord:
    root: int
    qual: str
    bass: int | None = None  # None means root position

    @property
    def eff_bass(self) -> int:
        return self.root if self.bass is None else self.bass

    def tones(self) -> set[int]:
        ivs = QUALITY_IVS.get(self.qual, (0, 4, 7))
        return {(self.root + i) % 12 for i in ivs}

    def triad_tones(self) -> set[int]:
        ivs = QUALITY_IVS.get(self.qual, (0, 4, 7))[:3]
        return {(self.root + i) % 12 for i in ivs}

    def format(self, fifths: int) -> str:
        tbl = KEY_SPELL.get(fifths, FLATS if fifths < 0 else SHARPS)
        q = self.qual
        if q == 'dim':
            q = '°'
        elif q == 'dim7':
            q = '°7'
        elif q == 'm7b5':
            q = 'm7♭5'
        elif q == 'aug':
            q = '+'
        out = tbl[self.root % 12] + q
        if self.bass is not None and (self.bass % 12) != (self.root % 12):
            out += '/' + tbl[self.bass % 12]
        return out


def parse_chord(text: str) -> Chord | None:
    s = (text or '').strip().replace(' ', '')
    if not s or s.upper() == 'N.C.':
        return None
    m = CHORD_RE.match(s)
    if not m:
        return None
    r = (PC[m.group(1)] + ALT[m.group(2)]) % 12
    q = m.group(3)
    if q in ('Maj7', 'M7'):
        q = 'maj7'
    elif q == '2':
        q = 'add9'
    elif q == 'dim':
        q = '°'
    elif q == 'dim7':
        q = '°7'
    elif q == 'm7b5':
        q = 'm7♭5'
    elif q == 'aug':
        q = '+'
    elif q == 'sus':
        q = 'sus4'
    if q not in QUALITY_IVS:
        return None
    b = None
    if m.group(4):
        b = (PC[m.group(4)] + ALT[m.group(5)]) % 12
        if b == r:
            b = None
    return Chord(r, q, b)


def parse_fifths(sig: str) -> int:
    m = re.match(r'^(\d+)([sf])?$', (sig or '0').strip())
    if not m:
        return 0
    n = int(m.group(1))
    return -n if m.group(2) == 'f' else n


@dataclass
class NoteEvent:
    onset: float       # 1-based in meter.unit beats
    dur: float         # in meter.unit beats
    pc: int | None     # None for rest
    tied_in: bool = False
    tied_out: bool = False
    syl: str = ''


@dataclass
class Bar:
    num: int           # 1-based bar number
    count: int
    unit: int
    fifths: int
    length: float      # actual sum of events in meter.unit beats
    events: list[NoteEvent] = field(default_factory=list)
    chords: list[tuple[float, str]] = field(default_factory=list)  # untyped (or base) harms
    hard_chords: list[tuple[float, str]] = field(default_factory=list)
    has_section_mark: bool = False
    has_repeat_end: bool = False
    is_ending: bool = False

    @property
    def is_pickup(self) -> bool:
        return self.num == 1 and self.length < self.count - 0.05

    @property
    def strong_beats(self) -> list[float]:
        if self.count == 4 and self.unit == 4:
            return [1.0, 3.0]
        if self.count == 6 and self.unit == 8:
            return [1.0, 4.0]
        if self.count == 12 and self.unit == 8:
            return [1.0, 4.0, 7.0, 10.0]
        if self.count == 9 and self.unit == 8:
            return [1.0, 4.0, 7.0]
        if self.count == 6 and self.unit == 4:
            return [1.0, 4.0]
        if self.count == 4 and self.unit == 2:
            return [1.0, 3.0]
        return [1.0]

    @property
    def mid_beat(self) -> float | None:
        if self.count == 4 and self.unit in (4, 2) and self.length >= self.count - 0.05:
            return 3.0
        if self.count == 6 and self.unit in (8, 4) and self.length >= self.count - 0.05:
            return 4.0
        if self.count == 12 and self.unit == 8 and self.length >= 11.95:
            return 7.0
        if self.count == 2 and self.unit == 2 and self.length >= 1.95:
            return 2.0
        return None


@dataclass
class Sheet:
    hid: str
    title: str
    bars: list[Bar]
    tonic: int
    minor: bool
    fifths: int
    bpm: float


def load_mei(path: str, hid: str | None = None) -> Sheet:
    tree = ET.parse(path)
    root = tree.getroot()
    if hid is None:
        hid = os.path.splitext(os.path.basename(path))[0]

    title_el = root.find('.//m:title', NS)
    title = ''.join(title_el.itertext()).strip() if title_el is not None else hid

    sdef = root.find('.//m:scoreDef', NS)
    fifths = parse_fifths(sdef.attrib.get('key.sig', '0')) if sdef is not None else 0
    count = int(sdef.attrib.get('meter.count', '4')) if sdef is not None else 4
    unit = int(sdef.attrib.get('meter.unit', '4')) if sdef is not None else 4
    bpm = float(sdef.attrib.get('midi.bpm', '100')) if (sdef is not None and sdef.attrib.get('midi.bpm')) else 100.0

    tied_starts = set()
    tied_ends = set()
    for t in root.findall('.//m:tie', NS):
        s = t.attrib.get('startid', '').lstrip('#')
        e = t.attrib.get('endid', '').lstrip('#')
        if s:
            tied_starts.add(s)
        if e:
            tied_ends.add(e)

    bars: list[Bar] = []
    cur_fifths, cur_count, cur_unit = fifths, count, unit

    def parse_measure(m_el, in_ending=False):
        bar = Bar(
            num=len(bars) + 1,
            count=cur_count,
            unit=cur_unit,
            fifths=cur_fifths,
            length=0.0,
            is_ending=in_ending,
        )
        if m_el.attrib.get('right', '') in ('rptend', 'rptboth'):
            bar.has_repeat_end = True
        if m_el.findall('m:dir', NS):
            bar.has_section_mark = True

        # Track per-bar accidentals by (pname, oct)
        bar_acc: dict[tuple[str, str], int] = {}
        kmap = KEY_ACC.get(cur_fifths, {})
        state = [1.0]

        def walk(el, fac=1.0):
            for c in el:
                tag = c.tag.split('}')[-1]
                if tag in ('note', 'rest', 'space'):
                    d = int(c.attrib.get('dur', '4'))
                    dots = int(c.attrib.get('dots', '0'))
                    ln = (cur_unit / d) * (2.0 - 0.5 ** dots) * fac
                    if tag == 'note':
                        pn = c.attrib.get('pname', '')
                        octv = c.attrib.get('oct', '4')
                        acc = c.attrib.get('accid') or c.attrib.get('accid.ges')
                        if acc == 's':
                            off = 1
                            bar_acc[(pn, octv)] = 1
                        elif acc == 'f':
                            off = -1
                            bar_acc[(pn, octv)] = -1
                        elif acc == 'n':
                            off = 0
                            bar_acc[(pn, octv)] = 0
                        elif acc in ('x', 'ss'):
                            off = 2
                            bar_acc[(pn, octv)] = 2
                        elif acc == 'ff':
                            off = -2
                            bar_acc[(pn, octv)] = -2
                        else:
                            off = bar_acc.get((pn, octv), kmap.get(pn, 0))
                        pc = (PC[pn.upper()] + off) % 12 if pn.upper() in PC else None
                        nid = c.attrib.get(XML_ID, '')
                        syl_el = c.find('.//m:syl', NS)
                        syl = (syl_el.text or '').strip() if syl_el is not None else ''
                        bar.events.append(NoteEvent(
                            onset=state[0], dur=ln, pc=pc,
                            tied_in=nid in tied_ends, tied_out=nid in tied_starts, syl=syl,
                        ))
                    else:
                        bar.events.append(NoteEvent(onset=state[0], dur=ln, pc=None))
                    state[0] += ln
                elif tag == 'tuplet':
                    nf = fac * int(c.attrib.get('numbase', '2')) / int(c.attrib.get('num', '3'))
                    walk(c, nf)
                elif tag in ('beam', 'staff', 'layer'):
                    walk(c, fac)

        layer = m_el.find('.//m:layer', NS)
        if layer is not None:
            walk(layer)
        bar.length = round(state[0] - 1.0, 4)

        for h in m_el.findall('m:harm', NS):
            ts = round(float(h.attrib.get('tstamp', '1')), 3)
            txt = ''.join(h.itertext()).strip()
            htype = h.attrib.get('type', '')
            if htype == 'hard':
                bar.hard_chords.append((ts, txt))
            elif not htype:
                bar.chords.append((ts, txt))
        bar.chords.sort(key=lambda x: x[0])
        bar.hard_chords.sort(key=lambda x: x[0])
        bars.append(bar)

    def walk_score(el, in_ending=False):
        nonlocal cur_fifths, cur_count, cur_unit
        for c in el:
            tag = c.tag.split('}')[-1]
            if tag == 'measure':
                parse_measure(c, in_ending=in_ending)
            elif tag in ('scoreDef', 'staffDef'):
                if 'key.sig' in c.attrib:
                    cur_fifths = parse_fifths(c.attrib['key.sig'])
                if 'meter.count' in c.attrib:
                    cur_count = int(c.attrib['meter.count'])
                if 'meter.unit' in c.attrib:
                    cur_unit = int(c.attrib['meter.unit'])
                walk_score(c, in_ending=in_ending)
            elif tag == 'ending':
                walk_score(c, in_ending=True)
            elif tag in ('section', 'staffGrp'):
                walk_score(c, in_ending=in_ending)

    score = root.find('.//m:score', NS)
    if score is not None:
        walk_score(score)

    major_tonic = (fifths * 7) % 12
    # Detect minor key from final chord (same rule as simplify.js)
    last_chord = None
    for b in reversed(bars):
        if b.chords:
            last_chord = parse_chord(b.chords[-1][1])
            if last_chord:
                break
    minor = bool(last_chord and last_chord.root == (major_tonic + 9) % 12 and last_chord.qual.startswith('m'))
    tonic = (major_tonic + 9) % 12 if minor else major_tonic

    return Sheet(hid=hid, title=title, bars=bars, tonic=tonic, minor=minor, fifths=fifths, bpm=bpm)


def span_notes(bar: Bar, t0: float, t1: float) -> list[tuple[NoteEvent, float]]:
    """Return melody notes (non-rest) overlapping [t0, t1) with overlap duration in beats."""
    out = []
    for e in bar.events:
        if e.pc is None:
            continue
        a = max(e.onset, t0)
        z = min(e.onset + e.dur, t1)
        if z - a > 1e-4:
            out.append((e, z - a))
    return out


def melody_clash_score(bar: Bar, t0: float, t1: float, chord: Chord) -> float:
    """Return 0.0 for clean fit, >0 for clashes (heavier on span start, strong beats, long notes)."""
    tones = chord.tones()
    score = 0.0
    notes = span_notes(bar, t0, t1)
    if not notes:
        return 0.0
    # Avoid minor-2nd clash with maj7 when melody holds the root (e.g., C melody over Cmaj7 or F over Fmaj7)
    is_maj7 = chord.qual in ('maj7', 'maj9')
    for idx, (e, ov) in enumerate(notes):
        if e.pc not in tones:
            # Check if it's a brief passing/appoggiatura eighth note that resolves immediately into a chord tone
            starts_here = abs(e.onset - t0) < 0.02
            is_short = e.dur <= (0.51 if bar.unit == 4 else 1.01)
            next_resolves = (
                idx + 1 < len(notes)
                and notes[idx + 1][0].pc in tones
                and abs(notes[idx + 1][0].pc - e.pc) % 12 in (1, 2, 10, 11)
            )
            if is_short and not starts_here:
                continue  # brief off-beat passing tone
            if is_short and starts_here and next_resolves and ov <= 0.51:
                score += 0.35  # gentle appoggiatura
                continue
            weight = 3.0 if starts_here else (2.0 if ov >= 1.0 else 1.0)
            # Half-step clash against a chord tone (especially major 3rd vs 4th) is harsher
            harsh = any((e.pc - t) % 12 in (1, 11) for t in chord.triad_tones())
            score += weight * ov * (1.8 if harsh else 1.0)
        elif is_maj7 and e.pc == chord.root and ov >= 1.0:
            # Sustained root in melody rubs slightly against maj7 in simple lead-sheet voicing
            score += 0.6
    return score


def chord_fits_cleanly(bar: Bar, t0: float, t1: float, chord: Chord, max_clash: float = 0.4) -> bool:
    return melody_clash_score(bar, t0, t1, chord) <= max_clash
