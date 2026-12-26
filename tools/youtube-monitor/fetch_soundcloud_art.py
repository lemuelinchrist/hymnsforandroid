#!/usr/bin/env python3
"""Fetch SoundCloud album artwork and account avatar URLs via oEmbed into `soundcloud_art`.

Stores direct `i1.sndcdn.com` thumbnail URLs (`-t200x200.jpg` when available) in
`app/src/main/assets/hymns.sqlite` so Android and the web app can lazy-load album
covers and account avatars in the Recordings browse/search screens without bundling
images into the repository or APK.

Only the accounts in `account_pictures.txt` get their picture; the row of any other account is
removed, and the apps show a coloured icon for it.

Usage (from hymnsforandroid/):
    python3 tools/youtube-monitor/fetch_soundcloud_art.py [--refresh] [--db path]
"""
import argparse
import concurrent.futures
import json
import os
import re
import sqlite3
import sys
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
DEFAULT_DB = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'hymns.sqlite')

ALLOWED = os.path.join(HERE, 'account_pictures.txt')
OEMBED = 'https://soundcloud.com/oembed?format=json&url='
UA = {'User-Agent': 'Mozilla/5.0'}
PLACEHOLDER_LABEL = re.compile(r'^soundcloud(\s+\d+)?$', re.IGNORECASE)
SC_HANDLE = re.compile(r'^https?://(?:www\.|m\.)?soundcloud\.com/([^/?#]+)/', re.IGNORECASE)


def allowed_accounts():
    with open(ALLOWED, encoding='utf-8') as f:
        return {line.strip() for line in f if line.strip() and not line.startswith('#')}


def extract_handle(url):
    m = SC_HANDLE.match(url or '')
    if not m:
        return ''
    handle = m.group(1)
    if handle.lower() in ('oembed', 'discover', 'search', 'tracks', 'sets', 'playlists'):
        return ''
    return handle


def clean_label(label):
    s = (label or '').strip()
    return '' if PLACEHOLDER_LABEL.match(s) else s


def to_thumb_url(url):
    if not url:
        return ''
    # Prefer a compact 200x200 thumbnail for list rows and headers.
    return re.sub(r'-t500x500(\.[a-z0-9]+)$', r'-t200x200\1', url, flags=re.IGNORECASE)


def fetch_oembed_thumb(target_url, timeout=10):
    req = urllib.request.Request(OEMBED + urllib.parse.quote(target_url, safe=''), headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return ''
            data = json.loads(resp.read().decode('utf-8'))
            thumb = (data.get('thumbnail_url') or '').strip()
            return to_thumb_url(thumb) if thumb.startswith('https://') else ''
    except Exception:
        return ''


def collect_targets(conn):
    """Collect one representative track URL per album, plus each account's profile URL."""
    albums = {}    # key (album::displayArtist) -> sample track URL
    accounts = {}  # handle -> profile URL
    cur = conn.execute(
        "select url, album, artist, label from link "
        "where kind = 'soundcloud' and ifnull(instrumental, 0) = 0 "
        "order by hymn_id, id"
    )
    for url, album, artist, label in cur:
        url = (url or '').strip()
        if not url:
            continue
        raw_artist = (artist or '').strip()
        clabel = clean_label(label)
        handle = extract_handle(url)
        display_artist = raw_artist or clabel or (f'@{handle}' if handle else '')
        alb = (album or '').strip()
        if alb:
            key = f'{alb}::{display_artist}'
            albums.setdefault(key, url)
        if handle:
            accounts.setdefault(handle, f'https://soundcloud.com/{handle}')
    return albums, accounts


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--db', default=DEFAULT_DB, help='Path to hymns.sqlite')
    ap.add_argument('--refresh', action='store_true', help='Re-fetch keys already in soundcloud_art')
    ap.add_argument('--workers', type=int, default=4, help='Concurrent oEmbed requests (default: 4)')
    args = ap.parse_args()

    if not os.path.exists(args.db):
        sys.exit(f'Database not found: {args.db}')

    conn = sqlite3.connect(args.db)
    conn.execute(
        'CREATE TABLE IF NOT EXISTS soundcloud_art ('
        'kind TEXT NOT NULL, '
        'key TEXT NOT NULL, '
        'url TEXT NOT NULL, '
        'PRIMARY KEY (kind, key))'
    )
    allowed = allowed_accounts()
    for (handle,) in conn.execute("select key from soundcloud_art where kind = 'account'").fetchall():
        if handle not in allowed:
            conn.execute("delete from soundcloud_art where kind = 'account' and key = ?", (handle,))
    conn.commit()

    existing = set()
    if not args.refresh:
        existing = {(k, key) for k, key in conn.execute('select kind, key from soundcloud_art')}

    albums, accounts = collect_targets(conn)
    accounts = {h: url for h, url in accounts.items() if h in allowed}
    tasks = []
    for key, url in sorted(albums.items()):
        if ('album', key) not in existing:
            tasks.append(('album', key, url))
    for handle, url in sorted(accounts.items()):
        if ('account', handle) not in existing:
            tasks.append(('account', handle, url))

    print(f'Targets: {len(albums)} albums, {len(accounts)} accounts ({len(tasks)} to fetch)')
    if not tasks:
        conn.close()
        return

    found = []
    misses = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(fetch_oembed_thumb, url): (kind, key, url) for kind, key, url in tasks}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            done += 1
            kind, key, url = futs[fut]
            thumb = fut.result()
            if thumb:
                found.append((kind, key, thumb))
            else:
                misses.append((kind, key, url))
            if done % 50 == 0 or done == len(tasks):
                print(f'  {done}/{len(tasks)} fetched ({len(found)} ok, {len(misses)} missing)')

    if found:
        conn.executemany(
            'INSERT OR REPLACE INTO soundcloud_art (kind, key, url) VALUES (?, ?, ?)',
            found,
        )
        conn.commit()

    alb_ok = sum(1 for k, _, _ in found if k == 'album')
    acc_ok = sum(1 for k, _, _ in found if k == 'account')
    print(f'Saved {len(found)} URLs ({alb_ok} albums, {acc_ok} accounts); {len(misses)} missing.')
    if misses:
        for kind, key, url in misses[:15]:
            print(f'  MISSING {kind}: {key} ({url})')
        if len(misses) > 15:
            print(f'  ... and {len(misses) - 15} more')
    conn.close()


if __name__ == '__main__':
    main()
