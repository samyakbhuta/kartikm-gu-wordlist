#!/usr/bin/env python3
"""Pull plain sentences out of a Gujarati Wikipedia dump.

python3 -I sentences.py guwiki-latest-pages-articles.xml.bz2 sentences.tsv
Writes: article title, TAB, sentence. Articles only; tables, templates, references and lists of links are left out.
"""
import bz2, html, re, sys, unicodedata
import xml.etree.ElementTree as ET
from multiprocessing import Pool

GUJ = re.compile('[\u0a80-\u0aff]')
WORD = re.compile('[\u0a80-\u0aff\u200c\u200d]+')


def plain(t):
    t = re.sub(r'<!--.*?-->', '', t, flags=re.S)
    t = re.sub(r'<ref[^>/]*/>', '', t)
    t = re.sub(r'<(ref|math|gallery|table|timeline|syntaxhighlight|nowiki|poem)\b[^>]*>.*?</\1>', '', t, flags=re.S | re.I)
    for _ in range(8):
        n = re.sub(r'\{\{[^{}]*\}\}', '', t)
        if n == t:
            break
        t = n
    for _ in range(4):
        n = re.sub(r'\{\|(?:(?!\{\||\|\}).)*\|\}', '', t, flags=re.S)
        if n == t:
            break
        t = n
    t = re.sub(r'\[\[(?:[^\[\]|:]{2,20}):[^\[\]]*(?:\[\[[^\[\]]*\]\][^\[\]]*)*\]\]', '', t)
    t = re.sub(r'\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]', r'\1', t)
    t = re.sub(r'\[https?://\S+\s*([^\]]*)\]', r'\1', t)
    t = re.sub(r'https?://\S+', '', t)
    t = re.sub(r"'{2,}", '', t)
    t = re.sub(r'<[^>]+>', ' ', t)
    return html.unescape(t)


def page(job):
    title, text = job
    out, seen = [], set()
    for line in plain(text).split('\n'):
        line = line.strip()
        if not line or line[0] in '=|!{}*#:;' or len(line) < 25:
            continue
        for s in re.split(r'(?<=[.?!।])\s+(?=\S)', line):
            s = re.sub(r'\s+', ' ', unicodedata.normalize('NFC', s)).replace('( )', '').replace('()', '').strip()
            s = re.sub(r' +([,.;)])', r'\1', s)
            n = len(WORD.findall(s))
            if 4 <= n <= 45 and s not in seen and len(GUJ.findall(s)) > len(s) * .55 and not re.search(r'[\[\]{}|<>=]', s):
                seen.add(s)
                out.append(title + '\t' + s)
    return out


def pages(path):
    ns = '{http://www.mediawiki.org/xml/export-0.11/}'
    with bz2.open(path) as f:
        for _, e in ET.iterparse(f):
            if e.tag == ns + 'page':
                if e.findtext(ns + 'ns') == '0' and e.find(ns + 'redirect') is None:
                    yield e.findtext(ns + 'title'), e.findtext(f'{ns}revision/{ns}text') or ''
                e.clear()


if __name__ == '__main__':
    n = p = 0
    with Pool() as pool, open(sys.argv[2], 'w', encoding='utf-8') as f:
        for rows in pool.imap(page, pages(sys.argv[1]), chunksize=50):
            p += 1
            n += len(rows)
            f.writelines(r + '\n' for r in rows)
    print(p, 'articles,', n, 'sentences')
