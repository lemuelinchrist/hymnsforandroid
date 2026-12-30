#!/usr/bin/env python3
"""Fetch SoundCloud playlist (/sets/) URLs for linked albums into `soundcloud_playlist`.

Lists each SoundCloud account's playlists (`/sets` and `/albums`) via `yt-dlp --flat-playlist`,
then verifies each match by checking actual track URL overlap between our `link` table and the
tracks inside the SoundCloud playlist. That avoids false matches when an account has duplicate
playlist names or renamed playlists.

Usage (from hymnsforandroid/):
    python3 tools/youtube-monitor/fetch_soundcloud_playlists.py [--refresh] [--dry-run] [--db path]
"""
import argparse
import concurrent.futures
import os
import re
import shutil
import sqlite3
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
DEFAULT_DB = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'hymns.sqlite')
DEFAULT_YTDLP = os.path.expanduser('~/.venvs/hymns-yt/bin/yt-dlp')

SC_HANDLE = re.compile(r'^https?://(?:www\.|m\.)?soundcloud\.com/([^/?#]+)/', re.IGNORECASE)
SC_URL_NORM = re.compile(r'^https?://(?:www\.|m\.)?soundcloud\.com/', re.IGNORECASE)


def find_ytdlp(explicit):
    if explicit:
        return explicit
    if os.path.isfile(DEFAULT_YTDLP) and os.access(DEFAULT_YTDLP, os.X_OK):
        return DEFAULT_YTDLP
    found = shutil.which('yt-dlp')
    if found:
        return found
    sys.exit(f'yt-dlp not found (checked {DEFAULT_YTDLP} and PATH)')


def extract_handle(url):
    m = SC_HANDLE.match(url or '')
    if not m:
        return ''
    handle = m.group(1).lower()
    if handle in ('oembed', 'discover', 'search', 'tracks', 'sets', 'playlists'):
        return ''
    return handle


def norm_track_url(url):
    u = (url or '').strip().split('?')[0].split('#')[0].rstrip('/')
    return SC_URL_NORM.sub('', u).lower()


def norm_text(s):
    s = (s or '').lower()
    s = re.sub(r'[\u2018\u2019\u2032`]', "'", s)
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return s.strip()


def title_score(album, set_title):
    """Heuristic score (0..3) used only to prioritize which sets to check first."""
    na = norm_text(album)
    ns = norm_text(set_title)
    if not na or not ns:
        return 0.0
    if na == ns:
        return 3.0
    # Many hymnstream playlists are titled "<Album> | <Artist>" or "<Album> / <Group>"
    head = norm_text(re.split(r'\s*[|/]\s*', set_title, maxsplit=1)[0])
    if na == head:
        return 2.8
    if na in ns or ns in na:
        return 2.0
    ta = set(na.split())
    ts = set(ns.split())
    inter = len(ta & ts)
    if not inter:
        return 0.0
    return inter / max(len(ta), len(ts))


def collect_albums(conn):
    """Return dict[(account, album)] -> set of normalized track URLs."""
    albums = {}
    cur = conn.execute(
        "select url, album from link "
        "where kind = 'soundcloud' and ifnull(instrumental, 0) = 0 "
        "order by hymn_id, id"
    )
    for url, album in cur:
        alb = (album or '').strip()
        if not alb:
            continue
        handle = extract_handle(url)
        if not handle:
            continue
        albums.setdefault((handle, alb), set()).add(norm_track_url(url))
    return albums


def list_account_sets(ytdlp, handle):
    """List all (set_url, set_title) from an account's /sets and /albums tabs."""
    seen = {}
    for tab in ('sets', 'albums'):
        target = f'https://soundcloud.com/{handle}/{tab}'
        try:
            p = subprocess.run(
                [ytdlp, '--flat-playlist', '--print', '%(url)s\t%(title)s', target],
                capture_output=True, text=True, timeout=60,
            )
        except subprocess.TimeoutExpired:
            continue
        if p.returncode != 0:
            continue
        for line in p.stdout.splitlines():
            if not line.startswith('http'):
                continue
            parts = line.split('\t', 1)
            url = parts[0].strip().split('?')[0].rstrip('/')
            title = parts[1].strip() if len(parts) > 1 else ''
            if '/sets/' in url and url not in seen:
                seen[url] = title
    return list(seen.items())


