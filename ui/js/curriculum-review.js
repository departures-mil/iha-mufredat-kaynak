/* Word preflight and local translation provenance. Curriculum text keeps its existing shape. */
(function () {
  const langs = ['tr', 'en', 'ar'];
  const value = (obj, lang) => typeof obj === 'string'
    ? (lang === LangGuard.srcLang(obj) ? obj.trim() : '') : String(obj?.[lang] || '').trim();
  const source = (obj) => langs.find((l) => value(obj, l) && !obj?._mt?.includes(l))
    || langs.find((l) => value(obj, l));
  const records = () => Store.local.curriculumTranslations ||= {};
  const key = ({ prog, kind, id, field }, lang) => JSON.stringify([prog, kind, id, field, lang]);
  const record = (ref, lang, row) => {
    records()[key(ref, lang)] = row;
    Store.saveLocal();
  };
  function edited(ref, before, after) {
    const from = source(before) || source(after);
    if (!from) return;
    for (const to of langs.filter((l) => l !== from)) {
      const original = value(before, to), translated = value(after, to);
      if (!translated) continue;
      if (original !== translated) record(ref, to, { from, source: value(after, from), target: translated });
      else if (value(before, from) !== value(after, from) && !records()[key(ref, to)]) {
        record(ref, to, { from, source: value(before, from), target: original });
      }
    }
  }
  function approvedText(text, from, to) {
    const entries = Object.entries(records()).reverse();
    return entries.find(([k, row]) => row.approved && row.from === from && row.source === text
      && JSON.parse(k)[4] === to)?.[1].target;
  }
  const isApproved = (obj, lang) => langs.some((from) => from !== lang && value(obj, from)
    && approvedText(value(obj, from), from, lang) === value(obj, lang));
  function approve(ref, obj, from, to, target) {
    record(ref, to, { from, source: value(obj, from), target, approved: true });
    const next = Object.assign({}, typeof obj === 'string' ? { [from]: obj } : obj, { [to]: target });
    if (next._mt) {
      next._mt = next._mt.filter((l) => l !== to);
      if (!next._mt.length) delete next._mt;
    }
    return next;
  }
  function flags(ref, obj, to) {
    const saved = records()[key(ref, to)];
    const from = saved?.from && saved.from !== to && value(obj, saved.from) ? saved.from : source(obj);
    const target = value(obj, to);
    const stale = saved && saved.target === target && saved.source !== value(obj, saved.from);
    if (saved?.approved && saved.target === target && !stale) return { from, issues: [] };
    const issues = [];
    if (!target) issues.push('Missing');
    if (stale) issues.push('Stale');
    if (obj?._mt?.includes(to)) issues.push('Draft');
    if (target && (LangGuard.wrong(target, to) || (to === 'ar' && from !== to && target === value(obj, from)
      && /\p{Ll}{3,}\s+\p{Ll}{3,}/u.test(target) && !/\p{Script=Arabic}/u.test(target)))) issues.push('Language');
    if (from && from !== to && target) {
      issues.push(...reviewTranslation(value(obj, from), target, from, to).issues.map(({ kind }) => kind));
    }
    return { from, issues };
  }

  function findings(o) {
    const rows = [], prog = Store.prog, c = Store.cur();
    const st = Store.db.students[o.studentId];
    const selected = (o.from ?? 0) <= (o.to ?? 999);
    const languages = [...new Set([o.lang || 'tr', o.lang2].filter((l) => langs.includes(l)))];
    const check = (kind, node, field, label, title, required = false, secondary = true) => {
      const ref = { prog, kind, id: node.id, field, label, title };
      const obj = node[field];
      if (!langs.some((l) => value(obj, l))) {
        if (required && !(typeof obj === 'string' && obj.trim())) rows.push({ ...ref, issues: ['Empty'] });
        return;
      }
      for (const to of secondary ? languages : languages.slice(0, 1)) {
        const { from, issues } = flags(ref, obj, to);
        if (issues.length) rows.push({ ...ref, from: from === to ? langs.find((l) => l !== to && value(obj, l)) : from, to, issues });
      }
    };
    const title = (obj) => DocModel.tx(obj, UI.lang());
    const problem = (kind, node, label, title, issue, field, detail) =>
      rows.push({ prog, kind, id: node.id, label, field, title, issues: [issue], detail });
    if (['blank', 'report', 'classSummary', 'flight'].includes(o.type)) {
      check('curriculum', c, 'title', 'title', title(c.title), true, false);
    }
    if (['blank', 'report', 'evalForm'].includes(o.type)) {
      if (!selected) problem('options', {}, 'levelRange', '', 'Range');
      Store.levels().forEach((l, i) => {
        if (Store.lvOff(st, l)) return;
        const heading = i + ' · ' + title(l.title);
        const inRange = selected && i >= (o.from ?? 0) && i <= (o.to ?? 999);
        const details = inRange && (o.type !== 'report' || o.includeDetails);
        if (!details && o.type === 'report') check('level', l, 'title', 'title', heading, true, false);
        if (!details) return;
        check('level', l, 'title', 'title', heading, true, o.type !== 'evalForm');
        if (o.type !== 'report') {
          check('level', l, 'prereq', 'prereq', heading);
          if (!Number.isFinite(+l.hours) || +l.hours <= 0) problem('level', l, 'duration', heading, 'Duration', 'hours');
        }
        check('level', l, 'goal', 'goal', heading, true);
        for (const m of Store.actMods(l, st)) {
          const mod = Store.moduleCode(l, m) + ' · ' + title(m.title);
          check('module', m, 'title', 'title', mod, true);
          const items = Store.actItems(m, st);
          if (!items.length) problem('module', m, 'items', mod, 'Outcomes');
          items.forEach((it, i) => check('item', it, 'text', 'content', mod + ' · ' + (i + 1), true));
        }
      });
    }
    if (['blank', 'report', 'flight'].includes(o.type)) {
      for (const f of Store.flightAct(st, prog)) {
        check('flight', f, 'content', 'content', f.code, true);
        check('flight', f, 'cond', 'passCond', f.code, true);
      }
    }
    if (o.type === 'plan') {
      const p = Store.plan(o.planId) || Store.plans()[0];
      for (const [i, l] of (p?.lessons || []).entries()) {
        const mod = l.mod && Store.inProg(p.prog, () => Store.findModule(l.mod));
        const budget = mod ? +mod.level.hours * 60 : 0;
        const name = UI.planLessonTitle(p, l) || String(i + 1);
        const ref = { prog: p.prog, kind: 'plan', id: p.id, lesson: l.id, title: name };
        if (!l.items.length) rows.push({ ...ref, label: 'items', issues: ['Outcomes'] });
        if (!Number.isFinite(+l.minutes) || +l.minutes <= 0) rows.push({ ...ref, label: 'duration', issues: ['Duration'] });
        else if (budget > 0 && +l.minutes > budget) {
          rows.push({ ...ref, label: 'duration', issues: ['Budget'], detail: l.minutes + ' / ' + budget + ' ' + t('minShort') });
        }
      }
    }
    return rows;
  }
  window.CurriculumReview = { findings, edited, approve, approvedText, isApproved, flags, value };
})();
