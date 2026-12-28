(async () => {
  const cases = [
    { lang: 'tr', version: '99.0.1', later: 'Daha sonra', now: 'Şimdi güncelle' },
    { lang: 'en', version: '99.0.2', later: 'Later', now: 'Update now' },
    { lang: 'ar', version: '99.0.3', later: 'لاحقًا', now: 'حدّث الآن' }
  ];
  const dialogs = () => [...document.querySelectorAll('.modal-backdrop')];
  const prompt = (version) => dialogs().find((modal) => modal.querySelector('h2')?.textContent.includes(version));
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  // The fixture supplies the manifest without a network connection.
  Object.defineProperty(navigator, 'onLine', { value: true });
  let updateClicks = 0;
  const run = FC.updater.run;
  FC.updater.run = async () => { updateClicks++; };
  try {
    for (const { lang, version, later, now } of cases) {
      UI.setLang(lang);
      for (const modal of dialogs()) modal.querySelector('.modal-header button')?.click();
      if (lang === 'ar') {
        UI.go('settings');
        document.querySelector('[data-topbar-toggle="update"]').click();
        assert(document.querySelector('[data-topbar-action="update"]').hidden, 'Update button must be hidden before checking');
        UI.go('dashboard');
      }
      const manifest = {
        schema: 1, app: 'iha-mufredat', version,
        assets: { 'win-app': { file: 'app.asar', size: 1, sha256: 'a'.repeat(64) } }
      };
      FC.updater._config({
        app: manifest.app, version: window.APP_VERSION, channel: 'win-app',
        manifestUrl: 'https://example.invalid/latest.json',
        fetch: async () => new Response(JSON.stringify(manifest))
      });
      await FC.updater.check({ silent: true });
      const modal = prompt(version);
      assert(modal?.getClientRects().length, `Visible ${lang} update prompt missing`);
      const buttons = [...modal.querySelectorAll('.modal-footer button')];
      const labels = buttons.map((button) => button.textContent.trim());
      assert(labels[0] === later && labels[1] === now && labels.length === 2, `${lang}: unexpected update choices ${labels.join(', ')}`);
      if (lang === 'ar') {
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true }));
        assert(UI.R.page === 'dashboard' && prompt(version) === modal, 'Settings shortcut disrupted the update prompt');
        buttons[1].click();
        assert(updateClicks === 1, 'Update now did not start the updater');
      } else {
        buttons[0].click();
        assert(updateClicks === 0, 'Later started the updater');
        await FC.updater.check({ silent: true });
        assert(!prompt(version), 'The deferred prompt reopened in the same session');
        assert(document.querySelector('.topbar .update-act.avail')?.getClientRects().length, 'Deferred update control is hidden');
      }
    }
  } finally {
    FC.updater.run = run;
  }
})();
