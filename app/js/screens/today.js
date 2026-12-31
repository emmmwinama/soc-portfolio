// Home: where you are on the path, the one task to do next, the other things for today, and this week's study.
(function () {
  const { el } = LC.ui;

  function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

  // Log a study block that happened outside the app: reading, a lab, a course video.
  LC.logStudy = function (onDone) {
    const mins = el('input', { type: 'number', id: 'ls-mins', min: 5, max: 600, step: 5, value: 30 });
    const what = el('select', { id: 'ls-what' }, ['Reading', 'Lab or challenge', 'Course or video', 'Home lab', 'Writing a write-up', 'Other'].map(x => el('option', {}, x)));
    const note = el('input', { type: 'text', id: 'ls-note', maxlength: 120, placeholder: 'Optional: what you worked on' });
    const m = LC.ui.modal('Log study time', [
      el('div', { class: 'form-grid' },
        el('label', { for: 'ls-mins' }, 'Minutes'), mins,
        el('label', { for: 'ls-what' }, 'Activity'), what,
        el('label', { for: 'ls-note' }, 'Details'), note),
      el('div', { class: 'row end' }, el('button', { class: 'btn primary', type: 'button', onclick: save }, 'Add to today'))
    ]);
    function save() {
      const n = Math.round(Number(mins.value));
      if (!(n >= 1 && n <= 600)) { LC.ui.toast('Enter between 1 and 600 minutes.', 'err'); return; }
      LC.stats.record({ k: 'study', s: n * 60, x: what.value + (note.value.trim() ? ': ' + note.value.trim() : '') });
      m.close();
      LC.ui.toast(`Logged ${n} min`);
      if (onDone) onDone();
    }
  };

  // The two starting points, shared with Settings.
  LC.LEVELS = {
    beginner: { label: 'Complete beginner', hint: 'New to IT or security. Adds a "Getting started" stage first.', months: 24 },
    basics: { label: 'I know the basics', hint: 'You have IT experience or a cert like ISC2 CC or Security+.', months: 12 }
  };

  // First visit: a few questions, then the plan knows where you are.
  function welcome(s) {
    let lvl = s.level === 'beginner' || s.level === 'basics' ? s.level : null;
    const name = el('input', { type: 'text', id: 'wel-name', maxlength: 40, value: s.name, placeholder: 'Optional' });
    const start = el('input', { type: 'date', id: 'wel-start', value: LC.ui.dayKey(Date.now()) });
    const goal = el('select', { id: 'wel-goal' }, [[20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours']]
      .map(([v, l]) => el('option', { value: v }, l)));
    goal.value = String(s.dailyGoal || 45);
    const months = el('select', { id: 'wel-months' }, [[12, '12 months (fast)'], [18, '18 months'], [24, '24 months (steady)']].map(([v, l]) => el('option', { value: v }, l)));
    const creds = el('input', { type: 'text', id: 'wel-creds', maxlength: 120, value: s.credentials || '', placeholder: 'e.g. ISC2 CC, IBM Cybersecurity Analyst' });
    const credsRow = el('label', { for: 'wel-creds', class: 'span-all' }, 'Certificates you already hold (optional, used by the job-fit check)', creds);
    const go = el('button', { class: 'btn primary', type: 'button', disabled: !lvl }, 'Start my plan');

    const choices = el('div', { class: 'level-choice', role: 'radiogroup', 'aria-label': 'Where are you starting from?' });
    function paint() {
      choices.replaceChildren(...Object.entries(LC.LEVELS).map(([key, L]) =>
        el('button', { class: 'level-opt', type: 'button', role: 'radio', 'aria-checked': String(lvl === key), onclick: () => {
          lvl = key; months.value = String(L.months); paint();
        } }, el('strong', {}, L.label), el('small', {}, L.hint))));
      credsRow.hidden = lvl !== 'basics';
      go.disabled = !lvl;
    }
    months.value = String(s.months || 12);
    paint();

    go.addEventListener('click', () => {
      LC.store.saveSettings({ name: name.value.trim(), startDate: start.value || LC.ui.dayKey(Date.now()), dailyGoal: Number(goal.value) || 45,
        level: lvl, months: Number(months.value) || 12, credentials: lvl === 'basics' ? creds.value.trim() : '' });
      LC.ui.toast('Your plan is set up');
      LC.screens.today();
    });

    return el('section', { class: 'card welcome' },
      el('h1', {}, 'Welcome to SOC Path'),
      el('p', { class: 'muted' }, 'A step-by-step plan to your first SOC analyst job, using free resources. Answer a few questions and it will tell you what to do each day.'),
      el('p', { class: 'q' }, 'Where are you starting from?'), choices,
      el('div', { class: 'welcome-grid' },
        el('label', { for: 'wel-name' }, 'Your first name', name),
        el('label', { for: 'wel-start' }, 'Start date', start),
        el('label', { for: 'wel-goal' }, 'Study time per day', goal),
        el('label', { for: 'wel-months' }, 'Plan length', months),
        credsRow),
      el('div', { class: 'row' }, go, el('span', { class: 'fine' }, 'You can change all of this later in Settings.')));
  }

  // Books you have started, so they are one click away.
  function openBooks() {
    const status = LC.store.get('books');
    const list = LC.catalog.books().filter(b => status[b.id] === 'doing');
    return list.length ? el('div', { class: 'reading' }, el('h3', {}, 'Reading now'),
      el('ul', {}, list.map(b => el('li', {}, el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.library(b.id) }, b.title))))) : null;
  }

  LC.screens.today = function () {
    const { body } = LC.app.page('today');
    const s = LC.store.settings();
    const month = LC.catalog.planMonth();
    const todaySecs = LC.stats.secsToday(), goal = (s.dailyGoal || 45) * 60;
    const streak = LC.stats.streak();
    const tasks = LC.catalog.tasks(), progress = LC.store.get('progress');
    const done = tasks.filter(t => progress[t.id] === 'done').length;

    // First visit: only the questions. The plan appears once it knows where you start.
    if (!s.startDate) { body.append(welcome(s)); return; }

    const block = LC.catalog.currentBlock(), late = LC.path.behind();
    const over = month > LC.catalog.planLength(), early = new Date() < block.from && block.n === 1;
    body.append(el('section', { class: 'band' },
      el('div', { class: 'band-text' },
        el('p', { class: 'band-kicker' }, greeting() + (s.name ? ', ' + s.name : '')),
        el('h1', {}, over ? 'You reached the end of your plan' : block.focus),
        el('p', {}, over ? 'Keep the reviews going and apply for jobs.' : (early ? 'Starts ' + block.from.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : `Weeks ${block.weekFrom}–${block.weekTo} of ${Math.round(LC.catalog.planLength() * 52 / 12)}`) + `. Finish with: ${block.finish}`),
        el('button', { class: 'btn on-band', type: 'button', onclick: () => LC.screens.plan(null, block.n) }, 'See this block')),
      LC.path.stairs(block.n, n => LC.screens.plan(null, n))));

    const next = LC.planner.nextTask();
    const part = next && (block.do.find(([id]) => id === next.id) || [])[1];
    // Some tasks run over two blocks; say so, so finishing one part doesn't tick off the whole task.
    const goesOn = next && LC.catalog.blocks().some(b => b.n > block.n && b.do.some(([id]) => id === next.id));
    const others = block.do.map(([id]) => LC.catalog.task(id)).filter(t => t && next && t.id !== next.id && progress[t.id] !== 'done');
    const items = LC.planner.today().filter(it => it.kind !== 'Task');
    const setTask = st => { LC.store.update('progress', p => { const n = Object.assign({}, p); if (st) n[next.id] = st; else delete n[next.id]; return n; }); if (st === 'done') LC.ui.toast('Done: ' + next.title); LC.screens.today(); };
    const main = el('section', { class: 'today-main' },
      el('div', { class: 'section-head' }, el('h2', {}, 'Do today'),
        el('button', { class: 'btn small', type: 'button', onclick: () => LC.logStudy(() => LC.screens.today()) }, 'Log study time')),
      next ? el('article', { class: 'lead' },
        el('h3', {}, next.title),
        el('p', { class: 'muted' }, [progress[next.id] === 'doing' ? 'In progress' : 'Next task', part].filter(Boolean).join(' · ')),
        el('div', { class: 'row' },
          next.url ? el('a', { class: 'btn primary', href: next.url, target: '_blank', rel: 'noopener', onclick: () => { if (!progress[next.id]) setTimeout(() => setTask('doing'), 300); } }, (progress[next.id] ? 'Continue on ' : 'Start on ') + new URL(next.url).hostname.replace(/^www\./, '') + ' ↗') : null,
          el('button', { class: 'btn', type: 'button', onclick: () => setTask('done') }, goesOn ? 'Whole task is done' : 'Mark as done'),
          el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.plan(next.id) }, 'Notes and details')),
        others.length ? el('p', { class: 'also' }, 'Also in this block: ', others.map((t, i) => [i ? ', ' : '', el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.plan(t.id) }, t.title)])) : null) : null,
      el('div', { class: 'todo' }, items.map(it =>
        el('button', { class: 'todo-item' + (it.done ? ' is-done' : ''), type: 'button', onclick: it.go },
          el('span', { class: 'todo-text' }, el('strong', {}, it.title), el('small', {}, it.why)),
          el('span', { class: 'todo-go', 'aria-hidden': 'true' }, it.done ? '✓ Done' : ({ Read: 'Open', Review: 'Review', Learn: 'Learn', Drill: 'Start' }[it.kind] || 'Start'))))));

    // This week at a glance: a mark per day, today against the goal, and what is still open.
    const week = LC.stats.calendar(1), days = LC.stats.daysThisWeek();
    const side = el('aside', { class: 'today-side' },
      el('h2', {}, 'This week'),
      el('div', { class: 'week', role: 'img', 'aria-label': `Studied ${days} of ${s.weeklyGoal} days this week` }, week.map(d => {
        const isToday = LC.ui.dayKey(d.date) === LC.ui.dayKey(Date.now());
        return el('span', { class: 'day' + (d.secs > 0 ? ' on' : '') + (isToday ? ' today' : '') }, d.date.toLocaleDateString(undefined, { weekday: 'narrow' }));
      })),
      el('dl', { class: 'facts' },
        el('dt', {}, 'Today'), el('dd', {}, `${LC.ui.fmtMins(todaySecs)} of ${s.dailyGoal}`, LC.ui.bar((todaySecs / goal) * 100, todaySecs >= goal ? 'done' : '')),
        el('dt', {}, 'Days'), el('dd', {}, `${days} of ${s.weeklyGoal}` + (streak > 1 ? `, ${streak}-day streak` : '')),
        el('dt', {}, 'Tasks'), el('dd', {}, `${done} of ${tasks.length} done`, LC.ui.bar((done / tasks.length) * 100))),
      late.length ? el('details', { class: 'late' }, el('summary', {}, `${LC.ui.plural(late.length, 'task')} open from earlier blocks`),
        el('ul', {}, late.map(t => el('li', {}, el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.plan(t.id) }, t.title))))) : null,
      openBooks());
    body.append(el('div', { class: 'today-grid' }, main, side));

    const recent = LC.stats.all().slice(-5).reverse();
    if (recent.length) {
      body.append(el('section', {}, el('h2', {}, 'Recent activity'),
        el('ul', { class: 'activity' }, recent.map(r => el('li', {},
          el('span', { class: 'mono muted' }, new Date(r.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })),
          el('span', {}, r.k === 'study' ? (r.x || 'Study') : ({ cards: 'Flashcards', quiz: 'Quiz', drill: 'Log drills' }[r.k] || r.k) + (r.r + r.w ? ` · ${r.r}/${r.r + r.w}` : '')),
          el('span', { class: 'muted' }, LC.ui.fmtMins(r.s)))))));
    }
  };
})();
