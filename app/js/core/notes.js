// Notes attached to any task or book (stored in the 'notes' area as { id: text }).
window.LC = window.LC || {};

LC.notes = (function () {
  const { el } = LC.ui;
  function get(id) { return LC.store.get('notes')[id] || ''; }
  function set(id, text) {
    LC.store.update('notes', n => {
      const next = Object.assign({}, n);
      if (text.trim()) next[id] = text; else delete next[id];
      return next;
    });
  }
  function has(id) { return !!get(id).trim(); }

  // A notes box that saves itself while you type (one save per pause).
  function editor(id, placeholder) {
    let timer = null;
    const state = el('span', { class: 'fine' }, has(id) ? 'Saved' : '');
    const box = el('textarea', { class: 'notes-box', id: 'note-' + id, rows: 4, placeholder: placeholder || 'Takeaways, page numbers, commands that worked…' });
    box.value = get(id);
    box.addEventListener('input', () => {
      state.textContent = 'Saving…';
      clearTimeout(timer);
      timer = setTimeout(() => { set(id, box.value); state.textContent = 'Saved'; }, 600);
    });
    box.addEventListener('blur', () => { if (timer) { clearTimeout(timer); timer = null; set(id, box.value); state.textContent = 'Saved'; } });
    return el('div', { class: 'notes-wrap' }, el('label', { class: 'fine', for: 'note-' + id }, 'Notes'), box, state);
  }
  return { get, set, has, editor };
})();
