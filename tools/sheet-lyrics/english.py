"""English syllables for singing.

Like french.py, each English word gets a list of plausible sung *readings* — [(syllables, cost, tie), ...] —
so align.py can pick one reading per word that fits the note slots of a borrowed Chinese (C/CS) sheet.
"""
import itertools
import re

VOWELS = set('aeiouy')
DIGRAPHS = [
    'eigh', 'ough', 'eau', 'igh', 'iou', 'eau',
    'ee', 'oo', 'ea', 'ai', 'ay', 'ei', 'ey', 'oi', 'oy', 'ou', 'ow', 'au', 'aw', 'ie', 'ue', 'ui', 'ew',
]
ONSET_CLUSTERS = {
    'pr', 'br', 'tr', 'dr', 'cr', 'gr', 'fr',
    'pl', 'bl', 'cl', 'gl', 'fl',
    'ch', 'ph', 'th', 'sh', 'wh', 'qu', 'gh',
    'st', 'sp', 'sk', 'sm', 'sn', 'sl', 'sw', 'sc', 'tw', 'dw', 'wr', 'kn',
    'str', 'spr', 'scr', 'spl', 'thr', 'chr', 'shr', 'phr',
}

# Common hymn words with exact preferred syllabifications (and optional poetic/elastic readings).
# Lowercase key -> list of (syllable-list-lowercase, cost, tie). Case is restored onto the original word.
SPECIAL = {
    'jesus': [(['je', 'sus'], 0, 0)],
    'spirit': [(['spir', 'it'], 0, 0)],
    'father': [(['fa', 'ther'], 0, 0)],
    'mother': [(['moth', 'er'], 0, 0)],
    'brother': [(['broth', 'er'], 0, 0)],
    'brothers': [(['broth', 'ers'], 0, 0)],
    'sister': [(['sis', 'ter'], 0, 0)],
    'sisters': [(['sis', 'ters'], 0, 0)],
    'heaven': [(['heav', 'en'], 0, 0), (['heav', 'en'], 0, 0), (['heaven'], 1, 1)],
    'heavens': [(['heav', 'ens'], 0, 0), (['heavens'], 1, 1)],
    'heavenly': [(['heav', 'en', 'ly'], 0, 0), (['heav', 'enly'], 1, 1)],
    'power': [(['pow', 'er'], 0, 0), (['power'], 1, 1)],
    'powers': [(['pow', 'ers'], 0, 0), (['powers'], 1, 1)],
    'flower': [(['flow', 'er'], 0, 0), (['flower'], 1, 1)],
    'flowers': [(['flow', 'ers'], 0, 0), (['flowers'], 1, 1)],
    'tower': [(['tow', 'er'], 0, 0), (['tower'], 1, 1)],
    'shower': [(['show', 'er'], 0, 0), (['shower'], 1, 1)],
    'hour': [(['hour'], 0, 0), (['hou', 'er'], 1, 1)],
    'hours': [(['hours'], 0, 0), (['hou', 'ers'], 1, 1)],
    'our': [(['our'], 0, 0), (['ou', 'er'], 2, 1)],
    'fire': [(['fire'], 0, 0), (['fi', 're'], 1, 1)],
    'desire': [(['de', 'sire'], 0, 0), (['de', 'si', 're'], 2, 1)],
    'prayer': [(['prayer'], 0, 0), (['pray', 'er'], 1, 1)],
    'prayers': [(['prayers'], 0, 0), (['pray', 'ers'], 1, 1)],
    'ever': [(['ev', 'er'], 0, 0), (['ever'], 2, 1)],
    'never': [(['nev', 'er'], 0, 0)],
    'over': [(['o', 'ver'], 0, 0)],
    'every': [(['ev', 'ry'], 0, 0), (['ev', 'er', 'y'], 0, 1)],
    'everyone': [(['ev', 'ry', 'one'], 0, 0), (['ev', 'er', 'y', 'one'], 1, 1)],
    'everything': [(['ev', 'ry', 'thing'], 0, 0), (['ev', 'er', 'y', 'thing'], 1, 1)],
    'everywhere': [(['ev', 'ry', 'where'], 0, 0), (['ev', 'er', 'y', 'where'], 1, 1)],
    'forever': [(['for', 'ev', 'er'], 0, 0)],
    'savior': [(['sav', 'ior'], 0, 0), (['sav', 'i', 'or'], 1, 1)],
    'saviour': [(['sav', 'iour'], 0, 0), (['sav', 'i', 'our'], 1, 1)],
    'glory': [(['glo', 'ry'], 0, 0)],
    'glorious': [(['glo', 'rious'], 0, 0), (['glo', 'ri', 'ous'], 0, 1)],
    'precious': [(['pre', 'cious'], 0, 0), (['pre', 'ci', 'ous'], 2, 1)],
    'gracious': [(['gra', 'cious'], 0, 0)],
    'righteous': [(['righ', 'teous'], 0, 0), (['righ', 'te', 'ous'], 2, 1)],
    'righteousness': [(['righ', 'teous', 'ness'], 0, 0)],
    'victorious': [(['vic', 'to', 'rious'], 0, 0), (['vic', 'to', 'ri', 'ous'], 0, 1)],
    'victory': [(['vic', 'to', 'ry'], 0, 0), (['vic', 'try'], 1, 1)],
    'mystery': [(['mys', 'te', 'ry'], 0, 0), (['mys', 'try'], 1, 1)],
    'memory': [(['mem', 'o', 'ry'], 0, 0), (['mem', 'ry'], 1, 1)],
    'offering': [(['of', 'fer', 'ing'], 0, 0), (['of', 'fring'], 1, 1)],
    'suffering': [(['suf', 'fer', 'ing'], 0, 0), (['suf', 'fring'], 1, 1)],
    'wandering': [(['wan', 'der', 'ing'], 0, 0), (['wan', 'dring'], 1, 1)],
    'entering': [(['en', 'ter', 'ing'], 0, 0), (['en', 'tring'], 1, 1)],
    'different': [(['dif', 'fer', 'ent'], 0, 0), (['dif', 'frent'], 1, 1)],
    'natural': [(['nat', 'u', 'ral'], 0, 0), (['nat', 'ral'], 1, 1)],
    'spiritual': [(['spir', 'i', 'tual'], 0, 0), (['spir', 'i', 'tu', 'al'], 0, 1)],
    'israel': [(['is', 'ra', 'el'], 0, 0), (['is', 'rael'], 1, 1)],
    'jerusalem': [(['je', 'ru', 'sa', 'lem'], 0, 0)],
    'hallelujah': [(['hal', 'le', 'lu', 'jah'], 0, 0)],
    'alleluia': [(['al', 'le', 'lu', 'ia'], 0, 0)],
    'emmanuel': [(['em', 'man', 'u', 'el'], 0, 0)],
    'immanuel': [(['im', 'man', 'u', 'el'], 0, 0)],
    'calvary': [(['cal', 'va', 'ry'], 0, 0), (['cal', 'vry'], 1, 1)],
    'zion': [(['zi', 'on'], 0, 0)],
    'lion': [(['li', 'on'], 0, 0)],
    'triumph': [(['tri', 'umph'], 0, 0)],
    'quiet': [(['qui', 'et'], 0, 0)],
    'cruel': [(['cru', 'el'], 0, 0)],
    'jewel': [(['jew', 'el'], 0, 0)],
    'real': [(['re', 'al'], 0, 0), (['real'], 0, 1)],
    'really': [(['real', 'ly'], 0, 0), (['re', 'al', 'ly'], 1, 1)],
    'reality': [(['re', 'al', 'i', 'ty'], 0, 0)],
    'create': [(['cre', 'ate'], 0, 0)],
    'created': [(['cre', 'a', 'ted'], 0, 0)],
    'creation': [(['cre', 'a', 'tion'], 0, 0)],
    'creator': [(['cre', 'a', 'tor'], 0, 0)],
    'being': [(['be', 'ing'], 0, 0)],
    'seeing': [(['see', 'ing'], 0, 0)],
    'doing': [(['do', 'ing'], 0, 0)],
    'going': [(['go', 'ing'], 0, 0)],
    'knowing': [(['know', 'ing'], 0, 0)],
    'growing': [(['grow', 'ing'], 0, 0)],
    'flowing': [(['flow', 'ing'], 0, 0)],
    'glowing': [(['glow', 'ing'], 0, 0)],
    'showing': [(['show', 'ing'], 0, 0)],
    'living': [(['liv', 'ing'], 0, 0)],
    'giving': [(['giv', 'ing'], 0, 0)],
    'loving': [(['lov', 'ing'], 0, 0)],
    'coming': [(['com', 'ing'], 0, 0)],
    'nothing': [(['noth', 'ing'], 0, 0)],
    'something': [(['some', 'thing'], 0, 0)],
    'everything': [(['ev', 'ry', 'thing'], 0, 0), (['ev', 'er', 'y', 'thing'], 1, 1)],
    'only': [(['on', 'ly'], 0, 0)],
    'holy': [(['ho', 'ly'], 0, 0)],
    'wholly': [(['whol', 'ly'], 0, 0)],
    'body': [(['bod', 'y'], 0, 0)],
    'mercy': [(['mer', 'cy'], 0, 0)],
    'worthy': [(['wor', 'thy'], 0, 0)],
    'mighty': [(['might', 'y'], 0, 0)],
    'empty': [(['emp', 'ty'], 0, 0)],
    'beauty': [(['beau', 'ty'], 0, 0)],
    'city': [(['cit', 'y'], 0, 0)],
    'pity': [(['pit', 'y'], 0, 0)],
    'story': [(['sto', 'ry'], 0, 0)],
    'many': [(['man', 'y'], 0, 0)],
    'any': [(['an', 'y'], 0, 0)],
    'very': [(['ver', 'y'], 0, 0)],
    'heavy': [(['heav', 'y'], 0, 0)],
    'ready': [(['read', 'y'], 0, 0)],
    'steady': [(['stead', 'y'], 0, 0)],
    'people': [(['peo', 'ple'], 0, 0)],
    'little': [(['lit', 'tle'], 0, 0)],
    'humble': [(['hum', 'ble'], 0, 0)],
    'temple': [(['tem', 'ple'], 0, 0)],
    'table': [(['ta', 'ble'], 0, 0)],
    'bible': [(['bi', 'ble'], 0, 0)],
    'battle': [(['bat', 'tle'], 0, 0)],
    'gentle': [(['gen', 'tle'], 0, 0)],
    'noble': [(['no', 'ble'], 0, 0)],
    'candle': [(['can', 'dle'], 0, 0)],
    'trouble': [(['trou', 'ble'], 0, 0)],
    'double': [(['dou', 'ble'], 0, 0)],
    'simple': [(['sim', 'ple'], 0, 0)],
    'single': [(['sin', 'gle'], 0, 0)],
    'mingle': [(['min', 'gle'], 0, 0)],
    'mingled': [(['min', 'gled'], 0, 0)],
    'toward': [(['to', 'ward'], 0, 0), (['toward'], 0, 1)],
    'towards': [(['to', 'wards'], 0, 0), (['towards'], 0, 1)],
    'experience': [(['ex', 'pe', 'ri', 'ence'], 0, 0), (['ex', 'pe', 'rience'], 1, 1)],
    'obedient': [(['o', 'be', 'dient'], 0, 0), (['o', 'be', 'di', 'ent'], 0, 1)],
    'obedience': [(['o', 'be', 'dience'], 0, 0), (['o', 'be', 'di', 'ence'], 0, 1)],
    'patience': [(['pa', 'tience'], 0, 0)],
    'patient': [(['pa', 'tient'], 0, 0)],
    'radiant': [(['ra', 'di', 'ant'], 0, 0), (['ra', 'diant'], 1, 1)],
    'covenant': [(['cov', 'e', 'nant'], 0, 0), (['cov', 'nant'], 1, 1)],
    'blessed': [(['bless', 'ed'], 0, 0), (['blessed'], 0, 1)],
    'beloved': [(['be', 'lov', 'ed'], 0, 0), (['be', 'loved'], 1, 1)],
    'sacred': [(['sa', 'cred'], 0, 0)],
    'wicked': [(['wick', 'ed'], 0, 0)],
    'naked': [(['na', 'ked'], 0, 0)],
    'crooked': [(['crook', 'ed'], 0, 0)],
    'earthly': [(['earth', 'ly'], 0, 0)],
    'through': [(['through'], 0, 0)],
    'though': [(['though'], 0, 0)],
    'thought': [(['thought'], 0, 0)],
    'brought': [(['brought'], 0, 0)],
    'sought': [(['sought'], 0, 0)],
    'wrought': [(['wrought'], 0, 0)],
    'enough': [(['e', 'nough'], 0, 0)],
    'whose': [(['whose'], 0, 0)],
    'where': [(['where'], 0, 0)],
    'there': [(['there'], 0, 0)],
    'here': [(['here'], 0, 0)],
    'these': [(['these'], 0, 0)],
    'those': [(['those'], 0, 0)],
    'one': [(['one'], 0, 0)],
    'once': [(['once'], 0, 0)],
    'none': [(['none'], 0, 0)],
    'done': [(['done'], 0, 0)],
    'gone': [(['gone'], 0, 0)],
    'come': [(['come'], 0, 0)],
    'some': [(['some'], 0, 0)],
    'love': [(['love'], 0, 0)],
    'live': [(['live'], 0, 0)],
    'give': [(['give'], 0, 0)],
    'have': [(['have'], 0, 0)],
    'are': [(['are'], 0, 0)],
    'were': [(['were'], 0, 0)],
    'sure': [(['sure'], 0, 0)],
    'pure': [(['pure'], 0, 0)],
    'more': [(['more'], 0, 0)],
    'before': [(['be', 'fore'], 0, 0)],
    'therefore': [(['there', 'fore'], 0, 0)],
    'wherefore': [(['where', 'fore'], 0, 0)],
    'because': [(['be', 'cause'], 0, 0)],
    'always': [(['al', 'ways'], 0, 0)],
    'away': [(['a', 'way'], 0, 0)],
    'today': [(['to', 'day'], 0, 0)],
    'into': [(['in', 'to'], 0, 0)],
    'unto': [(['un', 'to'], 0, 0)],
    'upon': [(['up', 'on'], 0, 0)],
    'within': [(['with', 'in'], 0, 0)],
    'without': [(['with', 'out'], 0, 0)],
    'outside': [(['out', 'side'], 0, 0)],
    'inside': [(['in', 'side'], 0, 0)],
    'above': [(['a', 'bove'], 0, 0)],
    'alone': [(['a', 'lone'], 0, 0)],
    'along': [(['a', 'long'], 0, 0)],
    'among': [(['a', 'mong'], 0, 0)],
    'around': [(['a', 'round'], 0, 0)],
    'again': [(['a', 'gain'], 0, 0)],
    'against': [(['a', 'gainst'], 0, 0)],
    'abide': [(['a', 'bide'], 0, 0)],
    'arose': [(['a', 'rose'], 0, 0)],
    'arise': [(['a', 'rise'], 0, 0)],
    'awake': [(['a', 'wake'], 0, 0)],
    'alive': [(['a', 'live'], 0, 0)],
    'amen': [(['a', 'men'], 0, 0)],
    'oh': [(['oh'], 0, 0)],
    'o': [(['o'], 0, 0)],
}


