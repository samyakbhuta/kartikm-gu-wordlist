#!/usr/bin/env python3
"""Find likely misspellings and the word each one probably stands for.

python3 match.py words.tsv sentences.tsv candidates.json
A word is a suspect when a much commoner word is one small change away. Suspects are then scored on the kind of
change, how much commoner the other word is, whether the checked list has them, and whether both words keep the
same company in real sentences. Forms of one word (જીલ્લો, જીલ્લાના) are put in one group.
"""
import csv, json, math, re, sys
from collections import Counter, defaultdict

VIRAMA, NUKTA = '્', '઼'
PAIRS = {frozenset(p): k for k, ps in {
    'length': ['િી', 'ુૂ', 'ઇઈ', 'ઉઊ'],
    'letter': ['શષ', 'શસ', 'ષસ', 'ણન', 'લળ', 'દધ', 'તથ', 'ટઠ', 'ડઢ', 'બભ', 'કખ', 'ગઘ', 'ચછ', 'જઝ', 'પફ', 'દડ', 'તટ', 'ઘધ', 'રૃ'],
    'vowel': ['ેૈ', 'ોૌ', 'ેૅ', 'ોૉ', 'એઍ', 'ઓઑ', 'એઐ', 'ઓઔ', 'ાૉ', 'આઑ', 'ૃુ', 'ંઁ'],
}.items() for p in ps}
# How often a change of this kind is a real slip, against a different word. Set by judgement, not measured.
WEIGHT = {'length': 3.0, 'anusvara': 1.6, 'virama': 2.0, 'letter': 1.2, 'vowel': 1.0, 'swap': 2.6, 'double': 2.6, 'sign': .2, 'other': -1.5}
ENDINGS = sorted('''નો ની નું ના નાં ને થી માં માંથી માંના માંનો માંની માંનું નાથી નામાં ઓ ઓનો ઓની ઓનું ઓના ઓનાં ઓને ઓથી ઓમાં ઓમાંથી ઓએ એ જ પણ
 ો ી ું ા ાં ે ાનો ાની ાનું ાના ાનાં ાને ાથી ામાં ામાંથી ાએ ાઓ ાઓનો ાઓની ાઓનું ાઓના ાઓનાં ાઓને ાઓથી ાઓમાં ીનો ીની ીનું ીના ીનાં ીને ીથી ીમાં ીમાંથી ીઓ ીઓને ીઓના ીઓની ીએ
 ોનો ોની ોનું ોના ોનાં ોને ોથી ોમાં ોમાંથી ોએ તો તી તું તા તાં વું વા વાનો વાની વાનું વાના વાને વાથી વામાં વામાંથી યો યા યું યાં યેલ ેલ ેલું ેલો ેલી ેલા ેલાં શે ીશું શો શું ાય ાયો ાયું ાયા ાયેલ ાયેલું ાયેલા ાયેલી ાયેલો ીને ાવી ાવ્યો ાવ્યું ાવ્યા ાવવા ાવવામાં ાતો ાતી ાતું ાતા
 પૂર્વક વાળા વાળી વાળો વાળું સ્વરૂપે'''.split(), key=len, reverse=True)
SIGNS = 'ાિીુૂૃેૈોૌૅૉંઁઃ઼્'


def change(bad, good):
    """The one change that turns good into bad: (where it starts, bad part, good part, kind), or None."""
    i = 0
    while i < min(len(bad), len(good)) and bad[i] == good[i]:
        i += 1
    j = 0
    while j < min(len(bad), len(good)) - i and bad[-1 - j] == good[-1 - j]:
        j += 1
    b, g = bad[i:len(bad) - j], good[i:len(good) - j]
    if len(b) == 2 and b == g[::-1]:
        return i, b, g, 'swap'
    if len(b) > 1 or len(g) > 1:
        return None
    if b and g:
        return i, b, g, PAIRS.get(frozenset(b + g), 'sign' if b in SIGNS and g in SIGNS else 'other')
    one = b or g
    if one in 'ંઁ':
        return i, b, g, 'anusvara'
    if one == VIRAMA:
        return i, b, g, 'virama'
    longer = bad if b else good
    if (i and longer[i - 1] == one) or longer[i + 1:i + 2] == one:
        return i, b, g, 'double'
    return i, b, g, 'sign' if one in SIGNS else 'other'


