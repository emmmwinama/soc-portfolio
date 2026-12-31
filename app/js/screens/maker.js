// Make your own flashcards. They form the "My cards" deck and share the same review schedule.
(function () {
  const { el } = LC.ui;

  LC.screens.maker = function () {
    const { body } = LC.app.page('maker');
    const cards = LC.store.get('cards');
    const front = el('input', { type: 'text', id: 'mk-front', maxlength: 200, placeholder: 'e.g. Event ID 4740' });
    const back = el('input', { type: 'text', id: 'mk-back', maxlength: 300, placeholder: 'e.g. Account locked out' });
    const note = el('input', { type: 'text', id: 'mk-note', maxlength: 300, placeholder: 'Optional: why it matters' });
    const bulk = el('textarea', { id: 'mk-bulk', rows: 6, placeholder: 'One card per line:\nfront | answer | note\nEvent ID 4740 | Account locked out | Logged on the DC' });

    function addCards(list) {
      // Fronts must be unique (a card's id comes from its front), across your cards and within this batch.
      const seen = new Set(LC.store.get('cards').map(c => c.front.toLowerCase()));
      const fresh = list.filter(c => {
        const key = (c.front || '').toLowerCase();
        if (!c.front || !c.back || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (!fresh.length) { LC.ui.toast('Nothing new to add. Each card needs a front and an answer, and fronts must be unique.', 'err'); return 0; }
      LC.store.update('cards', cs => cs.concat(fresh.map(c => ({ id: LC.ui.uid(), front: c.front, back: c.back, note: c.note || '' }))));
      return fresh.length;
    }

    body.append(el('div', { class: 'page-head' },
      el('div', {}, el('h1', {}, 'Make your own cards'),
        el('p', { class: 'muted' }, 'Turn what you learn in labs and books into cards. They join the "My cards" deck and the daily review.')),
      el('button', { class: 'btn', type: 'button', onclick: () => LC.screens.practice() }, '← Back to practice')));

    body.append(el('section', { class: 'card' }, el('h2', {}, 'Add a card'),
      el('div', { class: 'form-grid' },
        el('label', { for: 'mk-front' }, 'Front (question)'), front,
        el('label', { for: 'mk-back' }, 'Answer'), back,
        el('label', { for: 'mk-note' }, 'Note'), note),
      el('div', { class: 'row end' }, el('button', { class: 'btn primary', type: 'button', onclick: () => {
        const n = addCards([{ front: front.value.trim(), back: back.value.trim(), note: note.value.trim() }]);
        if (n) { LC.ui.toast('Card added'); LC.screens.maker(); }
      } }, 'Add card'))));

    body.append(el('section', { class: 'card' }, el('h2', {}, 'Add many at once'),
      bulk,
      el('div', { class: 'row end' }, el('button', { class: 'btn', type: 'button', onclick: () => {
        const list = bulk.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p.length >= 2)
          .map(([f, b, n]) => ({ front: f, back: b, note: n || '' }));
        const n = addCards(list);
        if (n) { LC.ui.toast(`Added ${LC.ui.plural(n, 'card')}`); LC.screens.maker(); }
      } }, 'Add these cards'))));

    body.append(el('section', { class: 'card list-card' },
      el('div', { class: 'section-head', style: { padding: '14px 18px 0' } }, el('h2', {}, `Your cards (${cards.length})`),
        cards.length >= 4 ? el('button', { class: 'btn small primary', type: 'button', onclick: () => LC.app.play(LC.packs.deckCards('mine')) }, 'Practise them') : null),
      cards.length ? cards.map(c => el('div', { class: 'entry' },
        el('div', { class: 'mono small muted' }, LC.srs.box('mine:' + LC.ui.slug(c.front)) ? 'Box ' + LC.srs.box('mine:' + LC.ui.slug(c.front)) : 'New'),
        el('div', { class: 'entry-body' }, el('div', { class: 'entry-title' }, c.front), el('div', {}, c.back), c.note ? el('div', { class: 'small muted' }, c.note) : null,
          el('div', { class: 'row' }, el('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
            if (await LC.ui.confirmBox('Delete this card?', `"${c.front}" will be removed.`, 'Delete')) { LC.store.update('cards', cs => cs.filter(x => x.id !== c.id)); LC.screens.maker(); }
          } }, 'Delete')))))
        : el('div', { class: 'empty' }, el('p', { class: 'muted' }, 'No cards yet. Add one above.'))));
  };
})();
