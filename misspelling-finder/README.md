# Misspelling finder

Finds words in Gujarati Wikipedia that are probably misspelled, names the word each one probably stands for, and gives a Gujarati reader a page to judge them on.

## The page

`page/` shows a word beside its suggested word, with the difference highlighted and one or two real sentences. The reader answers **Misspelled**, **Correct word** or **Not sure**. They can also type a different right word, undo, search, filter, and copy or download a report.

To run it here:

```bash
python3 -m http.server --directory misspelling-finder/page
```

Then open <http://localhost:8000>. It needs a network connection, because the UI components load from a CDN.

**Where answers are kept.** Every answer is saved in the reader's browser at once. When the page is published as a Claude artifact with the `db` and `user` capabilities, it is also saved in the artifact's storage, under `reviews/<reader>/parts/`. The top of the page says which of these happened. Answers are keyed by group (`k` in `words.json`), so keep those keys when the data is rebuilt.

## Rebuilding the data

Run from this folder, with the [Gujarati Wikipedia dump](https://dumps.wikimedia.org/guwiki/latest/) downloaded:

```bash
python3 corpus.py words.tsv
python3 sentences.py guwiki-latest-pages-articles.xml.bz2 sentences.tsv
python3 match.py words.tsv sentences.tsv candidates.json
python3 data.py candidates.json sentences.tsv page/words.json
```

`page/words.json` comes from the dump of 1 December 2026: 2,211 groups of words, 1,755 of them with two sentences. Only words that score 5 or more are in it, most likely misspellings first.

| Field | Meaning |
|---|---|
| `k` | Group key |
| `w`, `r` | The word as written, and the word it was probably meant to be |
| `n`, `m` | Uses of each in Wikipedia |
| `kind`, `b`, `g` | Kind of change, and the character as found and as expected |
| `p` | Score |
| `inlist` | Whether `gu-wordlist.txt` has the word as written |
| `f` | Other forms in the group: word, right word, uses |
| `s` | Sentences: form used, article title, sentence |

The score weights in `match.py` were set by judgement. No reader has checked the results yet, so tune them once some words have been judged.

## Licences

Sentences in `page/words.json` are from Gujarati Wikipedia, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); the page names and links the article for each one. `page/web.css` is copied from `@ui-sdk/web` 0.1.0-beta.26 (Apache-2.0). For the word lists, see the main README.
