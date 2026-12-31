// Certificates: what is free to earn, what is free to prepare for, and practice exams. Status is saved with plan progress.
(function () {
  const { el } = LC.ui;
  const LABEL = { undefined: 'Not started', doing: 'Working on it', done: 'Earned' };

  let view = 'free';          // which group is on show

  LC.screens.certs = function (focusId) {
    if (focusId) view = (LC.CERTS.find(g => g.certs.some(c => c.id === focusId)) || { group: view }).group;
    const { body } = LC.app.page('certs', [focusId]);
    const progress = LC.store.get('progress'), level = LC.catalog.level();
    const show = c => !c.level || c.level === level || progress[c.id];
    const all = LC.CERTS.flatMap(g => g.certs).filter(show);
    const earned = all.filter(c => progress[c.id] === 'done').length;

    body.append(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Certificates'),
      el('p', { class: 'muted' }, (earned ? `${earned} earned so far. ` : '') + `Which certificates are worth your time, what they cost and how to prepare. Checked on ${LC.CERTS_CHECKED}; offers change, so look again before you commit.`))));
    body.append(el('div', { class: 'seg cert-tabs', role: 'group', 'aria-label': 'Show' }, LC.CERTS.map(g =>
      el('button', { class: 'seg-btn', type: 'button', 'aria-pressed': String(view === g.group), onclick: () => { view = g.group; LC.screens.certs(); } }, `${g.tab} (${g.certs.filter(show).length})`))));

    LC.CERTS.filter(g => g.group === view).forEach(g => body.append(el('section', { class: 'shelf' },
      el('header', { class: 'shelf-head' }, el('h2', {}, g.name), el('p', { class: 'muted' }, g.blurb)),
      g.certs.filter(show).map(c => row(c, progress[c.id])))));

    body.append(el('section', {}, el('h2', {}, 'Closed, replaced or renamed'),
      el('p', { class: 'muted' }, 'Many websites still show the old information.'),
      el('ul', { class: 'gone' }, LC.CERTS_GONE.map(x => el('li', {}, x)))));

    if (focusId) { const r = document.getElementById('cert-' + focusId); if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); } }
  };

  function row(c, st) {
    const hist = LC.stats.packs()['exam:' + c.id];
    const jump = (label, go) => el('button', { class: 'link-btn', type: 'button', onclick: go }, label);
    const prep = [
      ...(c.links || []).map(([t, u]) => LC.ui.ext(u, t + ' ↗')),
      ...(c.prep || []).map(LC.catalog.task).filter(Boolean).map(t => jump('Plan: ' + t.title, () => LC.screens.plan(t.id))),
      ...(c.decks || []).map(id => LC.catalog.deck(id)).filter(Boolean).map(d => jump('Flashcards: ' + d.name, () => LC.app.play(LC.packs.deckCards(d.id)))),
      ...(c.books || []).map(LC.catalog.book).filter(Boolean).map(b => jump((b.free ? 'Free book: ' : 'Paid book: ') + b.title, () => LC.screens.library(b.id)))
    ];
    return el('article', { class: 'book cert', id: 'cert-' + c.id, 'data-s': st || null },
      LC.ui.statusButton(st, LABEL, c.name, nx => {
        LC.store.update('progress', p => { const n = Object.assign({}, p); if (nx) n[c.id] = nx; else delete n[c.id]; return n; });
        const y = window.scrollY; LC.screens.certs(); window.scrollTo(0, y);
      }),
      el('div', { class: 'book-body' },
        el('h3', { class: 'book-title' }, LC.ui.ext(c.url, c.name)),
        el('div', { class: 'muted small' }, [c.by, c.cost, c.when].join(' · ')),
        el('p', { class: 'book-why' }, c.why),
        el('p', { class: 'book-why' }, el('b', {}, 'What it takes: '), c.need),
        c.exam ? el('div', { class: 'row' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => LC.app.play(LC.packs.exam(c.id)) }, `Practice exam, ${c.exam.count} questions`),
          hist && hist.total ? el('span', { class: 'muted' }, `${Math.round(hist.right / hist.total * 100)}% right over ${LC.ui.plural(hist.sessions, 'try', 'tries')}`) : null) : null,
        prep.length || c.exam ? el('details', { class: 'task-more' }, el('summary', {}, 'How to prepare'),
          c.exam ? el('div', { class: 'domains' }, c.exam.domains.map(([name, w]) => [el('span', {}, name), c.exam.even ? el('span', {}) : LC.ui.bar(w), el('span', { class: 'mono' }, c.exam.even ? '' : w + '%')]), el('p', { class: 'muted small' }, c.exam.note)) : null,
          el('ul', { class: 'prep' }, prep.map(p => el('li', {}, p)))) : null));
  }
})();
