// Loads the app's scripts in order. Every entry page includes only this file, so the script list lives in one place.
// Classic scripts, not modules, so the app also works by double-clicking index.html.
(function () {
  const FILES = [
    'js/core/ui.js', 'js/core/storage.js', 'js/core/cloud.js', 'js/core/stats.js', 'js/core/srs.js',
    'content/plan.js', 'content/books.js', 'content/decks.js', 'content/drills.js', 'content/attack.js', 'content/tools.js', 'content/blocks.js', 'content/certs.js', 'content/questions.js', 'content/attacks.js', 'content/law.js',
    'js/core/catalog.js', 'js/core/packs.js', 'js/core/notes.js', 'js/core/planner.js',
    'js/core/ai.js', 'js/core/connectors.js',
    'js/core/path.js', 'js/core/app.js',
    'js/templates/flashcards.js', 'js/templates/quiz.js', 'js/templates/logdrill.js', 'js/templates/exam.js',
    'js/screens/today.js', 'js/screens/plan.js', 'js/screens/practice.js', 'js/screens/library.js', 'js/screens/certs.js', 'js/screens/attacks.js', 'js/screens/law.js',
    'js/screens/lab.js', 'js/screens/jobs.js', 'js/screens/progress.js', 'js/screens/settings.js', 'js/screens/maker.js',
    'js/core/boot.js'
  ];
  FILES.forEach(src => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;   // dynamically added scripts run in insertion order only with async = false
    s.onerror = () => { const m = document.getElementById('app'); if (m) m.insertAdjacentHTML('beforeend', '<p class="boot-error">Could not load ' + src + '.</p>'); };
    document.head.appendChild(s);
  });
})();
