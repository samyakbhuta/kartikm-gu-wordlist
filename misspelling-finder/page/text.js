// Gujarati text helpers. No page access here, so they can be tested on their own.
const AKSHARA = /\P{M}઼?(?:્[\u200c\u200d]*\p{L}઼?)*[\p{M}\u200c\u200d]*|./gsu;
const TOKEN = /[\u0a81-\u0ae5\u0af0-\u0aff\u200c\u200d]+/g;
export const bare = s => s.normalize('NFC').replace(/[\u200c\u200d]/g, '').trim();

/** The part that differs, in whole aksharas, since a sign cut from its letter would not be drawn properly.
 *  Returns [[before, different, after], [before, different, after]]. */
export function difference(a, b) {
  const x = a.match(AKSHARA) || [], y = b.match(AKSHARA) || [], most = Math.min(x.length, y.length);
  let i = 0, j = 0;
  while (i < most && x[i] === y[i]) i++;
  while (j < most - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return [x, y].map(w => [w.slice(0, i), w.slice(i, w.length - j), w.slice(w.length - j)].map(p => p.join('')));
}

/** A sentence cut into [text, is it the word?] pieces. */
export function pieces(sentence, word) {
  const out = [];
  let at = 0;
  for (const m of sentence.matchAll(TOKEN)) {
    if (bare(m[0]) !== word) continue;
    out.push([sentence.slice(at, m.index), false], [m[0], true]);
    at = m.index + m[0].length;
  }
  out.push([sentence.slice(at), false]);
  return out.filter(p => p[0]);
}

const LENGTH = { 'િ': 'short', 'ુ': 'short', 'ઇ': 'short', 'ઉ': 'short', 'ી': 'long', 'ૂ': 'long', 'ઈ': 'long', 'ઊ': 'long' };
const SIGN = { 'ં': 'anusvara', 'ઁ': 'chandrabindu', '્': 'virama' };

/** What changed, in words. Shows whole aksharas, because a sign on its own is hard to read. */
export function explain({ w, r, kind, b, g }) {
  const [[, x], [, y]] = difference(w, r);
  if (kind === 'swap') return `The order is different: ${x} here, ${y} in the common word.`;
  if (!g && SIGN[b]) return `Written with an extra ${SIGN[b]}: ${x} here, ${y} in the common word.`;
  if (!b && SIGN[g]) return `Written without the ${SIGN[g]}: ${x} here, ${y} in the common word.`;
  if (!y) return `Written with an extra ${x}.`;
  if (!x) return `Written without ${y}, which the common word has.`;
  const size = kind === 'length' ? [LENGTH[b] + ' ', LENGTH[g] + ' '] : ['', ''];
  return `Written with ${size[0]}${x}. The common word has ${size[1]}${y}.`;
}

export const cell = s => { s = String(s); return /[",\n\t]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
