"""Step 6: the lead sheet (LilyPond, PDF, MusicXML, MIDI) from the melody, the beat, the words and sheet.json.

usage: make_sheet.py <song dir>
reads sheet.json (new_sheet_config.py), midi/<midi>.mid (crepe_melody.py), beats.npy (prepare.py), syllables.json
(align_words.py; without it Whisper's lyrics.json, less exact), the accompaniment stems (chords).
writes sheet.ly, sheet.pdf, sheet.png, sheet.midi and sheet.musicxml (for MuseScore: words and chord symbols included).

Per section (sheet.json "sections", t0..t1 in seconds of the recording):
- notes snapped to eighths of the tracked beat, held to the next note across gaps up to a beat (breaths, clipped ends);
- "notes": "syllables" (default with syllables.json): one note per syllable, the pitch its voice holds longest, a second
  note only where the voice holds another pitch long enough ("melisma_s", less for a note it falls from, more for a
  slide into the next syllable); "notes": "pitch": the melody MIDI's notes, every
  syllable getting a run of one or more of them by its time (dynamic programming: timing error plus a small cost for
  each extra melisma note), a note split when there are fewer notes than syllables;
- a note outside "scale" (a slide into the next note) moves to the nearest scale note, towards the next note;
- the octave of each note is chosen inside "range": intervals up to a sixth as sung, bigger raw jumps (brothers and
  sisters) smoothed into one octave;
- chords: one per half bar, chroma of the other+bass stems against major, minor and dominant-7 templates, smoothed.
It prints, per section, the syllables and any lost; show.py prints the result bar by bar to check it.
"""
import json, os, sys, pathlib, subprocess, re, numpy as np, pretty_midi, pyphen
d = pathlib.Path(sys.argv[1]); cfg = json.load(open(d / 'sheet.json'))
beats = np.load(d / 'beats.npy'); bidx = np.arange(len(beats)); U = 2
# chords per bar: two (on beats 1 and 3) in 4/4 and 2/4, one in 3/4 (a waltz holds its chord for the bar; halves of
# 1.5 beats put changes on beat 2.5)
HPB = 2 if cfg['beats_per_bar'] % 2 == 0 else 1
BAR = cfg['beats_per_bar'] * U   # OFF (where the bars start) is set after the chords' set-up: it may be found
bstep0 = float(np.median(np.diff(beats[:8]))) if len(beats) > 1 else 0.5
beat_at = lambda t: (t - beats[0]) / bstep0 if t < beats[0] else float(np.interp(t, beats, bidx))
unit = lambda t: int(round(beat_at(t) * U))
raw = sorted(pretty_midi.PrettyMIDI(str(d / 'midi' / f"{cfg['midi']}.mid")).instruments[0].notes, key=lambda n: n.start)
words = [w for s in json.load(open(d / 'lyrics.json')) for w in s['words'] if re.search(r'\w', w['word'])]
text = ' '.join(w['word'].strip() for w in words)
from syllabify import syllables as syllables_of
# word fixes: "history production" -> "His reproduction" (several words may become several)
fixed = []
i = 0
while i < len(words):
    for wrong, right in cfg.get('words', {}).items():
        n = len(wrong.split())
        if ' '.join(re.sub(r'[^\w\']', '', w['word']).lower() for w in words[i:i + n]) == wrong.lower():
            parts = right.split(); t0 = words[i]['start']; t1 = words[i + n - 1]['end']
            for k, p in enumerate(parts):
                fixed.append({'word': p, 'start': t0 + (t1 - t0) * k / len(parts), 'end': t0 + (t1 - t0) * (k + 1) / len(parts)})
            i += n; break
    else:
        fixed.append(words[i]); i += 1
words = fixed

def syllables(w):
    clean = re.sub(r'[^\w\'-]', '', w)
    return syllables_of(clean) if clean else []

NAMES = ['c', 'des', 'd', 'ees', 'e', 'f', 'ges', 'g', 'aes', 'a', 'bes', 'b']
# a sharp key spells the black keys as sharps (F sharp in G major, not G flat)
SHARP_KEYS = {'major': ('g', 'd', 'a', 'e', 'b', 'fis', 'cis'), 'minor': ('e', 'b', 'fis', 'cis', 'gis', 'dis', 'ais')}
if cfg['key'] in SHARP_KEYS.get(cfg.get('mode', 'major'), ()):
    NAMES = ['c', 'cis', 'd', 'dis', 'e', 'f', 'fis', 'g', 'gis', 'a', 'ais', 'b']
def name(p):
    o = p // 12 - 4
    return NAMES[p % 12] + ("'" * o if o > 0 else "," * -o)
DUR = {1: ['8'], 2: ['4'], 3: ['4.'], 4: ['2'], 5: ['2', '8'], 6: ['2.'], 7: ['2.', '8'], 8: ['1']}

