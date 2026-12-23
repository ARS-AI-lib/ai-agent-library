#!/usr/bin/env node
// Task 8: report callables + report CSVs follow the Include-External switch. Offline.
//   node functions/verify-external-reports.cjs
const fs = require('fs');
const path = require('path');
const assert = require('assert');

function loadEsm(file, injected = {}) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map((n) => injected[n]));
}
const S = require('./externalRules');
const { runList } = require('./sdlcReviewRun');
const C = loadEsm('external.js');
const csv = loadEsm('csv.js');
const scr = loadEsm('screening.js');
const dec = loadEsm('declaration.js');
const A = loadEsm('assessments.js', { DECL_FIELDS: dec.DECL_FIELDS, evaluate: scr.evaluate, optionOf: scr.optionOf, normalizeAnswers: scr.normalizeAnswers, fixOf: scr.fixOf });
const BF = loadEsm('assessmentBackfill.js', { csvCell: csv.csvCell, bangkokDay: A.bangkokDay, normalizeProgress: (x) => x });
const SR = loadEsm('sdlcReview.js', { csvCell: csv.csvCell, CATEGORY_GROUPS: [] });
const FB = loadEsm('feedbackReport.js', { USABILITY: [{ key: 'immediate' }, { key: 'needs_work' }, { key: 'unusable' }], OUTCOMES: [{ key: 'accuracy' }, { key: 'fit' }, { key: 'speed' }, { key: 'quality' }] });

let bad = 0;
const t = async (name, fn) => { try { await fn(); console.log(`✓ ${name}`); } catch (e) { bad += 1; console.log(`✗ ${name} — ${e.message.split('\n')[0]}`); } };
class HE extends Error { constructor(code, m) { super(m); this.code = code; } }

const agents = new Map([['i1', { agentName: 'In' }], ['e1', { agentName: 'Ex', externalSource: true }]]);

