// Log-reading drills (content/drills.js): read a raw log excerpt, decide what happened.
// Activity: { count, title }. Due drills first, then new ones. Options are shuffled each time.
(function () {
  const { el } = LC.ui;

  LC.registerTemplate({
    id: 'logdrill', name: 'Log drills', kind: 'drill',
    render(stage, act, api) {
      const all = LC.catalog.drills();
      const wrap = el('div', { class: 'tpl' });
      stage.append(wrap);
      const ids = LC.srs.queue(all.map(d => d.sid), act.count).slice(0, act.count);
      const chosen = ids.length ? ids.map(id => all.find(d => d.sid === id)) : LC.ui.shuffle(all).slice(0, act.count);
      const items = chosen.map(d => ({
        sid: d.sid,
        tag: d.source,
        prompt: el('div', { class: 'drill' }, el('div', { class: 'muted small' }, d.title), el('pre', { class: 'logbox', tabindex: 0 }, d.log)),
        question: d.q,
        short: d.title,
        answer: d.options[d.a],
        options: LC.ui.shuffle(d.options),
        why: d.why,
        extra: d.t ? el('span', {}, ' ', LC.ui.ext(`https://attack.mitre.org/techniques/${d.t.replace('.', '/')}/`, 'ATT&CK ' + d.t, 'pill mono')) : el('span', { class: 'pill' }, 'benign'),
        // An optional deeper explanation under each answer (online version only).
        after: LC.ai ? () => el('div', { class: 'row' }, LC.ai.button('Go deeper on this log', () =>
          `I am training to be a SOC analyst. Here is a practice log excerpt (invented data):\n\n${d.log}\n\n` +
          `Question: ${d.q}\nAnswer: ${d.options[d.a]}\n\n` +
          'In under 250 words: walk me through how an experienced analyst would read this log line by line, what they would check next (other log sources, Event IDs, queries), and one detection rule idea. Plain language.', 'drill')) : null,
      }));
      LC.runChoice(wrap, items, api, { done: 'Drills done' });
    }
  });
})();
