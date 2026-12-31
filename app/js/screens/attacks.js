// The attack track: how attacks work, where to practise legally, the traces they leave and how to stop them.
// It sits beside the main plan (Plan > Attack track). Status and notes are saved with plan progress.
(function () {
  const { el } = LC.ui;
  const LABELS = { undefined: 'To do', doing: 'In progress', done: 'Done' };
  let open = null;             // id of the open module; null = pick one, '' = all closed

  LC.screens.attacks = function (focusId) {
    if (focusId) open = focusId;
    const { body } = LC.app.page('attacks', [focusId]);
    const progress = LC.store.get('progress');
    const done = LC.ATTACKS.filter(m => progress[m.id] === 'done').length;
    if (open === null) open = (LC.ATTACKS.find(m => progress[m.id] !== 'done') || LC.ATTACKS[0]).id;

    body.append(LC.screens.attacks.tabs('attacks'),
      el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Attack track'),
        el('p', { class: 'muted' }, `You defend better when you know how attacks are carried out. Each module goes with a block of your plan and takes about three extra hours. ${done} of ${LC.ATTACKS.length} done.`))),
      el('section', { class: 'card' }, el('h2', {}, 'Stay legal'), el('ul', { class: 'gone' }, LC.ATTACK_RULES.map(r => el('li', {}, r))),
        el('p', {}, el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.law() }, 'The law in Malawi, and who to report to'))),
      el('section', { class: 'shelf' }, LC.ATTACKS.map((m, i) => row(m, i + 1, progress[m.id]))));
    if (focusId) { const r = document.getElementById(focusId); if (r) r.scrollIntoView({ block: 'start' }); }
  };

  // Switch between the main plan and this track. Shown on all three screens.
  LC.screens.attacks.tabs = function (on) {
    const tab = (id, label, go) => el('button', { class: 'seg-btn', type: 'button', 'aria-pressed': String(on === id), onclick: go }, label);
    return el('div', { class: 'seg cert-tabs', role: 'group', 'aria-label': 'Show' },
      tab('plan', 'SOC plan', () => LC.screens.plan()), tab('attacks', 'Attack track', () => LC.screens.attacks()), tab('law', 'Law in Malawi', () => LC.screens.law()));
  };

  function row(m, n, st) {
    const redraw = () => { const y = window.scrollY; LC.screens.attacks(); window.scrollTo(0, y); };
    const block = LC.catalog.blocks().find(b => b.focus === m.block);
    const hist = LC.stats.packs()['attack:' + m.id];
    const part = (title, ...kids) => el('section', {}, el('h4', {}, title), ...kids);
    const list = items => el('ul', { class: 'gone' }, items.map(x => el('li', {}, x)));
    const isOpen = open === m.id;
    return el('article', { class: 'book cert', id: m.id, 'data-s': st || null },
      LC.ui.statusButton(st, LABELS, m.name, nx => {
        LC.store.update('progress', p => { const x = Object.assign({}, p); if (nx) x[m.id] = nx; else delete x[m.id]; return x; });
        redraw();
      }),
      el('div', { class: 'book-body' },
        el('h3', { class: 'book-title' }, el('button', { class: 'attack-name', type: 'button', 'aria-expanded': String(isOpen), onclick: () => { open = isOpen ? '' : m.id; redraw(); } }, `${n}. ${m.name}`)),
        el('div', { class: 'muted small' }, block ? `Weeks ${block.weekFrom}–${block.weekTo}, with "${m.block}"` : ''),
        isOpen ? el('div', { class: 'attack-body' },
          part('How it works', el('p', {}, m.how)),
          part('Practise', list(m.practise.map(([t, u, why]) => [u ? LC.ui.ext(u, t + ' ↗') : el('b', {}, t), ': ' + why]))),
          part('What it leaves behind', list(m.traces)),
          part('How to stop it', list(m.stop)),
          m.law ? part('The law in Malawi', el('p', {}, m.law)) : null,
          m.read.length ? part('Read', list(m.read.map(([id, what]) => { const b = LC.catalog.book(id); return [LC.ui.ext(b.pdf || LC.catalog.bookLink(b), b.title + ' ↗'), ': ' + what]; }))) : null,
          m.more ? part('Go deeper (optional, mostly paid books)', list(m.more.map(([id, what]) => [el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.library(id) }, LC.catalog.book(id).title), ': ' + what]))) : null,
          m.attck.length ? part('ATT&CK techniques', el('p', { class: 'row' }, m.attck.map(t => LC.ui.ext('https://attack.mitre.org/techniques/' + t.replace('.', '/') + '/', t, 'mono')))) : null,
          part('Finish with', el('p', {}, m.finish)),
          el('div', { class: 'row' },
            el('button', { class: 'btn primary', type: 'button', onclick: () => LC.app.play(LC.packs.attackQuiz(m.id)) }, `Quiz, ${LC.QUESTIONS[m.quiz].length} questions`),
            m.decks.map(LC.catalog.deck).filter(Boolean).map(d => el('button', { class: 'btn', type: 'button', onclick: () => LC.app.play(LC.packs.deckCards(d.id)) }, 'Flashcards: ' + d.name)),
            hist && hist.total ? el('span', { class: 'muted' }, `${Math.round(hist.right / hist.total * 100)}% right so far`) : null),
          LC.notes.editor(m.id, 'What would this look like in the logs you have?')) : null));
  }
})();
