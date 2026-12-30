// The hymn database: the app's SQLite file, opened in the browser with sql.js.
// The file is kept in IndexedDB, so it is downloaded again only when data/version.json says it changed.
import {BY_CODE, GROUPS, splitId, currentCode, currentId} from './groups.js';
import {fetchBytes, fetchGzJson, gunzip, loadScript, cacheDataResponse} from './files.js';
import {tr} from './i18n.js';

let db = null;
let sheetIds = new Set();
let lyricIds = new Set();   // hymns with their own words for a borrowed sheet (sheetLyrics)
let tunes = {};             // tune code (lower case) -> midi/<hash>.mid, the app's res/raw files
export let version = null;
const cache = new Map();        // hymn ID -> merged hymn (from SQLite)
const shardHymns = new Map();   // hymn ID -> pre-resolved hymn from a shard (before full SQLite opens)
const missingShards = new Set();
let initPromise = null;
let staleKey = null;           // the database of an earlier build, opened while the new one is fetched in the background
let outdated = false;          // the open database is an earlier build's (until the next visit, also once the new one is stored)
let fullPromise = null;
let savedPromise = Promise.resolve();
const progressListeners = new Set();
let lastProgress = 0;

// ---- loading ----

const IDB = 'hymnsforweb';

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbHas(key) {
  try {
    const d = await idb();
    return await new Promise((resolve) => {
      const req = d.transaction('files').objectStore('files').count(key);
      req.onsuccess = () => resolve(req.result > 0);
      req.onerror = () => resolve(false);
    });
  } catch (e) {
    return false;
  }
}

// every key of the store that starts with a prefix (the databases of earlier builds)
async function idbKeys(prefix) {
  try {
    const d = await idb();
    return await new Promise((resolve) => {
      const req = d.transaction('files').objectStore('files').getAllKeys();
      req.onsuccess = () => resolve(req.result.filter((k) => typeof k === 'string' && k.startsWith(prefix)));
      req.onerror = () => resolve([]);
    });
  } catch (e) {
    return [];
  }
}

async function idbGet(key) {
  try {
    const d = await idb();
    return await new Promise((resolve) => {
      const req = d.transaction('files').objectStore('files').get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

// true when the file was stored (false: private mode or storage full, the next visit downloads again)
async function idbPut(key, value) {
  try {
    const d = await idb();
    return await new Promise((resolve) => {
      const tx = d.transaction('files', 'readwrite');
      tx.objectStore('files').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    });
  } catch (e) {
    return false;
  }
}

// Stage 1 (fast): read data/version.json (counts, shard directory) and check whether this version's SQLite is already in IndexedDB
export function init() {
  if (!initPromise) {
    initPromise = (async () => {
      // A slow or missing network must not hold the app back: after 4 seconds the copy kept from the last visit is used.
      // A first visit has no copy, so it waits as long as it takes.
      const kept = 'caches' in window ? await caches.open('hymns-data').then((c) => c.match(new URL('data/version.json', location.href).href)).catch(() => null) : null;
      let res = null;
      try {
        const ctl = new AbortController();
        const timer = kept ? setTimeout(() => ctl.abort(), 4000) : 0;
        try { res = await fetch('data/version.json', {cache: 'no-cache', signal: ctl.signal}); } finally { clearTimeout(timer); }
        if (!res.ok) throw new Error('HTTP ' + res.status + ' for data/version.json');
        cacheDataResponse('data/version.json', res.clone());
      } catch (e) {
        if (!kept) throw e;
        res = kept;
      }
      version = await res.json();
      // a new build has a new database name: the one of the last visit still works now, the new one is fetched afterwards
      staleKey = null;
      let cached = await idbHas('db-' + version.db);
      if (!cached) {
        staleKey = (await idbKeys('db-')).find((k) => k !== 'db-' + version.db) || null;
        cached = !!staleKey;
      }
      return {version, cached};
    })().catch((e) => { initPromise = null; throw e; });
  }
  return initPromise;
}

export const isFull = () => !!db;
// the database is open and has every hymn of this build (an earlier build's lacks the hymns added since: ensureHymn)
export const isComplete = () => !!db && !outdated;
export const whenSaved = () => savedPromise;

export function onFullProgress(fn) {
  progressListeners.add(fn);
  if (lastProgress > 0 && !db) fn(lastProgress);
  return () => progressListeners.delete(fn);
}

// Whether a database has every column this build's has. An earlier build's may not (link.artist came in v5.15), and the
// queries here would fail on it.
function hasColumns(database, columns) {
  return Object.entries(columns || {}).every(([table, names]) => {
    const res = database.exec('pragma table_info(' + table + ')')[0];
    const got = new Set(res ? res.values.map((r) => r[1]) : []);
    return names.every((n) => got.has(n));
  });
}

// Stage 2 (background or on-demand for search/browse): load sql.js WASM, unpack SQLite, keep saving to IndexedDB non-blocking
export function whenFull() {
  if (db) return Promise.resolve(version);
  if (!fullPromise) {
    fullPromise = (async () => {
      if (!version) await init();
      const key = 'db-' + version.db;
      const notify = (f) => {
        lastProgress = f;
        for (const fn of progressListeners) fn(f);
      };
      const sqlReady = loadScript('vendor/sql-wasm.js').then(() => window.initSqlJs({locateFile: (f) => 'vendor/' + f}));
      const indexPromise = fetch(version.indexFile).then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + version.indexFile);
        cacheDataResponse(version.indexFile, r.clone());
        return r.json();
      });
      let [SQL, bytes] = await Promise.all([sqlReady, idbGet(key)]);
      let older = false;
      if (!bytes && staleKey) { bytes = await idbGet(staleKey); older = !!bytes; }   // the last visit's database: open at once, update afterwards
      const asBytes = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
      const download = async () => {
        staleKey = null;
        const u8 = asBytes(await gunzip(await fetchBytes(version.dbFile, version.dbGzSize, notify)));
        savedPromise = idbPut(key, u8).then((saved) => saved && clearOld(key));   // never drop the old copy when the new one was not stored
        return u8;
      };
      if (!bytes) bytes = await download();
      else savedPromise = Promise.resolve();
      const ix = await indexPromise;
      let opened = new SQL.Database(asBytes(bytes));
      if (older && !hasColumns(opened, version.columns)) {   // too old for these queries: wait for the new one after all
        opened.close();
        older = false;
        opened = new SQL.Database(await download());
      }
      sheetIds = new Set(ix.sheets);
      lyricIds = new Set(ix.lyrics);
      tunes = ix.tunes || {};
      cache.clear();
      shardHymns.clear();
      listCache.clear();
      scCatalogCache = null;
      counts = null;
      db = opened;
      outdated = older;
      lastProgress = 1;
      notify(1);
      return version;
    })().catch((e) => { fullPromise = null; lastProgress = 0; throw e; });
  }
  return fullPromise;
}

// An earlier build's database is open: fetch the new one quietly and keep it for the next visit, so nobody waits for it.
let updating = false;
export async function updateInBackground() {
  if (!staleKey || updating || !version) return false;
  updating = true;
  try {
    const key = 'db-' + version.db;
    if (await idbHas(key)) return true;
    const bytes = await gunzip(await fetchBytes(version.dbFile, version.dbGzSize));
    if (!(await idbPut(key, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)))) return false;   // keep the old one
    await clearOld(key);
    staleKey = null;
    return true;
  } catch (e) {
    return false;           // the next visit tries again
  } finally {
    updating = false;
  }
}
export const hasStale = () => !!staleKey;

