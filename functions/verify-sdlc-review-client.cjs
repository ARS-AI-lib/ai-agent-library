// Guard the SDLC Mapping Review page's pure helpers.  node functions/verify-sdlc-review-client.cjs
const fs = require('fs'); const path = require('path'); const assert = require('assert');
const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, injected = {}) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map((n) => injected[n]));
}
const csvCell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const apparea = loadEsm('approveAreas.js');
const m = loadEsm('sdlcReview.js', { csvCell, downloadCsv() {}, CATEGORY_GROUPS: apparea.CATEGORY_GROUPS });
let n = 0; const t = (name, fn) => { fn(); n += 1; console.log('ok', name); };

t('canSeeSdlcReview', () => {
  for (const r of ['admin', 'committee', 'approver', 'staff']) assert.strictEqual(m.canSeeSdlcReview(r), true);
  for (const r of ['user', 'workshop', '', undefined]) assert.strictEqual(m.canSeeSdlcReview(r), false);
});
t('rowToChoice sdlc', () => {
  const c = m.rowToChoice({ suggestion: { verdict: 'sdlc', processes: [{ id: '2.2' }, { id: '2.3' }], useCase: 'UC1' } });
  assert.deepStrictEqual(c, { processes: ['2.2', '2.3'], useCase: 'UC1', notApplicable: null });
});
t('rowToChoice not_sdlc', () => {
  const c = m.rowToChoice({ suggestion: { verdict: 'not_sdlc', workType: 'Financial', reason: 'r' } });
  assert.deepStrictEqual(c, { processes: [], useCase: '', notApplicable: { workType: 'Financial', reason: 'r' } });
});
t('rowToChoice unsure/none', () => {
  assert.strictEqual(m.rowToChoice({ suggestion: { verdict: 'unsure', processes: [] } }), null);
  assert.strictEqual(m.rowToChoice({ suggestion: null }), null);
  assert.strictEqual(m.rowToChoice({}), null);
  assert.strictEqual(m.rowToChoice({ suggestion: { verdict: 'sdlc', processes: [] } }), null);
});
t('statusLabel', () => {
  assert.strictEqual(m.statusLabel('no_process'), 'No process');
  assert.strictEqual(m.statusLabel('maybe_wrong'), 'Maybe wrong');
  assert.strictEqual(m.statusLabel('not_sdlc'), 'Not SDLC');
  assert.strictEqual(m.statusLabel('reviewed'), 'Reviewed');
});
t('reviewCsv', () => {
  const rows = [{ id: 'a', name: '=SUM(1)', owner: 'T, 1', approveArea: ['QA', 'SIT'], current: '', suggestion: { verdict: 'sdlc', processes: [{ id: '2.2' }], reason: 'say "hi"' } },
    { id: 'b', name: 'B', owner: '', approveArea: [], current: 'X', suggestion: { verdict: 'not_sdlc', workType: 'Other', reason: 'r' } }, { id: 'c', name: 'C', owner: '', approveArea: [], current: '', suggestion: null }];
  const lines = m.reviewCsv(rows).split('\r\n');
  assert.strictEqual(lines[0], 'Name,Owner,Area,Current,AI verdict,AI process(es),Work type,Reason');
  assert.ok(lines[1].startsWith("'=SUM(1),\"T, 1\",QA; SIT,,sdlc,2.2,,\"say \"\"hi\"\"\""));
  assert.ok(lines[2].includes(',not_sdlc,,Other,r'));
  assert.strictEqual(lines[3], 'C,,,,,,,');
  assert.ok(!m.reviewCsv(rows).startsWith('﻿'));
});
t('WORK_TYPES drift vs functions/sdlcWorkTypes.js', () => {
  assert.deepStrictEqual(m.WORK_TYPES, require('./sdlcWorkTypes').WORK_TYPES);
});
t('chunk / progress / latest guard', () => {
  assert.deepStrictEqual(m.chunk(Array.from({ length: 45 }, (_, i) => i)).map((c) => c.length), [20, 20, 5]);
  assert.deepStrictEqual(m.chunk([]), []);
  assert.ok(m.progressText(2, 3).includes('2 / 3'));
  assert.ok(m.partialText(40, 100).includes('40 จาก 100'));
  const l = m.makeLatest(); const a = l.next(); const b = l.next();
  assert.strictEqual(l.isLatest(a), false); assert.strictEqual(l.isLatest(b), true);
});
t('batchDone', () => {
  assert.strictEqual(m.batchDone(20, { a: {}, b: {} }), 22);
  assert.strictEqual(m.batchDone(0, { a: {} }), 1);   // partial results with error
  assert.strictEqual(m.batchDone(5, {}), 5);          // empty results with error
  assert.strictEqual(m.batchDone(5, undefined), 5);
});
console.log(`${n} passed`);
