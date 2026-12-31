#!/usr/bin/env python3
"""Serves the review of how songs loop, on this computer only: python3 tools/loop-review/serve.py temp/loop-review [port]

The page (review.html) plays every option with the web app's own player, so the built app (tools/web/dist) is served beside it.
The answers are saved in <work folder>/state.json."""
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, '..', 'web', 'dist')
WORK = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'temp/loop-review')
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8778
STATE = os.path.join(WORK, 'state.json')


class Handler(SimpleHTTPRequestHandler):
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map, **{'.js': 'text/javascript', '.wasm': 'application/wasm'})

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

    def translate_path(self, path):
        p = path.split('?')[0]
        return {'/': os.path.join(HERE, 'review.html'), '/review/data.json': os.path.join(WORK, 'data.json')}.get(p) or super().translate_path(path)

    def do_GET(self):
        if self.path.split('?')[0] != '/review/state':
            return super().do_GET()
        self.answer(open(STATE, 'rb').read() if os.path.exists(STATE) else b'{}')

    def do_POST(self):
        local = self.headers.get('Origin') in ('http://localhost:%d' % PORT, 'http://127.0.0.1:%d' % PORT)
        if self.path != '/review/state' or not local:
            return self.send_error(403)
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        with open(STATE + '.new', 'w', encoding='utf-8') as f:
            json.dump(body, f, ensure_ascii=False, indent=1)
        os.replace(STATE + '.new', STATE)
        self.answer(b'{"ok":true}')

    def answer(self, data):
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


print('http://localhost:%d/' % PORT)
ThreadingHTTPServer(('127.0.0.1', PORT), partial(Handler, directory=DIST)).serve_forever()
