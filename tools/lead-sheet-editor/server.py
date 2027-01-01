"""The lead sheet editor's local server.  usage: python3 tools/lead-sheet-editor/server.py [--host 127.0.0.1] [--port 8777] [--root temp/transcribe]

Serves the editor (index.html and its scripts) and the sheets under <root>: one folder per song with a leadsheet.json.
The json file is the shared state: the page saves into it, and anyone editing the file directly (an agent, a text
editor) is seen by the page, which reloads when the file changes. Every save keeps the version before it in
<song>/leadsheet.history/, and the page writes the sheet beside it as MEI: leadsheet.mei (the lead sheet, in the form
of the app's sheets) and, when the sheet has a left hand, piano.mei (the same with a second staff).

A song without a folder is opened from the app's sheet (app/src/main/assets/sheetMei/<id>.mei, app_sheet.py), and its folder is made with
the first change. Its recordings are those of HymnsLibrary (beside this repository, or HYMNS_LIB), played from there. "Save to app" puts the changed
bars back into the app's sheet. Four-part sheets are not opened at all.
"""
import argparse, hashlib, json, os, re, shutil, sqlite3, subprocess, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import app_sheet

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
APP = Path(os.environ.get('LEAD_SHEET_APP') or REPO)   # where "Save to app" writes (the tests give a copy)
SHEETS = APP / 'app/src/main/assets/sheetMei'
LYRICS = APP / 'app/src/main/assets/sheetLyrics'
POLISH = APP / 'tools/ns-polish'
DATABASE = REPO / 'app/src/main/assets/hymns.sqlite'
LINKS = REPO / 'tools/youtube-monitor/recordings.tsv'
LIBRARY = Path(os.environ.get('HYMNS_LIB') or REPO.parent / 'HymnsLibrary')
VEROVIO = REPO / 'app/src/main/assets/viewer/verovio-toolkit-wasm.js'
PIANO = REPO / 'tools/web/vendor/piano'
GUITAR = REPO / 'tools/web/vendor/guitar'
AUDIO = ('source.mp3', 'source.ogg', 'source.m4a', 'source.wav')
PAGE = {'/': 'index.html', '/index.html': 'index.html', '/editor.js': 'editor.js', '/music.js': 'music.js', '/sound.js': 'sound.js',
        '/editor.css': 'editor.css', '/piano.js': '../web/src/piano.js'}   # piano.js: the web app's player of a sheet, for Loop
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.json': 'application/json', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4'}


def dump(sheet):
    """One note per line, so that a diff of two versions reads as a list of changed notes (also the left hand's, "left")."""
    rows = [k for k in ('voice2', 'left', 'notes') if k == 'notes' or sheet.get(k)]
    head = {k: v for k, v in sheet.items() if k not in ('voice2', 'left', 'notes')}
    out = json.dumps(head, ensure_ascii=False, indent=1)[:-2] if head else '{'
    for i, k in enumerate(rows):
        body = ',\n  '.join(json.dumps(n, ensure_ascii=False) for n in sheet.get(k, []))
        out += (',\n' if head or i else '\n') + ' "%s": [\n  %s\n ]' % (k, body)
    return out + '\n}\n'


def first_line(d):
    """Where the singing starts in the recording, in seconds, as the transcription noted it (sheet.json), else None."""
    try: return float(json.loads((d / 'sheet.json').read_text(encoding='utf-8'))['lines'][0]['start'])
    except Exception: return None


# ---- the app's own files
def ask(sql, *args):
    """Rows of the app's database; none when it is not built."""
    if not DATABASE.is_file(): return []
    db = sqlite3.connect(f'file:{DATABASE}?mode=ro', uri=True)
    try: return db.execute(sql, args).fetchall()
    except sqlite3.Error: return []
    finally: db.close()


def app_text(name):
    """The app's sheet of this name as it is in the file (its line ends too), or None."""
    f = SHEETS / (name + '.mei')
    if not f.is_file(): return None
    with open(f, encoding='utf-8', newline='') as x: return x.read()


def md5(text): return hashlib.md5(text.encode()).hexdigest()


def from_app(name, text=None):
    text = app_text(name) if text is None else text
    key = ask('select key from hymns where _id=?', name.split('_')[0])
    return app_sheet.read(text, key[0][0] if key else None)


