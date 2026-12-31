// Flashcards with spaced repetition. Activity: { source: 'due' | 'deck', deck?, title }
// 'due' reviews every due card across decks; 'deck' gives that deck's due cards plus a few new ones.
(function () {
  const { el } = LC.ui;

  LC.registerTemplate({
    id: 'flashcards', name: 'Flashcards', kind: 'cards',
    render(stage, act, api) {
      const pool = act.source === 'deck' ? LC.catalog.cardsOf(LC.catalog.deck(act.deck)) : LC.catalog.allCards();
      const byId = Object.fromEntries(pool.map(c => [c.id, c]));
      const fresh = act.source === 'due' ? 0 : api.settings.newPerSession;
      const queue = LC.srs.queue(pool.map(c => c.id), fresh).map(id => byId[id]);
      const wrap = el('div', { class: 'tpl' });
      stage.append(wrap);
      if (!queue.length) {
        wrap.append(el('div', { class: 'card empty' }, el('h2', {}, 'Nothing to review'),
          el('p', { class: 'muted' }, 'Every card here is scheduled for later. Pick another deck, or come back tomorrow.'), LC.app.continueBar(api, 'Done')));
        return;
      }
      let i = 0, right = 0, wrong = 0, flipped = false;
      const retried = new Set(), missed = [];
      const total = () => queue.length;

      function draw() {
        const c = queue[i];
        const e = LC.srs.entry(c.id);
        wrap.replaceChildren(
          el('div', { class: 'progress-line' }, el('span', {}, `${i} of ${total()} done`), el('span', {}, `${right} right · ${wrong} missed`)),
          LC.ui.bar((i / total()) * 100),
          el('article', { class: 'flashcard card' },
            el('div', { class: 'flash-top' }, el('span', { class: 'tag' }, c.deckName), el('span', { class: 'muted small' }, e ? `Box ${e.b} · seen ${e.n}×` : 'New card')),
            el('div', { class: 'flash-front' + (c.mono ? ' mono' : '') }, c.front),
            flipped ? el('div', { class: 'flash-back' }, el('div', { class: 'flash-answer' }, c.back), c.note ? el('p', { class: 'muted' }, c.note) : null)
              : el('p', { class: 'muted small' }, 'Answer it in your head, then flip.')),
          flipped
            ? el('div', { class: 'rate' },
              rateBtn(1, 'Missed it', 'back to box 1', 'bad'), rateBtn(2, 'Hesitated', 'same box', ''), rateBtn(3, 'Knew it', LC.srs.nextBoxLabel(c.id), 'good'))
            : el('button', { class: 'btn primary', type: 'button', id: 'flipBtn', onclick: flip }, 'Show answer ', el('kbd', {}, 'Space')));
        const fb = wrap.querySelector('#flipBtn');
        if (fb) fb.focus({ preventScroll: true });
      }
      function rateBtn(g, label, sub, cls) {
        return el('button', { class: 'btn rate-' + g + ' ' + cls, type: 'button', onclick: () => rate(g) }, el('b', {}, label), el('small', {}, `${g} · ${sub}`));
      }
      function flip() { if (!flipped) { flipped = true; draw(); } }
      function rate(g) {
        const c = queue[i];
        LC.srs.grade(c.id, g);
        if (g === 1) {
          if (!retried.has(c.id)) { retried.add(c.id); wrong++; missed.push({ q: c.front, a: c.back }); queue.push(c); }
        } else if (!retried.has(c.id)) right++;
        i++; flipped = false;
        if (i >= queue.length) finish(); else draw();
      }
      function finish() {
        api.submit({ right, wrong, missed });
        wrap.replaceChildren(el('div', { class: 'card empty' },
          el('h2', {}, 'Deck done'), el('p', {}, `${right} right first time, ${wrong} missed. Missed cards come back in your next review.`),
          LC.app.continueBar(api)));
      }
      const onKey = e => {
        if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
        if (!flipped && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); flip(); }
        else if (flipped && /^[123]$/.test(e.key)) rate(Number(e.key));
      };
      document.addEventListener('keydown', onKey);
      api.onCleanup(() => document.removeEventListener('keydown', onKey));
      draw();
    }
  });
})();
