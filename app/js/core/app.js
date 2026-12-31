// Screen router and practice player. Screens live in js/screens/ and register on LC.screens; the player runs a
// pack's activities one after another through the templates in js/templates/.
window.LC = window.LC || {};

LC.app = (function () {
  const { el } = LC.ui;
  const root = document.getElementById('app');
  let session = 0;            // bumps on every screen change so stale async work can bail out
  let cleanups = [];
  let current = null;         // { name, args } of the screen on show, for re-rendering after a sync

  // Main sections, in the order you use them. Settings sits on the right with the theme switch.
  const NAV = [
    ['today', 'Today'], ['plan', 'Plan'], ['practice', 'Practice'], ['library', 'Library'], ['certs', 'Certificates'],
    ['lab', 'Lab log'], ['progress', 'Progress'], ['jobs', 'Jobs']
  ];

  function clear() {
    session++;
    cleanups.splice(0).forEach(f => { try { f(); } catch (e) { /* ignore */ } });
    root.replaceChildren();
    window.scrollTo(0, 0);
    return session;
  }
  function onClear(fn) { cleanups.push(fn); }
  function alive(my) { return my === session; }

  function topbar(active) {
    const nav = NAV.filter(([id]) => LC.screens[id]).map(([id, label]) =>
      el('button', { class: 'nav-btn' + (active === id ? ' active' : ''), type: 'button', 'aria-current': active === id ? 'page' : null,
        onclick: () => LC.screens[id]() }, label));
    const sync = el('span', { class: 'sync', title: '' });
    const paintSync = s => {
      const map = { local: ['', ''], syncing: ['Syncing…', 'Saving to your account'], synced: ['Synced', 'Saved to your account; open this page on any device'],
        error: ['Offline', 'Could not reach your account; saved in this browser'], readonly: ['View only', 'You can view this copy but not save to it'] };
      const [label, title] = map[s] || ['', ''];
      sync.textContent = label; sync.title = title; sync.className = 'sync ' + s;
    };
    paintSync(LC.store.status());
    onClear(LC.store.onStatus(paintSync));
    const theme = el('button', { class: 'nav-btn icon-only', type: 'button' });
    const paintTheme = () => { const t = LC.theme.current(); theme.replaceChildren(LC.ui.icon(t)); theme.title = theme.ariaLabel = 'Theme: ' + LC.theme.LABEL[t]; };
    theme.addEventListener('click', () => { const t = LC.theme.cycle(); paintTheme(); LC.ui.toast('Theme: ' + LC.theme.LABEL[t]); });
    paintTheme();
    const settings = el('button', { class: 'nav-btn icon-only' + (active === 'settings' ? ' active' : ''), type: 'button',
      title: 'Settings', 'aria-label': 'Settings', 'aria-current': active === 'settings' ? 'page' : null, onclick: () => LC.screens.settings() }, LC.ui.icon('settings'));
    return el('header', { class: 'topbar' },
      el('button', { class: 'brand', type: 'button', onclick: () => LC.screens.today() },
        el('span', { class: 'brand-mark', 'aria-hidden': 'true' }), el('span', { class: 'brand-text' }, 'SOC Path')),
      el('div', { class: 'top-tail' }, sync, theme, settings),
      el('nav', { class: 'nav', 'aria-label': 'Main' }, nav));
  }

  // Phones: the four daily screens at the bottom of the screen, everything else under More.
  function tabbar(active) {
    const daily = NAV.slice(0, 4), rest = NAV.slice(4).concat([['settings', 'Settings']]);
    const inMore = rest.some(([id]) => id === active);
    const btn = (id, label, on, go) => el('button', { class: 'tab' + (on ? ' active' : ''), type: 'button', 'aria-current': on ? 'page' : null, onclick: go }, LC.ui.icon(id), label);
    return el('nav', { class: 'tabbar', 'aria-label': 'Main' },
      daily.map(([id, label]) => btn(id, label, id === active, () => LC.screens[id]())),
      btn('more', 'More', inMore, () => {
        const m = LC.ui.modal('More', el('div', { class: 'more-list' }, rest.filter(([id]) => LC.screens[id]).map(([id, label]) =>
          el('button', { class: 'btn', type: 'button', onclick: () => { m.close(); LC.screens[id](); } }, label))));
      }));
  }

  // Every screen calls this: clears the old one, draws the top bar, returns { my, body }.
  function page(name, args, cls) {
    const tab = name === 'attacks' || name === 'law' ? 'plan' : name;     // these two live under Plan
    const my = clear();
    current = { name, args };
    const body = el('main', { class: 'page ' + (cls || '') });
    root.append(el('div', { class: 'screen' }, topbar(tab), body, tabbar(tab)));
    return { my, body };
  }
  // Redraw the visible screen (after a sync brought newer data from another device).
  function refresh() {
    if (!current || current.name === 'play') return;
    const fn = LC.screens[current.name];
    if (fn) fn(...(current.args || []));
  }

  // ---------- practice player ----------
  function play(pack) {
    const my = clear();
    current = { name: 'play' };
    let idx = 0;
    const results = [];
    const t0 = Date.now();
    const timerEl = el('span', { class: 'play-timer', 'aria-label': 'Time in this session' }, '0:00');
    const tick = setInterval(() => { timerEl.textContent = LC.ui.fmtTime((Date.now() - t0) / 1000); }, 1000);
    onClear(() => clearInterval(tick));
    const stage = el('div', { class: 'play-stage' });
    const quit = () => (results.length ? summary(pack, results, Math.round((Date.now() - t0) / 1000)) : LC.screens.practice());
    root.append(el('div', { class: 'screen play' },
      el('header', { class: 'play-top' },
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Leave practice', onclick: quit }, '✕'),
        el('div', { class: 'play-title' }, el('span', { 'aria-hidden': 'true' }, pack.icon), el('strong', {}, pack.title)), timerEl),
      stage));

    let actCleanups = [];
    function run() {
      actCleanups.splice(0).forEach(f => { try { f(); } catch (e) { /* ignore */ } });
      stage.replaceChildren();
      window.scrollTo(0, 0);
      const act = pack.activities[idx];
      const tpl = LC.templates[act.template];
      if (!tpl) { stage.append(el('p', {}, 'Unknown activity type: ' + act.template)); return; }
      const startedAt = Date.now();
      let submitted = false;
      const api = {
        alive: () => alive(my),
        onCleanup: fn => actCleanups.push(fn),
        secs: () => (Date.now() - startedAt) / 1000,
        settings: LC.store.settings(),
        // Saves this activity's result once. res: { right, wrong }
        submit(res) {
          if (submitted) return;
          submitted = true;
          const secs = Math.round(api.secs());
          LC.stats.record({ k: tpl.kind, p: pack.id, s: secs, r: res.right || 0, w: res.wrong || 0 });
          results.push({ title: act.title || tpl.name, right: res.right || 0, wrong: res.wrong || 0, missed: res.missed || [] });
        },
        next() {
          idx++;
          if (idx >= pack.activities.length) summary(pack, results, Math.round((Date.now() - t0) / 1000)); else run();
        },
        isLast: () => idx === pack.activities.length - 1
      };
      onClear(() => actCleanups.splice(0).forEach(f => { try { f(); } catch (e) { /* ignore */ } }));
      tpl.render(stage, act, api);
    }
    run();
  }

  function continueBar(api, label) {
    return el('div', { class: 'continue-bar' },
      el('button', { class: 'btn primary', type: 'button', onclick: () => api.next() }, label || (api.isLast() ? 'Finish' : 'Next')));
  }

  function summary(pack, results, secs) {
    page('summary');
    const right = results.reduce((a, r) => a + r.right, 0), total = results.reduce((a, r) => a + r.right + r.wrong, 0);
    const missed = results.flatMap(r => r.missed);
    const body = root.querySelector('.page');
    body.append(el('section', { class: 'card summary' },
      el('h1', {}, 'Session complete'),
      el('p', { class: 'muted' }, `${pack.title} · ${LC.ui.fmtMins(secs)} logged to today`),
      total ? el('div', { class: 'big-score' }, el('strong', {}, `${right}/${total}`), el('small', {}, 'right first time')) : null,
      missed.length ? el('div', {}, el('h3', {}, 'Review these'), el('ul', { class: 'missed' }, missed.map(m => el('li', {}, el('b', {}, m.q), ' · ', m.a)))) : null,
      el('div', { class: 'row center' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => LC.screens.today() }, 'Back to today'),
        el('button', { class: 'btn', type: 'button', onclick: () => play(pack) }, 'Go again'),
        el('button', { class: 'btn', type: 'button', onclick: () => LC.screens.practice() }, 'All practice'))));
  }

  return { page, clear, onClear, alive, refresh, play, continueBar, topbar };
})();
