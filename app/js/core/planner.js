// Today's plan: the three or four most useful things to do next, worked out from your progress.
//   1. the next unfinished task in the current two-week block, then in the stage you are in, then the earliest one
//   2. cards and drills that are due for review
//   3. the book you are reading, or the first "start here" book for your current stage
//   4. a log drill to keep investigation skills sharp
// Each item: { kind (Task, Review, Learn, Read, Drill), title, why, done, go() }
window.LC = window.LC || {};

LC.planner = (function () {
  function nextTask() {
    const progress = LC.store.get('progress');
    const open = t => progress[t.id] !== 'done';
    // the current block of the execution plan decides first
    const block = LC.store.settings().startDate ? LC.catalog.currentBlock() : null;
    const inBlock = block ? block.do.map(([id]) => LC.catalog.task(id)).filter(t => t && open(t)) : [];
    if (inBlock.length) return inBlock.find(t => progress[t.id] === 'doing') || inBlock[0];
    const now = LC.catalog.currentStages();
    const pool = now.length ? LC.catalog.tasks().filter(t => now.includes(t.stage)) : LC.catalog.tasks().filter(t => !t.stage.allYear);
    // in-progress work first, then the first open task in plan order
    return pool.find(t => progress[t.id] === 'doing') || pool.find(open) || LC.catalog.tasks().find(open) || null;
  }

  function nextBook() {
    const status = LC.store.get('books');
    const all = LC.catalog.books();
    const reading = all.find(b => status[b.id] === 'doing');
    if (reading) return { book: reading, reading: true };
    const stageNames = LC.catalog.currentStages().map(s => s.id);
    const wantsStage = b => {
      const label = b.shelf.stage;   // "Stage 1", "Stages 2–3", "Any time"...
      const nums = (label.match(/\d/g) || []).map(n => 's' + n);
      return !stageNames.length ? nums.includes('s1') : nums.some(n => stageNames.includes(n));
    };
    const pick = all.find(b => b.core && !status[b.id] && wantsStage(b)) || all.find(b => b.core && !status[b.id]);
    return pick ? { book: pick, reading: false } : null;
  }

  function dueCounts() {
    const cards = LC.srs.counts(LC.catalog.allCards().map(c => c.id));
    const drills = LC.srs.counts(LC.catalog.drills().map(d => d.sid));
    return { cards: cards.due, drills: drills.due, freshDrills: drills.fresh };
  }

  function today() {
    const items = [];
    const day = LC.ui.dayKey(Date.now());
    const recsToday = LC.stats.all().filter(r => LC.ui.dayKey(r.t) === day);

    const t = nextTask();
    if (t) items.push({
      kind: 'Task', title: t.title, done: false,
      why: (LC.store.get('progress')[t.id] === 'doing' ? 'In progress · ' : 'Next in ') + t.stage.name,
      go: () => LC.screens.plan(t.id)
    });

    const due = dueCounts();
    if (due.cards) items.push({
      kind: 'Review', title: `Review ${LC.ui.plural(due.cards, 'card')}`, why: 'Due today. Ten minutes keeps them in long-term memory.',
      done: false, go: () => LC.app.play(LC.packs.review())
    });
    else items.push({
      kind: 'Learn', title: 'Learn new flashcards', why: recsToday.some(r => r.k === 'cards') ? 'Done today' : 'Nothing due. Add a few new cards.',
      done: recsToday.some(r => r.k === 'cards'), go: () => LC.screens.practice()
    });

    const b = nextBook();
    if (b) items.push({
      kind: 'Read', title: b.book.title, done: false,
      why: b.reading ? 'You are reading this. Add a note when you finish a chapter.' : `Start here · ${b.book.shelf.name}`,
      go: () => LC.screens.library(b.book.id)
    });

    if (LC.catalog.drills().length) items.push({
      kind: 'Drill', title: due.drills ? `${LC.ui.plural(due.drills, 'log drill')} due` : 'One log drill',
      why: 'Read raw logs and decide what happened. This is the job.',
      done: recsToday.some(r => r.k === 'drill'), go: () => LC.app.play(LC.packs.drills())
    });
    return items;
  }

  return { today, nextTask, nextBook, dueCounts };
})();