def _restore_case(orig, syls):
    """Map lowercase syllable cuts back onto `orig` preserving original capitalization."""
    if sum(len(s) for s in syls) != len(orig):
        # e.g. 'every' -> ['ev', 'ry'] has fewer letters; keep original casing by prefix
        if orig.isupper():
            return [s.upper() for s in syls]
        if orig[0].isupper():
            return [syls[0][0].upper() + syls[0][1:]] + list(syls[1:])
        return list(syls)
    out = []
    pos = 0
    for s in syls:
        out.append(orig[pos:pos + len(s)])
        pos += len(s)
    return out


def _nuclei(word):
    """(start, end) of each vowel group in `word`."""
    w = word.lower()
    spans = []
    i, n = 0, len(w)
    while i < n:
        # silent 'u' after 'q' or 'g'+front vowel (guide, guest, tongue)
        if w[i] == 'u' and i > 0 and (w[i - 1] == 'q' or (w[i - 1] == 'g' and i + 1 < n and w[i + 1] in 'eiy')):
            i += 1
            continue
        # leading 'y' before a vowel is a consonant (you, yet, yes, year, yield)
        if w[i] == 'y' and (i == 0 or w[i - 1] in "'\u2019") and i + 1 < n and w[i + 1] in 'aeiou':
            i += 1
            continue
        if w[i] in VOWELS:
            j = i + 1
            for d in DIGRAPHS:
                if w.startswith(d, i):
                    j = i + len(d)
                    break
            spans.append([i, j])
            i = j
        else:
            i += 1
    return spans