def stem(w, least):
    for e in ENDINGS:
        if w.endswith(e) and len(w) - len(e) >= least:
            return w[:-len(e)]
    return w


def main(words, sentences, out):
    count, listed, doubt = {}, set(), {}
    for r in csv.DictReader(open(words, encoding='utf-8'), delimiter='\t'):
        w = r['word']
        count[w] = int(r['wikipedia_uses'])
        if r['in_curated_list']:
            listed.add(w)
        if r['doubtful']:
            doubt[w] = r['doubtful']
    common = {w for w, n in count.items() if n >= 40 and len(w) > 2 and w not in doubt}

    # every common word with one character taken out, to find near words quickly
    near = defaultdict(list)
    for w in common:
        near[w].append(w)
        for i in range(len(w)):
            near[w[:i] + w[i + 1:]].append(w)

    found = {}
    for w, n in count.items():
        if n < 3 or len(w) < 4 or w in doubt:  # doubtful ones are settled already
            continue
        keys = {w} | {w[:i] + w[i + 1:] for i in range(len(w))}
        for g in sorted({g for k in keys for g in near.get(k, ())}):
            if g == w or count[g] < 12 * n:
                continue
            c = change(w, g)
            if c is None:
                continue
            found.setdefault(w, []).append((g, c))

    # which words stand beside each word in real sentences
    wanted = set(found) | {g for v in found.values() for g, _ in v}
    beside, uses = defaultdict(Counter), Counter()
    tok = re.compile('[\u0a81-\u0ae5\u0af0-\u0aff\u200c\u200d]+')
    for line in open(sentences, encoding='utf-8'):
        s = ['<'] + [t.replace('\u200c', '').replace('\u200d', '') for t in tok.findall(line.split('\t', 1)[1])] + ['>']
        for i in range(1, len(s) - 1):
            if s[i] in wanted:
                uses[s[i]] += 1
                beside[s[i]]['L' + s[i - 1]] += 1
                beside[s[i]]['R' + s[i + 1]] += 1

    def company(w, g):
        """Share of w's neighbours that g has too, less those that any common word has."""
        a, b = beside[w], beside[g]
        num = den = 0
        for k, n in a.items():
            if k in ('L<', 'R>'):
                continue
            weight = n / math.log(3 + count.get(k[1:], 0))
            den += weight
            num += weight * (k in b)
        return num / den * uses[w] / (uses[w] + 2) if den else 0  # a word seen once or twice says little

    rows = []
    for w, options in found.items():
        best = None
        for g, (i, b, good, kind) in options:
            ratio = math.log10(count[g] / count[w])
            same = company(w, g)
            tail = i >= len(stem(g, 2)) or i >= len(stem(w, 2))
            score = WEIGHT[kind] + 1.1 * min(ratio, 3) + 3.2 * same
            score += (1.0 if g in listed else -.8) - (2.2 if w in listed else 0)
            score += min(len(g), 9) * .22
            if i == 0:
                score -= 1.6
            if tail:
                score -= 1.2 if kind in ('length', 'anusvara', 'swap', 'double') else 3.5
            if best is None or score > best['score']:
                best = dict(word=w, right=g, kind=kind, at=i, bad=b, good=good, n=count[w], m=count[g], same=round(same, 2),
                            tail=tail, listed=w in listed, rightListed=g in listed, score=round(score, 2), uses=uses[w])
        rows.append(best)
    # a "right" word that is itself a suspect of something much commoner is no guide
    top = {r['word']: r for r in rows}
    rows = [r for r in rows if not (r['right'] in top and top[r['right']]['score'] > 6)]
    rows.sort(key=lambda r: (-r["score"], r["word"]))
    json.dump(rows, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(len(found), 'near a commoner word;', len(rows), 'kept')
    for lo in (9, 8, 7, 6, 5, 4, 3):
        print('score >=', lo, sum(r['score'] >= lo for r in rows))


if __name__ == '__main__':
    main(*sys.argv[1:])
