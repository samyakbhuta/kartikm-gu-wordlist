#!/usr/bin/env python3
"""Merge this repository's word lists into words.tsv, one row per word, most used first.

python3 corpus.py words.tsv
Columns: word, uses in Gujarati Wikipedia, whether gu-wordlist.txt has it, a note if it looks doubtful, its jodakshar.
"""
import csv, re, sys, unicodedata
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
V = '\u0acd'
SIGN = '[\u0abe-\u0acc]'
JOINED = re.compile('[ક-હ]\u0abc?(?:' + V + '[ક-હ]\u0abc?)+')
# A sign that cannot stand where it is: two vowel signs in a row, a sign after a virama or at the
# start of a word, or a vowel sign on an independent vowel.
ODD = re.compile(f'{SIGN}{SIGN}|{V}{SIGN}|^[\u0a81-\u0a83\u0abc-\u0acd]|[અ-ઔ]{SIGN}')
# ર typed after its letter instead of before it, as in વલ્ર્ડ for વર્લ્ડ. ત્ર્ય as in સ્વાતંત્ર્ય is right.
RA = re.compile(f'{V}ર{V}[ક-મર-હ]')
# Parts of misspelled words: ચોક્ક્સ for ચોક્કસ, મહ્ત્વનું for મહત્ત્વનું, પાર્શ્ચ for પાર્શ્વ, રાજ્કીય for રાજકીય, સર્જ્કો for સર્જકો.
MISSPELLED = ('ક્ક્સ', 'હ્ત્વ', 'પાર્શ્ચ', 'રાજ્કીય', 'સર્જ્કો')


def doubt(word, rejected):
    if word in rejected:
        return 'rejected'
    if ODD.search(word):
        return 'sign order'
    if RA.search(word):
        return 'misplaced ર'
    return 'misspelled' if any(j in word for j in MISSPELLED) else ''


def lines(name):
    for line in (SRC / name).read_text(encoding='utf-8-sig').splitlines():
        line = line.strip()
        if line and not line.startswith('#'):
            yield unicodedata.normalize('NFC', line)


def main(out):
    count = {}
    for line in lines('wikipedia-frequency.tsv'):
        word, n = line.split('\t')
        count[word] = count.get(word, 0) + int(n)
    curated, rejected = set(lines('gu-wordlist.txt')), set(lines('rejected-words.txt'))
    words = sorted(count.keys() | curated, key=lambda w: (-count.get(w, 0), w))
    with open(out, 'w', encoding='utf-8', newline='') as f:
        rows = csv.writer(f, delimiter='\t', lineterminator='\n')
        rows.writerow(['word', 'wikipedia_uses', 'in_curated_list', 'doubtful', 'jodakshar'])
        for w in words:
            rows.writerow([w, count.get(w, 0), 'yes' if w in curated else '', doubt(w, rejected), ' '.join(JOINED.findall(w))])
    print(len(words), 'words')


if __name__ == '__main__':
    main(*sys.argv[1:])