def _split_consonants(cons):
    """Where a run of consonants between two vowels is cut: returns (coda, onset)."""
    if not cons:
        return '', ''
    # Apostrophe inside a word stays attached to the syllable it borders
    clean = cons.replace("'", '').replace('\u2019', '')
    if len(clean) <= 1:
        return '', cons
    low = cons.lower()
    # Keep digraph codas (ng, ck) together at the end of the preceding syllable (ring-ing, rock-ing, king-dom)
    if low in ('ng', 'ck'):
        return cons, ''
    if low.startswith(('ng', 'ck')) and len(low) > 2:
        return cons[:2], cons[2:]
    for k in (3, 2):
        if len(low) >= k and low[-k:] in ONSET_CLUSTERS:
            return cons[:-k], cons[-k:]
    return cons[:-1], cons[-1]


def _syllabify_core(word, split_hiatus=()):
    """Cut `word` into syllables from its vowel nuclei."""
    spans = _nuclei(word)
    if not spans:
        return [word]
    # Adjacent vowel groups (e.g. i+o, i+a, e+o, u+a) can be merged or split
    merged = []
    pair_no = 0
    for sp in spans:
        if merged and sp[0] == merged[-1][1]:
            if pair_no not in split_hiatus:
                merged[-1][1] = sp[1]
                pair_no += 1
                continue
            pair_no += 1
        merged.append(list(sp))
    syl = []
    start = 0
    for k in range(len(merged)):
        if k + 1 < len(merged):
            gap = word[merged[k][1]:merged[k + 1][0]]
            coda, onset = _split_consonants(gap)
            end = merged[k][1] + len(coda)
            syl.append(word[start:end])
            start = end
        else:
            syl.append(word[start:])
    return [s for s in syl if s]


