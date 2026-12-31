// The 12-month plan: one collapsible section per stage (your current stage open), each task with a status toggle,
// notes and (when available) calendar and AI helper actions. The whole-plan map is one click away.
(function () {
  const { el } = LC.ui;
  const LABELS = { undefined: 'To do', doing: 'In progress', done: 'Done' };
  const open = new Set();          // stages opened or closed by hand during this visit
  let showMap = false;
  let viewed = null;               // block number being looked at; null = the current one

  function setStatus(id, s) {
    LC.store.update('progress', p => { const n = Object.assign({}, p); if (s) n[id] = s; else delete n[id]; return n; });
  }
  // The stage to open by default: the one you're in now, else the first with work left.
  function defaultStage(progress) {
    const now = LC.catalog.currentStages()[0];
    if (now) return now.id;
    const s = LC.catalog.stages().find(st => st.items.some(i => progress[i[0]] !== 'done'));
    return s ? s.id : null;
  }

  // focusId: scroll to a task. blockNo: show that two-week block.
  LC.screens.plan = function (focusId, blockNo) {
    if (blockNo) viewed = blockNo;
    const { body } = LC.app.page('plan', [focusId]);
    const progress = LC.store.get('progress');
    const stages = LC.catalog.stages();
    const nowIds = LC.catalog.currentStages().map(s => s.id);
    const tasks = LC.catalog.tasks();
    const done = tasks.filter(t => progress[t.id] === 'done').length;
    const focusStage = focusId && (LC.catalog.task(focusId) || {}).stage;
    if (focusStage) open.add(focusStage.id);
    if (!open.size) { const d = defaultStage(progress); if (d) open.add(d); }

    body.append(LC.screens.attacks.tabs('plan'), ...blockView(progress));
    body.append(el('div', { class: 'section-head all-head' },
      el('div', {}, el('h2', {}, 'All tasks by stage'), el('p', { class: 'muted' }, `${done} of ${tasks.length} done. Tap a circle once for in progress, twice for done.`)),
      el('button', { class: 'btn small', type: 'button', 'aria-expanded': String(showMap), onclick: () => { const y = window.scrollY; showMap = !showMap; LC.screens.plan(); window.scrollTo(0, y); } }, showMap ? 'Hide overview' : 'Show overview')));

    if (showMap) {
      body.append(el('section', { class: 'card' },
        el('div', { class: 'section-head' }, el('h2', {}, 'Overview'),
          el('div', { class: 'legend' }, el('span', {}, el('i', {}), 'To do'), el('span', {}, el('i', { class: 'doing' }), 'In progress'), el('span', {}, el('i', { class: 'done' }), 'Done'))),
        el('div', { class: 'scroll-x' }, el('div', { class: 'matrix' }, stages.map(s => {
          const n = s.items.filter(i => progress[i[0]] === 'done').length;
          return el('div', { class: 'mcol' },
            el('div', { class: 'mhead' + (nowIds.includes(s.id) ? ' now' : '') }, el('span', {}, s.name), el('span', { class: 'mono muted' }, `${n}/${s.items.length}`)),
            s.items.map(([id, title]) => el('button', { class: 'cell', type: 'button', 'data-s': progress[id] || null, title: LABELS[progress[id]] + ' · ' + title,
              onclick: () => { open.add(s.id); LC.screens.plan(id); } }, title)));
        })))));
    }

    const list = el('div', { class: 'stages' });
    body.append(list);
    stages.forEach(s => {
      const n = s.items.filter(i => progress[i[0]] === 'done').length;
      const isOpen = open.has(s.id);
      const head = el('button', { class: 'stage-head', type: 'button', 'aria-expanded': String(isOpen),
        onclick: () => { if (open.has(s.id)) open.delete(s.id); else open.add(s.id); LC.screens.plan(); } },
        el('span', { class: 'stage-caret', 'aria-hidden': 'true' }, isOpen ? '▾' : '▸'),
        el('span', { class: 'stage-name' }, el('strong', {}, s.name), el('small', { class: 'muted' }, s.when),
          nowIds.includes(s.id) ? el('span', { class: 'pill accent' }, 'You are here') : null),
        el('span', { class: 'meter' }, LC.ui.bar((n / s.items.length) * 100, n === s.items.length ? 'done' : ''), el('span', { class: 'mono small' }, `${n}/${s.items.length}`)));
      list.append(el('article', { class: 'card stage' + (nowIds.includes(s.id) ? ' now' : '') + (isOpen ? ' open' : '') },
        head,
        isOpen ? el('ul', { class: 'tasks' }, s.items.map(([id, title, url, tag]) => taskRow({ id, title, url, tag, stage: s }, progress[id]))) : null));
    });

    if (focusId) jump(focusId, false);
  };

  // The staircase with the chosen two-week block under it: what to do, read and use, and the result to aim for.
  function blockView(progress) {
    const all = LC.catalog.blocks(), now = LC.catalog.currentBlock();
    const b = all[(viewed || now.n) - 1] || now;
    const go = n => { const y = window.scrollY; viewed = n === now.n ? null : n; LC.screens.plan(); window.scrollTo(0, y); };
    const day = d => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const band = el('section', { class: 'band' },
      el('div', { class: 'band-text' },
        el('p', { class: 'band-kicker' }, `Weeks ${b.weekFrom}–${b.weekTo}` + (b.from ? ` · ${day(b.from)} to ${day(b.to)}` : '') + (b.n === now.n ? ' · now' : '')),
        el('h1', {}, b.focus),
        el('p', {}, 'Finish with: ' + b.finish),
        el('div', { class: 'row' },
          el('button', { class: 'btn on-band', type: 'button', disabled: b.n === 1, 'aria-label': 'Previous block', onclick: () => go(b.n - 1) }, '←'),
          el('button', { class: 'btn on-band', type: 'button', disabled: b.n === b.of, 'aria-label': 'Next block', onclick: () => go(b.n + 1) }, '→'),
          b.n !== now.n ? el('button', { class: 'btn on-band', type: 'button', onclick: () => go(now.n) }, 'Back to now') : null)),
      LC.path.stairs(b.n, go));

    const doList = el('section', { class: 'block-do' }, el('h2', {}, 'Do'), el('ul', { class: 'tasks' }, b.do.map(([id, part]) => {
      const t = LC.catalog.task(id), st = progress[id];
      return el('li', { class: 'task', 'data-s': st || null },
        LC.ui.statusButton(st, LABELS, t.title, nx => { const y = window.scrollY; setStatus(id, nx); LC.screens.plan(); window.scrollTo(0, y); }),
        el('div', { class: 'task-body' }, el('div', { class: 'task-title' }, t.title), el('div', {}, part),
          el('div', { class: 'task-meta' }, t.url ? LC.ui.ext(t.url, 'Open ' + new URL(t.url).hostname.replace(/^www\./, '') + ' ↗') : null,
            el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.plan(id) }, 'Notes and details'))));
    })));
    const atk = LC.ATTACKS.find(m => m.block === b.focus);
    const extras = [
      atk ? el('section', {}, el('h2', {}, 'Attack track'), el('ul', { class: 'plain' },
        el('li', {}, el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.attacks(atk.id) }, atk.name), el('small', {}, progress[atk.id] === 'done' ? 'Done' : 'Goes with this block: how the attack works and what it leaves behind')))) : null,
      b.read.length ? el('section', {}, el('h2', {}, 'Read'), el('ul', { class: 'plain' }, b.read.map(([id, part]) => {
        const k = LC.catalog.book(id);
        return el('li', {}, LC.ui.ext(k.pdf || LC.catalog.bookLink(k), k.title + ' ↗'), el('small', {}, part));
      }))) : null,
      b.more ? el('section', {}, el('h2', {}, 'Go deeper'), el('ul', { class: 'plain' }, b.more.map(([id, part]) =>
        el('li', {}, el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.library(id) }, LC.catalog.book(id).title), el('small', {}, part)))),
        el('p', { class: 'muted small' }, 'Optional. Most of these are paid books.')) : null,
      b.tools.length ? el('section', {}, el('h2', {}, 'Use'), el('ul', { class: 'plain' }, b.tools.map(id => {
        const x = LC.catalog.tool(id);
        return el('li', {}, LC.ui.ext(x.url, x.name + ' ↗'), el('small', {}, x.why));
      }))) : null].filter(Boolean);
    return [band, el('div', { class: 'block-grid' }, doList, extras.length ? el('div', { class: 'block-side' }, extras) : null)];
  }

  function taskRow(t, st) {
    const hasNotes = LC.notes.has(t.id);
    const actions = [
      LC.calendar ? el('button', { class: 'btn small', type: 'button', onclick: () => LC.calendar.schedule({ title: 'Study: ' + t.title, details: (t.url ? t.url + '\n' : '') + 'From your SOC Path plan (' + t.stage.name + ').' }) }, 'Schedule it') : null,
      LC.ai ? LC.ai.button('Explain this task', () =>
        `I am teaching myself to become a SOC analyst using free resources. My study plan has this task in the stage "${t.stage.name}" (${t.stage.when}):\n\n` +
        `Task: ${t.title}\nResource: ${t.url || 'none listed'}\n\n` +
        'In under 250 words: explain why this task matters for a SOC analyst job, give a concrete way to start it in the next 30 minutes, and say how I will know I have finished it. Use plain language and short paragraphs.') : null
    ];
    return el('li', { class: 'task', id: 'task-' + t.id, 'data-s': st || null },
      LC.ui.statusButton(st, LABELS, t.title, next => { setStatus(t.id, next); LC.screens.plan(); restoreScroll(t.id); }),
      el('div', { class: 'task-body' },
        el('div', { class: 'task-title' }, t.title),
        el('div', { class: 'task-meta' },
          el('span', {}, t.tag),
          t.url ? LC.ui.ext(t.url, 'Open ' + new URL(t.url).hostname.replace(/^www\./, '') + ' ↗') : null),
        el('details', { class: 'task-more' }, el('summary', {}, hasNotes ? 'Your notes' : 'Notes'),
          LC.notes.editor(t.id),
          el('div', { class: 'row' }, actions))));
  }

  function jump(id, openNotes) {
    const row = document.getElementById('task-' + id);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    if (openNotes) { const d = row.querySelector('details'); if (d) d.open = true; }
  }
  function restoreScroll(id) {
    const row = document.getElementById('task-' + id);
    if (row) row.scrollIntoView({ block: 'center' });
  }
})();
