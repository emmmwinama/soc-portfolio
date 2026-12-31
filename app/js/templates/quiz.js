// Multiple-choice quiz built from a deck: the right answer plus three others from the same deck.
// Activity: { deck, count, title }. Results also feed the spaced-repetition schedule.
// LC.runChoice is shared with the log drills.
(function () {
  const { el } = LC.ui;

  // Runs a list of multiple-choice items.
  // item: { sid, prompt (node or text), mono, question, options[], answer, why, tag, extra (node), after() -> node shown under the explanation }
  LC.runChoice = function (wrap, items, api, labels) {
    let i = 0, right = 0, wrong = 0, chosen = null;
    const missed = [], byTag = {};     // byTag: { tag: { right, n } }
    function draw() {
      const it = items[i];
      const answered = chosen !== null;
      const opts = el('div', { class: 'options' }, it.options.map((text, n) =>
        el('button', {
          class: 'opt' + (answered && text === it.answer ? ' right' : '') + (answered && text === chosen && text !== it.answer ? ' wrong' : ''),
          type: 'button', disabled: answered, onclick: () => choose(text)
        }, el('kbd', {}, n + 1), el('span', {}, text))));
      wrap.replaceChildren(
        el('div', { class: 'progress-line' }, el('span', {}, `${i + 1} of ${items.length}`), el('span', {}, `${right} right · ${wrong} missed`)),
        LC.ui.bar((i / items.length) * 100),
        el('article', { class: 'card choice' },
          it.tag ? el('span', { class: 'tag' }, it.tag) : null,
          typeof it.prompt === 'string' ? el('div', { class: 'choice-q' + (it.mono ? ' mono' : '') }, it.prompt) : it.prompt,
          it.question ? el('p', { class: 'choice-sub' }, it.question) : null,
          opts,
          answered ? el('div', { class: 'explain ' + (chosen === it.answer ? 'ok' : 'no') },
            el('b', {}, chosen === it.answer ? 'Correct. ' : 'Not quite. '), it.why || '', it.extra || null) : null,
          answered && it.after ? it.after() : null),
        // replaceChildren would print a null as the text "null", so only pass real nodes
        ...(answered ? [el('div', { class: 'continue-bar' }, el('button', { class: 'btn primary', type: 'button', id: 'nextQ', onclick: advance }, i + 1 < items.length ? 'Next ' : 'Finish ', el('kbd', {}, 'Space')))] : []));
      const nb = wrap.querySelector('#nextQ');
      if (nb) nb.focus({ preventScroll: true });
    }
    function choose(text) {
      if (chosen !== null) return;
      chosen = text;
      const it = items[i];
      const ok = text === it.answer;
      if (ok) right++; else { wrong++; missed.push({ q: it.short || (typeof it.prompt === 'string' ? it.prompt : it.question), a: it.answer }); }
      const g = byTag[it.tag] = byTag[it.tag] || { right: 0, n: 0 };
      g.n++; if (ok) g.right++;
      if (it.sid) LC.srs.grade(it.sid, ok ? 3 : 1);
      draw();
    }
    function advance() {
      i++; chosen = null;
      if (i >= items.length) finish(); else draw();
    }
    function finish() {
      api.submit({ right, wrong, missed });
      wrap.replaceChildren(el('div', { class: 'card empty' },
        el('h2', {}, labels && labels.done || 'Quiz done'), el('p', {}, `${right} of ${items.length} right.`),
        labels && labels.byTag ? el('div', { class: 'domains' }, Object.entries(byTag).sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n).map(([t, g]) =>
          [el('span', {}, t), LC.ui.bar(g.right / g.n * 100, g.right / g.n >= 0.8 ? 'done' : ''), el('span', { class: 'mono' }, `${g.right}/${g.n}`)]),
          el('p', { class: 'muted small' }, 'Weakest first. Aim for 80% in every part before you book. These are practice questions, not real exam questions.')) : null,
        LC.app.continueBar(api)));
    }
    const onKey = e => {
      if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (chosen === null && /^[1-4]$/.test(e.key) && items[i].options[Number(e.key) - 1]) choose(items[i].options[Number(e.key) - 1]);
      else if (chosen !== null && (e.key === ' ' || e.key === 'Enter') && !(e.target.tagName === 'BUTTON' && e.target.id !== 'nextQ')) { e.preventDefault(); advance(); }
    };
    document.addEventListener('keydown', onKey);
    api.onCleanup(() => document.removeEventListener('keydown', onKey));
    draw();
  };

  function distractors(card, pool) {
    const out = [];
    for (const c of LC.ui.shuffle(pool)) {
      if (c.back !== card.back && !out.includes(c.back)) out.push(c.back);
      if (out.length === 3) break;
    }
    return out;
  }

  LC.registerTemplate({
    id: 'quiz', name: 'Quiz', kind: 'quiz',
    render(stage, act, api) {
      const deck = LC.catalog.deck(act.deck);
      const pool = LC.catalog.cardsOf(deck);
      const wrap = el('div', { class: 'tpl' });
      stage.append(wrap);
      if (pool.length < 4) {
        wrap.append(el('div', { class: 'card empty' }, el('h2', {}, 'Not enough cards'), el('p', { class: 'muted' }, 'A quiz needs at least four cards in the deck.'), LC.app.continueBar(api, 'Done')));
        return;
      }
      const picked = LC.srs.queue(pool.map(c => c.id), act.count).slice(0, act.count);
      const chosen = (picked.length >= 4 ? picked.map(id => pool.find(c => c.id === id)) : LC.ui.shuffle(pool).slice(0, act.count));
      const items = chosen.map(c => ({
        sid: c.id, prompt: c.front, mono: c.mono, short: c.front, answer: c.back, why: c.note, tag: c.deckName,
        options: LC.ui.shuffle([c.back].concat(distractors(c, pool)))
      }));
      LC.runChoice(wrap, items, api);
    }
  });
})();
