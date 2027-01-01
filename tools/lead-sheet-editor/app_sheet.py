"""The app's sheets (app/src/main/assets/sheetMei/<id>.mei) in the editor, and back.

  read(mei)                 an app sheet as the editor's leadsheet.json (a dict); NotHere when the editor cannot hold it: four voices, chords
                            only, a second voice, a key or time that changes, bars of uneven length
  merge(app, base, cur)     the app sheet with the changes of the editor put in. base and cur are music.js toMei() of the sheet as read from the
                            app and as it is now. Only the bars that differ are written new; the others keep their text to the letter, and the
                            notes keep their ids where they can (the translations in sheetLyrics/ hang their words on them).

  python3 tools/lead-sheet-editor/app_sheet.py NS1028 [...]     prints what the editor would open (test_app_sheet.cjs runs over all sheets)
"""
import difflib, html, json, re, sys
import xml.etree.ElementTree as ET
from pathlib import Path

NS, XID = '{http://www.music-encoding.org/ns/mei}', '{http://www.w3.org/XML/1998/namespace}id'
PC = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
ALTER = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'x': 2, 'ff': -2}
MAJOR = {-7: 'Cb', -6: 'Gb', -5: 'Db', -4: 'Ab', -3: 'Eb', -2: 'Bb', -1: 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#'}
MINOR = {-7: 'Ab', -6: 'Eb', -5: 'Bb', -4: 'F', -3: 'C', -2: 'G', -1: 'D', 0: 'A', 1: 'E', 2: 'B', 3: 'F#', 4: 'C#', 5: 'G#', 6: 'D#', 7: 'A#'}
SHARP = [('c', 0), ('c', 1), ('d', 0), ('d', 1), ('e', 0), ('f', 0), ('f', 1), ('g', 0), ('g', 1), ('a', 0), ('a', 1), ('b', 0)]
FLAT = [('c', 0), ('d', -1), ('d', 0), ('e', -1), ('e', 0), ('f', 0), ('g', -1), ('g', 0), ('a', -1), ('a', 0), ('b', -1), ('b', 0)]
SPAN = {4: 2, 8: 4, 16: 8}   # a triplet of this many sixteenths -> the written length of each note (music.js TRIP)


class NotHere(Exception):
    """The editor does not open this sheet; .kind is 'voices' for a four-part sheet."""
    def __init__(self, text, kind='other'):
        super().__init__(text); self.kind = kind


def tag(e): return e.tag.replace(NS, '') if isinstance(e.tag, str) else ''
def whole(x): return abs(x - round(x)) < 1e-6
def ref(e, name): return (e.get(name) or '').lstrip('#')
def is_four_part(mei):
    return bool(re.search(r'<identifier type="parts">|<staffDef[^>]*\bn="2"|<staff\b[^>]*\bn="2"', mei))


def read(mei, key=None):
    """key: the hymn's key as the database has it ("E Minor"), which says major or minor."""
    if is_four_part(mei): raise NotHere('This sheet has four voices. The editor only opens lead sheets (one melody with chords), so that a four-part sheet is never changed by accident.', 'voices')
    if re.search(r'<identifier type="kind">\s*chords', mei): raise NotHere('This hymn has only words and chords in the app, no notes, so there is no sheet to edit.')
    root = ET.fromstring(words_to_start(mei)[0]); score = root.find('.//' + NS + 'score')
    if any(l.get('n') not in (None, '1') for l in score.iter(NS + 'layer')): raise NotHere('This sheet has a second voice under the melody, which the editor cannot keep apart.')
    defs = list(score.iter(NS + 'scoreDef')); sd = defs[0]
    for d in defs[1:]:
        if any(d.get(a) is not None and d.get(a) != sd.get(a) for a in ('key.sig', 'meter.count', 'meter.unit')): raise NotHere('The key or the time changes in the middle of this sheet, which the editor cannot write.')
        raise NotHere('The key, time or tempo is written again in the middle of this sheet, which the editor cannot write.')
    sig = sd.get('key.sig') or '0'; f = 0 if sig == '0' else int(sig[:-1]) * (1 if sig[-1] == 's' else -1)
    time = [int(sd.get('meter.count')), int(sd.get('meter.unit'))]; bar = round(time[0] * 16 / time[1]); per = 16 / time[1]
    keyalt = {l: (1 if f > 0 else -1) for i, l in enumerate('fcgdaeb' if f > 0 else 'beadgcf') if i < abs(f)}
    minor = bool(key and re.search(r'\bminor\b', key, re.I))
    tied_to = {}   # a note's id -> the ids it is tied from (two endings can be tied from one note)
    for t in score.iter(NS + 'tie'): tied_to.setdefault(ref(t, 'endid'), []).append(ref(t, 'startid'))
    fermatas = {ref(x, 'startid') for x in score.iter(NS + 'fermata')}
    notes, measures = [], []   # notes carry '_id' (the last written piece) until the end

    def walk(el, ending):
        for e in el:
            k = tag(e)
            if k == 'measure': measures.append((e, ending))
            elif k == 'ending': walk(e, e)
            elif k in ('section', 'score'): walk(e, ending)
    walk(score, None)
    pickup = 0; nv = 1
    for bi, (m, ending) in enumerate(measures):
        layer = m.find('.//' + NS + 'layer'); items, state, pos = [], {}, 0.0   # items: [pos, length, element, triplet place]

        def take(el, ratio=1.0):
            nonlocal pos
            for e in el:
                k = tag(e)
                if k in ('note', 'rest', 'space'):
                    d = 16 / int(e.get('dur')) * (1.5 if e.get('dots') == '1' else 1.75 if e.get('dots') == '2' else 1) * ratio
                    items.append([pos, d, e, 0]); pos += d
                elif k in ('mRest', 'mSpace'): items.append([pos, bar - pos, e, 0]); pos = bar
                elif k == 'beam': take(e, ratio)
                elif k == 'tuplet':
                    a, p0 = len(items), pos
                    take(e, ratio * int(e.get('numbase')) / int(e.get('num')))
                    got, S = items[a:], pos - p0
                    if len(got) != 3 or not whole(S) or round(S) not in SPAN or len({x[2].get('dur') for x in got}) > 1 or any(x[2].get('dots') for x in got):
                        raise NotHere('Bar %s has a triplet that is not three equal notes, which the editor cannot write.' % m.get('n'))
                    S = round(S); cut = [0, round(S / 3), round(2 * S / 3), S]
                    for i, x in enumerate(got): x[0], x[1], x[3] = p0 + cut[i], cut[i + 1] - cut[i], i + 1
                    pos = p0 + S
                elif k not in ('clef', 'barLine'): raise NotHere('Bar %s has a <%s>, which the editor does not know.' % (m.get('n'), k))
        take(layer)
        if any(not whole(x[1]) or not whole(x[0]) for x in items): raise NotHere('Bar %s has notes shorter than a sixteenth.' % m.get('n'))
        size = round(pos)
        if size != bar:
            if bi == 0 and 0 < size < bar: pickup = size
            elif bi == len(measures) - 1 and 0 < size < bar: pass   # the last bar without its rests: the editor fills it up
            else: raise NotHere('Bar %s is %s than the others, which the editor cannot write.' % (m.get('n'), 'shorter' if size < bar else 'longer'))
        harms, marks, tempos, dirs = {}, {}, {}, []
        first_id = {e.get(XID): p for p, _, e, _ in items if e.get(XID)}
        for e in m:
            k = tag(e); ts = e.get('tstamp'); at = first_id.get(ref(e, 'startid')) if e.get('startid') else (float(ts) - 1) * per if ts else 0.0
            if k == 'harm' and e.get('type') in (None, ''):
                near = min((x[0] for x in items if x[3]), key=lambda p: abs(p - at), default=None)   # a chord inside a triplet is on one of its notes
                harms[near if near is not None and not whole(at) and abs(near - at) < 0.5 else at] = ''.join(e.itertext()).strip()
            elif k == 'dir':
                text = ''.join(e.itertext()).strip(); box = any(r.get('rend') == 'box' for r in e.iter(NS + 'rend'))
                if at is None: raise NotHere('Bar %s has words (%s) on a note that is not there.' % (m.get('n'), text))
                if box and e.get('place') != 'below' and at in {x[0] for x in items} and at not in marks: marks[at] = text
                else:
                    d = {'beat': at / per + 1, 'text': text}
                    if whole(d['beat']): d['beat'] = round(d['beat'])
                    if box: d['box'] = True
                    if e.get('place') == 'below': d['place'] = 'below'
                    dirs.append(d)
            elif k == 'tempo' and e.get('midi.bpm'): tempos[at] = round(float(e.get('midi.bpm')))
        start = len(notes)
        for p, d, e, tp in items:
            k, parts = tag(e), [(p, d)]
            for c in sorted(set(harms) | set(tempos)):   # a chord that comes while a note is held: the note is cut there and tied
                if parts[-1][0] < c < p + d:
                    if not whole(c) or tp: raise NotHere('Bar %s has a chord at a place the editor cannot write (beat %s).' % (m.get('n'), c / per + 1))
                    a = parts.pop(); parts += [(a[0], c - a[0]), (c, a[0] + a[1] - c)]
            for i, (pp, dd) in enumerate(parts):
                n = {'p': None, 'd': round(dd)}
                if k == 'note':
                    name, octv = e.get('pname'), e.get('oct'); acc = e.get('accid') or e.get('accid.ges')
                    if acc is None:
                        x = e.find(NS + 'accid'); acc = x is not None and (x.get('accid') or x.get('accid.ges')) or None
                    if acc is not None: state[name + octv] = ALTER[acc]
                    alt = state.get(name + octv, keyalt.get(name, 0)); n['p'] = 12 * (int(octv) + 1) + PC[name] + alt
                    flat = f < 0
                    if (FLAT if flat else SHARP)[n['p'] % 12] != (name, alt):
                        n['e'] = True if (SHARP if flat else FLAT)[n['p'] % 12] == (name, alt) else '%s%d' % (name, alt)
                    words = {}
                    for v in e.iter(NS + 'verse'):
                        s = v.find(NS + 'syl')
                        if s is None: continue
                        w = re.sub(r'\s+', ' ', ''.join(s.itertext())).strip()
                        words[int(v.get('n'))] = w + '-' if s.get('wordpos') in ('i', 'm') else re.sub(r'-$', '\u2011', w)
                    if words and i == 0: nv = max(nv, max(words)); n['w'] = [words.get(x + 1, '') for x in range(max(words))]
                    else: n['w'] = ['']
                    if i: n['tie'] = True
                    elif e.get(XID) in tied_to and notes:
                        src = [x for x in reversed(notes) if x.get('_id') in tied_to[e.get(XID)]]
                        if src and src[0]['p'] == n['p']:
                            if src[0] is notes[-1]: n['tie'] = True
                            else: n['_far'] = True; n['tie'] = True   # the second ending's note, tied from before the first one
                    if i == len(parts) - 1:
                        n['_id'] = e.get(XID)
                        if e.get(XID) in fermatas: n['fermata'] = True
                elif k in ('space', 'mSpace'): n['hide'] = True
                elif e.get(XID) in fermatas and i == len(parts) - 1: n['fermata'] = True
                if pp in harms: n['ch'] = harms.pop(pp)
                if pp in tempos: n['bpm'] = tempos.pop(pp)
                if pp in marks and i == 0: n['mark'] = marks.pop(pp)
                if tp == 1: n['tp'] = True
                if tp: n['_tp'] = True
                n['_bar'] = bi; notes.append(n)
        if harms: raise NotHere('Bar %s has a chord after its last note.' % m.get('n'))
        here = {'dirs': dirs} if dirs else {}
        if m.get('left') == 'rptstart': here['rptstart'] = True
        if m.get('right') == 'rptend' and m.get('type') != 'loop': here['rptend'] = True
        elif m.get('right') not in (None, 'end', 'rptend'): here['right'] = m.get('right')
        if ending is not None:
            no = re.match(r'\d+', ending.get('n') or ending.get('label') or '1'); here['ending'] = int(no.group(0)) if no else 1
            if ending.get('label'): here['label'] = ending.get('label')
        if start < len(notes):
            if here: notes[start]['bar'] = here
            if m.get('type') in ('loop', 'end') and (bi == 0 or measures[bi - 1][0].get('type') != m.get('type')): notes[start]['only'] = m.get('type')
    # a note that is only written in two (over a bar line, or 2+4) is one note for the editor; what begins with a chord or a sign stays apart
    out = []
    for n in notes:
        b = out[-1] if out else None
        if (b and n.get('tie') and not n.get('_far') and b['p'] == n['p'] and not any(n.get(k) for k in ('ch', 'bpm', 'mark', 'bar', 'only', '_tp')) and not b.get('_tp')
                and not any(n['w'])):
            b['d'] += n['d']; b['_id'] = n.get('_id')
            if n.get('fermata'): b['fermata'] = True
            continue
        if n.get('tie') and any(n['w']): n.pop('tie')   # a word on both halves of a tied note: it is sung again
        out.append(n)
    for n in out:
        for k in [k for k in n if k[0] == '_']: del n[k]
        if 'w' in n and n['p'] is not None and nv > 1: n['w'] += [''] * (nv - len(n['w']))
    tempo = float(sd.get('midi.bpm') or 90)
    title = root.find('.//' + NS + 'title'); title = ''.join(title.itertext()).strip() if title is not None else ''
    sheet = {'title': title, 'key': (MINOR if minor else MAJOR)[f], 'mode': 'minor' if minor else 'major', 'time': time, 'tempo': round(tempo) if whole(tempo) else tempo, 'pickup': pickup, 'message': ''}
    order = re.search(r'<identifier type="playOrder">([^<]*)<', mei)
    if order: sheet['playOrder'] = html.unescape(order.group(1))
    sheet['notes'] = out
    return sheet


def hands(mei):
    m = re.search(r'<identifier type="hands">([^<]*)<', mei); return m.group(1).strip() if m else ''


# ---- back into the app
MEASURE = re.compile(r'<measure\b[^>]*>.*?</measure>', re.S)
ITEM = re.compile(r'<(note|rest|space|mRest)\b([^>]*?)(/?)>', re.S)


def attr(text, name):
    m = re.search(r'(?:^|\s)%s="([^"]*)"' % re.escape(name), text); return m.group(1) if m else None


def places(measure):
    """[(sixteenths from the bar's beginning, 'note' or 'rest', id)] of a bar's text."""
    out, pos, ratio = [], 0.0, 1.0
    for m in re.finditer(r'<tuplet\b([^>]*)>|</tuplet>|<(note|rest|space|mRest)\b([^>]*?)/?>', measure):
        if m.group(2):
            d = attr(m.group(3), 'dur'); dots = attr(m.group(3), 'dots')
            out.append((round(pos * 3), 'note' if m.group(2) == 'note' else 'rest', attr(m.group(3), 'xml:id')))
            pos += (16 / int(d) if d else 0) * (1.5 if dots == '1' else 1.75 if dots == '2' else 1) * ratio
        elif m.group(0)[1] == '/': ratio = 1.0
        else: ratio = int(attr(m.group(1), 'numbase')) / int(attr(m.group(1), 'num'))
    return out


def faces(mei):
    """Every bar of a toMei() sheet as text that does not depend on the running numbers of its notes, its number or the bars around it."""
    bars, home = MEASURE.findall(mei), {}
    for b, m in enumerate(bars):
        for i, x in enumerate(places(m)): home[x[2]] = (b, i)
    def name(b):
        def sub(m):
            h = home.get(m.group(2)); return '%s%s"' % (m.group(1), '?' if not h else '%d:%d' % (h[0] - b if h[0] - b in (0, 1) else 2, h[1]))
        return sub
    out = []
    for b, m in enumerate(bars):
        t = re.sub(r'(xml:id="|(?:startid|endid)="#)([^"]+)"', name(b), m)
        out.append(re.sub(r'(<measure\b)\s+n="[^"]*"', r'\1', t, count=1))
    return bars, out


def frame(mei):   # the endings' brackets: for each bar, which one it stands in (the tag that opened it), and whether it begins there
    out, cur, new = [], None, False
    for m in re.finditer(r'<ending\b[^>]*>|</ending>|<measure\b', mei):
        t = m.group(0)
        if t == '</ending>': cur = None
        elif t == '<measure': out.append((cur, new)); new = False
        else: cur, new = t, True
    return out


def parts(face):
    """A bar's face in its parts, to say what changed."""
    words = re.findall(r'<verse\b.*?</verse>', face); harm = re.findall(r'<harm\b[^>]*tstamp="([^"]*)"[^>]*>([^<]*)<', face)
    over = re.findall(r'<(?:dir|tempo)\b.*?</(?:dir|tempo)>|<fermata\b[^>]*>', face)
    bare = re.sub(r'<verse\b.*?</verse>|<harm\b.*?</harm>|<(?:dir|tempo)\b.*?</(?:dir|tempo)>|<(?:fermata|slur)\b[^>]*>', '', face).replace('></note>', '/>')
    return {'notes': re.sub(r'<measure\b[^>]*>', '', bare), 'words': words, 'chords': [html.unescape(c) for _, c in harm], 'at': [t for t, _ in harm], 'signs': over, 'bar lines': re.search(r'<measure\b[^>]*>', bare).group(0)}


def compare(a, b):
    """difflib's opcodes, but the same beginning and end first and bar by bar where the number of bars is the same: a song has the same bars
    again in its second half, and difflib would take the one for the other."""
    s = e = 0
    while s < min(len(a), len(b)) and a[s] == b[s]: s += 1
    while e < min(len(a), len(b)) - s and a[-1 - e] == b[-1 - e]: e += 1
    i, j = len(a) - e, len(b) - e; out = [('equal', 0, s, 0, s)] if s else []
    if i - s == j - s:
        for k in range(s, i): out.append(('equal' if a[k] == b[k] else 'replace', k, k + 1, k, k + 1))
    else: out += [(op, s + i1, s + i2, s + j1, s + j2) for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a[s:i], b[s:j], autojunk=False).get_opcodes()]
    return out + ([('equal', i, len(a), j, len(b))] if e else [])