def _count_hiatus(word):
    spans = _nuclei(word)
    return sum(1 for a, b in zip(spans, spans[1:]) if a[1] == b[0])


def word_readings(word):
    """All plausible ways to sing English `word`: list of (syllables, cost, tie)."""
    core = re.sub(r"^[^A-Za-z0-9'\u2019]+|[^A-Za-z0-9'\u2019]+$", '', word)
    if not core:
        return [([], 0, 0)]
    low = core.lower()
    low_plain = low.replace('\u2019', "'")

    if low_plain in SPECIAL:
        seen = set()
        out = []
        for syls, cost, tie in SPECIAL[low_plain]:
            mapped = tuple(_restore_case(core, syls))
            if mapped not in seen:
                seen.add(mapped)
                out.append((list(mapped), cost, tie))
        return out

    # Strip possessive 's / contractions like Christ's, Lord's, God's, I'm, He's, we'll, don't, won't, can't
    # Only strip suffix if it doesn't form its own syllable
    if re.search(r"'(s|m|re|ve|ll|d|t)$", low_plain):
        base_part, apost_suf = core.rsplit(core[low_plain.rfind("'")], 1)
        apost_ch = core[low_plain.rfind("'")]
        suf_full = apost_ch + apost_suf
        base_low = base_part.lower()
        # Possessive 's after sibilant (Jesus's, Rose's) adds a syllable; otherwise attaches to last syllable
        if apost_suf.lower() == 's' and re.search(r'(s|x|z|sh|ch|ce|ge)$', base_low):
            pass  # fall through to normal syllabification
        elif base_part and _nuclei(base_part):
            base_reads = word_readings(base_part)
            return [(r[0][:-1] + [r[0][-1] + suf_full], r[1], r[2]) for r in base_reads if r[0]]

    # Leading poetic contractions: 'tis, 'twas, 'neath, 'round, 'mid, t'appease
    if low_plain.startswith("'") and len(core) > 2:
        rest_reads = word_readings(core[1:])
        return [([core[0] + r[0][0]] + r[0][1:], r[1], r[2]) for r in rest_reads if r[0]]
    if re.match(r"^[a-z]'[a-z]", low_plain) and low_plain[:2] in ("t'", "o'", "d'"):
        rest_reads = word_readings(core[2:])
        return [([core[:2] + r[0][0]] + r[0][1:], r[1], r[2]) for r in rest_reads if r[0]]

    # Consonant-initial suffixes after a stem ending in silent -e (for-give-ness, bound-less, grace-ful, lone-ly, some-times)
    for suf in ('nesses', 'ness', 'fully', 'less', 'ment', 'ments', 'some', 'times', 'time', 'side', 'hood', 'ship', 'ward', 'wards', 'wise', 'ful', 'ly'):
        if len(low_plain) > len(suf) + 2 and low_plain.endswith(suf):
            stem = core[:-len(suf)]
            tail = core[-len(suf):]
            if stem.lower().endswith('e') and not stem.lower().endswith(('ee', 'le')) and _nuclei(stem[:-1]):
                stem_reads = word_readings(stem)
                tail_reads = word_readings(tail)
                out = []
                seen_s = set()
                for sr, sc, st in stem_reads:
                    for tr, tc, tt in tail_reads:
                        comb = tuple(sr + tr)
                        if comb not in seen_s:
                            seen_s.add(comb)
                            out.append((list(comb), sc + tc, st + tt))
                if out:
                    return out

    # Trailing silent -e / -es / -ed handling
    mute = ''
    base = core
    keep_ed_sung = False
    allow_ed_sung = False

    if len(low) > 2:
        if low.endswith('ed') and len(low) > 3:
            before = low[:-2]
            if _nuclei(before):
                if before.endswith(('t', 'd')) or (before.endswith('l') and len(before) > 1 and before[-2] not in VOWELS):
                    # wanted, needed, humbled (hum-bled is 2, not 3; handled below)
                    if before.endswith(('t', 'd')):
                        keep_ed_sung = True
                    else:
                        mute, base = core[-2:], core[:-2]
                else:
                    mute, base = core[-2:], core[:-2]
                    allow_ed_sung = True
        elif low.endswith('es') and len(low) > 3:
            before = low[:-2]
            if _nuclei(before):
                if not re.search(r'(s|x|z|sh|ch|c|g)$', before):
                    # loves, lives, comes, names -> silent e
                    mute, base = core[-2:], core[:-2]
        elif low.endswith('e') and not low.endswith(('ee', 'oe', 'ye')):
            before = low[:-1]
            # Consonant + le (peo-ple, hum-ble, lit-tle, ta-ble): -le IS a syllable
            is_cons_le = len(low) >= 3 and low.endswith('le') and low[-3] not in VOWELS
            if not is_cons_le and _nuclei(before):
                mute, base = core[-1:], core[:-1]

    if keep_ed_sung:
        # Leave -ed in base so it forms its own syllable
        mute, base = '', core

    hiatus = min(_count_hiatus(base), 3)  # cap combinatorics on unusual words
    readings = []
    seen = set()

    def add_reading(syls, cost, tie):
        key = tuple(syls)
        if key and key not in seen:
            seen.add(key)
            readings.append((list(syls), cost, tie))

    for pat in itertools.product((0, 1), repeat=hiatus):
        split_idx = {i for i, v in enumerate(pat) if v}
        base_syl = _syllabify_core(base, split_idx)
        tie = len(split_idx)
        if not mute:
            add_reading(base_syl, 0, tie)
        else:
            merged = base_syl[:-1] + [base_syl[-1] + mute]
            add_reading(merged, 0, tie)
            if allow_ed_sung:
                # Poetic hymn reading: bless-ed, lov-ed, prais-ed
                last = base_syl[-1]
                m = re.search(r'([^aeiouy]*)$', last, re.I)
                tail = m.group(1) if m else ''
                coda, onset = _split_consonants(tail) if tail else ('', '')
                if tail and len(last) > len(tail) and onset:
                    sung = base_syl[:-1] + [last[:len(last) - len(onset)], onset + mute]
                else:
                    sung = base_syl + [mute]
                add_reading(sung, 2, tie + 1)

    return readings or [([core], 0, 0)]


