// Jobs: search (Indeed in the online version, search links locally), check a job against your
// progress, and track applications from saved to offer.
(function () {
  const { el } = LC.ui;
  const STAGES = [['saved', 'Saved'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer'], ['closed', 'Closed']];
  let lastResults = null, lastError = '';

  function apps() { return LC.store.get('apps'); }
  function saveApp(job) {
    if (apps().some(a => (job.id && a.jobId === job.id) || (a.title === job.title && a.company === job.company))) { LC.ui.toast('Already in your tracker'); return; }
    LC.store.update('apps', list => list.concat([{ id: LC.ui.uid(), jobId: job.id || '', title: job.title, company: job.company || '', location: job.location || '',
      url: job.url || '', status: 'saved', date: LC.ui.dayKey(Date.now()), notes: '' }]));
    LC.ui.toast('Saved to your tracker');
  }

  LC.screens.jobs = function () {
    const { my, body } = LC.app.page('jobs');
    const s = LC.store.settings();
    body.append(el('div', { class: 'page-head' },
      el('div', {}, el('h1', {}, 'Jobs'),
        el('p', { class: 'muted' }, 'Find roles, see how your progress matches what they ask for, and track applications. Junior SOC roles are worth applying to before you feel "ready".'))));

    // ---- search ----
    const q = {
      search: el('input', { type: 'text', id: 'job-q', value: s.jobQuery, maxlength: 80 }),
      location: el('input', { type: 'text', id: 'job-l', value: s.jobLocation, maxlength: 60 }),
      country: el('input', { type: 'text', id: 'job-c', value: s.jobCountry, maxlength: 2, style: { textTransform: 'uppercase' } })
    };
    const results = el('div', { class: 'list-card' });
    const run = el('button', { class: 'btn primary', type: 'button' }, LC.jobs.available() ? 'Search' : 'Open searches');
    const form = el('div', { class: 'search' },
      el('label', { for: 'job-q' }, 'Keywords', q.search), el('label', { for: 'job-l' }, 'Location or "remote"', q.location),
      el('label', { for: 'job-c' }, 'Country code', q.country), run);
    const query = () => ({ search: q.search.value.trim() || 'SOC analyst', location: q.location.value.trim() || 'remote', country: (q.country.value.trim() || 'US').toUpperCase() });

    run.addEventListener('click', async () => {
      const qq = query();
      LC.store.saveSettings({ jobQuery: qq.search, jobLocation: qq.location, jobCountry: qq.country });
      if (!LC.jobs.available()) { renderLinks(qq); return; }
      run.disabled = true; results.replaceChildren(el('p', { class: 'muted pad' }, 'Searching Indeed…'));
      try { lastResults = await LC.jobs.search(qq); lastError = ''; }
      catch (e) { lastResults = null; lastError = LC.connectorError(e, LC.jobs.SERVER); }
      if (!LC.app.alive(my)) return;
      run.disabled = false;
      renderResults();
    });

    function renderLinks(qq) {
      results.replaceChildren(el('div', { class: 'pad' },
        el('p', { class: 'muted' }, 'Searching inside the app needs the online version with Indeed connected. These open the same search on the job sites:'),
        el('div', { class: 'row' }, LC.jobs.searchLinks(qq).map(([label, href]) => LC.ui.ext(href, label, 'btn small'))),
        el('p', { class: 'fine' }, 'Found one? Paste its description into "Check a job" below, then add it to your tracker.')));
    }
    function renderResults() {
      if (lastError) { results.replaceChildren(el('p', { class: 'pad err-text' }, lastError)); return; }
      if (!lastResults) { results.replaceChildren(); return; }
      if (!lastResults.length) { results.replaceChildren(el('p', { class: 'pad muted' }, 'No jobs found. Try broader keywords such as "security analyst" or "cyber".')); return; }
      results.replaceChildren(...lastResults.map(job => {
        const fitBox = el('div', { class: 'fit' });
        return el('article', { class: 'job' },
          el('div', { class: 'job-title' }, job.url ? LC.ui.ext(job.url, job.title) : job.title),
          el('div', { class: 'small muted' }, [job.company, job.location, job.type, job.pay, job.posted && 'posted ' + job.posted].filter(Boolean).join(' · ')),
          el('div', { class: 'row' },
            el('button', { class: 'btn small', type: 'button', onclick: () => saveApp(job) }, '+ Track'),
            job.id ? el('button', { class: 'btn small', type: 'button', onclick: async e => {
              e.target.disabled = true; fitBox.replaceChildren(el('p', { class: 'small muted' }, 'Reading the job description…'));
              try { const text = await LC.jobs.details(job.id); if (LC.app.alive(my)) fitBox.replaceChildren(fitView(text)); }
              catch (err) { fitBox.replaceChildren(el('p', { class: 'small err-text' }, LC.connectorError(err, LC.jobs.SERVER))); }
              e.target.disabled = false;
            } }, 'Check my fit') : null),
          fitBox);
      }));
    }

    body.append(el('section', { class: 'card' }, el('h2', {}, 'Search'),
      LC.jobs.available() ? null : el('p', { class: 'small muted' }, 'Opens your search on Indeed, LinkedIn and We Work Remotely. (The online version searches Indeed right here.)'),
      form, results));
    if (lastResults || lastError) renderResults();

    // ---- fit check from pasted text (works everywhere) ----
    const paste = el('textarea', { id: 'job-desc', rows: 6, placeholder: 'Paste a job description here…' });
    const pasteOut = el('div', { class: 'fit' });
    body.append(el('section', { class: 'card' }, el('h2', {}, 'Check a job'),
      el('p', { class: 'small muted' }, 'Compares the skills a job asks for with your plan progress. Nothing is sent anywhere.'),
      paste,
      el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', onclick: () => pasteOut.replaceChildren(fitView(paste.value)) }, 'Check my fit')),
      pasteOut));

    // ---- application pipeline ----
    const list = apps();
    body.append(el('section', {},
      el('div', { class: 'section-head' }, el('h2', {}, 'Applications'),
        el('button', { class: 'btn small', type: 'button', onclick: addManual }, '+ Add one')),
      el('div', { class: 'scroll-x' }, el('div', { class: 'pipeline' }, STAGES.map(([key, label]) => {
        const items = list.filter(a => a.status === key);
        return el('div', { class: 'pcol' }, el('h3', {}, el('span', {}, label), el('span', { class: 'mono muted' }, String(items.length))),
          items.map(appCard));
      })))));
  };

  function fitView(text) {
    if (!text || text.trim().length < 40) return el('p', { class: 'small muted' }, 'Paste the full description so there is enough to compare.');
    const rows = LC.jobs.fit(text);
    if (!rows.length) return el('p', { class: 'small muted' }, 'None of the usual SOC skills were mentioned. It may not be a security operations role.');
    const have = rows.filter(r => r.level === 'have').length;
    return el('div', {},
      el('p', { class: 'small' }, el('b', {}, `${have} of ${rows.length}`), ' skills this job mentions already have evidence in your plan.'),
      el('ul', { class: 'fit-list' }, rows.map(r => el('li', { class: 'fit-' + r.level },
        el('b', {}, { have: '✓ ', doing: '◐ ', gap: '○ ' }[r.level] + r.skill.label),
        r.skill.proof ? el('span', { class: 'muted' }, ' · ' + r.skill.proof)
          : r.next ? el('span', {}, ' · next: ', el('button', { class: 'link-btn', type: 'button', onclick: () => LC.screens.plan(r.next.id) }, r.next.title))
            : el('span', { class: 'muted' }, ' · not in your plan yet: worth a lab or a course')))));
  }

  function appCard(a) {
    const sel = el('select', { 'aria-label': 'Stage for ' + a.title, onchange: e => {
      LC.store.update('apps', l => l.map(x => (x.id === a.id ? Object.assign({}, x, { status: e.target.value, date: LC.ui.dayKey(Date.now()) }) : x)));
      LC.screens.jobs();
    } }, STAGES.map(([k, label]) => el('option', { value: k }, label)));
    sel.value = a.status;
    return el('div', { class: 'app-card' },
      el('b', {}, a.url ? LC.ui.ext(a.url, a.title) : a.title),
      el('span', { class: 'muted' }, [a.company, a.location].filter(Boolean).join(' · ')),
      el('span', { class: 'mono fine' }, 'since ' + a.date),
      el('div', { class: 'row', style: { marginTop: '2px' } }, sel,
        el('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
          if (await LC.ui.confirmBox('Remove this application?', `"${a.title}" will be removed from your tracker.`, 'Remove')) {
            LC.store.update('apps', l => l.filter(x => x.id !== a.id)); LC.screens.jobs();
          }
        } }, 'Remove')));
  }

  function addManual() {
    const f = {
      title: el('input', { type: 'text', id: 'app-title', maxlength: 120, placeholder: 'e.g. Junior SOC Analyst' }),
      company: el('input', { type: 'text', id: 'app-co', maxlength: 80 }),
      location: el('input', { type: 'text', id: 'app-loc', maxlength: 80, placeholder: 'Remote, Lilongwe…' }),
      url: el('input', { type: 'url', id: 'app-url', maxlength: 400, placeholder: 'https://…' })
    };
    const m = LC.ui.modal('Add an application', [
      el('div', { class: 'form-grid' },
        el('label', { for: 'app-title' }, 'Role'), f.title, el('label', { for: 'app-co' }, 'Company'), f.company,
        el('label', { for: 'app-loc' }, 'Location'), f.location, el('label', { for: 'app-url' }, 'Link'), f.url),
      el('div', { class: 'row end' }, el('button', { class: 'btn primary', type: 'button', onclick: () => {
        if (!f.title.value.trim()) { LC.ui.toast('Add the role title.', 'err'); return; }
        const url = f.url.value.trim();
        saveApp({ title: f.title.value.trim(), company: f.company.value.trim(), location: f.location.value.trim(), url: /^https?:\/\//i.test(url) ? url : '' });
        m.close(); LC.screens.jobs();
      } }, 'Add'))]);
  }
})();
