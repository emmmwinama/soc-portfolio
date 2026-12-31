// Starts the app: theme, first screen, then (in the online version) cloud sync.
(function () {
  LC.theme.apply(LC.theme.current());
  const hash = (location.hash || '').replace('#', '');
  (LC.screens[hash] || LC.screens.today)();
  LC.cloud.ready.then(() => {
    LC.store.connectCloud(() => LC.app.refresh());
    LC.app.refresh();   // downloads, connectors and the AI helper may have just become available
  });
})();
