// The path: the whole plan drawn as a rising staircase, one step per two-week block. Used on Today and Plan.
// Steps show finished, unfinished, current and upcoming blocks; click one to open it on the Plan screen.
window.LC = window.LC || {};

LC.path = (function () {
  const { el } = LC.ui;

  function state(block, now, progress) {
    if (block.do.every(([id]) => progress[id] === 'done')) return 'done';
    if (block.n === now.n) return 'now';
    return block.n < now.n ? 'missed' : 'next';
  }
  const WORDS = { done: 'finished', now: 'you are here', missed: 'not finished yet', next: 'coming up' };

  // selected: the block number outlined on the staircase. onPick(n): called when a step is clicked.
  function stairs(selected, onPick) {
    const all = LC.catalog.blocks(), now = LC.catalog.currentBlock(), progress = LC.store.get('progress');
    const month = d => d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    return el('div', { class: 'path' },
      el('div', { class: 'path-steps', role: 'group', 'aria-label': `Your plan in ${all.length} steps` }, all.map((b, i) => {
        const s = state(b, now, progress);
        const label = `Weeks ${b.weekFrom}–${b.weekTo}: ${b.focus} (${WORDS[s]})`;
        return el('button', { class: 'step', type: 'button', 'data-s': s, 'data-now': b.n === now.n, 'data-on': b.n === selected, title: label, 'aria-label': label,
          'aria-current': b.n === now.n ? 'step' : null, style: { '--h': (14 + 86 * (i + 1) / all.length).toFixed(1) + '%' }, onclick: () => onPick(b.n) });
      })),
      el('div', { class: 'path-ends' },
        el('span', {}, all[0].from ? month(all[0].from) : 'Start'),
        el('span', {}, (all[0].to ? month(all[all.length - 1].to) + ' · ' : '') + 'SOC analyst')));
  }

  // Tasks planned for earlier blocks that are still open and don't come back later.
  function behind() {
    const now = LC.catalog.currentBlock(), progress = LC.store.get('progress');
    const ahead = new Set(), late = new Set();
    LC.catalog.blocks().forEach(b => b.do.forEach(([id]) => (b.n >= now.n ? ahead : late).add(id)));
    return [...late].filter(id => !ahead.has(id) && progress[id] !== 'done').map(LC.catalog.task).filter(Boolean);
  }
  return { stairs, behind };
})();