def words_to_start(mei):
    """Many sheets have the word of a tied note under its second half (the "Lamb" of NS39, bar 4: 1,497 times in the app's sheets). The word goes to the
    start of the note, where it is sung. Not when the first half still belongs to the word before (a slur leads to it) or has a word itself.
    So with a slur whose only word stands under a later note of it (the "you" of NS3, bar 15: 608 times): the word goes to the slur's first note.
    -> (the text, {the note that had the word: the note that has it now})"""
    note = re.compile(r'<(note|rest|space|mRest|mSpace)\b[^>]*?(?:/>|>.*?</\1>)', re.S); a, b = mei.find('<section>'), mei.rfind('</section>')
    order = [(attr(m.group(0), 'xml:id'), m.group(0)) for m in note.finditer(mei, max(a, 0), b)]; at = {i: k for k, (i, _) in enumerate(order)}
    def pairs(tag): return [(at[x], at[y]) for x, y in ((attr(t, 'startid')[1:], attr(t, 'endid')[1:]) for t in re.findall(r'<%s\b[^>]*/>' % tag, mei) if attr(t, 'startid') and attr(t, 'endid')) if x in at and y in at]
    def pitch(k): return attr(order[k][1], 'pname'), attr(order[k][1], 'oct')
    ties = {y for x, y in pairs('tie') if x == y - 1 and pitch(x) == pitch(y)}; slurs = pairs('slur'); moved = {}
    def bare(k): return '<verse' not in order[k][1]
    def led(k): return any(x < k <= y for x, y in slurs)
    for x, y in sorted(slurs):
        sung = [k for k in range(x, y + 1) if not bare(k)]
        if len(sung) != 1 or sung[0] == x or any(order[k][1].startswith(('<rest', '<mRest')) for k in range(x, sung[0])): continue
        while x in ties and bare(x): x -= 1   # the slur's first note is itself held on from the bar before
        if bare(x) and not led(x) and order[x][0] not in moved.values(): moved[order[sung[0]][0]] = order[x][0]
    for k in sorted(ties):
        if bare(k) or order[k][0] in moved: continue
        h = k - 1
        while h in ties and bare(h): h -= 1
        if bare(h) and not led(h) and order[h][0] not in moved.values(): moved[order[k][0]] = order[h][0]
    if not moved: return mei, moved
    words = {to: ''.join(re.findall(r'\s*<verse\b.*?</verse>', order[at[i]][1], re.S)) for i, to in moved.items()}
    def put(m):
        t = m.group(0); i = attr(t, 'xml:id')
        if i in moved: return re.sub(r'\s*<verse\b.*?</verse>', '', t, flags=re.S)
        if i in words: return t[:-2] + '>' + words[i] + '</note>' if t.endswith('/>') else t[:-7] + words[i] + '</note>'
        return t
    return mei[:a] + note.sub(put, mei[a:b]) + mei[b:], moved