export async function openFull(onProgress) {
  if (db) return version;
  const unsub = onProgress ? onFullProgress(onProgress) : null;
  try {
    return await whenFull();
  } finally {
    if (unsub) unsub();
  }
}

export async function open(onProgress = () => {}) {
  await init();
  return openFull(onProgress);
}

// Fetch only the ~100-hymn pre-resolved shard containing this hymn (for instant shared links & recent/favorite rows before SQLite opens)
export async function ensureHymn(rawId) {
  const id = currentId((rawId || '').toUpperCase());
  if (!id) return null;
  if (db) {
    const h = hymn(id);
    if (h || !outdated) return h;      // an earlier build's database lacks the hymns added since: the shard has them
  }
  if (shardHymns.has(id)) return shardHymns.get(id);
  const s = splitId(id);
  if (!s || !version || !version.hymnsDir) return null;
  const bucket = Math.floor(parseInt(s.no, 10) / 100);
  if (version.shards && !(version.shards[s.group] || []).includes(bucket)) return null;
  const url = `${version.hymnsDir}/${s.group}-${bucket}.json.gz`;
  if (missingShards.has(url)) return null;
  try {
    const items = await fetchGzJson(url);
    for (const [k, rec] of Object.entries(items)) shardHymns.set(k, rec);
  } catch (e) {
    if (/HTTP 404\b/.test(e.message)) { missingShards.add(url); return null; }
    throw e;
  }
  return shardHymns.get(id) || null;
}

export async function ensureHymns(ids) {
  await Promise.all([...new Set((ids || []).filter(Boolean))].map((id) => ensureHymn(id).catch(() => null)));
}

async function clearOld(keep) {
  try {
    const d = await idb();
    const store = d.transaction('files', 'readwrite').objectStore('files');
    const req = store.getAllKeys();
    req.onsuccess = () => req.result.filter((k) => k !== keep).forEach((k) => store.delete(k));
  } catch (e) { /* nothing to clear */ }
}

// ---- queries ----

function rows(sql, params = []) {
  const st = db.prepare(sql);
  st.bind(params);
  const out = [];
  while (st.step()) out.push(st.getAsObject());
  st.free();
  return out;
}

function hymnRow(id) {
  return rows('select * from hymns where _id = ?', [id])[0] || null;
}

function stanzaRows(id) {
  return rows('select no, text, note from stanza where parent_hymn = ? order by n_order', [id]);
}

