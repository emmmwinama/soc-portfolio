// Spaced repetition (Leitner boxes), shared by flashcards, quizzes and log drills.
// A correct answer moves an item up a box; a miss sends it back to box 1.
// Schedule entry: { b: box 1-6, due: epochMs, n: times seen, l: lapses }
window.LC = window.LC || {};

LC.srs = (function () {
  const INTERVAL_DAYS = [0, 0, 1, 3, 7, 16, 35];   // index = box
  const MAX_BOX = 6;
  const DAY = 86400000;

  function entry(id) { return LC.store.get('srs')[id] || null; }
  function isDue(id, now) { const e = entry(id); return !!e && e.due <= (now || Date.now()); }
  function isNew(id) { return !entry(id); }
  function box(id) { const e = entry(id); return e ? e.b : 0; }

  // grade: 1 = missed, 2 = hesitated (same box), 3 = knew it
  function grade(id, g) {
    const now = Date.now();
    const e = Object.assign({ b: 1, due: now, n: 0, l: 0 }, entry(id));
    e.n += 1;
    if (g === 1) { e.b = 1; e.l += 1; e.due = now; }
    else if (g === 2) { e.due = now + INTERVAL_DAYS[Math.max(e.b, 2)] * DAY; }
    else { e.b = Math.min(MAX_BOX, e.b + 1); e.due = now + INTERVAL_DAYS[e.b] * DAY; }
    LC.store.update('srs', s => Object.assign({}, s, { [id]: e }));
    return e;
  }

  // Due items first (shuffled), then up to `fresh` new ones.
  function queue(ids, fresh) {
    const now = Date.now();
    const due = LC.ui.shuffle(ids.filter(id => isDue(id, now)));
    const neu = LC.ui.shuffle(ids.filter(isNew)).slice(0, fresh == null ? 15 : fresh);
    return due.concat(neu);
  }
  function counts(ids) {
    const now = Date.now();
    return { due: ids.filter(id => isDue(id, now)).length, fresh: ids.filter(isNew).length, mastered: ids.filter(id => box(id) >= 4).length, total: ids.length };
  }
  function nextBoxLabel(id) { return 'box ' + Math.min(MAX_BOX, Math.max(1, box(id)) + 1); }

  return { entry, isDue, isNew, box, grade, queue, counts, nextBoxLabel, INTERVAL_DAYS };
})();