def find(typed, root):
    """What was typed ("ns 1") -> (the song to open, the hymn it was asked for when that is sung to another one's sheet)."""
    name = re.sub(r'\s+', '', typed)
    if re.fullmatch(r'[\w.-]+', name) and not name.startswith('.') and (root / name / 'leadsheet.json').is_file(): return name, None
    m = re.fullmatch(r'([A-Za-z]+)0*(\d+)((?:_\w+)?)', name)
    if not m: return None, None
    name = first = m.group(1).upper() + m.group(2) + m.group(3).lower(); seen = set()
    while name and name not in seen:
        if (root / name / 'leadsheet.json').is_file() or (SHEETS / (name + '.mei')).is_file(): return name, first if name != first else None
        seen.add(name); up = ask('select parent_hymn from hymns where _id=?', name); name = up[0][0] if up else None
    return None, first if ask('select 1 from hymns where _id=?', first) else None


_links = {}
def links():
    """recordings.tsv and the library's ledger, read again when one of them changes: {'rows': [...], 'file': {id: path}}"""
    ledger = LIBRARY / '_state/ledger.tsv'
    try: stamp = (LINKS.stat().st_mtime_ns, ledger.stat().st_mtime_ns)
    except OSError: return {'rows': [], 'file': {}}
    if _links.get('stamp') != stamp:
        def table(f):
            lines = [x.rstrip('\r').split('\t') for x in f.read_text(encoding='utf-8').split('\n') if x.strip()]
            return [dict(zip(lines[0], x + [''] * (len(lines[0]) - len(x)))) for x in lines[1:]]
        files = {x['video id']: LIBRARY / 'songs' / x['file'] for x in table(ledger) if x.get('file')}
        rows = [dict(x, _ids=set(re.split(r'[,\s]+', x['hymns']))) for x in table(LINKS) if x['video id'] in files]
        _links.update(stamp=stamp, rows=rows, file=files)
    return _links


def recordings(name):
    """[{id, name}] of this song that are on this computer: its own first (sung, instrumental, piano), then those of hymns sung to its sheet."""
    hymn = name.split('_')[0]; kids = [r[0] for r in ask("select _id from hymns where parent_hymn=? and coalesce(new_tune,0)<>1", hymn)]
    L, out = links(), []
    def number(s): return int(s) if (s or '').isdigit() else 99
    for who in [hymn] + kids:
        for x in sorted((x for x in L['rows'] if who in x['_ids']), key=lambda x: (x.get('kind') == 'piano', x['instrumental'] == '1', number(x['priority']), number(x['link order']))):
            if any(o['id'] == x['video id'] for o in out) or not L['file'][x['video id']].is_file(): continue
            label = ' / '.join(t for t in dict.fromkeys((x['link label'], x['album / playlist'])) if t) or x['publisher / studio'] or x['title']
            what = 'piano' if x.get('kind') == 'piano' else 'instrumental' if x['instrumental'] == '1' else ''
            out.append({'id': x['video id'], 'name': (who + ': ' if who != hymn else '') + label + (' (' + what + ')' if what else '')})
    return out


def translations(name, new, moved):
    """The translations that hang their words on this sheet's notes (sheetLyrics/<id>.json). moved: {note: the note its word went to}
    -> ([ids that would lose words], {file: its new text, where words move along})"""
    if not LYRICS.is_dir(): return [], {}
    r = subprocess.run(['grep', '-rlE', '"parent": ?"%s"' % re.escape(name), str(LYRICS)], capture_output=True, text=True)
    have = set(re.findall(r'xml:id="([^"]+)"', new)); sung = {m.group(1) for m in re.finditer(r'<note\b[^>]*xml:id="([^"]+)"[^>]*(?<!/)>(?:(?!</note>).)*<verse n="1"', new, re.S)}
    out, files = [], {}
    def along(v):
        if isinstance(v, dict): return {moved[k] if k in moved and moved[k] not in v else k: x for k, x in v.items()}
        return [moved[k] if isinstance(k, str) and k in moved and moved[k] not in v else k for k in v] if isinstance(v, list) else v
    for f in r.stdout.split('\n'):
        if not f: continue
        was = json.loads(Path(f).read_text(encoding='utf-8')); used = set()
        w = {k: along(v) if k in ('syl', 'syl2', 'labels', 'eol', 'dirs') else v for k, v in was.items()}
        if w != was: files[f] = json.dumps(w, ensure_ascii=False, separators=(',', ':'))
        for k in ('syl', 'labels', 'eol', 'dirs'):
            v = w.get(k); used |= set(v) if isinstance(v, (dict, list)) and all(isinstance(x, str) for x in v) else set()
        if used - have or sung - set(w.get('syl') or {}): out.append(Path(f).stem)
    return sorted(out), files


