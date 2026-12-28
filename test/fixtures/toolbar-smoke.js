async function toolbarSmoke(phase) {
  const $ = (selector) => document.querySelector(selector);
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const ids = ['menu', 'dashboard', 'search', 'program', 'announcements', 'agent', 'cloud-sync', 'lan',
    'update', 'theme', 'language', 'settings', 'minimize', 'half', 'fullscreen', 'close'];
  const action = (id) => $(`[data-topbar-action="${id}"]`);
  const checkbox = (id) => $(`[data-topbar-toggle="${id}"]`);
  const settings = () => assert($('#ust-serit'), `${phase}: settings card missing on ${UI.R.page}`);
  const shortcut = () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
    key: ',', ctrlKey: true, bubbles: true, cancelable: true
  }));
  const allHidden = () => assert(ids.every((id) => action(id)?.hidden), 'Persisted actions must all be hidden');

  if (phase === 'desktop') {
    for (const close of document.querySelectorAll('.modal-backdrop .modal-header button')) close.click();
    assert(document.documentElement.dataset.scheme === 'falcon', 'Default scheme');
    assert(ids.every((id) => action(id) && !action(id).hidden), 'Every action is enabled by default');
    const theme = FC.look.effective();
    action('theme').click();
    assert(FC.look.effective() !== theme, 'Theme button did not switch theme');
    action('settings').click();
    settings();
    for (const id of ids) {
      const node = action(id);
      assert(checkbox(id)?.checked, `Missing default checkbox for ${id}`);
      checkbox(id).click();
      assert(node.hidden && !node.getClientRects().length, `${id} did not hide`);
      checkbox(id).click();
      assert(action(id) === node && !node.hidden, `${id} did not return in place`);
    }
    for (const id of ids) checkbox(id).click();
    assert($('#brand').getClientRects().length, 'Brand identity should remain visible');
    UI.go('help');
    $('#sidebar [data-go="settings"]').click();
    settings();
    return;
  }

  allHidden();
  assert(FC.look.effective() === 'light', 'Theme selection did not persist');
  UI.go('help');
  shortcut();
  settings();
  if (phase === 'reload') return;

  const frame = () => new Promise(requestAnimationFrame);
  await frame();
  assert(innerWidth === 320, `Expected a 320px viewport, got ${innerWidth}`);
  UI.go('help');
  const fallback = $('.bottombar [data-go="settings"]');
  assert(fallback.getClientRects().length, 'Mobile settings navigation missing');
  fallback.click();
  settings();
  const headings = { tr: 'Üst şerit', en: 'Top toolbar', ar: 'الشريط العلوي' };
  for (const [lang, heading] of Object.entries(headings)) {
    UI.setLang(lang);
    assert($('#topbar-title').textContent.trim() === heading, `Missing ${lang} heading`);
    for (const id of ids) checkbox(id).click();
    await frame();
    assert(document.documentElement.scrollWidth <= innerWidth, `${lang}: horizontal page overflow`);
    const main = $('#main');
    const bounds = main.getBoundingClientRect();
    const outside = [...main.querySelectorAll('*')].filter((node) => {
      const box = node.getBoundingClientRect();
      return box.width && (box.left < bounds.left - 1 || box.right > bounds.left + main.clientWidth + 1 ||
        node.clientWidth && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX === 'visible');
    }).slice(0, 18).map((node) => `${node.tagName}.${node.getAttribute('class')}#${node.id} ${node.scrollWidth}/${node.clientWidth}`);
    assert(main.scrollWidth <= main.clientWidth + 1, `${lang}: settings content overflow (${main.scrollWidth}/${main.clientWidth}) ${outside.join(', ')}`);
    const header = $('.topbar');
    assert(header.scrollWidth <= header.clientWidth + 1, `${lang}: toolbar overflow`);
    const absent = ids.filter((id) => !action(id).getClientRects().length);
    assert(!absent.length, `${lang}: enabled actions absent at ${innerWidth}px: ${absent.join(', ')}`);
    action('menu').click();
    assert(getComputedStyle($('#sidebar')).visibility === 'visible', `${lang}: sidebar did not open`);
    $('#sidebar [data-go="settings"]').click();
    settings();
    for (const id of ids) checkbox(id).click();
  }
  UI.go('help');
  shortcut();
  settings();
  allHidden();
  assert(!window.__ihaErrors.length, window.__ihaErrors.join(', '));
}
