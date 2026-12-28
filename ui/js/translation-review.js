/* Adapted from the local 3.5.4 translation review patch. */
(function () {
/* Ortak, çevrimdışı çeviri denetimi. Sonucu değiştirmez; inceleme gerektiren noktaları döndürür. */
const REVIEW_RULES = {
  tr: {
    before: /(?<![\p{L}\p{M}])(?:önce(?:sinde)?|dolmadan|bitmeden|tamamlanmadan)(?![\p{L}\p{M}])/iu,
    after: /(?<![\p{L}\p{M}])(?:sonra(?:sında)?|sonunda|bittikten sonra|dolduğunda)(?![\p{L}\p{M}])/iu,
    maximum: /(?<![\p{L}\p{M}])(?:en geç|en fazla|en çok|azami|aşmamalı\p{L}*)(?![\p{L}\p{M}])/iu,
    minimum: /(?<![\p{L}\p{M}])(?:en az|asgari|altına düşmemeli\p{L}*)(?![\p{L}\p{M}])/iu,
    workingDays: /iş gün\p{L}*/iu,
    calendarDays: /takvim gün\p{L}*/iu,
  },
  en: {
    before: /\b(?:before|prior to|until)\b/iu,
    after: /\b(?:after|at the end of|following the end of)\b/iu,
    maximum: /\b(?:at most|no later than|no more than|not exceed|maximum|within(?=\s+\d))\b/iu,
    minimum: /\b(?:at least|no less than|minimum)\b/iu,
    workingDays: /\b(?:working|business) days?\b/iu,
    calendarDays: /\bcalendar days?\b/iu,
  },
  ar: {
    before: /(?:^|\s)(?:قبل|حتى)(?![\p{L}\p{M}])/u,
    after: /(?:^|\s)(?:بعد|عند انتهاء|في نهاية)(?![\p{L}\p{M}])/u,
    maximum: /(?:في موعد أقصاه|لا يتجاوز|لا تتجاوز|على الأكثر|حد أقصى)/u,
    minimum: /(?:على الأقل|لا يقل عن|لا تقل عن|حد أدنى)/u,
    workingDays: /(?:أيام عمل|يوم عمل)/u,
    calendarDays: /(?:أيام تقويمية|يوم تقويمي)/u,
  },
};
const REVIEW_UNITS = {
  tr: /\b(?:saat\p{L}*|dakika\p{L}*|saniye\p{L}*|ay(?:lık|da|dan)?|ha[fv]ta\p{L}*|yıl\p{L}*|gün\p{L}*|knot|kt|km|kg|m|g)\b/iu,
  en: /\b(?:hours?|minutes?|seconds?|months?|weeks?|years?|days?|knots?|kt|km|kg|m|g)\b/iu,
  ar: /(?:ساعة|ساعات|دقيقة|دقائق|ثانية|ثوان|شهر|أشهر|أسابيع|أسبوع|سنة|سنوات|يوم|أيام|عقدة|كم|كغ)|\b(?:kt|km|kg)\b/u,
};
const REVIEW_UNIT_IDS = [
  [/^saat/iu, /^hour/iu, /^(?:ساعة|ساعات)/u],
  [/^dakika/iu, /^minute/iu, /^(?:دقيقة|دقائق)/u],
  [/^saniye/iu, /^second/iu, /^(?:ثانية|ثوان)/u],
  [/^ay/iu, /^month/iu, /^(?:شهر|أشهر)/u],
  [/^ha[fv]ta/iu, /^week/iu, /^(?:أسبوع|أسابيع)/u],
  [/^yıl/iu, /^year/iu, /^(?:سنة|سنوات)/u],
  [/^gün/iu, /^day/iu, /^(?:يوم|أيام)/u],
  [/^(?:kt|knot)$/iu, /^(?:kt|knots?)$/iu, /^(?:kt|عقدة)$/iu],
  [/^km$/iu, /^km$/iu, /^(?:km|كم)$/iu],
  [/^kg$/iu, /^kg$/iu, /^(?:kg|كغ)$/iu],
  [/^m$/iu, /^m$/iu, /^m$/iu],
  [/^g$/iu, /^g$/iu, /^g$/iu],
];

function reviewTranslation(source, target, sourceLang, targetLang, glossary = []) {
  const issues = [];
  const latinNumbers = (s) => String(s).normalize('NFKC')
    .replace(/[٠-٩۰-۹]/gu, (digit) => String(digit.codePointAt(0) & 15))
    .replace(/\u066b/gu, '.').replace(/\u066c/gu, ',')
    .replace(/[‐‑‒–—−]/gu, '-');
  const a = latinNumbers(source), b = latinNumbers(target);
  const codePattern = /(?<![\p{L}\p{N}])(?:[A-ZÇĞİÖŞÜ]{1,12}[-_]\d{1,12}[A-Z0-9]*|[A-Z]{2,8}\d{2,12})(?![\p{L}\p{N}])/gu;
  const codes = (s) => [...new Set(s.match(codePattern) || [])].sort();
  const sourceCodes = codes(a), targetCodes = codes(b);
  if (sourceCodes.some((code) => !targetCodes.includes(code))) issues.push({ kind: 'codes' });

  const numbers = (s) => (s.match(/\d+(?:[.,]\d+)*/gu) || [])
    .map((n) => {
      // Virgül ve nokta Türkçe, İngilizce ve Arapçada farklı rol alabilir.
      if (/[.,]\d{1,2}$/u.test(n)) return n.replace(/[.,](?=\d{1,2}$)/u, ':').replace(/[.,]/gu, '');
      return n.replace(/[.,]/gu, '');
    }).sort().join('|');
  const scanBody = (s) => s.replace(codePattern, '').replace(/^\s*\d+[.)]\s+/gmu, '');
  const sourceBody = scanBody(a), targetBody = scanBody(b);
  if (numbers(sourceBody) !== numbers(targetBody)
    || (a.match(/[%٪]/gu) || []).length !== (b.match(/[%٪]/gu) || []).length) issues.push({ kind: 'numbers' });

  const units = (s, lang) => {
    if (!REVIEW_UNITS[lang]) return '';
    const p = new RegExp('(?<!\\d)\\d+(?:[.,]\\d+)*\\s*(?:' + REVIEW_UNITS[lang].source + ')', 'giu');
    const index = {tr:0,en:1,ar:2}[lang];
    return (s.match(p) || []).map((item) => {
      const match = item.match(/^(\d+(?:[.,]\d+)*)\s*(.*)$/u);
      const unit = REVIEW_UNIT_IDS.findIndex((group) => group[index].test(match[2]));
      return unit < 0 ? '' : numbers(match[1]) + ':' + unit;
    }).filter(Boolean).sort().join('|');
  };
  if (units(sourceBody, sourceLang) !== units(targetBody, targetLang)) issues.push({ kind: 'units' });
  const sr = REVIEW_RULES[sourceLang], tr = REVIEW_RULES[targetLang];
  if (sr && tr) for (const [first, second, kind] of [
    ['before','after','timing'], ['maximum','minimum','limit'], ['workingDays','calendarDays','dayType'],
  ]) {
    const x = [sr[first].test(a), sr[second].test(a)], y = [tr[first].test(b), tr[second].test(b)];
    if (x[0] !== x[1] && y[0] !== y[1] && x[0] !== y[0]) issues.push({ kind });
    if (kind === 'limit' && (x[0] || x[1]) && !y[0] && !y[1] && numbers(sourceBody)) issues.push({ kind });
  }

  const normalizeTerm = (s) => s.normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670]/gu, '')
    .toLocaleLowerCase(targetLang === 'tr' ? 'tr' : 'en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalizedTarget = normalizeTerm(b);
  // Çekim eklerinin ve Arapça artikelin bitişik olabildiği dillerde sözlük kökünü ara.
  const missing = [...new Set(glossary.map((entry) => String(entry[{tr:0,en:1,ar:2}[targetLang]] || '')).filter((term) => {
    const base = normalizeTerm(term);
    return base.length > 2 && !normalizedTarget.includes(base);
  }))].slice(0, 8);
  if (missing.length) issues.push({ kind: 'terms', expected: missing });

  if (/^\s*(?:\d+[.)]|[-•])\s+/mu.test(a)) {
    const count = (s) => (s.match(/^\s*(?:\d+[.)]|[-•])\s+/gmu) || []).length;
    if (count(a) !== count(b)) issues.push({ kind: 'list' });
  }
  return { version: 1, status: issues.length ? 'review' : 'checked', issues };
}


window.reviewTranslation = reviewTranslation;
})();