def list_set_tracks(ytdlp, set_url, full=False):
    """Return (resolved_track_urls, has_stubs) for a SoundCloud playlist.

    With `--flat-playlist`, SoundCloud only returns permalink URLs for the first ~5 tracks
    and `api-v2.soundcloud.com/tracks/<id>` stubs for the rest. Passing `full=True` resolves
    every track's `webpage_url` (slower, so only used as a targeted fallback).
    """
    cmd = [ytdlp, '--print', '%(webpage_url)s', set_url] if full else [ytdlp, '--flat-playlist', '--print', '%(url)s', set_url]
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=90 if full else 45)
    except subprocess.TimeoutExpired:
        return set(), False
    if p.returncode != 0:
        return set(), False
    tracks = set()
    has_stubs = False
    for line in p.stdout.splitlines():
        if not line.startswith('http'):
            continue
        if 'api-v2.soundcloud.com/' in line or 'api.soundcloud.com/' in line:
            has_stubs = True
        else:
            tracks.add(norm_track_url(line))
    return tracks, has_stubs


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--db', default=DEFAULT_DB, help='Path to hymns.sqlite')
    ap.add_argument('--refresh', action='store_true', help='Re-fetch albums already in soundcloud_playlist')
    ap.add_argument('--dry-run', action='store_true', help='Print matches without writing to the database')
    ap.add_argument('--workers', type=int, default=2, help='Concurrent yt-dlp requests (default: 2)')
    ap.add_argument('--ytdlp', default='', help='Path to yt-dlp executable')
    args = ap.parse_args()

    ytdlp = find_ytdlp(args.ytdlp)
    if not os.path.exists(args.db):
        sys.exit(f'Database not found: {args.db}')

    conn = sqlite3.connect(args.db)
    existing = {}
    if conn.execute("select 1 from sqlite_master where type='table' and name='soundcloud_playlist'").fetchone():
        existing = {(a, b): u for a, b, u in conn.execute('select account, album, url from soundcloud_playlist')}

    albums = collect_albums(conn)
    to_fetch = {k: v for k, v in albums.items() if args.refresh or k not in existing}
    accounts = sorted({handle for handle, _ in to_fetch})
    print(f'Albums in DB: {len(albums)} across {len({h for h, _ in albums})} accounts; {len(to_fetch)} to fetch across {len(accounts)} accounts')

    if not to_fetch:
        conn.close()
        return

    # Step 1: list playlists for each needed account
    account_sets = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(list_account_sets, ytdlp, h): h for h in accounts}
        for fut in concurrent.futures.as_completed(futs):
            h = futs[fut]
            sets = fut.result()
            account_sets[h] = sets
            print(f'  listed @{h}: {len(sets)} playlists')

    # Step 2: fetch track lists for every playlist on accounts that have albums to resolve.
    # Doing this once per playlist lets us match every album by exact track URL overlap, even
    # when SoundCloud titles differ from our album names.
    all_sets = sorted({u for sets in account_sets.values() for u, _ in sets})
    print(f'Fetching track lists for {len(all_sets)} playlists...')
    set_tracks = {}
    set_has_stubs = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(list_set_tracks, ytdlp, u, False): u for u in all_sets}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            done += 1
            u = futs[fut]
            tr, stubs = fut.result()
            set_tracks[u] = tr
            set_has_stubs[u] = stubs
            if done % 50 == 0 or done == len(all_sets):
                print(f'  {done}/{len(all_sets)} playlists inspected')

    # Step 3: match each (account, album) to its best SoundCloud playlist by track overlap
    matched = []
    unmatched = []
    for (handle, alb), db_tracks in sorted(to_fetch.items()):
        def score_candidates():
            cands = []
            for set_url, set_title in account_sets.get(handle, []):
                st = set_tracks.get(set_url, set())
                overlap = len(db_tracks & st)
                ts = title_score(alb, set_title)
                if overlap > 0:
                    cands.append((overlap, overlap / max(1, len(st)), ts, -abs(len(st) - len(db_tracks)), set_url, set_title, len(st)))
            cands.sort(reverse=True)
            return cands

        candidates = score_candidates()
        # Fallback: SoundCloud's flat playlist listing only exposes permalink URLs for the first ~5
        # tracks and returns api-v2 stubs for the rest. If flat overlap missed an album, accept a
        # unique exact normalized title match on a stubbed playlist of the same account.
        if not candidates:
            exact = [
                (u, t) for u, t in account_sets.get(handle, [])
                if set_has_stubs.get(u) and title_score(alb, t) >= 2.8
            ]
            if len(exact) == 1:
                set_url, set_title = exact[0]
                matched.append((handle, alb, set_url, 0, len(db_tracks), len(set_tracks.get(set_url, set())), set_title))
                continue

        if candidates:
            best = candidates[0]
            overlap, frac, ts, _, set_url, set_title, set_len = best
            # Guard against a catch-all/compilation playlist accidentally catching 1 track of an un-playlisted album:
            # if only 1 track overlaps out of >=3 DB tracks and the title has zero similarity, require explicit review.
            if overlap == 1 and len(db_tracks) >= 3 and ts < 0.5:
                unmatched.append((handle, alb, len(db_tracks), f'weak overlap 1/{len(db_tracks)} with "{set_title}" ({set_url})'))
            else:
                matched.append((handle, alb, set_url, overlap, len(db_tracks), set_len, set_title))
        else:
            unmatched.append((handle, alb, len(db_tracks), 'no overlapping playlist'))

    print(f'\nMatched: {len(matched)}/{len(to_fetch)}; Unmatched: {len(unmatched)}')
    for handle, alb, url, ov, n_db, n_set, stitle in matched:
        note = '' if title_score(alb, stitle) >= 2.0 else f'  [title: {stitle}]'
        if ov < n_db or note:
            print(f'  MATCH @{handle} | {alb} ({ov}/{n_db} in {n_set}-track set) -> {url}{note}')
    if unmatched:
        print('\nUnmatched albums:')
        for handle, alb, n_db, reason in unmatched:
            print(f'  MISS  @{handle} | {alb} ({n_db} tracks) — {reason}')

    if not args.dry_run:
        conn.execute(
            'CREATE TABLE IF NOT EXISTS soundcloud_playlist ('
            'account TEXT NOT NULL, '
            'album TEXT NOT NULL, '
            'url TEXT NOT NULL, '
            'PRIMARY KEY (account, album))'
        )
        # Remove stale rows for albums no longer in link
        live_keys = set(albums.keys())
        for a, b in list(existing.keys()):
            if (a, b) not in live_keys:
                conn.execute('DELETE FROM soundcloud_playlist WHERE account = ? AND album = ?', (a, b))
        if matched:
            conn.executemany(
                'INSERT OR REPLACE INTO soundcloud_playlist (account, album, url) VALUES (?, ?, ?)',
                [(h, a, u) for h, a, u, *_ in matched],
            )
        conn.commit()
        total = conn.execute('SELECT count(*) FROM soundcloud_playlist').fetchone()[0]
        print(f'\nSaved {len(matched)} playlist URLs ({total} total in soundcloud_playlist).')

    conn.close()


if __name__ == '__main__':
    main()
