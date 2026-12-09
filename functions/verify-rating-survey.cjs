// Guard the rating survey rules + shared keys (2026-12-05).   node functions/verify-rating-survey.cjs
const fs = require('fs');
const path = require('path');
const { USABILITY_KEYS, OUTCOME_KEYS, checkSurvey } = require('./ratingSurveyRules');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const S = loadEsm('ratingSurvey.js');
let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) { console.log('  got', JSON.stringify(a), 'expected', JSON.stringify(b)); fails += 1; } };
const full = { accuracy: 4, fit: 3, speed: 5, quality: 2 };

eq(S.USABILITY.map((u) => u.key), USABILITY_KEYS, 'client and server usability keys match, in the agreed order (immediate, needs_work, unusable)');
eq(S.OUTCOMES.map((o) => o.key), OUTCOME_KEYS, 'client and server outcome keys match');
eq(S.SCALE_LABELS.length, 5, 'five scale columns');
eq([S.surveyNoun({ aiAgent: false, skillMd: true }), S.surveyNoun({ aiAgent: true, skillMd: false }), S.surveyNoun({ aiAgent: true, skillMd: true }), S.surveyNoun(null)], ['skill', 'Agent', 'Agent', 'Agent'], 'noun follows getType()');

eq(S.surveyComplete('immediate', full), true, 'complete: immediate + 4 answers');
eq(S.surveyComplete('needs_work', { ...full, fit: undefined }, 'x'), false, 'incomplete: a row missing');
eq(S.surveyComplete('unusable', {}, 'ใช้ไม่ได้เพราะ…'), true, 'unusable needs no outcomes, only a comment');
eq([S.surveyComplete('unusable', {}), S.surveyComplete('unusable', {}, '   ')], [false, false], 'unusable without a (non-blank) comment is incomplete');
eq(S.surveyComplete('needs_work', full, 'ต้องปรับ…'), true, 'needs_work with full outcomes and a comment is complete');
eq([S.surveyComplete('needs_work', full), S.surveyComplete('needs_work', full, '  ')], [false, false], 'needs_work without a (non-blank) comment is incomplete, even with full outcomes');
eq(S.surveyComplete('immediate', full), true, 'comment stays optional for "immediate"');
eq(S.surveyComplete(null, full), false, 'no usability answer → incomplete');
eq(S.surveyComplete('immediate', { ...full, speed: 6 }), false, 'out-of-range score → incomplete');
eq(S.surveyPayload('unusable', full), { usability: 'unusable' }, 'payload drops outcomes when unusable');
eq(S.surveyPayload('immediate', { ...full, extra: 1 }), { usability: 'immediate', outcomes: full }, 'payload keeps only the 4 keys');

eq(checkSurvey('immediate', full), { usability: 'immediate', outcomes: full }, 'server accepts a valid survey');
eq(checkSurvey('unusable', undefined, 'ไม่ตรงงาน'), { usability: 'unusable', outcomes: null }, 'server accepts unusable with a comment and no outcomes');
eq([!!checkSurvey('unusable', undefined).error, !!checkSurvey('unusable', undefined, '  ').error], [true, true], 'server rejects unusable without a comment');
eq(!!checkSurvey('unusable', full, 'x').error, true, 'server rejects outcomes together with unusable');
eq(checkSurvey('needs_work', full, 'ต้องปรับ…'), { usability: 'needs_work', outcomes: full }, 'server accepts needs_work with full outcomes and a comment');
eq([!!checkSurvey('needs_work', full).error, !!checkSurvey('needs_work', full, '  ').error], [true, true], 'server rejects needs_work without a comment, even with full outcomes');
eq(!!checkSurvey('needs_work', undefined, 'ต้องปรับ…').error, true, 'server still rejects needs_work missing outcomes, even with a comment');
eq(!!checkSurvey(undefined, full).error, true, 'server rejects a missing usability');
eq(!!checkSurvey('maybe', full).error, true, 'server rejects an unknown usability');
eq(!!checkSurvey('immediate', undefined).error, true, 'server rejects missing outcomes');
eq(!!checkSurvey('immediate', { ...full, quality: 0 }).error, true, 'server rejects 0');
eq(!!checkSurvey('immediate', { ...full, quality: 2.5 }).error, true, 'server rejects a non-integer');
eq(!!checkSurvey('immediate', { accuracy: 1, fit: 1, speed: 1 }).error, true, 'server rejects a missing row');
eq(!!checkSurvey('immediate', { ...full, bogus: 3 }).error, true, 'server rejects an extra key');
console.log(fails ? `\n${fails} failed` : '\n✓ all rating-survey cases pass');
process.exit(fails ? 1 : 0);
