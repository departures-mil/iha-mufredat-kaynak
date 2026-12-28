(async () => {
  const assert = (result, message) => { if (!result) throw new Error(message); };
  const wait = async (fn) => {
    for (let i = 0; i < 80; i++) {
      const result = fn();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Timed out waiting for ' + fn);
  };
  const el = (selector) => document.querySelector(selector);
  const top = () => [...document.querySelectorAll('.modal-wrap')].at(-1);
  const click = async (selector, root = document) => (await wait(() => root.querySelector(selector))).click();
  const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change')); };
  const tri = (tr, en, ar) => ({ tr, en, ar });
  const item = { id: 'toy-item', text: { ...tri('En az 5 dakika bekleyin.', 'Wait at most 2 hours.', ''), _mt: ['en'] } };
  const module = { id: 'toy-module', title: tri('Oyuncak uçak', 'Toy aircraft', 'طائرة لعبة'), items: [item] };
  const sibling = { id: 'toy-sibling', title: tri('Kâğıt', 'Paper', 'ورق'), items: [], off: true };
  const level = { id: 'l0', title: tri('Giriş', 'Introduction', 'مقدمة'), goal: {}, prereq: {}, hours: 0, modules: [module, sibling] };
  const c = Store.cur();
  c.title = tri('Deneme', 'Sample', 'نموذج'); c.levels = [level]; c.flight = [];
  Store.db.config.scoring = { passPct: 85, requireExam: true, passScore: 73 };
  // Keep the synthetic draft stable while testing approval, including the background repair timer.
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  OfflineTR.parts = () => [];
  await wait(() => window.UI && Store.local);
  Store.local.ui.print = { type: 'blank', lang: 'en', lang2: 'ar', from: 0, to: 0, template: '' };
  UI.go('print');
  await click('#pDocx');
  assert(el('#wordFindings').textContent.includes(t('review_Duration')), 'Missing level time');
  assert(el('#wordFindings').textContent.includes(t('review_Empty')), 'Missing goal');
  assert(el('#wordFindings').textContent.includes(t('review_Missing')), 'Missing Arabic');
  assert(el('#wordFindings').textContent.includes(t('review_limit')), 'Translation limit flag');
  assert(reviewTranslation('Belge AB-12. En az 5 dakika.', 'Document AB-12. At least 5 minutes.', 'tr', 'en').status === 'checked', 'Matching translation');
  const targetRow = [...el('#wordFindings').querySelectorAll('tr')].find((r) => r.textContent.includes(t('review_limit')));
  await click('[data-review]', targetRow);
  assert(top().querySelector('textarea[readonly]').value === item.text.tr, 'Source was displayed');
  assert(el('#reviewDraft').value === 'Wait at most 2 hours.', 'Draft was displayed');
  el('#reviewDraft').value = 'Wait at least 5 minutes.';
  await click('.mok', top());
  await wait(() => item.text.en === 'Wait at least 5 minutes.');
  assert(!item.text._mt, 'Approval cleared draft flag');
  assert(OfflineTR.translate(item.text.tr, 'tr', 'en').text === item.text.en, 'Offline memory reuses approval');
  const raw = JSON.parse(localStorage.getItem('iha_mufredat_local_v1'));
  assert(Object.values(raw.curriculumTranslations).some((r) => r.approved && r.target === item.text.en), 'Approval persisted on disk');
  const saved = [];
  Platform.saveFile = async (name, blob) => { saved.push([name, blob]); return true; };
  assert(saved.length === 0, 'Preflight should not save automatically');
  await click('.mok', top());
  await wait(() => saved.length === 1);
  const doc = await JSZip.loadAsync(await saved[0][1].arrayBuffer());
  assert((await doc.file('word/document.xml').async('string')).includes(item.text.en), 'Real DOCX includes approved text');

  item.text.tr = 'En az 7 dakika bekleyin.';
  assert(CurriculumReview.findings(Store.local.ui.print).some((r) => r.id === item.id && r.issues.includes('Stale')), 'Source edit invalidates approval');
  level.hours = 1.5;
  UI.go('curriculum');
  await click('[data-id="toy-module"] [data-a="draftPlan"]');
  const plan = Store.plan(UI.R.pid);
  assert(plan.lessons[0].minutes === 90 && plan.lessons[0].items[0] === item.id, 'Draft duration and outcome copied');
  assert(el('[data-lf=assessment]').value.includes('85%') && el('[data-lf=assessment]').value.includes('73/100'), 'Assessment settings copied');
  assert(UI.planLessonAssessment(plan.lessons[0], 'ar').includes(I18N.ar.modulePlanCompletion), 'Assessment localizes to document language');
  const note = el('[data-lf=note]'); note.value = 'Instructor edit'; note.dispatchEvent(new Event('change'));
  const captured = Store.planTopic(plan, item.id).text.en;
  UI.go('curriculum');
  await click('#revCompare'); await click('#revSave');
  top().querySelector('.mclose').click();
  item.text.en = 'Changed source outcome';
  sibling.source = 'Unrelated edit';
  UI.go('plans', { pid: plan.id });
  assert(el('#main [role=status]').textContent.includes(t('modulePlanChanged')), 'Linked plan shows a source change');
  assert(Store.planTopic(plan, item.id).text.en === captured && plan.lessons[0].note === 'Instructor edit', 'Plan content preserved');
  UI.go('curriculum');
  await click('#revCompare');
  const sections = el('#revSection');
  choose(sections, [...sections.options].find((o) => o.textContent.includes('Oyuncak')).value);
  await click('#revRestore'); await click('.mok', top());
  await wait(() => Store.findItem(item.id).item.text.en === captured);
  assert(sibling.source === 'Unrelated edit', 'Sibling edit preserved');

  const restored = Store.findModule(module.id).module;
  sibling.items.push(restored.items.pop());
  choose(el('#revSection'), [...el('#revSection').options].find((o) => o.textContent.includes('Oyuncak')).value);
  await click('#revRestore'); await click('.mok', top());
  await wait(() => document.querySelector('.toast')?.textContent.includes(t('revisionRestoreConflict'))
    || [...document.querySelectorAll('.toast')].some((e) => e.textContent.includes(t('revisionRestoreConflict'))));
  assert(restored.items.length === 0 && sibling.items[0].id === item.id, 'Moved outcome was preserved without duplication');

  const before = JSON.parse(localStorage.getItem('iha_curriculum_revisions_genel'));
  localStorage.setItem('iha_curriculum_revisions_genel', JSON.stringify(before.map(({ time, fields }) => ({ time, fields }))));
  top().querySelector('.mclose').click();
  await click('#revCompare');
  assert(!el('#revRestore') && el('#revDiff').textContent.includes(t('revisionLegacy')), 'Legacy revision is still comparable');
  top().querySelector('.mclose').click();
  for (const lang of ['en', 'ar']) {
    UI.setLang(lang); UI.go('print');
    await click('#pDocx');
    assert(top().querySelector('.mt').textContent === I18N[lang].wordReview, 'Word review localized to ' + lang);
    assert(document.documentElement.dir === (lang === 'ar' ? 'rtl' : 'ltr'), 'Text direction for ' + lang);
    top().querySelector('.mclose').click();
  }
})();