# chords, one per half bar, from four kinds of evidence (weights in CW, "chord_weights" in sheet.json overrides them):
# - the accompaniment's chroma (other + bass stems) against major, minor and dominant-7 templates;
# - the bass: the bass stem, or the low register of the accompaniment when there is no bass player (a piano's left
#   hand); only counted as far as it is really there: a silent stem scaled to its own maximum is noise;
# - the melody: a sung note that is a chord tone (on a beat counts double) is evidence too, a note that is not one
#   against it (the accompaniment of a choir recording is often faint);
# - the key: a hymn mostly uses the key's own chords (I ii iii IV V vi, V7); the secondary dominants (V of V, of vi,
#   of ii, of IV) a little less; any other chord needs clear evidence.
# A Viterbi pass charges for every change, more inside a bar than on the bar line.
import librosa
cache = d / 'chroma.npz'
C = np.load(cache) if cache.exists() else None
if C is None or 'low' not in C.files:
    st = d / 'stems/htdemucs/source'
    o, sr = librosa.load(st / 'other.wav', sr=22050); b, _ = librosa.load(st / 'bass.wav', sr=22050)
    acc = librosa.feature.chroma_cqt(y=o + b, sr=sr, hop_length=512)
    bass = librosa.feature.chroma_cqt(y=b, sr=sr, hop_length=512, fmin=librosa.note_to_hz('C1'), n_octaves=4)
    low = librosa.feature.chroma_cqt(y=o + b, sr=sr, hop_length=512, fmin=librosa.note_to_hz('C1'), n_octaves=3)
    n_ = min(acc.shape[1], bass.shape[1], low.shape[1])
    np.savez(cache, acc=acc[:, :n_], bass=bass[:, :n_], low=low[:, :n_], t=librosa.frames_to_time(np.arange(n_), sr=sr, hop_length=512),
             bass_level=float(np.sqrt(np.mean(b ** 2)) / (np.sqrt(np.mean(o ** 2)) + 1e-9)))
    C = np.load(cache)
# a bass stem under a tenth of the accompaniment's level is no bass player: use the accompaniment's low register
BASS = C['bass'] if float(C['bass_level']) >= 0.1 else C['low']
CW = {'acc': 1.0, 'bass': 0.25, 'melody': 0.35, 'key': 0.12, 'change': 0.1, 'change_mid_bar': 0.05}
CW.update(cfg.get('chord_weights', {}))
CH = []   # (lily name, root, template, quality)
for r in range(12):
    for q, iv in (('', (0, 4, 7)), (':m', (0, 3, 7)), (':7', (0, 4, 7, 10))):
        t = np.zeros(12); t[[(r + i) % 12 for i in iv]] = 1
        CH.append((NAMES[r] + q, r, t / np.linalg.norm(t), q))
def key_priors(key, mode):
    # the key prior of every chord; per section, as a section can be in its own key (a chorus in the parallel major)
    tonic = NAMES.index(key) if key in NAMES else 0
    if mode == 'minor':   # degrees of the key's own chords: (semitones above the tonic, quality)
        diatonic = {(0, ':m'), (3, ''), (5, ':m'), (7, ''), (7, ':7'), (8, ''), (10, ''), (2, ':m')}
        secondary = {(0, ':7'), (2, ':7'), (5, ''), (10, ':7')}
    else:
        diatonic = {(0, ''), (2, ':m'), (4, ':m'), (5, ''), (7, ''), (7, ':7'), (9, ':m'), (11, ':m')}
        secondary = {(2, ''), (2, ':7'), (4, ''), (4, ':7'), (9, ''), (9, ':7'), (0, ':7'), (10, '')}
    return [1.0 if ((r - tonic) % 12, q) in diatonic else 0.4 if ((r - tonic) % 12, q) in secondary else -0.5 for _, r, _, q in CH]
PRIORS = key_priors(cfg['key'], cfg.get('mode', 'major'))
def add_dominant_7th(chords, key, mode):
    # a hymn sheet's dominant (V: G in C major) is usually played as V7; the recording hardly tells a triad from a 7th
    # chord, so every major V gets its 7th (sheet.json "dominant_sevenths": false turns this off)
    if not cfg.get('dominant_sevenths', True): return chords
    v = NAMES[((NAMES.index(key) if key in NAMES else 0) + 7) % 12]
    return [c + ':7' if c == v else c for c in chords]
