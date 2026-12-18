// Offline checks for sdlcSuggestRules.js.   node functions/verify-sdlc-suggest.cjs
const assert = require('assert');
const R = require('./sdlcSuggestRules');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fail += 1; };
const t = (m, fn) => { try { fn(); ok(true, m); } catch (e) { ok(false, `${m} — ${e.message}`); } };

const catalog = {
  processes: new Map([
    ['2.2', { id: '2.2', name: 'High-Level User Story Development', stage: 'Plan' }],
    ['2.3', { id: '2.3', name: 'Detailed Story Refinement', stage: 'Design' }],
    ['5.1', { id: '5.1', name: 'Build', stage: 'Plan' }],
  ]),
  useCasesByProcess: new Map([['2.2', ['Write epics', 'Split stories']], ['2.3', ['Refine']]]),
  workTypes: ['Lending & Credit', 'Other'],
};
const noOther = { ...catalog, workTypes: ['Lending & Credit'] };

t('VERDICTS', () => assert.deepStrictEqual(R.VERDICTS, ['sdlc', 'not_sdlc', 'unsure']));
t('unknown id dropped', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '9.9', confidence: 90, reason: 'x' }, { id: '2.2', confidence: 80, reason: 'y' }] }, catalog);
  assert.deepStrictEqual(r.processes.map((p) => p.id), ['2.2']);
  assert.strictEqual(r.verdict, 'sdlc');
});
t('3 processes -> 2 kept, confidence clamped', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 150 }, { id: '2.3', confidence: -5 }, { id: '5.1', confidence: 50 }] }, catalog);
  assert.deepStrictEqual(r.processes.map((p) => p.id), ['2.2', '2.3']);
  assert.deepStrictEqual(r.processes.map((p) => p.confidence), [100, 0]);
});
t('use case outside first process dropped', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 80 }], useCase: 'Refine' }, catalog);
  assert.strictEqual(r.useCase, null);
  const r2 = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 80 }], useCase: 'Write epics' }, catalog);
  assert.strictEqual(r2.useCase, 'Write epics');
});
t('sdlc with zero valid -> unsure', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '0.0', confidence: 90 }], useCase: 'Write epics' }, catalog);
  assert.strictEqual(r.verdict, 'unsure');
  assert.strictEqual(r.useCase, null);
});
t('not_sdlc forces processes [] / useCase null', () => {
  const r = R.validateSuggestion({ verdict: 'not_sdlc', processes: [{ id: '2.2', confidence: 80 }], useCase: 'Write epics', workType: 'Lending & Credit' }, catalog);
  assert.deepStrictEqual(r.processes, []);
  assert.strictEqual(r.useCase, null);
  assert.strictEqual(r.workType, 'Lending & Credit');
});
t('not_sdlc unknown workType -> Other if present else null', () => {
  assert.strictEqual(R.validateSuggestion({ verdict: 'not_sdlc', workType: 'Zzz' }, catalog).workType, 'Other');
  assert.strictEqual(R.validateSuggestion({ verdict: 'not_sdlc', workType: 'Zzz' }, noOther).workType, null);
});
t('garbage input -> unsure', () => {
  const r = R.validateSuggestion(null, catalog);
  assert.strictEqual(r.verdict, 'unsure');
  assert.deepStrictEqual(r.processes, []);
  assert.strictEqual(R.validateSuggestion({ verdict: 'weird' }, catalog).verdict, 'unsure');
});
t('currentFits boolean|null', () => {
  assert.strictEqual(R.validateSuggestion({ verdict: 'unsure', currentFits: true }, catalog).currentFits, true);
  assert.strictEqual(R.validateSuggestion({ verdict: 'unsure', currentFits: 'yes' }, catalog).currentFits, null);
});

const meta = { by: 'u@arise.tech', at: 'NOW' };
t('mapping string + stage union', () => {
  const w = R.buildMappingWrite({ processes: ['2.2', '2.3'], useCase: 'Write epics' }, catalog, meta);
  assert.strictEqual(w.sdlcProcessMapping, '2.2 High-Level User Story Development, 2.3 Detailed Story Refinement');
  assert.deepStrictEqual(w.sdlcStage, ['Plan', 'Design']);
  assert.deepStrictEqual(w.useCase, ['Write epics']);
  assert.strictEqual(w.sdlcNotApplicable, null);
});
t('stage recomputed, deduped, no use case -> []', () => {
  const w = R.buildMappingWrite({ processes: ['2.2', '5.1'] }, catalog, meta);
  assert.deepStrictEqual(w.sdlcStage, ['Plan']);
  assert.deepStrictEqual(w.useCase, []);
});
t('not-applicable clears three fields', () => {
  const w = R.buildMappingWrite({ notApplicable: { workType: 'Other', reason: 'r' } }, catalog, meta);
  assert.strictEqual(w.sdlcStage, null);
  assert.strictEqual(w.sdlcProcessMapping, null);
  assert.strictEqual(w.useCase, null);
  assert.deepStrictEqual(w.sdlcNotApplicable, { workType: 'Other', reason: 'r', by: meta.by, at: meta.at });
});
t('unknown process id in choice throws', () => assert.throws(() => R.buildMappingWrite({ processes: ['9.9'] }, catalog, meta)));