function relatedIds(s) {
  return (s || '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
}

const INHERITED = ['author', 'composer', 'time', 'tune', 'key', 'meter', 'verse'];
const TUNE_FIELDS = ['composer', 'time', 'tune', 'key'];   // not inherited by a New Tune

function tunesDiffer(a, b) {
  const ta = (a || '').trim(), tb = (b || '').trim();
  if (!ta || ta === '0' || !tb || tb === '0') return false;
  return ta !== tb && !ta.startsWith(tb) && !tb.startsWith(ta);
}

function extraTunesOf(id) {
  try {
    return rows("select sheet, kind, ord, tune, name from hymn_tunes where hymn_id = ? order by case kind when 'alternate' then 1 else 2 end, ord", [id])
      .filter((r) => sheetIds.has(r.sheet))
      .map((r) => ({sheet: r.sheet, kind: r.kind, ord: r.ord, tune: (r.tune || '').trim() || null, name: (r.name || '').trim() || null}));
  } catch (e) {
    return [];
  }
}

function findSheetByTune(h) {
  const tune = (h.tune || '').trim();
  if (!tune || tune === '0') return null;
  const twinId = h.group === 'Z' ? 'C' + h.no : (h.group === 'ZS' ? 'CS' + h.no : null);
  const isZh = h.group === 'C' || h.group === 'CS' || h.group === 'Z' || h.group === 'ZS';
  let best = null, bestRank = Infinity, bestNo = Infinity;
  for (const r of rows('select _id, hymn_group, no, parent_hymn from hymns where trim(tune) = ? and _id != ?', [tune, h.id])) {
    if (!sheetIds.has(r._id)) continue;
    let rank;
    if (r._id === twinId) rank = 0;
    else if (r.hymn_group === 'BF' && h.parentId && r.parent_hymn === h.parentId) rank = 1;
    else if (isZh) rank = (r.hymn_group === 'C' || r.hymn_group === 'CS') ? 2 : r.hymn_group === 'BF' ? 3 : r.hymn_group === 'E' ? 4 : r.hymn_group === 'NS' ? 5 : 6;
    else rank = r.hymn_group === 'E' ? 2 : r.hymn_group === 'BF' ? 3 : r.hymn_group === 'NS' ? 4 : r.hymn_group === 'CH' ? 5 : (r.hymn_group === 'C' || r.hymn_group === 'CS') ? 6 : 7;
    const n = Number(r.no) || Infinity;
    if (rank < bestRank || (rank === bestRank && n < bestNo)) { bestRank = rank; bestNo = n; best = r._id; }
  }
  try {
    for (const r of rows("select sheet, kind, ord from hymn_tunes where trim(tune) = ? and hymn_id != ? order by case kind when 'alternate' then 1 else 2 end, ord, hymn_id, sheet", [tune, h.id])) {
      if (!sheetIds.has(r.sheet)) continue;
      const rank = 8;                // after every hymn that has this tune as its own (see HymnsDao.getSheetByTune)
      const n = Number(r.ord) || Infinity;
      if (rank < bestRank || (rank === bestRank && n < bestNo)) { bestRank = rank; bestNo = n; best = r.sheet; }
    }
  } catch (e) { /* older DB without hymn_tunes */ }
  return best;
}

// A hymn as the app shows it: empty fields, categories, stanzas and sheets come from the parent hymn (and its parents, up the tree; HymnsDao.get).
function loadHymn(id, seen, state) {
  id = currentId((id || '').toUpperCase());   // an old code (MY637) finds the hymn under its new one (BUR637)
  if (cache.has(id)) return cache.get(id);
  if (seen.has(id)) { state.cut = true; return null; }
  seen.add(id);
  const row = hymnRow(id);
  if (!row) return null;
  const related = new Set(relatedIds(row.related));
  related.delete(id);
  const h = {
    id, group: row.hymn_group, no: row.no, parentId: row.parent_hymn || null,
    first: row.first_stanza_line, chorus: row.first_chorus_line,
    title: row.title || null,   // its own title, else the parent's (below); null = the first line is the title
    category: row.main_category, subcategory: row.sub_category,
    stanzas: stanzaRows(id), related: [...related], newTune: row.new_tune === 1,   // the hymn's own column, never inherited
  };
  for (const f of INHERITED) h[f] = row[f];
  const parentId = h.parentId ? currentId(h.parentId.toUpperCase()) : null;
  const parent = parentId && parentId !== id ? loadHymn(parentId, seen, state) : null;
  // a New Tune or translation with a different tune keeps its own music: no tune, sheet, piano videos or recordings from the parent
  // (HymnsDao.startsOwnTune); a translation of a New Tune still borrows from it
  h.ownTune = !!parent && ((row.new_tune === 1 && !parent.newTune) || tunesDiffer(h.tune, parent.tune));
  if (parent) {
    for (const f of INHERITED) if (!h[f] && !(h.ownTune && TUNE_FIELDS.includes(f))) h[f] = parent[f];
    if (!h.title) h.title = parent.title || null;   // the nearest forebear's
    if (!h.category) { h.category = parent.category; h.subcategory = parent.subcategory; }
    if (!h.stanzas.length) h.stanzas = parent.stanzas;
    for (const r of parent.related) if (r !== id) related.add(r);
    h.related = [...related];
  }
  if (!h.first && h.stanzas.length) h.first = plain(h.stanzas[0].text).split('\n')[0];
  // the sheet: its own, else its parent's (or grandparent's; SheetMusicButton.getRootMusicSheet), else a same-tune sheet
  h.sheetId = sheetIds.has(id) ? id : (parent && !h.ownTune ? parent.sheetId : (h.ownTune ? findSheetByTune(h) : null));
  if (!h.sheetId) h.sheetId = findSheetByTune(h);   // none of its own or its parent's (or no parent): the sheet of a hymn with the same tune
  // a translation that borrows the sheet may have its own words for it (sheetLyrics/<id>.json)
  // (also a hymn with a sheet of its own: its words for the sheet of an alternate tune that is another hymn's; the viewer uses the file only under the sheet it names as parent)
  h.lyricsId = h.sheetId && lyricIds.has(id) ? id : null;
  const ownExtras = extraTunesOf(id).filter((t) => t.sheet !== h.sheetId);
  if (ownExtras.length) h.extraTunes = ownExtras;
  else if (parent && !h.ownTune && parent.extraTunes && parent.extraTunes.length) {
    h.extraTunes = parent.extraTunes.filter((t) => t.sheet !== h.sheetId);
  }
  // a New Tune with a sheet of its own also lists the other tunes of its words: its parent's own ("original", name = the hymn
  // it opens) and the parent's extra ones. Kept apart from extraTunes: a translation of the New Tune does not take them (HymnsDao.familyTunes)
  if (row.new_tune === 1 && parent && !parent.newTune && h.sheetId === id) {
    h.familyTunes = [...(parent.sheetId ? [{sheet: parent.sheetId, kind: 'original', ord: 0, tune: (parent.tune || '').trim() || null, name: parent.id}] : []),
      ...(parent.extraTunes || []).filter((t) => t.sheet !== id)];
  }
  if (!state.cut) cache.set(id, h);
  return h;
}

// All tunes of a hymn in display order: main first, then alternates, then New Tunes; on a New Tune: this one, the original
// tune of its words, then their other tunes. Empty if no sheet.
export function tunesOf(h) {
  if (!h || !h.sheetId) return [];
  const main = {sheet: h.sheetId, kind: 'main', ord: 0, tune: (h.tune || '').trim() || null, name: h.familyTunes && h.familyTunes.length ? 'This tune' : null};
  return [main, ...(h.extraTunes || []), ...(h.familyTunes || [])];
}

export function hymn(id) {
  id = currentId((id || '').toUpperCase());
  if (!db) return shardHymns.get(id) || null;
  return loadHymn(id, new Set(), {cut: false}) || (outdated && shardHymns.get(id)) || null;
}

// Whether a hymn came from a shard: before the database is open, or one newer than the open database (outdated). Its links,
// family and neighbours are then the ones the shard has, as the database does not know it.
const fromShard = (h) => !db || !!(h && shardHymns.get(h.id) === h);

// the file of a hymn's tune (its own tune code, else its parent's), as the app's Play button finds it; null if none
export function tuneFile(h) {
  if (fromShard(h)) return (h && h._tuneFile) || null;
  if (h && /^(NS|BF|CH)$/.test(h.group) && h.sheetId) return null;   // these books play their sheet, whatever tune file is kept for other books
  const t = (h && h.tune || '').trim().toLowerCase();
  return t && t !== '0' ? tunes[t] || null : null;
}

export function allTuneFiles() { return [...new Set(Object.values(tunes))]; }

// Other hymns sung to the same tune (the Android app's "similar tune"): one per hymn family (a hymn and its
// translations), shown in the hymnal being read when that family has a version there, else in its own hymnal.
// Checks both hymns.tune and hymn_tunes.tune. `shown(code)` says which hymnals are on.
export function sameTune(id, shown = () => true) {
  const h = hymn(id);
  if (!h) return [];
  return sameTuneForCode(id, h.tune, shown);
}

export function sameTuneForCode(id, tuneCode, shown = () => true) {
  const h = hymn(id);
  if (!h) return [];
  const tune = (tuneCode || '').trim();
  if (!tune || tune === '0') return [];
  if (fromShard(h)) {
    const mainCode = (h.tune || '').trim();
    const list = tune === mainCode ? (h._sameTune || []) : ((h._sameTuneByCode && h._sameTuneByCode[tune]) || []);
    const out = [];
    for (const item of list) {
      let pick = item.d || null;
      if (!pick && item.f) {
        const fam = item.f.filter((f) => shown(f.group));
        pick = fam.find((f) => f.id === item.r) || fam[0] || null;
      }
      if (pick && pick.id !== h.id) out.push(pick);
    }
    out.sort((a, b) => (a.group === h.group ? 0 : 1) - (b.group === h.group ? 0 : 1)
      || BY_CODE[a.group].order - BY_CODE[b.group].order || a.no - b.no);
    return out;
  }
  const mine = h.parentId || h.id;
  const roots = new Set();
  for (const r of rows('select _id, parent_hymn from hymns where trim(tune) = ?', [tune])) {
    const root = r.parent_hymn || r._id;
    if (root !== mine && exists(root)) roots.add(root);
  }
  try {
    for (const r of rows('select h._id, h.parent_hymn from hymn_tunes t join hymns h on h._id = t.hymn_id where trim(t.tune) = ?', [tune])) {
      const root = r.parent_hymn || r._id;
      if (root !== mine && exists(root)) roots.add(root);
    }
  } catch (e) { /* older DB without hymn_tunes */ }
  const out = [];
  for (const root of roots) {
    let pick = splitId(root) && splitId(root).group === h.group ? root : relatedIn(root, h.group);
    if (!pick) {
      const fam = family(root).filter((f) => shown(f.group));
      pick = fam.some((f) => f.id === root) ? root : fam.length ? fam[0].id : null;
    }
    if (pick && pick !== h.id) out.push(hymn(pick));
  }
  out.sort((a, b) => (a.group === h.group ? 0 : 1) - (b.group === h.group ? 0 : 1)
    || BY_CODE[a.group].order - BY_CODE[b.group].order || a.no - b.no);
  return out;
}

// the same hymn in another hymnal, if there is one (the app's "translate" when a hymnal is picked)
export function relatedIn(id, group) {
  const f = family(id).find((x) => x.group === group && x.id !== id);
  return f ? f.id : null;
}

// the piano videos of a hymn (the link table, kind 'piano'), else of its parent: [{url, label}]
export function videos(hymnObj) {
  if (fromShard(hymnObj)) return (hymnObj && hymnObj._videos) || [];
  for (const hid of [hymnObj.id, hymnObj.ownTune ? null : hymnObj.parentId]) {
    if (!hid) continue;
    const v = rows("select url, label from link where hymn_id = ? and kind = 'piano' order by n_order", [hid]);
    if (v.length) return v.map((x) => ({url: (x.url || '').trim(), label: (x.label || '').trim()})).filter((x) => x.url);
  }
  return [];
}

// Sung YouTube and SoundCloud recordings of a hymn itself (in n_order, SoundCloud before YouTube on ties):
// [{kind, label, album, instrumental, url, artist}]. label is the publisher (empty when unknown), album the album or playlist;
// a link with neither is one a book's editor chose (the youth books), which the card always shows (HymnsDao.getRecordings)
export function recordings(hymnObj) {
  if (fromShard(hymnObj)) return (hymnObj && hymnObj._recordings) || [];
  return rows("select kind, label, album, instrumental, url, artist from link where hymn_id = ? and kind in ('youtube', 'soundcloud')"
    + " and ifnull(instrumental, 0) = 0 order by n_order, kind", [hymnObj.id])
    .map((x) => ({kind: x.kind, label: (x.label || '').trim(), album: (x.album || '').trim(), instrumental: x.instrumental === 1,
      url: (x.url || '').trim(), artist: (x.artist || '').trim()})).filter((x) => x.url);
}

// The SoundCloud recordings of one album (the same album and artist in the link table; HymnsDao.getAlbumTracks)
export function albumTracks(album, artist) {
  return album ? soundCloudTracks("l.album = ? and ifnull(l.artist, '') = ?", [album, artist || '']) : [];
}

// The SoundCloud playlist (/sets/) URL for a linked album, or '' when none is known (HymnsDao.getAlbumPlaylistUrl).
export function albumPlaylistUrl(accountOrUrl, album) {
  if (!db || !album) return '';
  const raw = (accountOrUrl || '').trim();
  const account = (raw.includes('://') ? extractScHandle(raw) : raw.replace(/^@/, '')).toLowerCase();
  if (!account) return '';
  try {
    const r = rows('select url from soundcloud_playlist where account = ? and album = ?', [account, album.trim()])[0];
    return (r && r.url) || '';
  } catch (e) {
    return '';   // older DB without soundcloud_playlist
  }
}

// Everything the app links of the artist of a recording with no album: the same artist name, or when the link names no
// artist the same SoundCloud account (HymnsDao.getArtistTracks; one account can hold many singers, so the name goes first)
export function artistTracks(url, artist) {
  if (artist) return soundCloudTracks('l.artist = ?', [artist]);
  const account = (/^https:\/\/soundcloud\.com\/[^/]+\//.exec(url) || [''])[0];
  return account ? soundCloudTracks('substr(l.url, 1, length(?1)) = ?1', [account]) : [];
}

// sung SoundCloud recordings, each once with every hymn it is linked to: [{url, hymns: [id], title, artist}], in hymn
// order; one with no title in the link table is named after its hymn. [] before the full database is open.
function soundCloudTracks(where, args) {
  if (!db) return [];
  const albumArt = new Map();
  const accountArt = new Map();
  try {
    for (const a of rows('select kind, key, url from soundcloud_art')) {
      if (a.kind === 'album') albumArt.set(a.key, a.url);
      else if (a.kind === 'account') accountArt.set(a.key, a.url);
    }
  } catch (e) { /* older DB without soundcloud_art */ }

  const byUrl = new Map();
  for (const x of rows("select l.hymn_id, l.url, coalesce(nullif(trim(l.track), ''), nullif(trim(h.title), ''), h.first_stanza_line) as name, l.artist"
    + " from link l left join hymns h on h._id = l.hymn_id where l.kind = 'soundcloud' and ifnull(l.instrumental, 0) = 0 and " + where
    + ' order by l.hymn_id', args)) {
    const url = (x.url || '').trim();
    if (!url) continue;
    const t = byUrl.get(url) || {url, hymns: [], title: (x.name || '').trim(), artist: (x.artist || '').trim()};
    if (!t.hymns.includes(x.hymn_id)) t.hymns.push(x.hymn_id);
    byUrl.set(url, t);
  }
  return [...byUrl.values()];
}

const SC_PLACEHOLDER_LABEL = /^soundcloud(\s+\d+)?$/i;
const HYMN_ID_PARTS = /^([A-Za-z]+)(\d+)$/;
let scCatalogCache = null;

function compareHymnIds(a, b) {
  const ma = HYMN_ID_PARTS.exec(a || ''), mb = HYMN_ID_PARTS.exec(b || '');
  if (ma && mb) {
    if (ma[1] !== mb[1]) return ma[1].localeCompare(mb[1]);
    return Number(ma[2]) - Number(mb[2]);
  }
  return (a || '').localeCompare(b || '');
}

function extractScHandle(url) {
  const m = /^https:\/\/soundcloud\.com\/([^/?#]+)\//.exec(url || '');
  return m ? m[1] : '';
}

// Sung SoundCloud catalog for the Recordings screen (never YouTube, never instrumentals), grouped into Albums and
// SoundCloud Accounts. Omitting recordings only linked to hidden hymn books.
// the colour of an account's icon: always the same one for an account, and the same as in the Android app
// (SoundCloudCatalog.Account.color: Java's hashCode of the handle)
const ACCOUNT_COLORS = ['#c62828', '#ad1457', '#7b1fa2', '#512da8', '#303f9f', '#1565c0',
  '#00758a', '#00796b', '#2e7d32', '#827717', '#bf5300', '#6d4c41'];
export function accountColor(handle) {
  let hash = 0;
  for (let i = 0; i < handle.length; i++) hash = (Math.imul(hash, 31) + handle.charCodeAt(i)) | 0;
  return ACCOUNT_COLORS[(hash & 0x7fffffff) % ACCOUNT_COLORS.length];
}

export function soundCloudCatalog(shown = () => true) {
  if (!db) return {entries: [], albums: [], accounts: [], albumByKey: new Map(), accountByHandle: new Map(), search: () => ({albums: [], accounts: [], tracks: [], totalTracks: 0})};
  const key = GROUPS.filter((g) => !shown(g.code)).map((g) => g.code).join(',');
  if (scCatalogCache && scCatalogCache.key === key) return scCatalogCache.value;

  const albumArt = new Map();
  const accountArt = new Map();
  try {
    for (const a of rows('select kind, key, url from soundcloud_art')) {
      if (a.kind === 'album') albumArt.set(a.key, a.url);
      else if (a.kind === 'account') accountArt.set(a.key, a.url);
    }
  } catch (e) { /* older DB without soundcloud_art */ }

  const albumPlaylists = new Map();
  try {
    for (const p of rows('select account, album, url from soundcloud_playlist')) {
      albumPlaylists.set((p.account || '').toLowerCase() + '\0' + (p.album || ''), p.url || '');
    }
  } catch (e) { /* older DB without soundcloud_playlist */ }

  const byUrl = new Map();
  for (const x of rows(
    "select l.hymn_id, l.url, l.album, l.artist, l.label,"
    + " coalesce(nullif(trim(l.track), ''), nullif(trim(h.title), ''), h.first_stanza_line) as name,"
    + " h.first_stanza_line as firstLine, h.hymn_group as grp"
    + " from link l left join hymns h on h._id = l.hymn_id"
    + " where l.kind = 'soundcloud' and ifnull(l.instrumental, 0) = 0"
    + " order by l.hymn_id, l.id")) {
    const url = (x.url || '').trim();
    if (!url) continue;
    const grp = (x.grp || '').trim();
    if (grp && BY_CODE[grp] && !shown(grp)) continue;
    let e = byUrl.get(url);
    if (!e) {
      const rawArtist = (x.artist || '').trim();
      const rawLabel = (x.label || '').trim();
      const cleanLabel = SC_PLACEHOLDER_LABEL.test(rawLabel) ? '' : rawLabel;
      const account = extractScHandle(url);
      const displayArtist = rawArtist || cleanLabel || (account ? '@' + account : '');
      const album = (x.album || '').trim();
      const title = (x.name || '').trim() || (x.hymn_id || '').trim();
      e = {
        url, hymns: [], books: new Set(), title,
        firstLine: (x.firstLine || '').trim(),
        album, rawArtist, displayArtist, account,
        // by the artist, else the account: a label may name a tune ("Loving the Lord (Sweet Hour)") and would split the album
        albumKey: album ? album + '::' + (rawArtist || '@' + account) : '',
      };
      byUrl.set(url, e);
    }
    if (x.hymn_id && !e.hymns.includes(x.hymn_id)) e.hymns.push(x.hymn_id);
    if (grp) e.books.add(grp);
  }

  const entries = [];
  const albumMap = new Map();
  const accountMap = new Map();

  for (const e of byUrl.values()) {
    e.hymns.sort(compareHymnIds);
    e.books = [...e.books];
    e.normTitleAndHymns = norm(e.hymns.join(' ') + ' ' + e.title + ' ' + e.firstLine);
    e.normSearch = norm(e.hymns.join(' ') + ' ' + e.title + ' ' + e.firstLine + ' ' + e.album + ' ' + e.displayArtist + ' ' + e.account);
    e.toTrack = () => ({url: e.url, hymns: e.hymns, title: e.title, artist: e.displayArtist});
    entries.push(e);
    if (e.albumKey) {
      let a = albumMap.get(e.albumKey);
      if (!a) {
        a = {key: e.albumKey, name: e.album, rawArtist: e.rawArtist, account: e.account, entries: [], books: new Set()};
        albumMap.set(e.albumKey, a);
      }
      a.entries.push(e);
      for (const b of e.books) a.books.add(b);
    }
    if (e.account) {
      let acc = accountMap.get(e.account);
      if (!acc) {
        acc = {handle: e.account, displayName: '@' + e.account, url: 'https://soundcloud.com/' + e.account, artworkUrl: accountArt.get(e.account) || '', entries: [], albums: [], singles: [], books: new Set(), _albumKeys: new Set()};
        accountMap.set(e.account, acc);
      }
      acc.entries.push(e);
      for (const b of e.books) acc.books.add(b);
    }
  }

  const byHymn = (a, b) => compareHymnIds(a.hymns[0], b.hymns[0]) || a.title.localeCompare(b.title);
  const albumMost = (a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
  const accountMost = (a, b) => b.entries.length - a.entries.length || a.handle.localeCompare(b.handle, undefined, {sensitivity: 'base'});

  const albums = [];
  const albumByKey = new Map();
  for (const a of albumMap.values()) {
    a.entries.sort(byHymn);
    a.books = [...a.books];
    const labels = new Map();   // what most of its recordings are labelled with; the first of equals
    for (const e of a.entries) labels.set(e.displayArtist, (labels.get(e.displayArtist) || 0) + 1);
    a.displayArtist = [...labels].reduce((x, y) => (y[1] > x[1] ? y : x))[0];
    a.artworkUrl = albumArt.get(a.name + '::' + a.displayArtist) || '';
    a.playlistUrl = albumPlaylists.get((a.account || '').toLowerCase() + '\0' + a.name) || '';
    a.normName = norm(a.name);
    a.normSearch = norm(a.name + ' ' + a.displayArtist + ' ' + a.account);
    a.toTracks = () => a.entries.map((e) => e.toTrack());
    albums.push(a);
    albumByKey.set(a.key, a);
  }
  albums.sort(albumMost);

  const accounts = [];
  const accountByHandle = new Map();
  for (const acc of accountMap.values()) {
    acc.entries.sort(byHymn);
    acc.books = [...acc.books];
    for (const e of acc.entries) {
      if (e.albumKey) {
        if (!acc._albumKeys.has(e.albumKey)) {
          acc._albumKeys.add(e.albumKey);
          const a = albumByKey.get(e.albumKey);
          if (a) acc.albums.push(a);
        }
      } else {
        acc.singles.push(e);
      }
    }
    delete acc._albumKeys;
    acc.albums.sort(albumMost);
    acc.normHandle = norm(acc.handle);
    acc.normSearch = norm(acc.handle + ' ' + acc.albums.map((a) => a.name + ' ' + a.displayArtist).join(' '));
    acc.toTracks = () => acc.entries.map((e) => e.toTrack());
    accounts.push(acc);
    accountByHandle.set(acc.handle, acc);
  }
  accounts.sort(accountMost);

  const scoreField = (field, phrase) => field.startsWith(phrase) ? 2 : field.includes(phrase) ? 1 : 0;
  const searchCatalog = (query) => {
    const q = norm(query);
    if (!q) return {albums: [], accounts: [], tracks: [], totalTracks: 0};
    const tokens = q.split(' ').filter(Boolean);
    const hasAll = (s) => tokens.every((t) => s.includes(t));
    const mAlbums = albums.filter((a) => hasAll(a.normSearch))
      .sort((a, b) => scoreField(b.normName, q) - scoreField(a.normName, q) || albumMost(a, b));
    const mAccounts = accounts.filter((a) => hasAll(a.normSearch))
      .sort((a, b) => scoreField(b.normHandle, q) - scoreField(a.normHandle, q) || accountMost(a, b));
    const mTracks = entries.filter((e) => hasAll(e.normSearch))
      .sort((a, b) => scoreField(b.normTitleAndHymns, q) - scoreField(a.normTitleAndHymns, q) || byHymn(a, b));
    return {albums: mAlbums, accounts: mAccounts, tracks: mTracks.slice(0, 40), totalTracks: mTracks.length};
  };

  const value = {entries, albums, accounts, albumByKey, accountByHandle, search: searchCatalog};
  scCatalogCache = {key, value};
  return value;
}

// Universal instrumental recordings keyed by the hymn's trimmed tune code (shared across all languages; HymnsDao.getInstrumentals)
export function instrumentals(hymnObj) {
  if (fromShard(hymnObj)) return (hymnObj && hymnObj._instrumentals) || [];
  const tune = (hymnObj && hymnObj.tune || '').trim();
  if (!tune || tune === '0') return [];
  return rows("select kind, label, album, instrumental, url, artist from link where hymn_id = ? and kind in ('youtube', 'soundcloud')"
    + " and instrumental = 1 order by n_order, kind", [tune])
    .map((x) => ({kind: x.kind, label: (x.label || '').trim(), album: (x.album || '').trim(), instrumental: x.instrumental === 1,
      url: (x.url || '').trim(), artist: (x.artist || '').trim()})).filter((x) => x.url);
}

// the New Tunes of a hymn (the hymns that have it as parent and are marked new_tune), in number order, each with its sung
// recordings and tune-keyed instrumentals: [{id, recordings}] (HymnsDao.getNewTunes)
export function newTunes(hymnObj) {
  if (fromShard(hymnObj)) return (hymnObj && hymnObj._newTunes) || [];
  return rows("select _id as id, tune from hymns where parent_hymn = ? and new_tune = 1 and hymn_group = 'BF' order by cast(no as integer)",
    [hymnObj.id]).map((r) => {
    const nt = hymn(r.id) || r;
    return {id: r.id, recordings: [...recordings({id: r.id}), ...instrumentals({tune: nt.tune})]};
  });
}

// A hymn with no recording of its own shows those of the nearest hymn above it that has some (its parent, the parent's
// parent, ...): {from, recordings}, or null (HymnsDao.getLinkedAncestor)
export function inheritedLinks(hymnObj) {
  if (fromShard(hymnObj)) return (hymnObj && hymnObj._inheritedLinks) || null;
  if (recordings(hymnObj).length || hymnObj.ownTune) return null;
  let id = hymnObj.parentId;
  for (let depth = 0; depth < 5 && id && id !== hymnObj.id; depth++) {
    const list = recordings({id});
    if (list.length) return {from: id, recordings: list};
    const row = hymnRow(id);
    const up = row && row.parent_hymn && hymnRow(row.parent_hymn);
    if (row && row.new_tune === 1 && up && up.new_tune !== 1) return null;   // stop at a New Tune: above it is another tune
    id = row && row.parent_hymn;
  }
  return null;
}

// the language of a book (HymnGroup.getLanguage): the three English books are English, the youth books and the
// supplements are in their main language
export function languageOf(code) {
  if (['E', 'BF', 'NS', 'CH'].includes(code)) return 'English';
  const g = BY_CODE[code];
  return ((g && (g.long || g.name)) || code).replace(/ \(.*\)$/, '').replace(' Supplement', '').replace(' Youth', '');
}

export function exists(id) {
  const normId = currentId((id || '').toUpperCase());
  if (!normId) return false;
  return (!!db && !!hymnRow(normId)) || ((!db || outdated) && shardHymns.has(normId));
}

// Every version of a hymn: the hymn it comes from, everything that comes from that one, and the related lists.
// In hymnal order.
export function family(id) {
  const h = hymn(id);
  if (!h) return [];
  if (fromShard(h)) return (h._family || []).map((fid) => ({id: fid, ...splitId(fid)}));
  let root = h.id;
  for (let d = 0, cur = h; d < 10 && cur && cur.parentId && cur.parentId !== cur.id; d++) {
    root = cur.parentId;
    cur = hymn(root);
  }
  const ids = new Set([root, ...h.related]);
  const queue = [root], visited = new Set(queue);
  for (let i = 0; i < queue.length && i < 200; i++) {
    const qid = queue[i];
    const qrow = hymnRow(qid);
    if (qrow) relatedIds(qrow.related).forEach((r) => ids.add(r));
    for (const r of rows('select _id from hymns where parent_hymn = ?', [qid])) {
      ids.add(r._id);
      if (!visited.has(r._id)) { visited.add(r._id); queue.push(r._id); }
    }
  }
  const out = [];
  for (const fid of ids) {
    const s = splitId(fid);
    if (!s || !exists(fid)) continue;
    out.push({id: fid, group: s.group, no: s.no});
  }
  out.sort((a, b) => BY_CODE[a.group].order - BY_CODE[b.group].order || a.no - b.no);
  return out;
}

const listCache = new Map();

// all hymns of a hymnal in number order: [{id, no, first}]
export function list(group) {
  if (!listCache.has(group)) {
    listCache.set(group, rows(
      `select h._id as id, h.no as no, case when h.new_tune = 1 and coalesce(nullif(coalesce(h.first_stanza_line, p.first_stanza_line), ''), '') != '' then coalesce(h.first_stanza_line, p.first_stanza_line) || ' (New Tune)' else coalesce(h.first_stanza_line, p.first_stanza_line) end as first,
              coalesce(h.main_category, p.main_category) as category, coalesce(h.sub_category, p.sub_category) as sub
       from hymns h left join hymns p on p._id = h.parent_hymn
       where h.hymn_group = ? order by cast(h.no as integer)`, [group]));
  }
  return listCache.get(group);
}

export function neighbours(id) {
  const h = hymn(id);
  if (!h) return {prev: null, next: null};
  if (fromShard(h)) return {prev: h._prev || null, next: h._next || null};
  const all = list(h.group);
  const i = all.findIndex((x) => x.id === h.id);
  return {prev: i > 0 ? all[i - 1].id : null, next: i >= 0 && i < all.length - 1 ? all[i + 1].id : null};
}

let counts = null;
export function groupCounts() {
  if (!db) return (version && version.counts) || {};
  if (!counts) {
    counts = {};
    for (const r of rows('select hymn_group as g, count(*) as n from hymns group by hymn_group')) counts[r.g] = r.n;
  }
  return counts;
}

// categories of a hymnal: [{name, subs: [{name, ids}]}], in the order the hymns first use them
export function categories(group) {
  const cats = new Map();
  for (const h of list(group)) {
    const c = h.category || tr('Other');
    if (!cats.has(c)) cats.set(c, new Map());
    const subs = cats.get(c);
    const s = h.sub || '';
    if (!subs.has(s)) subs.set(s, []);
    subs.get(s).push(h);
  }
  return [...cats].map(([name, subs]) => ({name, subs: [...subs].map(([n, hymns]) => ({name: n, hymns}))}));
}

// ---- text ----

// Search form of a text. Must stay identical to norm() in build.py.
export function norm(t) {
  if (!t) return '';
  t = t.replace(/<!--[\s\S]*?-->|<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  t = t.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/ς/g, 'σ');
  return t.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

// stanza markup to plain text with \n line breaks
export function plain(html) {
  return (html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

// ---- search ----

// What a query means: a hymn ID ("E8", "ns 151"), a number in the current hymnal ("8"), or words. Words are the
// query in search form; text in quotes ("…", “…”, „…“, «…») is one word, an exact phrase. `phrase` is the whole
// query, for ranking hymns that have the words together first. (HymnSearch.parse in the app.)
export function parseQuery(q, group) {
  q = (q || '').trim();
  let m = /^([A-Za-z]{1,3})\s*-?\s*(\d+)$/.exec(q);
  if (m && currentCode(m[1])) return {id: currentCode(m[1]) + parseInt(m[2], 10)};
  m = /^#?(\d+)$/.exec(q);
  if (m) return {id: group + parseInt(m[1], 10), number: true};
  const words = [];
  const add = (w) => { if (w && !words.includes(w)) words.push(w); };
  const QUOTED = /["“”„«»]([^"“”„«»]*)["“”„«»]?/g;
  for (const x of q.matchAll(QUOTED)) add(norm(x[1]));
  for (const w of norm(q.replace(QUOTED, ' ')).split(' ')) add(w);
  return {words, phrase: norm(q)};
}

// A word of one or two Latin, Greek or Cyrillic letters or digits ("c", "o", "de") only counts as a whole word: as
// part of a word it is in nearly every hymn. Chinese, Korean, Tamil… text has no spaces, so there it counts anywhere.
export function isShortWord(w) {
  return w.length <= 2 && /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]+$/u.test(w);
}

// whether text in search form has the word: anywhere, or as a whole word if it is a short word
export function found(text, w) {
  if (!text) return false;
  return isShortWord(w) ? (' ' + text.replace(/ \| /g, ' ') + ' ').includes(' ' + w + ' ') : text.includes(w);
}

const COLUMNS = ['first', 'title', 'chorus', 'subject', 'people', 'music', 'body'];

// {score, where}: where = the column that shows why the hymn matched (first, chorus, subject, people, music, body)
function score(words, phrase, r) {
  if (phrase && !isShortWord(phrase)) {
    if (r.first.startsWith(phrase)) return [100, 'first'];
    if (r.first.includes(phrase)) return [90, 'first'];
    if (r.title.startsWith(phrase)) return [95, 'title'];
    if (r.title.includes(phrase)) return [85, 'title'];
    if (r.chorus.includes(phrase)) return [80, 'chorus'];
  }
  const all = (text) => !!text && words.every((w) => found(text, w));
  if (all(r.first)) return [70, 'first'];
  if (all(r.title)) return [65, 'title'];
  if (all(r.chorus)) return [60, 'chorus'];
  if (all(r.subject)) return [50, 'subject'];
  if (all(r.people)) return [40, 'people'];
  if (all(r.music)) return [30, 'music'];
  return [r.bodyRank, 'body'];
}

// Hymns that have every word somewhere (first line, chorus line, subject, author or composer, key or tune, stanzas),
// one per hymn, best first, then the current hymnal, the drawer's hymnal order and the number; the same order as the app's Search tab
// (HYMNAL_SPEC.md §9.3). Returns [{id, group, no, line, score, where}] for all hymnals; the caller filters by hymnal.
export function search(words, phrase = words.join(' '), current = null, limit = 3000, only = null) {
  if (!words.length) return [];
  // only: look in this one column ('music', 'people'), as a link in a hymn's details does; null: everywhere
  const cols = only && COLUMNS.includes(only) ? [only] : COLUMNS;
  const params = [];
  const wholeExpr = (col, term) => {
    params.push(' ' + term + ' ');
    return term.includes(' ')
      ? `instr(' ' || replace(${col}, ' | ', ' ') || ' ', ?) > 0`
      : `instr(' ' || ${col} || ' ', ?) > 0`;
  };
  // Compute lyrics rank (26 = phrase whole-word, 23 = all terms whole-word, 20 = other) in SQLite so the large
  // s.body text never crosses the WASM -> JS string boundary.
  let bodyRank = 'case ';
  if (phrase) bodyRank += `when ${wholeExpr('s.body', phrase)} then 26 `;
  if (!(words.length === 1 && words[0] === phrase)) {
    bodyRank += `when ${words.map((w) => wholeExpr('s.body', w)).join(' and ')} then 23 `;
  }
  bodyRank += 'else 20 end';

  const where = words.map((w) => {
    const short = isShortWord(w);
    const needle = short ? ' ' + w + ' ' : w;
    return '(' + cols.map((c) => {
      params.push(needle);
      return short ? `instr(' ' || s.${c} || ' ', ?) > 0` : `instr(s.${c}, ?) > 0`;
    }).join(' or ') + ')';
  }).join(' and ');

  const found_ = rows(`select s.id, s.grp, s.first, s.title, s.chorus, s.subject, s.people, s.music, ${bodyRank} as bodyRank, h.no,
                       case when h.new_tune = 1 and coalesce(coalesce(nullif(h.first_stanza_line, ''), h.first_chorus_line), '') != '' then coalesce(nullif(h.first_stanza_line, ''), h.first_chorus_line) || ' (New Tune)' else coalesce(nullif(h.first_stanza_line, ''), h.first_chorus_line) end as line
                       from search s join hymns h on h._id = s.id where ${where}`, params);
  for (const r of found_) {
    [r.score, r.where] = score(words, phrase, r);
    r.group = r.grp;
    for (const c of COLUMNS) delete r[c];
    delete r.bodyRank;
  }
  found_.sort((a, b) => b.score - a.score || (b.group === current) - (a.group === current)
    || BY_CODE[a.group].order - BY_CODE[b.group].order || a.no - b.no);
  return found_.slice(0, limit);
}

// the stanza line that best shows why a hymn matched: the one with the most of the words (the first one with all of
// them), other than the first line, which the result already shows
export function matchLine(id, words) {
  const h = hymn(id);
  if (!h) return null;
  const skip = norm(h.first);
  let best = null;
  for (const s of h.stanzas) {
    for (const line of plain(s.text).split('\n')) {
      const n = norm(line);
      if (n === skip) continue;
      const hits = words.filter((w) => found(n, w)).length;
      if (hits && (!best || hits > best.hits)) best = {line, hits};
      if (best && best.hits === words.length) return best.line;
    }
  }
  return best && best.line;
}

export {GROUPS};