def chords_for(first_u, n_halves, melody=(), priors=None):
    priors = priors or PRIORS
    sec_t = lambda u: beats[0] + (u / U) * bstep0 if u < 0 else np.interp(u / U, bidx, beats)
    score = np.zeros((n_halves, len(CH))); comp = np.zeros((4, n_halves, len(CH)))   # comp: acc, bass, melody, key (for tuning)
    for h in range(n_halves):
        ua, ub = first_u + h * BAR // HPB, first_u + (h + 1) * BAR // HPB
        a_, b_ = sec_t(ua), sec_t(ub)
        m = (C['t'] >= a_) & (C['t'] < b_)
        # the melody in this half bar: duration of each pitch class, a note starting on a beat counts double
        mel = np.zeros(12)
        for s_, e_, p_, _ in melody:
            ov = min(e_, ub) - max(s_, ua)
            if ov > 0: mel[p_ % 12] += ov * (2 if s_ >= ua and (s_ - first_u) % U == 0 else 1)
        mel = mel / (mel.sum() + 1e-9)
        acc = C['acc'][:, m].mean(1) if m.any() else np.zeros(12); acc = acc / (np.linalg.norm(acc) + 1e-9)
        low = BASS[:, m].mean(1) if m.any() else np.zeros(12)
        low = low / (low.sum() + 1e-9)                      # a share of the bass, not its own maximum
        for k, (_, r, t, _) in enumerate(CH):
            tones = t > 0; prior = priors[k]
            comp[:, h, k] = acc @ t, low[r] * 3 - 0.25, mel[tones].sum() - mel[~tones].sum(), prior
            score[h, k] = (CW['acc'] * (acc @ t) + CW['bass'] * (low[r] * 3 - 0.25)
                           + CW['melody'] * (mel[tones].sum() - mel[~tones].sum()) + CW['key'] * prior
                           - (0.04 if CH[k][0].endswith(':7') else 0))
            if CH[k][0].endswith(':7') and not cfg.get('chord_sevenths'): score[h, k] = -9   # the chords are found as triads; the dominant gets its 7th afterwards (add_dominant_7th)
    if os.environ.get('CHORD_DUMP'):
        n_dump = globals().setdefault('n_dump', [0]); np.savez(f"{os.environ['CHORD_DUMP']}{n_dump[0]}.npz", score=score, comp=comp, first_u=first_u, bar=BAR); n_dump[0] += 1   # for tuning against known chords (tools/audio-transcribe/tune_chords.py)
    if os.environ.get('CHORD_DEBUG'):   # the best three per half bar, to calibrate the weights
        for h in range(n_halves):
            top = np.argsort(-score[h])[:3]
            print(f'  bar {h // HPB + 1}{"ab"[h % HPB] if HPB > 1 else ""}', '  '.join(f'{CH[k][0]} {score[h, k]:.2f}' for k in top))
    # Viterbi: staying is free, a change costs more inside a bar than on the bar line
    best = score[0].copy(); back = np.zeros((n_halves, len(CH)), int)
    for h in range(1, n_halves):
        cost = CW['change'] + (CW['change_mid_bar'] if h % HPB else 0)
        stay = best; move = best.max() - cost
        back[h] = np.where(stay >= move, np.arange(len(CH)), best.argmax())
        best = np.maximum(stay, move) + score[h]
    path = [int(best.argmax())]
    for h in range(n_halves - 1, 0, -1): path.append(back[h][path[-1]])
    return [CH[k][0] for k in path[::-1]]
chord_toks, chord_list = [], []

