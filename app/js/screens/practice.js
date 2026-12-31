// Practice library: due review, log drills, and every deck as flashcards or a quiz.
(function () {
  const { el } = LC.ui;

  LC.screens.practice = function () {
    const { body } = LC.app.page('practice');
    const all = LC.catalog.allCards();
    const c = LC.srs.counts(all.map(x => x.id));
    const drills = LC.catalog.drills();

    body.append(el('div', { class: 'page-head' },
      el('div', {}, el('h1', {}, 'Practice'),
        el('p', { class: 'muted' }, `A few minutes a day is enough. Cards you get right come back later and later; cards you miss come back today. ${c.mastered} of ${c.total} cards learned so far.`)),
      LC.screens.maker ? el('button', { class: 'btn', type: 'button', onclick: () => LC.screens.maker() }, '+ Make your own cards') : null));

    // One clear thing to start with: due cards if there are any, otherwise log drills.
    const d = LC.srs.counts(drills.map(x => x.sid));
    const review = { title: c.due ? `Review ${LC.ui.plural(c.due, 'due card')}` : 'No cards due', text: c.due ? 'From all your decks. Do these first.' : 'Pick a deck below to learn some new ones.', label: 'Start review', off: !c.due, go: () => LC.app.play(LC.packs.review()) };
    const drill = { title: 'Log drills', text: `Read raw logs and decide what happened. ${d.due} due, ${d.fresh} new.`, label: 'Start drills', go: () => LC.app.play(LC.packs.drills()) };
    const both = c.due || !drills.length ? [review, drill] : [drill, review];
    body.append(el('section', { class: 'pair' }, both.filter(x => x !== drill || drills.length).map((x, i) => el('article', { class: i ? 'lead quiet' : 'lead' },
      el('h2', {}, x.title), el('p', { class: 'muted' }, x.text),
      x.off ? null : el('div', { class: 'row' }, el('button', { class: 'btn' + (i ? '' : ' primary'), type: 'button', onclick: x.go }, x.label))))));

    body.append(el('section', {}, el('h2', {}, 'Decks'),
      el('div', { class: 'decks' }, LC.catalog.decks().map(deck => {
        const k = LC.srs.counts(LC.catalog.cardsOf(deck).map(x => x.id));
        const hist = LC.stats.packs()['quiz:' + deck.id];
        return el('article', { class: 'deck' },
          el('div', {}, el('h3', {}, deck.name),
            el('p', { class: 'small muted' }, [`${k.mastered} of ${k.total} learned`, k.due ? `${k.due} due` : '', hist && hist.total ? `quiz ${Math.round((hist.right / hist.total) * 100)}%` : ''].filter(Boolean).join(' · '))),
          LC.ui.bar((k.mastered / Math.max(1, k.total)) * 100),
          el('div', { class: 'deck-go' },
            el('button', { class: 'btn small', type: 'button', 'aria-label': 'Flashcards: ' + deck.name, onclick: () => LC.app.play(LC.packs.deckCards(deck.id)) }, 'Flashcards'),
            el('button', { class: 'btn small', type: 'button', 'aria-label': 'Quiz: ' + deck.name, disabled: k.total < 4, onclick: () => LC.app.play(LC.packs.deckQuiz(deck.id)) }, 'Quiz')));
      }))));
    body.append(el('section', {}, el('h2', {}, 'Practice exams'),
      el('p', { class: 'muted' }, 'Mixed questions in the style of certificate exams, with a score for each topic.'),
      el('div', { class: 'row' }, LC.CERTS.flatMap(g => g.certs).filter(x => x.exam).map(x =>
        el('button', { class: 'btn', type: 'button', onclick: () => LC.app.play(LC.packs.exam(x.id)) }, x.name)))));
    body.append(el('p', { class: 'fine' }, 'Keys: Space flips a card or moves on, 1–3 rate a card, 1–4 pick a quiz answer.'));
  };
})();
