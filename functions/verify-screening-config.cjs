// Validation of the editable questionnaire (2026-11-26). node functions/verify-screening-config.cjs
const fs = require('fs');
const path = require('path');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const { DEFAULT_CONFIG } = loadEsm('screening.js');
const { validateScreeningConfig } = require('./screeningConfigRules');
let pass = 0; let fail = 0;
const eq = (n, g, w) => { const ok = JSON.stringify(g) === JSON.stringify(w); ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(g)} want ${JSON.stringify(w)}`}`); };
const clone = () => JSON.parse(JSON.stringify(DEFAULT_CONFIG));
const bad = (mut) => { const c = clone(); mut(c); return typeof validateScreeningConfig(c) === 'string'; };

eq('DEFAULT_CONFIG is valid', validateScreeningConfig(DEFAULT_CONFIG), null);
eq('no questions → error', bad((c) => { c.questions = []; }), true);
eq('duplicate question id → error', bad((c) => { c.questions[1].id = c.questions[0].id; }), true);
eq('duplicate option id (same question) → error', bad((c) => { c.questions[0].options[1].id = c.questions[0].options[0].id; }), true);
eq('duplicate option id across questions → error', bad((c) => { c.questions[1].options[0].id = c.questions[0].options[0].id; }), true);
eq('question without options → error', bad((c) => { c.questions[0].options = []; }), true);
eq('score -1 / 101 / 2.5 → error', [bad((c) => { c.questions[0].options[0].score = -1; }), bad((c) => { c.questions[0].options[0].score = 101; }), bad((c) => { c.questions[0].options[0].score = 2.5; })], [true, true, true]);
eq('description: text and empty are valid; non-string or > 1000 → error', [bad((c) => { c.questions[0].description = 'อธิบาย'; }), bad((c) => { c.questions[0].description = ''; }), bad((c) => { c.questions[0].description = 5; }), bad((c) => { c.questions[0].description = 'x'.repeat(1001); })], [false, false, true, true]);
eq('bad stage → error', bad((c) => { c.questions[0].stage = 'later'; }), true);
eq('bad fix value → error', bad((c) => { c.questions[0].options[0].fix = 'maybe'; }), true);
eq('non-boolean block flag → error', bad((c) => { c.questions[0].options[0].blocksPre = 'yes'; }), true);
eq('recheckAtDeploy non-boolean → error', bad((c) => { c.questions[0].options[0].recheckAtDeploy = 'no'; }), true);
eq('recheckAtDeploy=false + blocksDeploy → error', bad((c) => { const o = c.questions[0].options[0]; o.recheckAtDeploy = false; o.blocksDeploy = true; }), true);
eq('recheckAtDeploy=false without blocking is valid', bad((c) => { c.questions[0].options[0].recheckAtDeploy = false; }), false);
eq('thresholds md >= hi → error', bad((c) => { c.thresholds = { md: 10, hi: 10 }; }), true);
eq('duplicate question code → error', bad((c) => { c.questions[1].code = c.questions[0].code; }), true);
eq('empty Thai text → error', bad((c) => { c.questions[0].th = '  '; }), true);
eq('no pre-stage question → error (registration needs one)', bad((c) => { c.questions.forEach((q) => { q.stage = 'deploy'; }); }), true);
// unsaved-change counter for the Settings save bar
const E = (() => { const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'screeningConfigEdit.js'), 'utf8').replace(/^export\s+/gm, ''); const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]); return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(); })();
const base = clone();
const edit = (fn) => { const c = clone(); fn(c); return E.countChanges(base, c); };
eq('countChanges: untouched → 0', E.countChanges(base, clone()), 0);
eq('countChanges: one score edit → 1', edit((c) => { c.questions[3].options[1].score = 99; }), 1);
eq('countChanges: two questions edited → 2', edit((c) => { c.questions[0].th += 'x'; c.questions[1].en += 'y'; }), 2);
eq('countChanges: question added → 1, removed → 1', [edit((c) => { c.questions.push({ ...c.questions[0], id: 'qNEW', code: 'N' }); }), edit((c) => { c.questions.pop(); })], [1, 1]);
eq('countChanges: thresholds → 1', edit((c) => { c.thresholds.hi = 20; }), 1);
eq('countChanges: reorder only → 1', edit((c) => { c.questions.reverse(); }), 1);
eq('nextSelected: deleting the selected question picks its neighbour', [E.nextSelected(['a', 'b', 'c'], 'b'), E.nextSelected(['a', 'b', 'c'], 'c'), E.nextSelected(['a'], 'a'), E.nextSelected([], 'a')], ['c', 'b', null, null]);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
