// Progress: study time (12-week calendar, weekly hours against your goal), plan and reading progress,
// practice accuracy, and the study history with export.
(function () {
  const { el } = LC.ui;

  // Plan, reading, practice and labs as simple progress bars.
  function progressRows(body) {
    const tasks = LC.catalog.tasks(), prog = LC.store.get('progress');
    const books = LC.catalog.books(), bs = LC.store.get('books');
    const cards = LC.srs.counts(LC.catalog.allCards().map(c => c.id));
    const labs = LC.store.get('lablog').length;
    const row = (label, n, of, sub) => el('div', { class: 'prog-row' }, el('span', {}, label), LC.ui.bar((n / Math.max(1, of)) * 100), el('span', { class: 'mono small' }, `${n}/${of}`), el('span', { class: 'muted small' }, sub || ''));
    body.append(el('section', { class: 'card' }, el('h2', {}, 'Where you are'),
      row('Plan tasks done', tasks.filter(t => prog[t.id] === 'done').length, tasks.length),
      row('Books read', books.filter(b => bs[b.id] === 'done').length, books.length),
      row('Cards learned', cards.mastered, cards.total, 'right 3+ times in a row'),
      row('Labs logged', Math.min(labs, 25), 25, labs > 25 ? `${labs} logged` : 'goal: 25')));
  }

  LC.screens.progress = function () {
    const { body } = LC.app.page('progress');
    const s = LC.store.settings();
    const recs = LC.stats.all();
    const total = recs.reduce((a, r) => a + (r.s || 0), 0);

    body.append(el('div', { class: 'page-head' },
      el('div', {}, el('h1', {}, 'Progress'), el('p', { class: 'muted' }, `${LC.ui.fmtMins(total)} studied in total · ${LC.ui.plural(LC.stats.streak(), 'day')} streak`)),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: () => LC.logStudy(() => LC.screens.progress()) }, '+ Log study time'),
        el('button', { class: 'btn', type: 'button', disabled: !recs.length, onclick: () => LC.ui.download(`soc-path-history-${LC.ui.dayKey(Date.now())}.csv`, LC.stats.toCSV(), 'text/csv') }, 'Download CSV'))));

    // Nothing recorded yet: one friendly card instead of a page of empty charts.
    if (!recs.length) {
      body.append(el('section', { class: 'card empty' },
        el('h2', {}, 'Your charts start with your first session'),
        el('p', { class: 'muted' }, 'Practice sessions log their time automatically. For reading, labs and courses, use "Log study time". After a few days you will see your study calendar, hours per week and accuracy here.'),
        el('div', { class: 'row' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => LC.screens.practice() }, 'Start practising'),
          el('button', { class: 'btn', type: 'button', onclick: () => LC.logStudy(() => LC.screens.progress()) }, 'Log study time'))));
    }
    if (!recs.length) { progressRows(body); return; }

    // 12-week calendar heatmap
    const cal = LC.stats.calendar(12);
    const goal = (s.dailyGoal || 45) * 60;
    const level = secs => (secs <= 0 ? '' : secs >= goal ? 'h4' : secs >= goal * 0.66 ? 'h3' : secs >= goal * 0.33 ? 'h2' : 'h1');
    const weeksCols = [];
    for (let w = 0; w < 12; w++) weeksCols.push(cal.slice(w * 7, w * 7 + 7));
    body.append(el('section', { class: 'card' },
      el('div', { class: 'section-head' }, el('h2', {}, 'Last 12 weeks'), el('span', { class: 'muted small' }, `Darker = closer to your ${s.dailyGoal}-minute daily goal`)),
      el('div', { class: 'scroll-x' }, el('div', { class: 'heat' },
        el('div', { class: 'heat-days', 'aria-hidden': 'true' }, ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map(d => el('span', {}, d))),
        weeksCols.map(col => el('div', { class: 'heat-col' }, col.map(d => el('span', {
          class: 'heat-cell ' + (d.future ? 'future' : level(d.secs)),
          title: `${d.date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.future ? '' : LC.ui.fmtMins(d.secs)}`
        })))))),
      el('div', { class: 'legend' }, el('span', {}, 'Less'), ['', 'h1', 'h2', 'h3', 'h4'].map(c => el('i', { class: 'heat-cell ' + c })), el('span', {}, 'More'))));

    // Weekly hours, last 8 weeks
    const weeks = LC.stats.weekly(8);
    const max = Math.max(60 * 60, ...weeks.map(w => w.secs));
    const weeklyGoalSecs = goal * (s.weeklyGoal || 6);
    body.append(el('section', { class: 'card' },
      el('div', { class: 'section-head' }, el('h2', {}, 'Hours per week'),
        el('span', { class: 'muted small' }, `Goal: ${LC.ui.fmtMins(weeklyGoalSecs)} (${s.weeklyGoal} days × ${s.dailyGoal} min)`)),
      el('div', { class: 'bars', role: 'img', 'aria-label': 'Study hours per week for the last 8 weeks' },
        weeks.map(w => el('div', { class: 'bar-col' },
          el('span', { class: 'bar-val mono' }, (w.secs / 3600).toFixed(1) + 'h'),
          el('div', { class: 'bar-track' }, el('div', { class: 'bar-v' + (w.secs >= weeklyGoalSecs ? ' met' : ''), style: { height: Math.round((w.secs / max) * 100) + '%' } })),
          el('span', { class: 'bar-lbl mono' }, w.week.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })))))));

    progressRows(body);

    const packs = LC.stats.packs();
    const deckRows = LC.catalog.decks().map(d => ({ d, q: packs['quiz:' + d.id], c: packs['cards:' + d.id] })).filter(x => x.q || x.c);
    if (deckRows.length) {
      body.append(el('section', { class: 'card' }, el('h2', {}, 'Practice accuracy'),
        el('table', { class: 'table' }, el('thead', {}, el('tr', {}, el('th', {}, 'Deck'), el('th', {}, 'Flashcards'), el('th', {}, 'Quiz'))),
          el('tbody', {}, deckRows.map(({ d, q, c }) => el('tr', {}, el('td', {}, d.name),
            el('td', { class: 'mono' }, c && c.total ? `${Math.round((c.right / c.total) * 100)}% · ${c.sessions}×` : '–'),
            el('td', { class: 'mono' }, q && q.total ? `${Math.round((q.right / q.total) * 100)}% · ${q.sessions}×` : '–')))))));
    }

    // History
    body.append(el('section', { class: 'card' }, el('h2', {}, 'History'),
      recs.length ? el('ul', { class: 'activity' }, recs.slice(-25).reverse().map(r => el('li', {},
        el('span', { class: 'mono muted' }, new Date(r.t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
        el('span', {}, r.k === 'study' ? r.x || 'Study' : ({ cards: 'Flashcards', quiz: 'Quiz', drill: 'Log drills' }[r.k] || r.k) + (r.r + r.w ? ` · ${r.r}/${r.r + r.w}` : '')),
        el('span', { class: 'muted' }, LC.ui.fmtMins(r.s)),
        el('button', { class: 'link-btn danger', type: 'button', 'aria-label': 'Remove this entry', onclick: async () => {
          if (await LC.ui.confirmBox('Remove this entry?', 'Its study time is removed from your totals.', 'Remove')) { LC.stats.remove(r.t); LC.screens.progress(); }
        } }, 'Remove'))))
        : el('p', { class: 'muted' }, 'Nothing yet. Practice sessions log their time automatically; log reading and labs with "Log study time".')));
  };
})();
