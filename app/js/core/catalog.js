// Reads the content files (content/*.js) and your own cards into one shape the screens can use.
window.LC = window.LC || {};

LC.catalog = (function () {
  const { slug } = LC.ui;

  // ---------- plan ----------
  // Starting point and pacing (Settings / welcome card):
  //   level   'beginner' adds Stage 0 and moves everything else back 3 months; 'basics' starts at Stage 1.
  //           Saved data from before this setting existed counts as 'basics'.
  //   months  how long you want the whole plan to take: 12, 18 or 24.
  function level() { return LC.store.settings().level === 'beginner' ? 'beginner' : 'basics'; }
  function planLength() { const m = Number(LC.store.settings().months); return [12, 18, 24].includes(m) ? m : 12; }

  let stageCache = { key: null, list: [] };
  // Stage objects with from/to stretched to your plan length and a readable "when". Cached so every screen
  // gets the same objects (the planner compares stages by identity).
  function stages() {
    const key = level() + '|' + planLength();
    if (stageCache.key === key) return stageCache.list;
    const beginner = level() === 'beginner';
    const shift = beginner ? 3 : 0;
    const base = 12 + shift;                        // length of the unscaled timeline
    const f = planLength() / base;
    const list = (LC.STAGES || []).filter(s => beginner || !s.beginner).map(s => {
      const rawFrom = s.allYear || s.beginner ? s.from : s.from + shift;
      const rawTo = s.allYear ? base : s.beginner ? s.to : s.to + shift;
      const from = Math.max(1, Math.floor((rawFrom - 1) * f) + 1), to = Math.max(from, Math.round(rawTo * f));
      const when = s.allYear ? 'All the way through' : `Months ${from}–${to}` + (s.note ? ` · ${s.note}` : '');
      return Object.assign({}, s, { from, to, when });
    });
    stageCache = { key, list };
    return list;
  }
  function tasks() { return stages().flatMap(s => s.items.map(([id, title, url, tag]) => ({ id, title, url, tag, stage: s }))); }
  function task(id) { return tasks().find(t => t.id === id) || null; }
  function taskStatus(id) { return LC.store.get('progress')[id]; }

  // Month of the 12-month plan, counted from the start date in Settings (null if not set).
  function planMonth() {
    const sd = LC.store.settings().startDate;
    if (!sd) return null;
    const start = new Date(sd + 'T00:00:00');
    if (isNaN(start)) return null;
    const now = new Date();
    const m = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + (now.getDate() >= start.getDate() ? 1 : 0);
    return Math.max(1, m);
  }
  // Stages that cover a month (the portfolio stage runs all year, so it's excluded from "now").
  function currentStages() {
    const m = planMonth();
    if (!m) return [];
    return stages().filter(s => !s.allYear && m >= s.from && m <= s.to);
  }

  // ---------- execution plan (content/blocks.js) ----------
  // Blocks with their start and end dates, spread evenly over the plan length. Dates are null until a start date is set.
  function blocks() {
    const list = (LC.BLOCKS || []).filter(b => level() === 'beginner' || !b.beginner);
    const sd = LC.store.settings().startDate;
    const start = sd ? new Date(sd + 'T00:00:00') : null;
    const days = planLength() * 365 / 12, at = i => { const d = new Date(start); d.setDate(d.getDate() + Math.round(days * i / list.length)); return d; };
    const weeks = i => Math.round(days / 7 * i / list.length);
    return list.map((b, i) => Object.assign({}, b, { n: i + 1, of: list.length, weekFrom: weeks(i) + 1, weekTo: Math.max(weeks(i) + 1, weeks(i + 1)),
      from: start ? at(i) : null, to: start ? new Date(at(i + 1).getTime() - 1) : null }));
  }
  // The block for today: before the start date it is the first one, after the end the last.
  function currentBlock() {
    const list = blocks(), now = new Date();
    if (!list.length || !list[0].from) return list[0] || null;
    return list.find(b => now <= b.to) || list[list.length - 1];
  }
  function tool(id) {
    const t = (LC.TOOLBOX || []).flatMap(g => g.tools).find(x => x[0] === id);
    return t ? { id: t[0], name: t[1], url: t[2], why: t[3] } : null;
  }

  function cert(id) { return (LC.CERTS || []).flatMap(g => g.certs).find(c => c.id === id) || null; }

  // ---------- books ----------
  function books() {
    return (LC.SHELVES || []).flatMap(sh => sh.books.map(([id, title, author, ed, url, why, flags, pdf]) =>
      ({ id, title, author, ed, url, why, pdf: pdf || '', free: flags.includes('free'), core: flags.includes('core'), shelf: sh })));
  }
  function book(id) { return books().find(b => b.id === id) || null; }
  function bookStatus(id) { return LC.store.get('books')[id]; }
  function bookLink(b) { return b.url || `https://search.worldcat.org/search?q=${encodeURIComponent(b.title + ' ' + b.author.split(/[,&]/)[0])}`; }

  // ---------- cards ----------
  function decks() {
    const list = (LC.DECKS || []).map(d => ({ id: d.id, name: d.name, mono: d.mono, builtin: true, cards: d.cards }));
    const mine = LC.store.get('cards');
    if (mine.length) list.push({ id: 'mine', name: 'My cards', mono: false, builtin: false, cards: mine.map(c => [c.front, c.back, c.note || '']) });
    return list;
  }
  function cardsOf(deck) { return deck.cards.map(([front, back, note]) => ({ id: deck.id + ':' + slug(front), deck: deck.id, deckName: deck.name, mono: deck.mono, front, back, note })); }
  function allCards() { return decks().flatMap(cardsOf); }
  function deck(id) { return decks().find(d => d.id === id) || null; }

  // ---------- log drills (content/drills.js) ----------
  function drills() { return (LC.DRILLS || []).map(d => Object.assign({ sid: 'drill:' + d.id }, d)); }

  return { level, planLength, stages, tasks, task, taskStatus, planMonth, currentStages, blocks, currentBlock, tool, cert, books, book, bookStatus, bookLink, decks, deck, cardsOf, allCards, drills };
})();