const agent = { createdBy: 'uid1', creatorEmails: ['Maker@Arise.tech'], approveArea: ['Security', 'QA'] };
const can = (u, a = agent) => R.canReviewSdlc(u, a);
t('permission matrix', () => {
  assert.ok(can({ role: 'admin', email: 'x@a.b', uid: 'z', approveAreas: [] }));
  assert.ok(can({ role: 'committee', email: 'x@a.b', uid: 'z', approveAreas: [] }));
  assert.ok(can({ role: 'approver', email: 'x@a.b', uid: 'z', approveAreas: ['QA'] }));
  assert.ok(!can({ role: 'approver', email: 'x@a.b', uid: 'z', approveAreas: ['Data & Analytics'] }));
  assert.ok(!can({ role: 'approver', email: 'x@a.b', uid: 'z', approveAreas: [] }));
  assert.ok(can({ role: 'staff', email: 'x@a.b', uid: 'z', approveAreas: ['Security'] }));
  assert.ok(!can({ role: 'staff', email: 'x@a.b', uid: 'z', approveAreas: [] }));
  assert.ok(can({ role: 'user', email: 'MAKER@arise.TECH', uid: 'z', approveAreas: [] }));
  assert.ok(can({ role: 'user', email: 'x@a.b', uid: 'uid1', approveAreas: [] }));
  assert.ok(!can({ role: 'user', email: 'x@a.b', uid: 'z', approveAreas: ['Security'] }));
  assert.ok(!can({ role: 'user' }, { approveArea: ['QA'] }));
});

const base = { approvalStatus: 'approved' };
t('needsSdlcReview', () => {
  assert.strictEqual(R.needsSdlcReview(base), 'no_process');
  assert.strictEqual(R.needsSdlcReview({ ...base, sdlcProcessMapping: '' }), 'no_process');
  assert.strictEqual(R.needsSdlcReview({ ...base, sdlcProcessMapping: [] }), 'no_process');
  assert.strictEqual(R.needsSdlcReview({ ...base, sdlcProcessMapping: '2.2 X' }), 'none');
  assert.strictEqual(R.needsSdlcReview({ ...base, archived: true }), 'none');
  assert.strictEqual(R.needsSdlcReview({ ...base, internalTool: true }), 'none');
  assert.strictEqual(R.needsSdlcReview({ approvalStatus: 'pending' }), 'none');
  assert.strictEqual(R.needsSdlcReview({ ...base, sdlcNotApplicable: { workType: 'Other' } }), 'none');
});

t('contentHash stable / sensitive', () => {
  const d = { name: 'A', type: 'Skill', description: 'Do x', relatedRole: 'QA', input: 'i', output: 'o', sdlcProcessMapping: '' };
  const h = R.contentHash(d);
  assert.ok(/^[0-9a-f]{40}$/.test(h));
  assert.strictEqual(R.contentHash({ ...d, name: '  a ', description: 'DO X ' }), h);
  assert.notStrictEqual(R.contentHash({ ...d, description: 'Do y' }), h);
});

// ── Task 3: prompt shape + work-type drift ──
const fs = require('fs'); const path = require('path');
const { buildSdlcPrompt } = require('./sdlcSuggestPrompt');
const { WORK_TYPES, WORK_TYPE_GROUPS } = require('./sdlcWorkTypes');
const cards = require('./sdlcProcessCards.json');
const idsJson = require('./sdlcProcessIds.json');
const fullCat = { processes: new Map(idsJson.map((p) => [p.id, p])), useCasesByProcess: new Map(), workTypes: WORK_TYPES };
t('prompt: 58 ids once in enum, order, never invent', () => {
  const { system, user, schema } = buildSdlcPrompt({ items: [{ key: 'k', name: 'N' }], cards, catalog: fullCat });
  const en = schema.items.properties.processes.items.properties.id.enum;
  assert.strictEqual(en.length, 58); assert.strictEqual(new Set(en).size, 58);
  assert.deepStrictEqual(schema.items.properties.workType.enum, WORK_TYPES);
  const pos = ['software-delivery work', 'which process', 'not software-delivery', 'unsure', 'currentFits'].map((x) => system.indexOf(x));
  assert.ok(pos.every((x, i) => x >= 0 && (i === 0 || x > pos[i - 1])), pos.join());
  assert.ok(/never invent/.test(system));
  assert.ok(user.includes('key: k'));
});
t('prompt: card with unknown id omitted', () => {
  const cat = { ...fullCat, processes: new Map([['1.1', { id: '1.1', name: 'Feasibility Study', stage: 'Initiation' }]]) };
  const { system } = buildSdlcPrompt({ items: [], cards: [...cards, { id: '99.9', name: 'Ghost', card: 'ghost card' }], catalog: cat });
  assert.ok(system.includes('[1.1]') && !system.includes('ghost card') && !system.includes('[1.2]'));
});
t('work types match CATEGORY_GROUPS (drift)', () => {
  const SRC = path.join(__dirname, '..', 'src', 'lib');
  const code = fs.readFileSync(path.join(SRC, 'approveAreas.js'), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const names = ['agentProcessIds', 'splitRoles', 'agentCategories', 'isInternalOrExternal'];
  const mod = new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map(() => () => []));
  for (const g of WORK_TYPE_GROUPS) {
    const real = mod.CATEGORY_GROUPS.find((x) => x.group === g.group);
    assert.ok(real, g.group); assert.deepStrictEqual(g.items, real.items);
  }
});

console.log(fail ? `\n${fail} failed` : '\nall passed'); process.exit(fail ? 1 : 0);
