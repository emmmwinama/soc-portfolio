// Shared helpers: element builder, small utilities, theme, and the template registry.
window.LC = window.LC || {};

LC.templates = {};
LC.registerTemplate = function (tpl) { LC.templates[tpl.id] = tpl; };
LC.screens = LC.screens || {};

LC.ui = (function () {
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'style' && typeof v === 'object') {
          for (const [sk, sv] of Object.entries(v)) {
            if (sk.startsWith('--')) e.style.setProperty(sk, sv); else e.style[sk] = sv;
          }
        } else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (k === 'value') e.value = v;
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      e.append(c.nodeType ? c : String(c));
    }
    return e;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }
  function fmtTime(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function fmtMins(secs) {
    const m = Math.round((secs || 0) / 60);
    return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ' min';
  }
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
  function plural(n, word, many) { return n + ' ' + (n === 1 ? word : (many || word + 's')); }
  function dayKey(t) {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function toast(msg, kind) {
    const t = el('div', { class: 'toast' + (kind ? ' ' + kind : ''), role: 'status' }, msg);
    document.body.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  // A centred dialog. Returns { close, box }. `content` is a node or array of nodes.
  function modal(title, content, opts) {
    opts = opts || {};
    const back = el('div', { class: 'modal-back' });
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (opts.onClose) opts.onClose(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'modal-head' }, el('h2', {}, title),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, '✕')),
      el('div', { class: 'modal-body' }, content));
    back.append(box);
    back.addEventListener('mousedown', e => { if (e.target === back) close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(back);
    const first = box.querySelector('input, textarea, select, button:not(.icon-btn)');
    if (first) first.focus();
    return { close, box };
  }

  // In-page confirm (the online version blocks window.confirm). Resolves true/false.
  function confirmBox(title, text, okLabel) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (!done) { done = true; m.close(); resolve(v); } };
      const m = modal(title, [
        el('p', {}, text),
        el('div', { class: 'row end' },
          el('button', { class: 'btn', type: 'button', onclick: () => finish(false) }, 'Cancel'),
          el('button', { class: 'btn danger', type: 'button', onclick: () => finish(true) }, okLabel || 'Confirm'))
      ], { onClose: () => { if (!done) { done = true; resolve(false); } } });
    });
  }

  // Saves a generated file. Locally: a normal browser download. In the online version the frame
  // blocks downloads, so it goes through the platform's `downloads` capability (the viewer confirms).
  async function download(name, text, type) {
    const dl = LC.cloud && LC.cloud.downloads;
    if (dl) {
      try { await dl.save({ filename: name, data: text }); toast('Saved ' + name); }
      catch (e) {
        if (e && e.code === 'declined') return;
        toast(e && e.code === 'rejected_extension' ? 'This file type cannot be saved here.' : 'Could not save the file here. Try the local app.', 'err');
      }
      return;
    }
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function bar(pct, cls) {
    return el('div', { class: 'bar ' + (cls || ''), role: 'progressbar', 'aria-valuenow': Math.round(clamp(pct, 0, 100)), 'aria-valuemin': 0, 'aria-valuemax': 100 },
      el('div', { class: 'bar-fill', style: { width: clamp(pct, 0, 100) + '%' } }));
  }

  // A link that opens outside the app.
  function ext(href, text, cls) { return el('a', { href, target: '_blank', rel: 'noopener', class: cls || null }, text); }

  // Copy text, falling back to selecting it when the clipboard is refused.
  async function copy(text, fallbackEl) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch (e) {
      if (fallbackEl) { const r = document.createRange(); r.selectNodeContents(fallbackEl); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      toast('Select the text and copy it with Ctrl+C');
    }
  }

  // A three-state toggle used for plan tasks and books: ○ not started → ◐ in progress → ✓ done.
  // labels: { undefined: 'To do', doing: 'In progress', done: 'Done' }
  function statusButton(state, labels, name, onChange) {
    const NEXT = { undefined: 'doing', doing: 'done', done: undefined };
    const MARK = { undefined: '', doing: '', done: '✓' };
    return el('button', {
      class: 'status', type: 'button', 'data-s': state || null,
      title: 'Click to change',
      'aria-label': `${name}: ${labels[state]}. Click to mark as ${labels[NEXT[state]].toLowerCase()}.`,
      onclick: () => onChange(NEXT[state])
    }, el('span', { class: 'status-dot', 'aria-hidden': 'true' }, MARK[state]), el('span', { class: 'status-label' }, labels[state]));
  }

  // Line icons. Fixed markup from this file only.
  const ICONS = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    plan: '<path d="M3 20h5v-5h5v-5h5V5h3"/>',
    practice: '<rect x="4" y="7" width="12" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2"/>',
    library: '<path d="M4 4h5a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h6z"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    system: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
    light: '<circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    dark: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" fill="currentColor"/>'
  };
  function icon(name) {
    const s = el('span', { class: 'icon', 'aria-hidden': 'true' });
    s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
    return s;
  }

  return { icon, el, shuffle, pick, uid, slug, fmtTime, fmtMins, clamp, mean, plural, dayKey, toast, modal, confirmBox, download, bar, ext, copy, statusButton };
})();

// Theme: 'system' follows the device, 'light' and 'dark' force a look. Saved in settings.
LC.theme = (function () {
  const ORDER = ['system', 'light', 'dark'];
  const LABEL = { system: 'Match device', light: 'Light', dark: 'Dark' };
  function current() { const t = LC.store.settings().theme; return ORDER.includes(t) ? t : 'system'; }
  function apply(t) {
    const root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
  }
  function set(t) { LC.store.saveSettings({ theme: t }); apply(t); }
  function cycle() { const t = ORDER[(ORDER.indexOf(current()) + 1) % ORDER.length]; set(t); return t; }
  return { current, apply, set, cycle, LABEL, ORDER };
})();
