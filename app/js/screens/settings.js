// Settings: you, your plan dates and goals, look, backup and restore.
(function () {
  const { el } = LC.ui;

  LC.screens.settings = function () {
    const { body } = LC.app.page('settings');
    const s = LC.store.settings();
    const field = (id, label, input, hint) => [el('label', { for: id }, label), el('div', {}, input, hint ? el('small', { class: 'fine block' }, hint) : null)];

    const f = {
      name: el('input', { type: 'text', id: 'set-name', maxlength: 40, value: s.name }),
      start: el('input', { type: 'date', id: 'set-start', value: s.startDate }),
      daily: el('input', { type: 'number', id: 'set-daily', min: 10, max: 300, step: 5, value: s.dailyGoal }),
      weekly: el('input', { type: 'number', id: 'set-weekly', min: 1, max: 7, value: s.weeklyGoal }),
      fresh: el('input', { type: 'number', id: 'set-fresh', min: 0, max: 50, value: s.newPerSession }),
      time: el('input', { type: 'time', id: 'set-time', value: s.studyTime }),
      level: el('select', { id: 'set-level' }, Object.entries(LC.LEVELS).map(([k, L]) => el('option', { value: k }, L.label))),
      months: el('select', { id: 'set-months' }, [[12, '12 months'], [18, '18 months'], [24, '24 months']].map(([v, l]) => el('option', { value: v }, l))),
      creds: el('input', { type: 'text', id: 'set-creds', maxlength: 120, value: s.credentials || '', placeholder: 'e.g. ISC2 CC, Security+' })
    };
    f.level.value = LC.catalog.level();
    f.months.value = String(LC.catalog.planLength());
    const save = () => {
      LC.store.saveSettings({
        name: f.name.value.trim(), startDate: f.start.value,
        dailyGoal: LC.ui.clamp(Number(f.daily.value) || 45, 10, 300), weeklyGoal: LC.ui.clamp(Number(f.weekly.value) || 6, 1, 7),
        newPerSession: LC.ui.clamp(Number(f.fresh.value) || 0, 0, 50), studyTime: f.time.value || '18:00',
        level: f.level.value, months: Number(f.months.value) || 12, credentials: f.creds.value.trim()
      });
      LC.ui.toast('Settings saved');
    };
    Object.values(f).forEach(i => i.addEventListener('change', save));

    body.append(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Settings'), el('p', { class: 'muted' }, 'Changes save as you make them.'))));

    body.append(el('section', { class: 'card' }, el('h2', {}, 'You and your plan'),
      el('div', { class: 'form-grid' },
        field('set-name', 'Your name', f.name, 'Used in the greeting only.'),
        field('set-level', 'Starting point', f.level, '"Complete beginner" adds a Getting started stage before everything else.'),
        field('set-months', 'Plan length', f.months, 'Stretches every stage to fit. Change it any time; your progress is kept.'),
        field('set-creds', 'Certificates you hold', f.creds, 'Optional. The job-fit check counts these when you chose "I know the basics".'),
        field('set-start', 'Plan start date', f.start, 'The plan month and the "You are here" stage are counted from this date.'),
        field('set-daily', 'Daily goal (minutes)', f.daily),
        field('set-weekly', 'Study days per week', f.weekly),
        field('set-fresh', 'New cards per session', f.fresh, 'How many new flashcards a deck session adds on top of due ones.'),
        field('set-time', 'Usual study time', f.time, 'Used when you schedule study sessions in your calendar.'))));

    body.append(el('section', { class: 'card' }, el('h2', {}, 'Look'),
      el('div', { class: 'row' }, LC.theme.ORDER.map(t => el('button', { class: 'btn' + (LC.theme.current() === t ? ' primary' : ''), type: 'button',
        onclick: () => { LC.theme.set(t); LC.screens.settings(); } }, LC.ui.icon(t), LC.theme.LABEL[t])))));

    const ai = LC.ai && LC.ai.settingsSection();
    if (ai) body.append(ai);

    // Backup & restore
    const file = el('input', { type: 'file', id: 'restore-file', accept: '.json,application/json', class: 'visually-hidden' });
    file.addEventListener('change', async () => {
      const fl = file.files && file.files[0];
      if (!fl) return;
      try {
        const data = JSON.parse(await fl.text());
        if (!(await LC.ui.confirmBox('Restore this backup?', 'Everything currently saved will be replaced by the backup from ' + (data.exported ? new Date(data.exported).toLocaleString() : 'this file') + '.', 'Restore'))) return;
        LC.store.importAll(data);
        LC.theme.apply(LC.theme.current());
        LC.ui.toast('Backup restored');
        LC.screens.settings();
      } catch (e) { LC.ui.toast(e.message || 'That file could not be read.', 'err'); }
      file.value = '';
    });
    const where = LC.cloud.db ? 'This copy saves to your online account and syncs between your devices. A backup file is still a good idea.'
      : 'Everything is saved in this browser only. Clearing browser data erases it, so download a backup now and then.';
    body.append(el('section', { class: 'card' }, el('h2', {}, 'Backup'),
      el('p', { class: 'muted' }, where),
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => LC.ui.download(`soc-path-backup-${LC.ui.dayKey(Date.now())}.json`, JSON.stringify(LC.store.exportAll(), null, 1), 'application/json') }, 'Download backup'),
        el('label', { class: 'btn', for: 'restore-file', tabindex: 0, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } } }, 'Restore from file…'), file,
        el('button', { class: 'btn', type: 'button', onclick: () => LC.ui.download(`soc-path-history-${LC.ui.dayKey(Date.now())}.csv`, LC.stats.toCSV(), 'text/csv') }, 'Study history (CSV)')),
      el('p', { class: 'fine' }, 'A backup moves your progress between the local app and the online version too: download in one, restore in the other.')));

    body.append(el('section', { class: 'card danger-zone' }, el('h2', {}, 'Start over'),
      el('p', { class: 'muted' }, 'Erase all progress, notes, cards, labs and history. Download a backup first.'),
      el('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (await LC.ui.confirmBox('Erase everything?', 'All progress, notes, flashcard schedules, labs, applications and study history will be deleted. This cannot be undone.', 'Erase everything')) {
          LC.store.resetAll(); LC.theme.apply('system'); LC.ui.toast('Everything erased'); LC.screens.today();
        }
      } }, 'Erase everything')));

    body.append(el('p', { class: 'fine' }, 'SOC Path is a personal study tool. ATT&CK® is a registered trademark of The MITRE Corporation.'));
  };
})();