# where the bars start ("bar_offset": "auto", or a number of beats). The beat tracker finds the beats, not beat 1:
# - the harmony changes on the bar line or the half bar, so the half-bar windows on the right beats give the clearest
#   chords (the best template's match is higher); this picks between the offsets 0/2 and 1/3;
# - of those two, the bar line is where the chord changes: a hymn mostly holds a chord for a bar, so the accompaniment
#   differs more across a bar line than across the middle of a bar ("We Rest on Thee": G for four beats from "rest",
#   then A minor for four);
# - only when the harmony does not say (under BAR_CHANGE_RATIO): long sung notes fall on beat 1 more than on beat 3.
#   That rule alone put the long notes of "We Rest on Thee" on beat 1 and every chord change in the middle of a bar.
# Printed, so a wrong guess can be fixed with a number. BAR_OFFSET_CHECK=1 prints the choice and stops.
BAR_CHANGE_RATIO = 1.15
def find_bar_offset():
    spans = [(s['t0'], s['t1']) for s in cfg['sections']]
    nb = cfg['beats_per_bar']; half = max(1, nb // 2)
    clarity = []
    for off in range(half):
        vals = []
        for k in range(off, len(beats) - half, half):
            a_, b_ = beats[k], beats[k + half]
            if not any(t0 <= a_ and b_ <= t1 for t0, t1 in spans): continue
            m = (C['t'] >= a_) & (C['t'] < b_)
            if not m.any(): continue
            acc = C['acc'][:, m].mean(1); acc = acc / (np.linalg.norm(acc) + 1e-9)
            vals.append(max(acc @ ch[2] for ch in CH))
        clarity.append(float(np.mean(vals)) if vals else 0.0)
    best = int(np.argmax(clarity))
    # how much the accompaniment changes across each bar-line candidate; when the half-bar clarity is a near-tie (e.g.
    # syncopation on beat 4 anticipating the next bar's chord), a dominant bar-line chord change picks the grid too
    def chroma(a_, b_):
        m = (C['t'] >= a_) & (C['t'] < b_)
        if not m.any(): return None
        v = C['acc'][:, m].mean(1); return v / (np.linalg.norm(v) + 1e-9)
    change_all = {off: [] for off in range(nb)}
    for off in range(nb):
        for k in range(off + nb, len(beats) - half, nb):
            if not any(t0 <= beats[k - half] and beats[k + half] <= t1 for t0, t1 in spans): continue
            x, y = chroma(beats[k - half], beats[k]), chroma(beats[k], beats[k + half])
            if x is None or y is None: continue
            change_all[off].append(1 - float(x @ y))
    change_all = {k: float(np.mean(v)) if v else 0.0 for k, v in change_all.items()}
    rk_all = sorted(change_all, key=change_all.get, reverse=True)
    if len(clarity) > 1 and max(clarity) - min(clarity) < 0.04 and change_all[rk_all[0]] > 1.5 * change_all[rk_all[1]]:
        best = rk_all[0] % half
    sy = json.load(open(d / 'syllables.json')) if (d / 'syllables.json').exists() else []
    sy = [x for x in sy if any(t0 - 0.5 <= x['start'] < t1 for t0, t1 in spans)]
    weight = {}
    for off in range(best, nb, half):
        w = 0.0
        for i, x in enumerate(sy):
            pos = beat_at(x['start']); dur = (sy[i + 1]['start'] if i + 1 < len(sy) else x['end']) - x['start']
            if round((pos - off) * 2) / 2 % nb == 0: w += dur
        weight[off] = w
    change = {k: change_all[k] for k in range(best, nb, half)}
    ranked = sorted(change, key=change.get, reverse=True)
    by = 'held syllables'
    off = max(weight, key=weight.get) if weight else best
    if len(ranked) > 1 and change[ranked[0]] > BAR_CHANGE_RATIO * change[ranked[1]]: off, by = ranked[0], 'chord changes'
    print('bar offset', off, 'by', by, '(chord clarity per half-bar grid', [round(c, 3) for c in clarity],
          ', chord change across the bar line', {k: round(v, 4) for k, v in change.items()},
          ', held syllables on beat 1', {k: round(v, 1) for k, v in weight.items()}, ')')
    return off
def auto_bar_offset():
    if (d / 'downbeats.npy').exists():
        dbs = np.load(d / 'downbeats.npy')
        spans = [(s['t0'], s['t1']) for s in cfg['sections']]
        dbs_in = [db for db in dbs if any(t0 - 1.0 <= db <= t1 + 1.0 for t0, t1 in spans)]
        if len(dbs_in) >= 2:
            nb = cfg['beats_per_bar']
            mods = [int(np.argmin(np.abs(beats - db))) % nb for db in dbs_in]
            off = max(set(mods), key=mods.count)
            print('bar offset', off, 'by downbeats', {m: mods.count(m) for m in sorted(set(mods))})
            return off
    return find_bar_offset()
if os.environ.get('BAR_OFFSET_CHECK'): auto_bar_offset(); sys.exit()
OFF = (auto_bar_offset() if cfg.get('bar_offset', 'auto') == 'auto' else cfg['bar_offset']) * U

# notes from the syllables (sheet.json "notes": "syllables", the default when syllables.json exists): a hymn sings one
# note per syllable, and the forced alignment knows where each syllable starts. The pitch of a syllable is the one its
# voice holds longest between its start and the next syllable (the scoop at its start and the slide at its end are
# short); a second or third note (a melisma) only where the voice settles on another semitone for MELISMA_S or more.
# Default MELISMA_S scales with tempo (~0.42 beats, clamped to 0.14..0.26 s) so fast hymns (140-165 BPM) still catch
# eighth-note melismas.
by_syllable = cfg.get('notes', 'syllables' if (d / 'syllables.json').exists() else 'pitch') == 'syllables'
_bmed = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5
MELISMA_S = cfg.get('melisma_s', float(np.clip(0.42 * _bmed, 0.14, 0.26)))
if by_syllable:
    from scipy.ndimage import median_filter
    P = np.load(d / 'pitch.npz')
    pt, pconf = P['t'], P['conf']
    pv = P['voiced'] if 'voiced' in P.files else pconf >= 0.5
    pm_ = pretty_midi.hz_to_note_number(np.maximum(P['f0'], 1)) - (float(P['tuning']) if 'tuning' in P.files else 0.0)
def voiced_runs(st, nx):
    """the voiced frames between st and nx and their runs of one semitone, in order ([first, last frame, semitone];
    frames are 10 ms), or None when hardly voiced"""
    i0, i1 = np.searchsorted(pt, st), np.searchsorted(pt, nx)
    idx = np.arange(i0, i1)[pv[i0:i1]]
    if len(idx) < 3:   # hardly voiced (a short word on a consonant): the less sure frames, else the last pitch
        idx = np.arange(i0, i1)[pconf[i0:i1] >= 0.2]
    if len(idx) < 3: return None
    semi = np.round(median_filter(pm_[idx], size=min(9, len(idx)) | 1, mode='nearest')).astype(int)
    runs = []
    for k, q in zip(idx, semi):
        if runs and runs[-1][2] == q and k - runs[-1][1] <= 3: runs[-1][1] = k
        else: runs.append([k, k, int(q)])
    # a pitch between two semitones on its way (47.6 rounds to B for 20 ms inside a C) and unvoiced frames inside a
    # note cut one sung note into short runs, each under the melisma length ("hour": B flat, then C as 0.11 + 0.07
    # beats): blips under 30 ms go, then runs of one semitone with at most 80 ms between them are one
    if len(runs) > 1:
        runs = [r for r in runs if r[1] - r[0] >= 3] or [max(runs, key=lambda r: r[1] - r[0])]
        joined = [runs[0]]
        for r in runs[1:]:
            if r[2] == joined[-1][2] and r[0] - joined[-1][1] <= 8: joined[-1] = [joined[-1][0], r[1], r[2]]
            else: joined.append(list(r))
        runs = joined
    return idx, runs

def syllable_notes(syls, t_end):
    out, prev = [], None
    spans = [(st, syls[j + 1][0] if j + 1 < len(syls) else t_end) for j, (st, _) in enumerate(syls)]
    vr = [voiced_runs(st, nx) for st, nx in spans]
    mains = [None if v is None else max(v[1], key=lambda r: r[1] - r[0])[2] for v in vr]
    for j, (st, lab) in enumerate(syls):
        nx = spans[j][1]
        if vr[j] is None:
            if prev is not None: out.append([unit(st), unit(nx), prev, lab])
            continue
        idx, runs = vr[j]
        main = max(runs, key=lambda r: r[1] - r[0])
        # how long another pitch must be held to be a note of its own depends on where it is (measured on 35 sheets
        # corrected by ear with tune_notes.py, 2026-12-20): a pitch the voice falls from into the main one is a note of
        # its own already at 0.7 MELISMA_S (A-G on "it", C-B: a scoop rises into a note, it does not fall); one it rises
        # from needs 1.2 (mostly a scoop); the last pitch before the next syllable, on that syllable's pitch, is the
        # slide into it or an anticipation of it unless held 2 MELISMA_S; any other pitch after the main one (a turn)
        # MELISMA_S. Shorter turns (the B flat-C-B flat of "hour", 0.67) were real less often than slides.
        nxt = mains[j + 1] if j + 1 < len(mains) else None
        def needed(i, r):
            if r[0] < main[0]: return MELISMA_S * (0.7 if r[2] > main[2] else 1.2)
            later = [x for x in runs[i + 1:] if x[2] % 12 != r[2] % 12 and x[1] - x[0] >= 3]
            if not later and nxt is not None and r[2] % 12 == nxt % 12: return 2 * MELISMA_S
            return MELISMA_S
        long = [r for i, r in enumerate(runs) if r is main or (r[1] - r[0]) * 0.01 >= needed(i, r)]
        held = []   # the notes of this syllable: long runs, same-pitch neighbours joined; an octave apart is the same
        for r in long:   # note too (the tracker going from the brothers to the sisters on a held note), not a melisma
            if held and held[-1][2] % 12 == r[2] % 12: held[-1][1] = r[1]
            else: held.append(list(r))
        held = held[:3]
        end = pt[min(idx[-1] + 1, len(pt) - 1)]
        for k, (a_, b_, q) in enumerate(held):
            # the note starts where the voice does: a syllable's time is its first consonant's ("Chr-ist")
            s_ = (pt[idx[0]] if pt[idx[0]] - st < 0.3 else st) if k == 0 else pt[a_]
            e_ = pt[held[k + 1][0]] if k + 1 < len(held) else end
            out.append([unit(s_), unit(e_), q, lab if k == 0 else None])
        prev = held[-1][2]
    return out

music, lyr, qmidi, notes_dump = [], [], [], []
cur_key = (cfg['key'], cfg.get('mode', 'major'))   # a section can have its own "key", "mode" and "scale"
for sec in cfg['sections']:
    ns = [[n.start, n.end, n.pitch] for n in raw if sec['t0'] <= n.start < sec['t1']]
    ws = [w for w in words if sec['t0'] - 0.5 <= w['start'] < sec['t1']]
    # syllables with a time each: from the forced alignment (align_words.py) when there is one, else spread over Whisper's words
    if (d / 'syllables.json').exists():
        syls = [[x['start'], x['syl'] + (' --' if x['cont'] else '')] for x in json.load(open(d / 'syllables.json'))
                if sec['t0'] - 0.5 <= x['start'] < sec['t1']]
    else:
        syls = []
        for w in ws:
            parts = syllables(w['word']); t0, t1 = w['start'], max(w['end'], w['start'] + 0.1)
            for k, part in enumerate(parts):
                syls.append([t0 + (t1 - t0) * k / len(parts), part + (' --' if k < len(parts) - 1 else '')])
    if by_syllable and syls:
        notes = syllable_notes(syls, sec['t1'])
    else:
        while len(ns) < len(syls):   # still short: split the longest note
            k = max(range(len(ns)), key=lambda i: ns[i][1] - ns[i][0]); s_, e_, p_ = ns[k]
            ns[k:k + 1] = [[s_, (s_ + e_) / 2, p_], [(s_ + e_) / 2, e_, p_]]
        # monotonic alignment: each syllable takes a run of 1+ notes, all notes used, timing error + a cost per melisma note
        N, S, INF = len(ns), len(syls), 1e9
        dp = np.full((N + 1, S + 1), INF); back = np.zeros((N + 1, S + 1), int); dp[0, 0] = 0
        for j in range(1, S + 1):
            for i in range(j, N - (S - j) + 1):
                for k in range(j - 1, i):
                    c = dp[k, j - 1] + abs(ns[k][0] - syls[j - 1][0]) + 0.25 * (i - k - 1)
                    if c < dp[i, j]: dp[i, j] = c; back[i, j] = k
        labels = [None] * N; i = N
        for j in range(S, 0, -1):
            k = back[i, j]; labels[k] = syls[j - 1][1]; i = k
        notes = [[unit(s_), unit(e_), p_, labels[i]] for i, (s_, e_, p_) in enumerate(ns)]
    notes.sort(key=lambda n: n[0])
    # "fix" of a section: one-off corrections by ear or from the other stanzas, per sung syllable (counted from 0 in
    # the section): {"syl": 4, "pitch": 67} sets its MIDI pitch (the octave is still chosen), {"syl": 26, "shift": -1}
    # moves its start by eighths, {"syl": 4, "then": 67} gives it a second note of that pitch on its second half (a
    # short turn every stanza sings but that is under "melisma_s")
    sung = [n for n in notes if n[3] is not None]
    for fx in sec.get('fix', []):
        n = sung[fx['syl']]
        if 'pitch' in fx: n[2] = fx['pitch']
        if 'shift' in fx: n[0] += fx['shift']; n[1] = max(n[1], n[0] + 1)
    notes.sort(key=lambda n: n[0])
    clean = []
    for n in notes:
        if clean and n[0] <= clean[-1][0]:   # same eighth: a sung syllable moves one eighth later, a melisma note goes
            if n[3] is None: continue
            if clean[-1][3] is None: clean.pop()   # (also the melisma note before it on that eighth)
            else: n[0] = clean[-1][0] + 1
        if clean and n[0] < clean[-1][1]: clean[-1][1] = n[0]
        n[1] = max(n[1], n[0] + 1); clean.append(n)
    for i in range(len(clean) - 1):
        gap = clean[i + 1][0] - clean[i][1]
        crosses_bar = ((clean[i][1] - OFF) // BAR) != ((clean[i + 1][0] - OFF) // BAR)
        # close short gaps inside a bar (up to 1 beat) or a 1-eighth breath across a bar line,
        # but leave a full-beat rest at the start of a new bar intact (avoids fake bar-line ties)
        if gap <= 1 or (gap <= U and not crosses_bar):
            clean[i][1] = clean[i + 1][0]
    sung_clean = [n for n in clean if n[3] is not None]
    for fx in sec.get('fix', []):
        if 'then' in fx:
            n = sung_clean[fx['syl']]; idx = clean.index(n)
            n[1] = max(n[1], n[0] + 2); mid = n[0] + (n[1] - n[0]) // 2
            clean.insert(idx + 1, [mid, n[1], fx['then'], None]); n[1] = mid
    # key: a note outside the scale (a slide into the next note) moves to the nearest scale note, towards the next note
    scale = set(sec.get('scale', cfg.get('scale', [])))
    if scale:
        for i, n in enumerate(clean):
            if n[2] % 12 not in scale:
                nxt = clean[i + 1][2] if i + 1 < len(clean) else n[2]
                n[2] = n[2] + (1 if nxt > n[2] else -1) if (n[2] + (1 if nxt > n[2] else -1)) % 12 in scale else n[2] - (1 if nxt > n[2] else -1)
    # octave per note: the line keeps the sung intervals, moves smoothly (no leaps over a sixth) where the tracker
    # jumped octaves, and stays in the singing range lo..hi
    lo, hi = cfg.get('range', [58, 77])
    cand = [[q for q in (n[2] - 24, n[2] - 12, n[2], n[2] + 12, n[2] + 24) if lo <= q <= hi] or [n[2]] for n in clean]
    if cfg.get('octave') == 'sung':   # one singer (no brothers and sisters an octave apart): the sung octave is the melody's,
        shift = 0                     # leaps included; shift a whole section by +-12 if it sits outside the treble range
        if clean:
            med = float(np.median([n[2] for n in clean]))
            while med + shift < lo + 2: shift += 12
            while med + shift > hi - 2: shift -= 12
        cand = [[n[2] + shift] for n in clean]
    cost = [[0.0] * len(c) for c in cand]; back = [[0] * len(c) for c in cand]
    for i in range(1, len(clean)):
        for a_, q in enumerate(cand[i]):
            # two sung notes up to a sixth apart are one voice: their interval as sung is kept (8 for changing it), so
            # a real leap stays ("Him, Must wor-": F, B flat a fifth down, G a sixth up; the smoothest line had put the
            # B flat a fourth up); a bigger raw jump is the tracker going between the brothers and the sisters:
            # smoothness decides
            dr = clean[i][2] - clean[i - 1][2]
            opts = [cost[i - 1][b_] + (abs(q - r) if abs(q - r) <= 9 else 20 + abs(q - r)) + (8 if abs(dr) <= 9 and q - r != dr else 0)
                    for b_, r in enumerate(cand[i - 1])]
            back[i][a_] = int(np.argmin(opts)); cost[i][a_] = min(opts) + 3 * abs(q - clean[i][2]) / 12   # keep the sung octave if it fits
    k = int(np.argmin(cost[-1])); pick = [0] * len(clean)
    for i in range(len(clean) - 1, -1, -1):
        pick[i] = cand[i][k]; k = back[i][k]
    for n, q in zip(clean, pick): n[2] = q
    up = set()
    first = (clean[0][0] - OFF) // BAR * BAR + OFF
    def pieces(pos, length):
        out = []
        while length > 0:
            room = BAR - (pos - first) % BAR; take = min(room, length); out.append(take); pos += take; length -= take
        return out
    sec_key = (sec.get('key', cfg['key']), sec.get('mode', cfg.get('mode', 'major')))
    if sec_key != cur_key: key_toks = [f'\\key {sec_key[0]} \\{sec_key[1]}']; cur_key = sec_key
    else: key_toks = []
    toks = key_toks + [f'\\mark "{sec["mark"]}"'] + (['\\repeat volta 2 {'] if sec.get('repeat') else [])
    pos = first
    for k, (s, e, p, lab) in enumerate(clean):
        if s > pos:
            toks += ['r' + x for part in pieces(pos, s - pos) for x in DUR[part]]
        pp = p + (12 if k in up else 0)
        seq = [x for part in pieces(s, e - s) for x in DUR[part]]
        toks += [name(pp) + x + ('~' if i < len(seq) - 1 else '') for i, x in enumerate(seq)]
        lyr.append('_' if lab is None else ('"' + lab.replace(' --', '') + '"' + (' --' if lab.endswith('--') else '')))
        qmidi.append((s - first, e - first, pp, len(music)))
        pos = e
        notes_dump.append([s, e, pp, lab, sec['mark']])
    rest = (BAR - (pos - first) % BAR) % BAR
    toks += ['r' + x for x in DUR[rest]] if rest else []
    nh = ((pos + rest - first) // BAR) * HPB
    upbeat_h = HPB if clean[0][0] > first else 0
    ch = [None] * upbeat_h + add_dominant_7th(chords_for(first + upbeat_h * (BAR // HPB), nh - upbeat_h, [(s_, e_, p_, l_) for s_, e_, p_, l_ in clean], key_priors(*sec_key)), *sec_key); chord_list += ch
    cd = {1: '4', 2: '2', 3: '2.', 4: '1', 6: '1.'}[cfg['beats_per_bar'] // HPB]   # a chord's length in LilyPond
    chord_toks.append(' '.join(('s' + cd) if c is None else (c.replace(':', cd + ':') if ':' in c else c + cd) for c in ch))
    toks += ['}'] if sec.get('repeat') else []
    if not sec.get('repeat'): toks += ['\\bar "||"'] if sec is not cfg['sections'][-1] else ['\\bar "|."']
    music.append(' '.join(toks))
    lost = [x[1] for x in syls if x[1] not in [n[3] for n in clean]]
    print(sec['mark'], len(syls), 'syllables,', sum(1 for n in clean if n[3]), 'sung,', 'lost:', lost, len(clean), 'notes,', (pos - first) // BAR + 1, 'bars,',
          sum(1 for n in clean if n[3] is None), 'melisma notes')

if os.environ.get('NOTES_DUMP'):   # the notes as [start, end (eighths), MIDI pitch, syllable, section] and stop: for
    json.dump(notes_dump, open(os.environ['NOTES_DUMP'], 'w')); sys.exit()   # measuring against corrected sheets (tune_notes.py)
tempo = round(60 / np.median(np.diff(beats)))
ly = f"""\\version "2.24.0"
\\header {{ title = "{cfg['title']}" subtitle = "Draft transcribed from a recording: check by ear" tagline = ##f }}
\\paper {{ #(set-paper-size "a4") }}
melody = {{ \\clef treble \\key {cfg['key']} \\{cfg['mode']} \\time {cfg['beats_per_bar']}/4 \\tempo 4 = {tempo}
  {chr(10).join(music)}
}}
words = \\lyricmode {{ {' '.join(lyr)} }}
harmonies = \\chordmode {{ {' '.join(chord_toks)} }}
\\score {{ <<
  \\new ChordNames {{ \\set chordChanges = ##t \\harmonies }}
  \\new Voice = "m" \\melody
  \\new Lyrics \\lyricsto "m" \\words
>> \\layout {{ }} }}
\\score {{ \\unfoldRepeats \\new Voice \\melody \\midi {{ }} }}
"""
(d / 'sheet.ly').write_text(ly)
subprocess.run(['lilypond', '-s', '-dno-point-and-click', '--pdf', '--png', '-dresolution=110', '-o', str(d / 'sheet'), str(d / 'sheet.ly')])

# MusicXML for MuseScore: python-ly converts the music, then the words are put back on the notes (it loses their text)
import music21
# the converter makes a part of the chord names too: give it the melody alone
(d / 'melody_only.ly').write_text(ly.replace('  \\new ChordNames { \\set chordChanges = ##t \\harmonies }\n', ''))
subprocess.run([str(pathlib.Path(sys.executable).parent / 'ly'), 'musicxml', '-o', str(d / 'sheet.musicxml'), str(d / 'melody_only.ly')], capture_output=True)
# python-ly writes a \bar "||" that falls on a bar line (between two sections) as a measure of its own with no notes:
# music21 would fill it with a bar of rest and every chord after it would sit a bar early. Its bar line goes to the
# measure before, and the measures are numbered again.
xml = (d / 'sheet.musicxml').read_text()
kept = []
for m in re.finditer(r'<measure number="\d+"[^>]*>.*?</measure>', xml, flags=re.S):
    body = m.group(0)
    if '<note' not in body and kept:
        bl = re.search(r'<barline.*?</barline>', body, flags=re.S)
        if bl: kept[-1] = (kept[-1][0], re.sub(r'(\s*)</measure>$', r'\1  ' + bl.group(0).replace('\n', '\n  ') + r'\1</measure>', kept[-1][1]) if '<barline location="right"' not in kept[-1][1] else kept[-1][1])
        kept.append((m.span(), None)); continue
    kept.append((m.span(), body))
out, last = [], 0
for n, ((a_, b_), body) in enumerate(kept):
    out.append(xml[last:a_]); last = b_
    if body is not None: out.append(body)
out.append(xml[last:]); xml = ''.join(out)
cnt = iter(range(1, 10000)); xml = re.sub(r'<measure number="\d+"', lambda _: f'<measure number="{next(cnt)}"', xml)
(d / 'sheet.musicxml').write_text(xml)
score = music21.converter.parse(str(d / 'sheet.musicxml'))
score.metadata = music21.metadata.Metadata(title=cfg['title'])
it = iter(lyr); prev = False
for n in score.recurse().notes:
    n.lyrics = []
    if n.tie is not None and n.tie.type in ('continue', 'stop'): continue
    tok = next(it, '_')
    if tok == '_': continue
    txt = tok.split('"')[1]; cont = tok.endswith('--')
    n.addLyric(txt, applyRaw=True)
    n.lyrics[0].syllabic = ('middle' if prev else 'begin') if cont else ('end' if prev else 'single')
    prev = cont
# chords as chord symbols, HPB per measure
from music21 import harmony
def sym(c):
    root, _, q = c.partition(':'); r = root[0].upper() + {'es': '-', 'is': '#', 's': '-'}.get(root[1:], '') if len(root) > 1 else root.upper()
    if root in ('ees', 'aes'): r = root[0].upper() + '-'
    return r + {'': '', 'm': 'm', '7': '7'}[q]
last = None
for i, meas in enumerate(score.parts[0].getElementsByClass('Measure')):
    for h in range(HPB):
        k = HPB * i + h
        if k < len(chord_list) and chord_list[k] and chord_list[k] != last:
            meas.insert(h * cfg['beats_per_bar'] / HPB, harmony.ChordSymbol(sym(chord_list[k]))); last = chord_list[k]
score.write('musicxml', str(d / 'sheet.musicxml'))
for f in (d / 'sheet.musicxml~',): f.unlink(missing_ok=True)
