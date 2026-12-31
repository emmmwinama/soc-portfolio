// The law in Malawi for a SOC analyst (Plan > Law in Malawi). The text is in content/law.js.
(function () {
  const { el } = LC.ui;
  LC.screens.law = function () {
    const { body } = LC.app.page('law', []);
    const L = LC.LAW, hist = LC.stats.packs()['attack:' + L.id];
    const pairs = list => el('dl', {}, list.flatMap(([k, ...v]) => [el('dt', {}, k), el('dd', {}, ...v)]));
    body.append(LC.screens.attacks.tabs('law'),
      el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, L.name), el('p', { class: 'muted' }, `${L.note} Checked on ${L.checked}.`))),
      el('section', { class: 'card law' }, el('h2', {}, 'Who to report to'), el('p', {}, L.first),
        pairs(L.reports.map(([when, who, how, url]) => [when, LC.ui.ext(url, who + ' ↗'), el('br', {}), how]))),
      ...L.rules.map(r => el('section', { class: 'card law' },
        el('div', {}, el('h2', {}, LC.ui.ext(r.url, r.name + ' ↗')), el('p', { class: 'muted small' }, r.status)), pairs(r.points))),
      el('section', { class: 'card law' }, el('h2', {}, 'What may change'), el('ul', { class: 'gone' }, L.coming.map(t => el('li', {}, t)))),
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => LC.app.play(LC.packs.attackQuiz(L.id)) }, `Quiz, ${LC.QUESTIONS[L.quiz].length} questions`),
        hist && hist.total ? el('span', { class: 'muted' }, `${Math.round(hist.right / hist.total * 100)}% right so far`) : null),
      LC.notes.editor(L.id, 'Which of these apply where you work, and who is your legal contact?'));
  };
})();
