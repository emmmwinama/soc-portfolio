// Practice exam: questions from content/questions.js, drawn in proportion to the certificate's published domain weights.
// Unseen and missed questions come first (the spaced-repetition schedule). Ends with a score for each domain.
// Activity: { cert } or { module } for a short quiz on one attack-track module
(function () {
  const { el } = LC.ui;

  // How many questions each domain gets, adding up to exactly `count`.
  function share(domains, count) {
    const total = domains.reduce((a, d) => a + d[1], 0);
    const rows = domains.map((d, i) => { const x = d[1] / total * count; return { i, n: Math.floor(x), rest: x % 1 }; });
    let left = count - rows.reduce((a, r) => a + r.n, 0);
    rows.slice().sort((a, b) => b.rest - a.rest).slice(0, left).forEach(r => r.n++);
    return rows.map(r => r.n);
  }

  LC.examItems = function (exam) {
    const used = new Set();
    const counts = share(exam.domains, exam.count);
    return LC.ui.shuffle(exam.domains.flatMap(([name, , topics], i) => {
      const pool = topics.flatMap(t => LC.QUESTIONS[t].map((q, n) => ({ sid: `x:${t}${n + 1}`, q }))).filter(x => !used.has(x.sid));
      const due = LC.srs.queue(LC.ui.shuffle(pool.map(x => x.sid)), pool.length);
      const order = due.concat(LC.ui.shuffle(pool.map(x => x.sid).filter(id => !due.includes(id))));
      return order.slice(0, counts[i]).map(id => {
        used.add(id);
        const [question, answer, wrong, why] = pool.find(x => x.sid === id).q;
        return { sid: id, prompt: question, answer, why, tag: name, options: LC.ui.shuffle([answer].concat(wrong)) };
      });
    }));
  };

  LC.registerTemplate({
    id: 'exam', name: 'Practice exam', kind: 'quiz',
    render(stage, act, api) {
      const m = act.module && [...LC.ATTACKS, LC.LAW].find(x => x.id === act.module);
      const exam = m ? { count: LC.QUESTIONS[m.quiz].length, domains: [[m.name, 1, [m.quiz]]] } : LC.catalog.cert(act.cert).exam;
      const wrap = el('div', { class: 'tpl' });
      stage.append(wrap);
      LC.runChoice(wrap, LC.examItems(exam), api, m ? { done: 'Quiz done' } : { done: 'Practice exam done', byTag: true });
    }
  });
})();
