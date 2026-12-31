// All saved data. Each area is one JSON value under one key, kept in localStorage ("sp.<key>").
// When the app runs as the online version, every area is also mirrored to the online document store
// (doc "data/users/<your id>/<key>" = { v: value, t: savedAt }, private to you) so progress follows you between
// devices. The newer copy wins.
//
// Areas:
//   settings  name, start date, goals, theme            progress  plan task status { taskId: 'doing'|'done' }
//   notes     notes per task or book { id: text }        books     book status { bookId: 'doing'|'done' }
//   srs       card schedule { cardId: {b, due, n, l} }   records   study history (see stats.js)
//   lablog    lab and challenge write-ups                apps      job applications
//   cards     your own flashcards
window.LC = window.LC || {};

LC.store = (function () {
  const PREFIX = 'sp.';
  const AREAS = ['settings', 'progress', 'notes', 'books', 'srs', 'records', 'lablog', 'apps', 'cards'];
  const SETTING_DEFAULTS = {
    name: '', startDate: '', theme: 'system', dailyGoal: 45, weeklyGoal: 6,
    newPerSession: 15, level: '', months: 12, credentials: '', jobQuery: 'SOC analyst', jobLocation: 'remote', jobCountry: 'US', studyTime: '18:00'
  };
  const EMPTY = { settings: {}, progress: {}, notes: {}, books: {}, srs: {}, records: [], lablog: [], apps: [], cards: [] };
  const MAX_DOC = 240 * 1024;   // the online store takes documents up to 256 KiB

  const cache = {}, stamp = {};
  const listeners = new Set();

  function readLocal(key) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw) { const d = JSON.parse(raw); if (d && 'v' in d) { stamp[key] = d.t || 0; return d.v; } }
    } catch (e) { /* blocked or corrupt: start empty */ }
    stamp[key] = 0;
    return JSON.parse(JSON.stringify(EMPTY[key]));
  }
  function writeLocal(key) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify({ v: cache[key], t: stamp[key] })); }
    catch (e) { LC.ui && LC.ui.toast('Browser storage is full or blocked. Download a backup in Settings.', 'err'); }
  }
  AREAS.forEach(k => { cache[k] = readLocal(k); });

  function get(key) { return cache[key]; }

  // Replace an area's value and save it everywhere. Callers pass a new object/array (never mutate in place).
  function set(key, value) {
    cache[key] = value;
    stamp[key] = Date.now();
    writeLocal(key);
    queueCloud(key);
    listeners.forEach(fn => { try { fn(key); } catch (e) { /* ignore */ } });
  }
  function update(key, fn) { set(key, fn(get(key))); }

  function settings() { return Object.assign({}, SETTING_DEFAULTS, cache.settings); }
  function saveSettings(patch) { set('settings', Object.assign({}, cache.settings, patch)); }


  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // ---------- cloud mirror ----------
  const timers = {}, writing = {}, again = {};
  let syncStatus = 'local';            // 'local' | 'syncing' | 'synced' | 'error' | 'readonly'
  const statusListeners = new Set();
  function setStatus(s) { syncStatus = s; statusListeners.forEach(fn => fn(s)); }
  function status() { return syncStatus; }
  function onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }

  // Each viewer's progress lives in their own private area of the online store (data/users/<their id>/<area>),
  // which nobody else can read or write, so sharing the page never mixes people's plans.
  let uid = null;
  function ref(key) { return LC.cloud.db.doc('data/users/' + uid + '/' + key); }

  function queueCloud(key) {
    if (!LC.cloud || !LC.cloud.db || !uid) return;
    clearTimeout(timers[key]);
    setStatus('syncing');
    timers[key] = setTimeout(() => flush(key), 700);
  }
  async function flush(key) {
    timers[key] = null;
    const db = LC.cloud.db;
    if (!db || !uid) return;
    if (writing[key]) { again[key] = true; return; }
    writing[key] = true;
    do {
      again[key] = false;
      const body = { v: cache[key], t: stamp[key] };
      const size = JSON.stringify(body).length;
      if (size > MAX_DOC) {
        LC.ui.toast(`Your ${key} data is too large to sync. It is still saved in this browser; download a backup in Settings.`, 'err');
        break;
      }
      try { await ref(key).set(JSON.parse(JSON.stringify(body))); setStatus('synced'); }
      catch (e) { setStatus(e && e.code === 'invalid_argument' ? 'readonly' : 'error'); break; }
    } while (again[key]);
    writing[key] = false;
  }

  // Called once at boot after LC.cloud.ready: pull newer copies, push newer local ones, then listen live.
  async function connectCloud(onRemoteChange) {
    const db = LC.cloud.db;
    if (!db) { setStatus('local'); return; }
    try { uid = LC.cloud.user ? await LC.cloud.user.id() : null; } catch (e) { uid = null; }
    if (!uid) { setStatus('local'); return; }   // signed out or anonymous: keep everything in this browser
    setStatus('syncing');
    for (const key of AREAS) {
      const docRef = ref(key);
      docRef.onSnapshot(snap => {
        if (!snap.exists || timers[key] || writing[key]) return;   // our own write is on its way
        const d = snap.data();
        if (d && (d.t || 0) > (stamp[key] || 0)) {
          cache[key] = d.v; stamp[key] = d.t; writeLocal(key);
          onRemoteChange(key);
        } else if ((stamp[key] || 0) > (d && d.t || 0)) {
          queueCloud(key);                                         // this device has newer work
        }
        if (syncStatus === 'syncing' && !Object.values(timers).some(Boolean)) setStatus('synced');
      }, () => setStatus('error'));
      if (stamp[key]) {
        // first-time upload from a browser that already had data
        try { const s = await docRef.get(); if (!s.exists) queueCloud(key); } catch (e) { /* the snapshot reports errors */ }
      }
    }
    setTimeout(() => { if (syncStatus === 'syncing' && !Object.values(timers).some(Boolean)) setStatus('synced'); }, 4000);
  }

  // ---------- backup ----------
  function exportAll() {
    const out = { app: 'SOC Path', version: 1, exported: new Date().toISOString(), data: {} };
    AREAS.forEach(k => { out.data[k] = cache[k]; });
    return out;
  }
  function importAll(obj) {
    if (!obj || obj.app !== 'SOC Path' || !obj.data) throw new Error('This is not a SOC Path backup file.');
    AREAS.forEach(k => { if (k in obj.data) set(k, obj.data[k]); });
  }
  function resetAll() { AREAS.forEach(k => set(k, JSON.parse(JSON.stringify(EMPTY[k])))); }

  return { get, set, update, settings, saveSettings, onChange, connectCloud, status, onStatus, exportAll, importAll, resetAll, AREAS, SETTING_DEFAULTS };
})();