def merge(app, base, cur):
    """-> {'mei': the new text, 'changes': [{'bar', 'what', 'from', 'to'}], 'chords': whether a chord changed, 'lost': the ids that are gone}"""
    nl = '\r\n' if '\r\n' in app else '\n'; app = app.replace('\r\n', '\n')
    a0, a1 = app.index('<section>'), app.rindex('</section>')
    old = [(m.start(), m.end(), m.group(0)) for m in MEASURE.finditer(app, a0, a1)]
    bbars, bface = faces(base); cbars, cface = faces(cur); bframe, cframe = frame(base), frame(cur)
    if len(old) != len(bbars): raise ValueError('the sheet has %d bars in the app and %d in the editor' % (len(old), len(bbars)))
    bf = [(x, f[0], f[1]) for x, f in zip(bface, bframe)]; cf = [(x, f[0], f[1]) for x, f in zip(cface, cframe)]
    pair, changes = [None] * len(cf), []   # for each bar now: (its bar in the app or None, unchanged)
    gone = set()
    for op, i1, i2, j1, j2 in compare(bf, cf):
        if op == 'equal':
            for k in range(j2 - j1): pair[j1 + k] = (i1 + k, True)
            continue
        for k in range(max(i2 - i1, j2 - j1)):
            i, j = i1 + k if i1 + k < i2 else None, j1 + k if j1 + k < j2 else None
            if j is None: gone.add(i); changes.append({'bar': attr(re.match(r'<measure[^>]*>', old[i][2]).group(0), 'n'), 'what': ['taken out']}); continue
            pair[j] = (i, False)
            n = attr(re.match(r'<measure[^>]*>', cbars[j]).group(0), 'n')
            if i is None: changes.append({'bar': n, 'what': ['new'], 'to': ' '.join(parts(cface[j])['chords'])}); continue
            x, y = parts(bface[i]), parts(cface[j]); c = {'bar': n, 'what': [w for w in ('notes', 'words', 'chords', 'signs', 'bar lines') if x[w] != y[w]]}
            if x['chords'] == y['chords'] and x['at'] != y['at']: c['what'].append('a chord comes at another beat')
            if x['chords'] != y['chords']: c['from'], c['to'] = ' '.join(x['chords']) or '–', ' '.join(y['chords']) or '–'
            if bf[i][1:] != cf[j][1:]: c['what'].append('bar lines')
            c['what'] = c['what'] or ['ties or slurs']; changes.append(c)
    def head(mei, *names):
        t = re.search(r'<scoreDef\b[^>]*>', mei).group(0); return {n: attr(t, n) for n in names}
    HEAD = ('key.sig', 'meter.count', 'meter.unit', 'meter.sym', 'midi.bpm'); hb, hc = head(base, *HEAD), head(cur, *HEAD); top = {n: hc[n] for n in HEAD if hb[n] != hc[n]}
    if 'midi.bpm' in top: changes.append({'bar': '', 'what': ['tempo'], 'from': hb['midi.bpm'], 'to': hc['midi.bpm']})
    if 'key.sig' in top: changes.append({'bar': '', 'what': ['key'], 'from': hb['key.sig'], 'to': hc['key.sig']})
    if 'meter.count' in top or 'meter.unit' in top: changes.append({'bar': '', 'what': ['time'], 'from': '%s/%s' % (hb['meter.count'], hb['meter.unit']), 'to': '%s/%s' % (hc['meter.count'], hc['meter.unit'])})
    chords = lambda fs: [re.findall(r'<harm\b[^>]*tstamp="([^"]*)"[^>]*>([^<]*)<', f) for f in fs]
    moved = chords(bface) != chords(cface) or len(bface) != len(cface)
    res = {'mei': app if nl == '\n' else app.replace('\n', nl), 'changes': changes, 'chords': moved, 'lost': set(), 'words': {}}
    if not changes: return res
    app, res['words'] = words_to_start(app)   # as read() does: a bar that stays must not miss the word a bar written new has given it
    a0, a1 = app.index('<section>'), app.rindex('</section>'); old = [(m.start(), m.end(), m.group(0)) for m in MEASURE.finditer(app, a0, a1)]

    # the ids: a note of the editor's sheet keeps the id of the app's note at the same place of the same bar
    used = set(re.findall(r'xml:id="([^"]+)"', app)); ids, fresh = {}, 0
    def new_id():
        nonlocal fresh
        while True:
            fresh += 1
            if 'e%d' % fresh not in used: used.add('e%d' % fresh); return 'e%d' % fresh
    for j, b in enumerate(cbars):
        i = pair[j][0]; here = {} if i is None else {(p, k): x for p, k, x in reversed(places(old[i][2]))}; taken = set()
        for p, k, x in places(b):
            o = here.get((p, k))
            if o and o not in taken: ids[x] = o; taken.add(o)
            elif not pair[j][1]: ids[x] = new_id()
    texts = []
    for j, b in enumerate(cbars):
        i, same = pair[j]
        if same: t = old[i][2]
        else:
            t = re.sub(r'(xml:id="|(?:startid|endid)="#)([^"]+)"', lambda m: '%s%s"' % (m.group(1), ids.get(m.group(2), m.group(2))), b)
            if i is not None: t = dress(t, old[i][2], 16 / int(hc['meter.unit']))
        no = attr(re.match(r'<measure[^>]*>', b).group(0), 'n')
        texts.append(re.sub(r'(<measure\b[^>]*?\sn=")[^"]*"', lambda m: m.group(1) + no + '"', t, count=1))
    # what stands between the bars (the lines' ends, the endings' brackets) stays when no bar came or went and no bracket changed
    if [p[0] for p in pair] == list(range(len(old))) and [f[1:] for f in bf] == [f[1:] for f in cf]:
        out, at = [], a0
        for (s, e, _), t in zip(old, texts): out += [app[at:s], t]; at = e
        body = ''.join(out) + app[at:a1]
    else:
        body, open_ = '<section>\n', None
        oframe = frame(app[a0:a1])
        for j, t in enumerate(texts):
            i = pair[j][0]; br, begins = cframe[j]
            if open_ and (begins or not br): body += '</ending>\n'; open_ = None
            if br and not open_: body += (oframe[i][0] if i is not None and oframe[i][0] and bframe[i][0] == br else br) + '\n'; open_ = True
            if i is not None and '<sb/>' in app[(old[i - 1][1] if i else a0):old[i][0]]: body += '<sb/>\n'
            body += t + '\n'
        if open_: body += '</ending>\n'
    new = app[:a0] + body + app[a1:]
    if top:
        def put(m):
            t = m.group(0)
            for n, v in top.items():
                t = re.sub(r'\s%s="[^"]*"' % re.escape(n), '', t)
                if v is not None: t = re.sub(r'(/?)>$', ' %s="%s"\\1>' % (n, v), t)
            return t
        new = re.sub(r'<scoreDef\b[^>]*>', put, new, count=1)
    if moved: new = re.sub(r'[ \t]*<harm\b[^>]*\btype="(?:hard|medium)"[^>]*>[^<]*</harm>\n?', '', new)   # the apps make the Hard chords from these
    new = tidy_refs(new)
    res['lost'] = set(re.findall(r'xml:id="([^"]+)"', app)) - set(re.findall(r'xml:id="([^"]+)"', new))
    res['mei'] = new if nl == '\n' else new.replace('\n', nl)
    return res