(async () => {
  await t('parseIncludeExternal: strict boolean, default false', () => {
    assert.strictEqual(S.parseIncludeExternal(undefined, HE), false);
    assert.strictEqual(S.parseIncludeExternal({}, HE), false);
    assert.strictEqual(S.parseIncludeExternal({ includeExternal: null }, HE), false);
    assert.strictEqual(S.parseIncludeExternal({ includeExternal: false }, HE), false);
    assert.strictEqual(S.parseIncludeExternal({ includeExternal: true }, HE), true);
    for (const bad of ['true', 1, 'yes', {}, []]) assert.throws(() => S.parseIncludeExternal({ includeExternal: bad }, HE), (e) => e.code === 'invalid-argument');
  });

  await t('reportRows: OFF drops external, ON keeps all with flags, deleted agent kept as internal', () => {
    const rows = [{ agentId: 'i1' }, { agentId: 'e1' }, { agentId: 'gone' }, { id: 'noagent' }];
    assert.deepStrictEqual(S.reportRows(rows, agents, false).map((r) => [r.agentId, r.external]), [['i1', false], ['gone', false], [undefined, false]]);
    assert.deepStrictEqual(S.reportRows(rows, agents, true).map((r) => r.external), [false, true, false, false]);
    const byId = [{ id: 'i1' }, { id: 'e1' }];
    assert.deepStrictEqual(S.reportRows(byId, agents, false, 'id').map((r) => r.id), ['i1']);
  });

  await t('Feedback KPI strip uses only counted rows', () => {
    const mk = (agentId, usability, acc) => ({ agentId, usability, outcomes: usability === 'unusable' ? null : { accuracy: acc, fit: acc, speed: acc, quality: acc }, rating: 5 });
    const items = [mk('i1', 'immediate', 5), mk('e1', 'unusable', 1), mk('e1', 'unusable', 1)];
    const off = FB.surveySummary(S.reportRows(items, agents, false));
    const on = FB.surveySummary(S.reportRows(items, agents, true));
    assert.strictEqual(off.total, 1); assert.strictEqual(off.pct.immediate, 100); assert.strictEqual(off.avg.accuracy, 5);
    assert.strictEqual(on.total, 3); assert.ok(on.pct.immediate < 100);
  });

  const fakeDb = (agentsMap) => ({
    collection: (c) => ({
      doc: (id) => ({ get: async () => ({ exists: true, id, data: () => ({ role: 'admin' }) }) }),
      get: async () => ({ docs: Object.entries(agentsMap).map(([id, d]) => ({ id, data: () => d })) }),
    }),
  });
  const ag = { a1: { approvalStatus: 'approved', agentName: 'A', approveArea: ['QA'] }, a2: { approvalStatus: 'approved', agentName: 'B', approveArea: ['QA'], externalSource: true } };
  const run = (data) => runList({ db: fakeDb(ag), request: { auth: { uid: 'u', token: { email: 'x@arise.tech' } }, data }, deps: { HttpsError: HE } });
  await t('listSdlcReview: OFF = internal only; ON = all with external flags; default false', async () => {
    const off = await run({}); assert.deepStrictEqual(off.rows.map((r) => r.id), ['a1']); assert.strictEqual(off.rows[0].external, false);
    const on = await run({ includeExternal: true }); assert.deepStrictEqual(on.rows.map((r) => [r.id, r.external]).sort(), [['a1', false], ['a2', true]]);
    await assert.rejects(run({ includeExternal: 'true' }), (e) => e.code === 'invalid-argument');
  });

  await t('csvWithSource: Source column only when ON', () => {
    const rows = [{ x: 1, external: false }, { x: 2, external: true }];
    const off = C.csvWithSource(rows, ['x'], ['X'], false);
    assert.deepStrictEqual(off.headers, ['X']); assert.strictEqual(off.rows, rows);
    const on = C.csvWithSource(rows, ['x'], ['X'], true);
    assert.deepStrictEqual(on.headers, ['X', 'Source']); assert.deepStrictEqual(on.rows.map((r) => r.__source), ['Internal', 'External']);
  });

  await t('feedbackCsvRows carries external through; feedbackRows too', () => {
    const items = [{ agentId: 'e1', agentName: 'Ex', rating: 4, external: true, uid: 'u', updatedAt: 1 }];
    assert.strictEqual(FB.feedbackCsvRows(items)[0].external, true);
    assert.strictEqual(FB.feedbackRows(items)[0].external, true);
  });

  await t('backfillCsv: Source column only when ON', () => {
    const rows = [{ name: 'N', tier: 'T1', phase: 'Pilot', owner: 'o', creators: [], status: 'not_done', external: true }];
    const off = BF.backfillCsv(rows, '2026-01-01').split('\r\n'); const on = BF.backfillCsv(rows, '2026-01-01', true).split('\r\n');
    assert.ok(!/Source/.test(off[0])); assert.ok(/,Source$/.test(on[0])); assert.ok(/,External$/.test(on[1]));
  });

  await t('sdlc reviewCsv: Source column only when ON', () => {
    const rows = [{ name: 'N', owner: 'o', approveArea: [], current: '', external: true }];
    const off = SR.reviewCsv(rows).split('\r\n'); const on = SR.reviewCsv(rows, true).split('\r\n');
    assert.ok(!/Source/.test(off[0])); assert.ok(/,Source$/.test(on[0])); assert.ok(/,External$/.test(on[1]));
  });

  await t('agentCsv (assessments): Source column only with an externalIds Set', () => {
    const cfg = scr.DEFAULT_CONFIG;
    const rows = A.combineByAgent(cfg, [{ id: 'r1', agentId: 'e1', agentName: 'Ex', owner: 'o', stage: 'pre', answers: {}, createdAt: new Date(), year: 2026 }]);
    const off = A.agentCsv(cfg, rows, {}); const on = A.agentCsv(cfg, rows, {}, new Set(['e1']));
    assert.ok(!off.headers.includes('Source'));
    assert.strictEqual(on.headers[on.headers.length - 1], 'Source');
    assert.strictEqual(on.rows[0][on.rows[0].length - 1], 'External');
    assert.strictEqual(off.headers.length + 1, on.headers.length);
  });

  await t('only exempt files read externalSource directly', () => {
    const root = path.join(__dirname, '..');
    const allow = new Set(['src/components/SkillRow.jsx', 'src/components/Sidebar.jsx', 'src/components/PreRegModal.jsx', 'src/components/EditAgentModal.jsx',
      'src/lib/external.js', 'src/lib/agentUtils.js', 'functions/externalRules.js', 'functions/backfill-external-source.cjs']);
    const found = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (['node_modules', 'dist', '.superpowers'].includes(e.name)) continue;
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (/\.(js|jsx|cjs)$/.test(e.name) && fs.readFileSync(path.join(root, rel), 'utf8').includes('externalSource')) found.push(rel);
      }
    };
    walk('src'); walk('functions');
    const extra = found.filter((f) => !allow.has(f) && !/^functions\/verify-(external[\w-]*|agent-shape-rules)\.cjs$/.test(f));
    assert.deepStrictEqual(extra, [], `unexpected externalSource readers: ${extra.join(', ')}`);
  });

  if (bad) { console.log(`\n${bad} failed`); process.exit(1); }
  console.log('\nall passed');
})();