TOKEN = re.compile(r'\S+')
PUNCT = re.compile(r"^([^A-Za-z0-9'\u2019]*)(.*?)([^A-Za-z0-9'\u2019]*)$", re.S)


def tokens(line):
    """Words of an English line: [(prefix, core, suffix)]; hyphenated/em-dash compounds split into separate words."""
    # Split around em-dash / en-dash so "shed—What" becomes ["shed—", "What"]
    line = re.sub(r'([—–])(?=\S)', r'\1 ', line)
    line = re.sub(r"\b([Tt]h)(['\u2019])\s+(?=\w)", r'\1\2', line)   # "th' eternal": the elided "the" is no syllable of its own (th'e-ter-nal)
    out = []
    for raw in TOKEN.findall(line):
        parts = raw.split('-') if re.search(r'[A-Za-z]-[A-Za-z]', raw) else [raw]
        for k, part in enumerate(parts):
            pre, core, suf = PUNCT.match(part).groups()
            if k < len(parts) - 1:
                suf = suf + '-'
            if core:
                out.append((pre, core, suf))
            elif out:
                p, c, s = out[-1]
                out[-1] = (p, c, s + pre + suf)
    return out


def options(lines):
    """Same shape as align.word_options: (pre, core, suf, readings, ends_line)."""
    out = []
    for line in lines:
        toks = tokens(line)
        for i, (pre, core, suf) in enumerate(toks):
            reads = [(s, c, t) for s, c, t in word_readings(core) if s]
            out.append((pre, core, suf, reads, i == len(toks) - 1))
    return out