SAVING = threading.Lock()
def save_to_app(name, d, ask_):
    """ask_: {base, cur: toMei() of the app's sheet and of the one on the page, md5 of that app sheet, hands, write} -> what changes; writes it with `write`."""
    text = app_text(name)
    if text is None: return 404, {'error': 'The app has no sheet of this song yet. A first sheet also needs its place in the database: ask Claude to import it.'}
    if app_sheet.is_four_part(text): return 403, {'error': 'This is a four-part sheet: the editor does not change it.'}
    if md5(text) != ask_.get('md5'): return 409, {'error': 'The app\'s sheet was changed a moment ago. Try again.'}
    r = app_sheet.merge(text, ask_['base'], ask_['cur']); new, hands, was = r['mei'], ask_.get('hands') or '', app_sheet.hands(text)
    if hands and not re.fullmatch(r'\w+/\w+/\w+( rh=[012]:\w+)?', hands): return 400, {'error': 'not a piano part'}
    changes = r['changes'] + ([{'bar': '', 'what': ['piano part'], 'from': was or '–', 'to': hands}] if hands and hands != was else [])
    if not changes: return 200, {'changes': []}
    new = app_sheet.ours(new, hands if hands != was else None)
    hurt, files = translations(name, new, r['words'])
    chordfiles = [f for f in (POLISH / k / (name + '.txt') for k in ('hard', 'medium', 'orig')) if f.is_file()] if r['chords'] else []
    origin = d / 'origin.mei'
    note = ''
    if d.is_dir() and (d / 'leadsheet.json').is_file():
        if not origin.is_file(): note = 'This draft was not opened from the app\'s sheet, so it can lack what was changed there since. Look at the list.'
        else:
            with open(origin, encoding='utf-8', newline='') as x:
                if x.read() != text: note = 'The app\'s sheet was changed after this draft was begun. Look at the list: those changes would go.'
    out = {'changes': changes, 'hard': bool(r['chords'] and 'type="hard"' in text), 'note': note, 'words': len(r['words'])}
    if hurt: out['error'] = 'The words of %d translation%s (%s) hang on notes that this would take away or add. Ask Claude to do this one.' % (len(hurt), '' if len(hurt) == 1 else 's', ', '.join(hurt[:6]))
    if hurt or not ask_.get('write'): return 200, out
    d.mkdir(parents=True, exist_ok=True); stamp = time.strftime('%Y%m%d-%H%M%S')
    with open(d / f'app-{stamp}.mei', 'w', encoding='utf-8', newline='') as x: x.write(text)   # the app's sheet as it was
    f = SHEETS / (name + '.mei'); tmp = d / 'app.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='') as x: x.write(new)
    shutil.copyfile(tmp, origin); shutil.copyfile(tmp, f); tmp.unlink()
    for x, t in files.items(): Path(x).write_text(t, encoding='utf-8')
    for x in chordfiles: x.unlink()   # the Hard and Medium chords written out for the old ones: the apps make Hard from the sheet's chords
    keys = [c for c in changes if c['what'][0] in ('key', 'time')]
    with open(Handler.root / 'app-saves.tsv', 'a', encoding='utf-8') as x:   # for whoever commits: what was saved, and what else has to follow
        x.write('\t'.join([stamp, name, 'bars ' + ','.join(c['bar'] for c in changes if c['bar']), 'chords' if r['chords'] else '', 'DATABASE: key or time changed' if keys else '']) + '\n')
    return 200, dict(out, written=True, database=bool(keys))


