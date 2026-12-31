// Detects whether the app is running as the online version, and if so which platform
// capabilities this view can use. Locally (the launcher, or index.html opened directly) everything stays null
// and the app runs entirely on browser storage, exactly like FluentPath.
//
//   LC.cloud.ready      resolves once detection has finished (immediately when local)
//   LC.cloud.db         online document store: progress syncs across your devices
//   LC.cloud.mcp        your connected services (Indeed, Google Calendar)
//   LC.cloud.sample     the AI helper, on your own account
//   LC.cloud.downloads  saving generated files (backups, Markdown, CSV)
//   LC.cloud.user       who is viewing, so each person's progress is saved privately
//
// The online entry page provides window.LC_HOST(name), which returns a promise for one capability.
window.LC = window.LC || {};

LC.cloud = (function () {
  const state = { db: null, mcp: null, sample: null, downloads: null, user: null, hosted: false };
  const api = {
    get db() { return state.db; },
    get mcp() { return state.mcp; },
    get sample() { return state.sample; },
    get downloads() { return state.downloads; },
    get user() { return state.user; },
    get hosted() { return state.hosted; },
    ready: null
  };

  const use = typeof window.LC_HOST === 'function' ? n => window.LC_HOST(n).catch(() => null) : null;
  if (!use) {
    api.ready = Promise.resolve(api);
  } else {
    state.hosted = true;
    api.ready = Promise.all(['db', 'mcp', 'sample', 'downloads', 'user'].map(n => use(n).then(v => { state[n] = v; })))
      .then(() => api, () => api);
  }
  return api;
})();
