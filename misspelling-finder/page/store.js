// Keeps every answer in this browser at once, then in the page's shared storage when there is one.
// An answer is {v: verdict or null, c: the reader's own word or '', t: when}. The newest one wins.
// Storage: reviews/<reader>/parts/p0…p15, each {marks: {group key: answer}}. Undo writes v: null, never a delete.
const LOCAL = 'gu-misspelling-review-v1', PARTS = 16, PAUSE = 500;
const part = key => { let h = 0; for (const c of key) h = (h * 31 + c.codePointAt(0)) >>> 0; return 'p' + h % PARTS; };
const valid = m => m && typeof m === 'object' && Number.isFinite(m.t) && [null, 'misspelled', 'correct', 'unsure'].includes(m.v) && typeof m.c === 'string';

export function openStore(onchange, onstate) {
  let marks = {}, saved = {}, parts = new Set(), room = null, ready = false, busy = false, timer = 0, localOk = true;
  const newer = (a, b) => valid(a) && (!b || a.t > b.t);

  const readLocal = () => {
    try {
      for (const [k, m] of Object.entries(JSON.parse(localStorage.getItem(LOCAL) || '{}'))) if (newer(m, marks[k])) marks[k] = m;
    } catch { localOk = false; }
  };
  const writeLocal = () => {
    readLocal(); // another tab may have added answers
    try { localStorage.setItem(LOCAL, JSON.stringify(marks)); localOk = true; } catch { localOk = false; }
  };
  const unsaved = () => Object.keys(marks).filter(k => newer(marks[k], saved[k]));
  const say = (state, why) => onstate({ state, why, localOk });

  async function flush() {
    if (!ready || busy) return;
    const keys = unsaved();
    if (!keys.length) return say('saved');
    busy = true;
    say('saving');
    try {
      const byPart = Map.groupBy ? Map.groupBy(keys, part) : keys.reduce((m, k) => m.set(part(k), [...m.get(part(k)) || [], k]), new Map());
      for (const [id, ks] of byPart) {
        const sent = Object.fromEntries(ks.map(k => [k, { ...marks[k] }]));
        // update merges into the marks already there; set would replace them
        await room.doc(id)[parts.has(id) ? 'update' : 'set']({ marks: sent });
        parts.add(id);
        Object.assign(saved, sent);
      }
      busy = false;
      flush();
    } catch (e) {
      busy = false;
      say('local', e?.code || 'error');
    }
  }

  async function connect() {
    say('checking');
    try {
      const claude = window.claude;
      if (!claude?.use) return say('local', 'no-storage');
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = await user?.id();
      if (!db || !id) return say('local', 'no-storage');
      room = db.collection(`reviews/${id}/parts`);
      const slow = setTimeout(() => ready || say('local', 'slow'), 10000);
      room.onSnapshot(snap => {
        let changed = false;
        for (const d of snap.docs) {
          for (const [k, m] of Object.entries(d.data()?.marks || {})) {
            if (!snap.metadata.fromCache && !d.metadata?.hasPendingWrites && newer(m, saved[k])) saved[k] = m;
            if (newer(m, marks[k])) { marks[k] = { v: m.v, c: m.c, t: m.t }; changed = true; }
          }
          if (!snap.metadata.fromCache) parts.add(d.id);
        }
        if (changed) { writeLocal(); onchange(); }
        if (!snap.metadata.fromCache && !ready) { clearTimeout(slow); ready = true; flush(); }
      }, e => { clearTimeout(slow); ready = false; room = null; say('local', e?.code || 'error'); });
    } catch (e) { say('local', e?.code || 'error'); }
  }

  readLocal();
  addEventListener('storage', e => { if (e.key === LOCAL) { readLocal(); onchange(); } });
  connect();
  return {
    get: k => marks[k],
    put(k, v, c) {
      marks[k] = { v, c, t: Math.max(Date.now(), (marks[k]?.t || 0) + 1) };
      writeLocal();
      if (!ready) return say('local', 'no-storage');
      say('saving');
      clearTimeout(timer);
      timer = setTimeout(flush, PAUSE);
    },
    retry: () => ready ? flush() : room ? say('checking') : connect(), // a live listener keeps trying by itself
  };
}
