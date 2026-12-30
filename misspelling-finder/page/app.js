import { openStore } from './store.js';
import { bare, cell, difference, explain, pieces } from './text.js';

const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('en-IN');
const uses = n => `${num(n)} ${n === 1 ? 'use' : 'uses'} in Wikipedia`;
const LABEL = { misspelled: 'Misspelled', correct: 'Correct word', unsure: 'Not sure' };
const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text ?? '' }, props);
const btn = id => $(id).querySelector('button');
const view = { q: '', answer: 'any', kind: 'any', shown: 50 };
let words = [], byKey = new Map(), queue = [], at = 0, filtered = false, history = [], opened = null, store;

const verdict = w => store.get(w.k)?.v || null;
const own = w => store.get(w.k)?.c || '';

async function load() {
  const res = await fetch('words.json');
  if (!res.ok) throw new Error(res.status);
  const got = [], reader = res.body.getReader();
  for (let n = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    got.push(value);
    $('bytes').textContent = `${((n += value.length) / 1e6).toFixed(1)} MB`;
  }
  return JSON.parse(await new Blob(got).text());
}

function drawWord(box, [before, diff, after]) {
  const b = el('b', diff);
  if (!diff) b.className = 'gap';
  box.replaceChildren(before, b, after);
}

function drawReview() {
  const w = queue[at], mark = own(w), right = mark || w.r, [a, b] = difference(w.w, right);
  const same = a[1] === '' && b[1] === '';
  if (same) { $('found').textContent = w.w; $('right').textContent = right; } else { drawWord($('found'), a); drawWord($('right'), b); }
  $('found-uses').textContent = uses(w.n);
  $('right-label').textContent = mark ? 'Your word' : 'Probably meant';
  $('right-uses').textContent = mark ? `Suggested: ${w.r}` : uses(w.m);
  $('change').textContent = mark ? '' : explain(w);
  $('place').textContent = `${num(at + 1)} of ${num(queue.length)}`;
  $('sentences').replaceChildren(...w.s.map(([form, title, text]) => {
    const p = el('p'), from = el('small', 'From ');
    p.lang = 'gu';
    p.append(...pieces(text, form).map(([t, hit]) => hit ? el('mark', t) : t));
    from.append(el('a', title, { href: 'https://gu.wikipedia.org/wiki/' + encodeURIComponent(title.replaceAll(' ', '_')), target: '_blank', rel: 'noopener' }));
    p.append(from);
    return p;
  }));
  $('forms').hidden = !w.f.length;
  $('forms').textContent = 'Your answer also covers: ' + w.f.map(([x, y, n]) => `${x} for ${y} (${num(n)})`).join(', ');
  $('listed').hidden = !w.inlist;
  $('verdict').value = verdict(w) ? [verdict(w)] : [];
  $('fix-clear').hidden = !mark;
  $('prev').disabled = at === 0;
  $('next').disabled = at === queue.length - 1;
  $('undo').disabled = !history.length;
  $('queue').hidden = !filtered;
  $('queue-text').textContent = `Reviewing ${num(queue.length)} words from your search or filter.`;
}

function drawCount() {
  const n = words.filter(verdict).length;
  $('progress').value = n / words.length * 100;
  $('count').textContent = `${num(n)} of ${num(words.length)} words judged`;
}

function go(i) {
  at = Math.max(0, Math.min(queue.length - 1, i));
  $('fix-value').value = '';
  drawReview();
}

function put(w, v, c) {
  const old = store.get(w.k);
  history.push([w.k, old?.v || null, old?.c || '']);
  store.put(w.k, v, c);
  drawCount();
}

function judge(v) {
  const w = queue[at];
  put(w, v, own(w));
  if (!v) return drawReview();
  // A filtered list goes straight down. The full list looks for the next word with no answer.
  let i = at + 1;
  if (!filtered) {
    i = queue.findIndex((x, j) => j > at && !verdict(x));
    if (i < 0) i = queue.findIndex(x => !verdict(x));
    if (i < 0) i = at;
  }
  go(i);
}

function undo() {
  const last = history.pop();
  if (!last) return;
  store.put(...last);
  let i = queue.findIndex(w => w.k === last[0]);
  if (i < 0) { showAll(); i = queue.findIndex(w => w.k === last[0]); }
  drawCount();
  go(i);
}

function showAll() { queue = words; filtered = false; }

const matching = () => {
  const q = bare(view.q);
  return words.filter(w => (view.kind === 'any' || w.kind === view.kind)
    && (view.answer === 'any' || (verdict(w) || 'none') === view.answer)
    && (!q || [w.w, w.r, own(w), ...w.f.flatMap(f => [f[0], f[1]])].some(x => x.includes(q))));
};

function drawList() {
  const list = matching();
  $('matches').textContent = `${num(list.length)} ${list.length === 1 ? 'word' : 'words'}`;
  $('review-these').disabled = !list.length;
  $('more').hidden = list.length <= view.shown;
  $('rows').replaceChildren(...list.slice(0, view.shown).map(w => {
    const tr = el('tr'), first = el('td'), open = el('button', w.w, { type: 'button', className: 'word-link', lang: 'gu' });
    open.onclick = () => { showAll(); go(words.indexOf(w)); tab('review'); };
    first.append(open);
    tr.append(first, el('td', own(w) || w.r, { lang: 'gu' }), el('td', num(w.n), { className: 'num' }), el('td', LABEL[verdict(w)] || ''));
    return tr;
  }));
}

function table() {
  const rows = [['Word as written', 'Answer', 'Suggested word', "Reader's word", 'Uses as written', 'Uses of suggested word', 'Other forms covered']];
  for (const w of words) if (verdict(w) || own(w)) rows.push([w.w, LABEL[verdict(w)] || 'No answer', w.r, own(w), w.n, w.m, w.f.map(f => `${f[0]} > ${f[1]}`).join('; ')]);
  return rows;
}

