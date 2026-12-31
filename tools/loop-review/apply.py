#!/usr/bin/env python3
"""Puts the answers of a review into the app's sheets: python3 tools/loop-review/apply.py temp/loop-review [--write]

Without --write it only lists them. A sheet that changed since the review was built is left alone. The editor's draft of a song
(temp/transcribe/<id>/leadsheet.json), if there is one, is not touched: the list says so."""
import hashlib
import json
import os
import sys

work, write = sys.argv[1], '--write' in sys.argv
state = json.load(open(os.path.join(work, 'state.json'), encoding='utf-8'))
for song in json.load(open(os.path.join(work, 'data.json'), encoding='utf-8')):
    answer = state.get(song['id'])
    if not answer:
        print(song['id'], 'no answer')
        continue
    pick, path = answer['pick'], 'app/src/main/assets/sheetMei/%s.mei' % song['id']
    first = next(o for o in song['options'] if o['pick'] == pick)
    chord = answer.get('chord%d' % pick) or first.get('chord')
    option = next((o for o in [first] + first['others'] if o.get('chord') == chord), first)
    old = open(path, 'rb').read()
    if hashlib.md5(old).hexdigest() != song['md5']:
        print(song['id'], 'LEFT ALONE: the sheet has changed since the review was built')
        continue
    draft = ', has a draft in the editor' if os.path.exists('temp/transcribe/%s/leadsheet.json' % song['id']) else ''
    print(song['id'], pick, option['name'], '|', option['text'], draft, '|', answer.get('note', ''))
    if write and pick != 1:
        with open(path, 'wb') as f:
            f.write(option['mei'].encode('utf-8'))
