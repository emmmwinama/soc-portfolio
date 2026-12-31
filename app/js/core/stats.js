// Study history. One record per finished practice session or logged study block:
//   { t: epochMs, k: kind, p: packId, s: seconds, r: right, w: wrong, x: what (study blocks) }
// kind: 'cards' | 'quiz' | 'drill' | 'study'
// Keys are short on purpose: the whole history has to fit one synced document.
window.LC = window.LC || {};

LC.stats = (function () {
  const MAX = 2000;
  const DAY = 86400000;
  const { dayKey } = LC.ui;

  function all() { return LC.store.get('records'); }
  function record(r) {
    const rec = Object.assign({ t: Date.now() }, r);
    LC.store.update('records', list => list.concat([rec]).slice(-MAX));
    return rec;
  }
  function remove(t) { LC.store.update('records', list => list.filter(r => r.t !== t)); }

  function secsByDay() {
    const out = {};
    all().forEach(r => { const k = dayKey(r.t); out[k] = (out[k] || 0) + (r.s || 0); });
    return out;
  }
  function secsToday() { return secsByDay()[dayKey(Date.now())] || 0; }
  function mondayOf(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function secsThisWeek() {
    const from = mondayOf(new Date()).getTime();
    return all().filter(r => r.t >= from).reduce((a, r) => a + (r.s || 0), 0);
  }
  function daysThisWeek() {
    const from = mondayOf(new Date()).getTime();
    return new Set(all().filter(r => r.t >= from && r.s > 0).map(r => dayKey(r.t))).size;
  }

  // Consecutive days with any study. Today not done yet doesn't break the streak.
  function streak() {
    const days = new Set(all().filter(r => r.s > 0).map(r => dayKey(r.t)));
    let n = 0;
    const d = new Date();
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // Minutes per day for the last `weeks` weeks, Monday-first columns: [{ key, date, secs }]
  function calendar(weeks) {
    const map = secsByDay();
    const start = mondayOf(new Date(Date.now() - (weeks - 1) * 7 * DAY));
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const d = new Date(start.getTime() + i * DAY);
      const k = dayKey(d);
      return { key: k, date: d, secs: map[k] || 0, future: d > new Date() };
    });
  }
  // Minutes per week for the last n weeks, oldest first: [{ week: Date, secs }]
  function weekly(n) {
    const out = [];
    const mon = mondayOf(new Date());
    for (let i = n - 1; i >= 0; i--) {
      const a = mon.getTime() - i * 7 * DAY, b = a + 7 * DAY;
      out.push({ week: new Date(a), secs: all().filter(r => r.t >= a && r.t < b).reduce((s, r) => s + (r.s || 0), 0) });
    }
    return out;
  }
  // Accuracy per practice pack: { packId: { right, total, sessions, last } }
  function packs() {
    const out = {};
    all().forEach(r => {
      if (!r.p) return;
      const o = out[r.p] || (out[r.p] = { right: 0, total: 0, sessions: 0, last: 0 });
      o.right += r.r || 0; o.total += (r.r || 0) + (r.w || 0); o.sessions++; o.last = Math.max(o.last, r.t);
    });
    return out;
  }

  function toCSV() {
    const head = ['date', 'time', 'kind', 'pack', 'minutes', 'right', 'wrong', 'what'];
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [head.join(',')].concat(all().map(r => {
      const d = new Date(r.t);
      return [dayKey(r.t), d.toTimeString().slice(0, 5), r.k, r.p || '', Math.round((r.s || 0) / 60), r.r || 0, r.w || 0, r.x || ''].map(q).join(',');
    })).join('\n');
  }

  return { all, record, remove, secsByDay, secsToday, secsThisWeek, daysThisWeek, streak, calendar, weekly, packs, toCSV, mondayOf };
})();
