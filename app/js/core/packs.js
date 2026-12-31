// Practice packs, built from the content files. Same shape as FluentPath packs:
//   { id, title, icon, desc, activities: [{ template, ...fields }] }
// Templates live in js/templates/ and receive the activity object.
window.LC = window.LC || {};

LC.packs = (function () {
  function review() {
    return { id: 'review', title: 'Due review', icon: '⟳', desc: 'Every card due today, across all decks.',
      activities: [{ template: 'flashcards', source: 'due', title: 'Due review' }] };
  }
  function deckCards(deckId) {
    const d = LC.catalog.deck(deckId);
    return { id: 'cards:' + deckId, title: d.name, icon: '▤', desc: 'Flashcards',
      activities: [{ template: 'flashcards', source: 'deck', deck: deckId, title: d.name }] };
  }
  function deckQuiz(deckId) {
    const d = LC.catalog.deck(deckId);
    return { id: 'quiz:' + deckId, title: d.name + ' quiz', icon: '?', desc: 'Multiple choice',
      activities: [{ template: 'quiz', deck: deckId, title: d.name + ' quiz', count: 12 }] };
  }
  function drills() {
    return { id: 'drills', title: 'Log drills', icon: '≡', desc: 'Read the log, decide what happened.',
      activities: [{ template: 'logdrill', title: 'Log drills', count: 6 }] };
  }
  function exam(certId) {
    const c = LC.catalog.cert(certId);
    return { id: 'exam:' + certId, title: c.name + ' practice', icon: '?', desc: 'Practice exam',
      activities: [{ template: 'exam', cert: certId, title: c.name + ' practice exam' }] };
  }
  function attackQuiz(id) {
    const m = [...LC.ATTACKS, LC.LAW].find(x => x.id === id);
    return { id: 'attack:' + id, title: m.name, icon: '?', desc: m === LC.LAW ? 'Law quiz' : 'Attack track quiz', activities: [{ template: 'exam', module: id, title: m.name + ' quiz' }] };
  }
  return { exam, attackQuiz, review, deckCards, deckQuiz, drills };
})();