function drawReport() {
  const tally = v => words.filter(w => verdict(w) === v).length, rows = table();
  $('totals').replaceChildren(...[...Object.entries(LABEL), [null, 'Not judged yet']].map(([v, name]) => {
    const d = el('div');
    d.append(el('dt', name), el('dd', num(tally(v === 'null' ? null : v))));
    return d;
  }));
  $('report-text').value = rows.length > 1 ? rows.map(r => r.map(cell).join('\t')).join('\n') : 'No words judged yet.';
  $('copy').disabled = rows.length < 2;
  $('download').disabled = rows.length < 2;
  $('report-note').textContent = '';
}

// Saved answers can arrive after the page opens. If the reader has done nothing yet, move on to the first word with no answer.
function arrived() {
  if (!words.length) return;
  if (opened !== null && at === opened && !filtered && !history.length && !$('fix-input').value && verdict(queue[at])) {
    go(Math.max(0, words.findIndex(w => !verdict(w))));
    opened = at;
  }
  draw();
}

function draw() { drawCount(); drawReview(); drawList(); drawReport(); }
function tab(name) { $('tabs').value = name; shown(name); }
function shown(name) { ({ review: drawReview, list: drawList, report: drawReport })[name]?.(); }

function savedState({ state, why, localOk }) {
  $('save').dataset.state = state;
  $('retry').hidden = state !== 'local' || why === 'no-storage' && !window.claude?.use;
  $('save-text').textContent = state === 'local' && !localOk ? 'Not saved. Copy the report before you close this page.' : {
    checking: 'Checking saved answers…', saving: 'Saving…', saved: 'Answers saved', local: 'Saved in this browser only',
  }[state];
}

async function setUpDownload() {
  let save = null;
  if (window.claude?.use) {
    const d = await window.claude.use('downloads');
    if (d) save = file => d.save(file);
  } else {
    save = ({ filename, data }) => {
      const url = URL.createObjectURL(new Blob([data], { type: 'text/csv' }));
      el('a', '', { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }
  if (!save) return;
  $('download').hidden = false;
  btn('download').onclick = async () => {
    try {
      await save({ filename: 'gujarati-misspelling-review.csv', data: '\ufeff' + table().map(r => r.map(cell).join(',')).join('\r\n') });
      $('report-note').textContent = '';
    } catch { $('report-note').textContent = 'The file was not saved. You can copy the report instead.'; }
  };
}

function bind() {
  $('verdict').addEventListener('valuechange', e => {
    const v = [e.detail.value].flat()[0] || null;
    queueMicrotask(() => judge(v));
  });
  btn('prev').onclick = () => at > 0 && go(at - 1);
  btn('next').onclick = () => at < queue.length - 1 && go(at + 1);
  btn('undo').onclick = undo;
  btn('queue-all').onclick = () => { const w = queue[at]; showAll(); go(words.indexOf(w)); };
  btn('retry').onclick = () => store.retry();
  $('fix').onsubmit = e => {
    e.preventDefault();
    const w = queue[at], c = bare($('fix-input').value);
    if (!c) return;
    put(w, verdict(w), c === w.r ? '' : c);
    go(at);
  };
  btn('fix-clear').onclick = () => { const w = queue[at]; put(w, verdict(w), ''); go(at); };
  $('tabs').addEventListener('valuechange', e => { if (e.target === $('tabs')) shown(e.detail.value); });
  const filter = (id, key) => $(id).addEventListener('valuechange', e => { view[key] = e.detail.value ?? 'any'; view.shown = 50; drawList(); });
  $('search-input').addEventListener('input', e => { view.q = e.target.value; view.shown = 50; drawList(); });
  filter('by-answer', 'answer');
  filter('by-kind', 'kind');
  btn('more').onclick = () => { view.shown += 50; drawList(); };
  btn('review-these').onclick = () => { queue = matching(); filtered = queue.length < words.length; go(0); tab('review'); };
  btn('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('report-text').value);
      $('report-note').textContent = 'Copied. Paste it into a sheet or a message.';
    } catch {
      $('report-text').select();
      $('report-note').textContent = 'Copying was blocked. The text is selected, so press Ctrl+C or Cmd+C.';
    }
  };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('tabs').value !== 'review' || e.target.closest?.('input,textarea')) return;
    const act = { 1: () => judge('misspelled'), 2: () => judge('correct'), 3: () => judge('unsure'), n: () => btn('next').click(), p: () => btn('prev').click(), u: undo }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  });
}

async function start(was) {
  try { words = await load(); } catch {
    $('loading').textContent = 'The words could not be loaded. Reload the page to try again.';
    return;
  }
  byKey = new Map(words.map((w, i) => [w.k, i]));
  await Promise.all(['ui-tabs', 'ui-toggle-group', 'ui-progress', 'ui-input', 'ui-select', 'ui-button'].map(t => customElements.whenDefined(t)));
  store = openStore(() => $('app').hidden || arrived(), savedState);
  showAll();
  $('loading').hidden = true;
  $('app').hidden = false;
  bind();
  const first = words.findIndex(w => !verdict(w));
  go(byKey.get(was?.key) ?? Math.max(0, first));
  if (!was?.key) opened = at;
  if (was?.draft) $('fix-value').value = was.draft;
  if (was?.q) { view.q = was.q; $('search').value = was.q; }
  if (was?.tab) tab(was.tab);
  draw();
  setUpDownload();
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ key: queue[at]?.k, tab: $('tabs').value, q: view.q, draft: $('fix-input').value }));
hot?.ready ? hot.ready(start) : start(hot?.data);