def dress(new, old, per):
    """A bar written new gets back what the editor does not know of: the labels of the words ("(C)", "1."), where a line of them ends, the
    Hard chords, a marker's note."""
    note = re.compile(r'<note\b[^>]*?(?:/>|>.*?</note>)', re.S)
    was = {attr(m.group(0), 'xml:id'): m.group(0) for m in note.finditer(old)}; order = [x[2] for x in places(old) if x[1] == 'note']
    left = {}   # verse -> [(place in the old bar, label, eol)]
    for k, i in enumerate(order):
        for v in re.finditer(r'<verse n="(\d+)"[^>]*>(.*?)</verse>', was.get(i, ''), re.S):
            lab = re.search(r'<label>.*?</label>', v.group(2), re.S); eol = re.search(r'\beol="1"', v.group(2))
            if lab or eol: left.setdefault(v.group(1), []).append((i, k, lab and lab.group(0), bool(eol)))
    have = [attr(m.group(0), 'xml:id') for m in note.finditer(new)]; spot = {i: k for k, i in enumerate(order)}
    def sung(v): return [i for i in have if re.search(r'<verse n="%s"' % v, next(m.group(0) for m in note.finditer(new) if attr(m.group(0), 'xml:id') == i))]
    for v, xs in left.items():
        s = sung(v)
        for i, k, lab, eol in xs:
            if not s: continue
            for what in ('label', 'eol'):
                if not (lab if what == 'label' else eol): continue
                to = i if i in s else min(s, key=lambda x: abs(spot.get(x, have.index(x)) - k))   # its note is gone: the nearest with a word
                def put(m):
                    if attr(m.group(0), 'xml:id') != to: return m.group(0)
                    def inv(y):
                        return y.group(1) + lab + y.group(2) if what == 'label' and '<label>' not in y.group(0) else re.sub(r'<syl\b(?![^>]*eol=)', '<syl eol="1"', y.group(0)) if what == 'eol' else y.group(0)
                    return re.sub(r'(<verse n="%s"[^>]*>)(.*?</verse>)' % v, inv, m.group(0), flags=re.S)
                new = note.sub(put, new)
    spots = {x[2]: x[0] / 3 for x in places(new)}
    for d in re.findall(r'<dir\b[^>]*startid="#[^"]*"[^>]*>.*?</dir>', old, re.S):   # a boxed word stays on its note, when it is still there
        text, at = re.sub(r'<[^>]+>', '', d).strip(), spots.get(attr(d, 'startid')[1:])
        if at is None: continue
        def back(m, d=d, at=at): return d if abs((float(m.group(1)) - 1) * per - at) < 0.5 else m.group(0)
        new = re.sub(r'<dir\b[^>]*tstamp="([^"]*)"[^>]*><rend rend="box"[^>]*>%s</rend></dir>' % re.escape(text), back, new)
    hard = ''.join(re.findall(r'<harm\b[^>]*\btype="[^"]*"[^>]*>[^<]*</harm>', old))
    away = ''.join(t for t in re.findall(r'<(?:tie|slur)\b[^>]*/>', old) if attr(t, 'startid') and attr(t, 'startid')[1:] not in order)   # a tie between notes of other bars (NS1002)
    return new.replace('</measure>', away + hard + '</measure>')