class Handler(BaseHTTPRequestHandler):
    root = None

    def log_message(self, *a): pass

    def send(self, code, body, ctype='application/json', extra=None):
        if isinstance(body, (dict, list)): body = json.dumps(body, ensure_ascii=False)
        if isinstance(body, str): body = body.encode()
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)

    def song(self, q):
        name = (q.get('song') or [''])[0]
        if not re.fullmatch(r'[\w.-]+', name) or name.startswith('.'): return None
        d = self.root / name
        return d if d.is_dir() or (SHEETS / (name + '.mei')).is_file() else None

    def audio(self, d, rec):
        """The file to play: a recording of HymnsLibrary by its id, or the one in the song's folder."""
        if rec: return links()['file'].get(rec) if any(x['id'] == rec for x in recordings(d.name)) else None
        return next((d / a for a in AUDIO if (d / a).is_file()), None)

    def file(self, path):
        if not path.is_file(): return self.send(404, {'error': 'not found'})
        size = path.stat().st_size; start, end = 0, size - 1
        m = re.match(r'bytes=(\d*)-(\d*)', self.headers.get('Range') or '')
        if m and (m.group(1) or m.group(2)):   # the audio element seeks with ranges
            if m.group(1): start = int(m.group(1)); end = int(m.group(2)) if m.group(2) else end
            else: start = max(0, size - int(m.group(2)))
            end = min(end, size - 1)
        self.send_response(206 if m else 200)
        self.send_header('Content-Type', TYPES.get(path.suffix, 'application/octet-stream'))
        self.send_header('Accept-Ranges', 'bytes'); self.send_header('Content-Length', str(end - start + 1))
        if m: self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Cache-Control', 'max-age=86400' if path == VEROVIO or path.parent == PIANO else 'no-store')
        self.end_headers()
        with open(path, 'rb') as f:
            f.seek(start); left = end - start + 1
            while left > 0:
                chunk = f.read(min(1 << 16, left))
                if not chunk: break
                try: self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError): return
                left -= len(chunk)

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path in PAGE: return self.file(HERE / PAGE[u.path])
        if u.path == '/verovio.js': return self.file(VEROVIO)
        if u.path.startswith('/piano/'):
            name = u.path[7:]
            if re.fullmatch(r'[A-G]s?\d\.mp3', name): return self.file(PIANO / name)
            return self.send(404, {'error': 'not found'})
        if u.path.startswith('/guitar/'):
            name = u.path[8:]
            if re.fullmatch(r'[A-G]b?\d\.mp3', name): return self.file(GUITAR / name)
            return self.send(404, {'error': 'not found'})
        if u.path == '/api/list':
            songs = []
            for d in sorted(self.root.iterdir()):
                f = d / 'leadsheet.json'
                if f.is_file():
                    try: title = json.loads(f.read_text(encoding='utf-8')).get('title', d.name)
                    except Exception: title = d.name
                    songs.append({'song': d.name, 'title': title})
            return self.send(200, songs)
        if u.path == '/api/find':   # what was typed: the song to open, or why not
            typed = (q.get('q') or [''])[0].strip(); name, asked = find(typed, self.root)
            if not name: return self.send(200, {'error': f'{asked} has no sheet in the app, and no draft here.' if asked else f'There is no hymn "{typed}". Type a hymn\'s number, like NS1 or BF577.'})
            return self.send(200, {'song': name, 'asked': asked})
        d = self.song(q)
        if d is None: return self.send(404, {'error': 'no such song'})
        f = d / 'leadsheet.json'
        if u.path == '/api/rev': return self.send(200, {'rev': self.rev(d)})
        if u.path in ('/api/sheet', '/api/app'):   # the song as it is here (its draft, else the app's sheet), or the app's sheet
            text = app_text(d.name)
            if text is not None and app_sheet.is_four_part(text):
                return self.send(200, {'error': 'This hymn has a four-part sheet (soprano, alto, tenor, bass). The editor only opens lead sheets, so a four-part sheet is never changed by accident.', 'blocked': 'voices'})
            own = f.is_file() and u.path == '/api/sheet'
            if own:
                try: sheet = json.loads(f.read_text(encoding='utf-8'))
                except Exception as e: return self.send(500, {'error': f'leadsheet.json is not valid JSON: {e}'})
            elif text is None: return self.send(404, {'error': 'The app has no sheet of this song yet.' if u.path == '/api/app' else 'no leadsheet.json'})
            else:
                try: sheet = from_app(d.name, text)
                except app_sheet.NotHere as e: return self.send(200, {'error': str(e), 'blocked': 'other'})
            if u.path == '/api/app': return self.send(200, {'sheet': sheet, 'md5': md5(text), 'hands': app_sheet.hands(text)})
            audio = self.audio(d, ''); out = {'rev': self.rev(d), 'sheet': sheet, 'audio': audio.name if audio else None, 'start': first_line(d) if audio else None,
                'recordings': recordings(d.name), 'draft': own, 'inApp': text is not None, 'hands': '' if own or text is None else app_sheet.hands(text)}
            return self.send(200, out)
        if u.path == '/api/history':   # the versions before each save, newest first; ?v=<name> gives one of them
            h = d / 'leadsheet.history'; v = (q.get('v') or [''])[0]
            if not v: return self.send(200, sorted((x.stem for x in h.glob('*.json')), reverse=True) if h.is_dir() else [])
            if not re.fullmatch(r'[\w-]+', v) or not (h / (v + '.json')).is_file(): return self.send(404, {'error': 'no such version'})
            try: return self.send(200, {'sheet': json.loads((h / (v + '.json')).read_text(encoding='utf-8'))})
            except Exception as e: return self.send(500, {'error': f'not valid JSON: {e}'})
        if u.path == '/audio':
            a = self.audio(d, (q.get('rec') or [''])[0])
            return self.file(a) if a else self.send(404, {'error': 'no audio'})
        self.send(404, {'error': 'not found'})

    def rev(self, d):
        """The version of the song: the draft's time, or the app's sheet while there is no draft."""
        f = d / 'leadsheet.json'
        if f.is_file(): return str(f.stat().st_mtime_ns)
        text = app_text(d.name); return 'app:' + md5(text) if text is not None else ''

    def do_POST(self):
        u = urlparse(self.path); d = self.song(parse_qs(u.query))
        if d is None or u.path not in ('/api/toapp', '/api/fresh'): return self.send(404, {'error': 'not found'})
        if (self.headers.get('Origin') or '').split('://')[-1] not in ('', self.headers.get('Host')): return self.send(403, {'error': 'not from this page'})
        try: body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))).decode() or '{}')
        except Exception: return self.send(400, {'error': 'bad JSON'})
        if u.path == '/api/fresh':   # the draft makes way for the app's sheet; it stays among the versions
            f = d / 'leadsheet.json'
            if app_text(d.name) is None: return self.send(404, {'error': 'The app has no sheet of this song.'})
            if f.is_file():
                h = d / 'leadsheet.history'; h.mkdir(exist_ok=True); os.replace(f, h / (time.strftime('%Y%m%d-%H%M%S') + '.json')); (d / 'origin.mei').unlink(missing_ok=True)
            return self.send(200, {})
        with SAVING:
            try: code, out = save_to_app(d.name, d, body)
            except (ValueError, KeyError) as e: code, out = 400, {'error': f'The sheet could not be put into the app: {e}'}
        self.send(code, out)

    def do_PUT(self):
        u = urlparse(self.path); q = parse_qs(u.query); d = self.song(q)
        if u.path == '/api/mei' and d is not None and d.is_dir():   # the sheet in the app's MEI form: leadsheet.mei, with a left hand piano.mei
            mei = self.rfile.read(int(self.headers.get('Content-Length', 0))).decode()
            out = d / ('piano.mei' if (q.get('kind') or [''])[0] == 'piano' else 'leadsheet.mei')
            if not mei and out.name == 'piano.mei':   # the sheet has no left hand any more
                out.unlink(missing_ok=True); return self.send(200, {})
            if not mei.startswith('<?xml'): return self.send(400, {'error': 'not MEI'})
            out.write_text(mei, encoding='utf-8'); return self.send(200, {})
        if u.path != '/api/sheet' or d is None: return self.send(404, {'error': 'not found'})
        f = d / 'leadsheet.json'
        try: sheet = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))).decode())
        except Exception: return self.send(400, {'error': 'bad JSON'})
        if not isinstance(sheet, dict) or not isinstance(sheet.get('notes'), list): return self.send(400, {'error': 'not a sheet'})
        text = app_text(d.name)
        if text is not None and app_sheet.is_four_part(text): return self.send(403, {'error': 'a four-part sheet is not changed here'})
        rev = self.rev(d)
        if (q.get('rev') or [''])[0] != rev:   # the file changed since the page read it: the page takes the file's version
            return self.send(409, {'error': 'changed on disk', 'rev': rev})
        if not f.is_file() and text is not None:   # the first change: the folder, the app's sheet it began with, and that as the first version
            try: first = from_app(d.name, text)
            except app_sheet.NotHere as e: return self.send(403, {'error': str(e)})
            (d / 'leadsheet.history').mkdir(parents=True, exist_ok=True)
            with open(d / 'origin.mei', 'w', encoding='utf-8', newline='') as x: x.write(text)
            (d / 'leadsheet.history' / (time.strftime('%Y%m%d-%H%M%S', time.localtime(time.time() - 1)) + '.json')).write_text(dump(first), encoding='utf-8')
        if f.is_file():
            h = d / 'leadsheet.history'; h.mkdir(exist_ok=True)
            shutil.copy2(f, h / (time.strftime('%Y%m%d-%H%M%S') + '.json'))
            old = sorted(h.glob('*.json'))
            for x in old[:-200]: x.unlink()
        tmp = f.with_suffix('.tmp'); tmp.write_text(dump(sheet), encoding='utf-8'); os.replace(tmp, f)
        self.send(200, {'rev': str(f.stat().st_mtime_ns)})


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--host', default='127.0.0.1', help='the address to listen on: another one opens the editor to other devices (it has no password)')
    ap.add_argument('--port', type=int, default=8777); ap.add_argument('--root', default=str(REPO / 'temp/transcribe'))
    a = ap.parse_args()
    Handler.root = Path(a.root).resolve()
    print(f'Lead sheet editor: http://{"localhost" if a.host == "127.0.0.1" else a.host}:{a.port}/   (sheets in {Handler.root})', flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()
