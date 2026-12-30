#!/usr/bin/env python3
"""Make the page's data: groups of suspects, each with up to two real sentences.

python3 data.py candidates.json sentences.tsv words.json [lowest score]
"""
import json, re, sys
from collections import defaultdict
from match import ENDINGS

TOK = re.compile('[\u0a81-\u0ae5\u0af0-\u0aff\u200c\u200d]+')


def family(r):
    """The two words without the ending they share, as long as the change stays inside what is left."""
    a, b, need = r['word'], r['right'], r['at'] + max(len(r['bad']), len(r['good']))
    for e in ENDINGS:
        if a.endswith(e) and b.endswith(e) and min(len(a), len(b)) - len(e) >= max(need, 3):
            return a[:-len(e)], b[:-len(e)]
    return a, b


def shorten(s, w):
    """At most about 30 words, keeping the word in view."""
    parts = s.split(' ')
    if len(parts) <= 30:
        return s
    at = next((i for i, p in enumerate(parts) if w in p), 0)
    lo = max(0, min(at - 14, len(parts) - 28))
    return ('… ' if lo else '') + ' '.join(parts[lo:lo + 28]) + (' …' if lo + 28 < len(parts) else '')


def main(cands, sentences, out, least=5.0):
    rows = [r for r in json.load(open(cands, encoding='utf-8')) if r['score'] >= float(least)]
    want = {r['word'] for r in rows}
    found = defaultdict(list)
    for line in open(sentences, encoding='utf-8'):
        title, s = line.rstrip('\n').split('\t', 1)
        for w in {t.replace('\u200c', '').replace('\u200d', '') for t in TOK.findall(s)} & want:
            found[w].append((title, s))
    groups = defaultdict(list)
    for r in rows:
        groups[family(r)].append(r)
    data, left_out = [], 0
    for (a, b), rs in groups.items():
        rs.sort(key=lambda r: (-r['n'], r['word']))
        # two sentences, from different articles and different forms where possible, neither too short nor too long
        pool = [(abs(len(s) - 110), r['word'], t, s) for r in rs for t, s in found[r['word']]]
        pool.sort()
        pick = []
        for _, w, t, s in pool:
            if len(pick) < 2 and all(t != p[1] and s[:40] != p[2][:40] for p in pick):
                pick.append((w, t, s))
        if not pick:
            left_out += 1
            continue
        lead = next((r for r in rs if r['word'] == pick[0][0]), rs[0]) if not found[rs[0]['word']] else rs[0]
        data.append(dict(k=f'{a}>{b}', w=lead['word'], r=lead['right'], n=lead['n'], m=lead['m'], kind=lead['kind'], b=lead['bad'], g=lead['good'],
                         p=round(max(r['score'] for r in rs), 1), inlist=lead['listed'],
                         f=[[r['word'], r['right'], r['n']] for r in rs if r is not lead],
                         s=[[w, t, shorten(s, w)] for w, t, s in pick]))
    data.sort(key=lambda d: (-d['p'], d['k']))
    with open(out, 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(d, ensure_ascii=False, separators=(',', ':')) for d in data) + '\n]\n')
    print(len(rows), 'words in', len(data), 'groups;', left_out, 'groups left out for want of a sentence;', sum(len(d['s']) == 2 for d in data), 'with two sentences')


if __name__ == '__main__':
    main(*sys.argv[1:])