def tidy_refs(mei):
    """Ties and slurs over a bar line that were there twice (from a bar kept and a bar written new) or lead to a note that is gone."""
    have, seen = set(re.findall(r'xml:id="([^"]+)"', mei)), set()
    def one(m):
        a, b = attr(m.group(0), 'startid'), attr(m.group(0), 'endid')
        if any(x is not None and x.startswith('#') and x[1:] not in have for x in (a, b)): return ''
        k = (m.group(1), a, b)
        if m.group(1) in ('tie', 'slur') and k in seen: return ''
        seen.add(k); return m.group(0)
    return re.sub(r'<(tie|slur|fermata)\b[^>]*/>', one, mei)


def ours(mei, hands=None):
    """Marks the sheet as ours, so that a new conversion of hymnal.net's does not write over it; hands: the piano part it starts with."""
    src = '<identifier type="source">Hymns For Android</identifier>'
    if 'type="source">' in mei: mei = re.sub(r'<identifier type="source">[^<]*</identifier>', src, mei, count=1)
    else: mei = re.sub(r'(<identifier type="number">[^<]*</identifier>|<identifier type="number"/>)', lambda m: m.group(1) + src, mei, count=1)
    if hands:
        x = '<identifier type="hands">%s</identifier>' % html.escape(hands)
        mei = re.sub(r'<identifier type="hands">[^<]*</identifier>', x, mei, count=1) if 'type="hands">' in mei else mei.replace(src, src + x, 1)
    return mei


if __name__ == '__main__':
    sheets = Path(__file__).resolve().parents[2] / 'app/src/main/assets/sheetMei'
    for i in sys.argv[1:]:
        try: print(json.dumps(read((sheets / (i + '.mei')).read_text(encoding='utf-8')), ensure_ascii=False))
        except NotHere as e: print(i, 'not opened:', e)
