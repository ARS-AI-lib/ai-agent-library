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
// 2026-12-21: on prod, ~half of the model's answers used a 0-10 scale (9 = 90%). Normalised to percent.
t('confidence on a 0-10 scale is read as percent (9 -> 90)', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 9, reason: 'x' }, { id: '2.3', confidence: 7, reason: 'y' }] }, catalog);
  assert.deepStrictEqual(r.processes.map((p) => p.confidence), [90, 70]);
});
t('confidence 10 on a 0-10 scale -> 100', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 10, reason: 'x' }] }, catalog);
  assert.strictEqual(r.processes[0].confidence, 100);
});
t('percent confidences are left alone (90/80 and a mixed 85/9)', () => {
  const a = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 90 }, { id: '2.3', confidence: 80 }] }, catalog);
  assert.deepStrictEqual(a.processes.map((p) => p.confidence), [90, 80]);
  // A second process at 9% next to a first at 85% is a real percent answer, not a 0-10 scale.
  const b = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 85 }, { id: '2.3', confidence: 9 }] }, catalog);
  assert.deepStrictEqual(b.processes.map((p) => p.confidence), [85, 9]);
});
t('confidence 0 and no-process results are not scaled', () => {
  const r = R.validateSuggestion({ verdict: 'sdlc', processes: [{ id: '2.2', confidence: 0 }] }, catalog);
  assert.strictEqual(r.processes[0].confidence, 0);
});
t('prompt tells the model confidence is a 0-100 percent', () => {
  const { system, schema } = require('./sdlcSuggestPrompt').buildSdlcPrompt({ items: [], cards: [{ id: '2.2', name: 'X', card: 'c' }], catalog });
  assert.ok(/confidence.*0-100|0-100.*confidence/i.test(system), 'system text states 0-100');
  assert.ok(/0-100/.test(JSON.stringify(schema)), 'schema description states 0-100');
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

catalog.processes.set('Incident Management', { id: 'Incident Management', name: 'Incident Management', stage: 'Operate' });
catalog.processes.set('CI_CD Pipeline Development', { id: 'CI_CD Pipeline Development', name: 'CI/CD Pipeline Development', stage: 'Build' });
const meta = { by: 'u@arise.tech', at: 'NOW' };
t('mapping string + stage union', () => {
  const w = R.buildMappingWrite({ processes: ['2.2', '2.3'], useCase: 'Write epics' }, catalog, meta);
  assert.deepStrictEqual(w.sdlcProcessMapping, ['2.2 High-Level User Story Development', '2.3 Detailed Story Refinement']);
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
t('name-keyed entries', () => {
  const w = R.buildMappingWrite({ processes: ['CI_CD Pipeline Development', '2.2'] }, catalog, meta);
  assert.deepStrictEqual(w.sdlcProcessMapping, ['CI_CD Pipeline Development', '2.2 High-Level User Story Development']);
  assert.strictEqual(R.mappingEntry(catalog.processes.get('Incident Management')), 'Incident Management');
});
t('processIdFromEntry', () => {
  assert.strictEqual(R.processIdFromEntry('4.1 High-level Design', catalog), '4.1');
  assert.strictEqual(R.processIdFromEntry('ci/cd pipeline development', catalog), 'CI_CD Pipeline Development');
  assert.strictEqual(R.processIdFromEntry('CI_CD Pipeline Development', catalog), 'CI_CD Pipeline Development');
  assert.strictEqual(R.processIdFromEntry('CI/CD Pipeline Development', catalog), 'CI_CD Pipeline Development');
  assert.strictEqual(R.processIdFromEntry('Nope', catalog), null);
});
t('empty choice throws', () => assert.throws(() => R.buildMappingWrite({ processes: [] }, catalog, meta), /no processes/));
t('stale input stage ignored', () => {
  const w = R.buildMappingWrite({ processes: ['2.2'], sdlcStage: ['Old'] }, catalog, meta);
  assert.deepStrictEqual(w.sdlcStage, ['Plan']);
});
t('unsure keeps processes/useCase', () => {
  const r = R.validateSuggestion({ verdict: 'unsure', processes: [{ id: '2.2', confidence: 40 }], useCase: 'Write epics' }, catalog);
  assert.strictEqual(r.verdict, 'unsure');
  assert.strictEqual(r.processes.length, 1);
  assert.strictEqual(r.useCase, 'Write epics');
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

// ── Fix round 1: input validation + callable logic with fakes ──
const { runSuggest } = require('./sdlcSuggestRun');
t('checkSuggestInput rejects bad shapes', () => {
  const c = R.checkSuggestInput;
  assert.ok(!c({ draft: [] }).ok); assert.ok(!c({ draft: 'x' }).ok);
  assert.ok(!c({ draft: { name: { a: 1 } } }).ok);
  assert.ok(!c({ draft: { description: 'x'.repeat(4001) } }).ok);
  assert.ok(!c({ draft: { description: 'x'.repeat(3900), input: 'x'.repeat(3900), output: 'x'.repeat(3900), name: 'x'.repeat(3900), type: 'x'.repeat(3900), relatedRole: 'x'.repeat(3900) } }).ok);
  assert.ok(!c({ agentIds: Array.from({ length: 21 }, (_, i) => 'a' + i), mode: 'missing' }).ok);
  assert.ok(!c({ agentIds: [], mode: 'missing' }).ok); assert.ok(!c({ agentIds: [''], mode: 'missing' }).ok);
  assert.ok(!c({ agentIds: [5], mode: 'missing' }).ok);
  assert.ok(!c({ agentIds: ['a'], mode: 'bogus' }).ok); assert.ok(!c({ agentIds: ['a'] }).ok);
  assert.ok(!c({ agentIds: ['a'], mode: 'missing', force: 'yes' }).ok);
  assert.ok(!c(null).ok);
  const g = c({ draft: { name: 'N', relatedRole: ['QA', 'Dev'], junk: 1 } });
  assert.ok(g.ok && g.mode === 'registration' && g.draft.relatedRole === 'QA, Dev' && !('junk' in g.draft));
  const h = c({ agentIds: ['a', 'a', 'b'], mode: 'existing', force: true });
  assert.ok(h.ok && h.force === true && h.agentIds.length === 2);
});
t('splitBatches', () => {
  assert.deepStrictEqual(R.splitBatches([1, 2, 3, 4, 5], 2).map((x) => x.length), [2, 2, 1]);
  assert.deepStrictEqual(R.splitBatches([], 8), []);
});
function fakes({ agents = {}, users = {}, cache = {}, aiImpl, failSet = false }) {
  const sets = {};
  const doc = (col, id) => ({
    get: async () => { const m = { agents, users, sdlcSuggestions: cache }[col]; return { exists: id in m, id, data: () => m[id] }; },
    set: async (v) => { if (failSet) throw new Error('store down'); sets[id] = v; },
  });
  const db = { collection: (c) => ({ doc: (id) => doc(c, id) }) };
  let calls = 0; const prompts = [];
  const ai = { models: { generateContent: async (a) => { calls += 1; prompts.push(a); return aiImpl(calls, a); } } };
  return { db, ai, sets, get calls() { return calls; } };
}
class HE extends Error { constructor(code, m) { super(m); this.code = code; } }
const deps = { HttpsError: HE, serverTimestamp: () => 'TS', loadCatalog: async () => catalog, cards: [], model: 'm', log: () => {} };
const reqOf = (data, uid = 'u1') => ({ auth: { uid, token: { email: 'a@arise.tech' } }, data });
const okAi = (keys) => (n, a) => ({ text: JSON.stringify(keys(n).map((k) => ({ key: k, verdict: 'sdlc', processes: [{ id: '2.2', confidence: 80, reason: 'r' }], reason: 'r' }))) });
const ag = (n) => ({ approvalStatus: 'approved', agentName: n, description: 'd' });
const run = async (f, data, uid) => runSuggest({ db: f.db, ai: f.ai, request: reqOf(data, uid), deps });
(async () => {
  const tt = async (m, fn) => { try { await fn(); ok(true, m); } catch (e) { ok(false, `${m} — ${e.message}`); } };
  await tt('registration: per-key result, nothing stored', async () => {
    const f = fakes({ aiImpl: okAi(() => ['draft']) });
    const r = await run(f, { draft: { name: 'X' } });
    assert.strictEqual(r.results.draft.verdict, 'sdlc'); assert.ok(r.results.draft.hash); assert.deepStrictEqual(f.sets, {});
  });
  await tt('role gate: user refused, no AI call', async () => {
    const f = fakes({ users: { u1: { role: 'user' } }, aiImpl: okAi(() => []) });
    await assert.rejects(run(f, { agentIds: ['a1'], mode: 'missing' }), (e) => e.code === 'permission-denied');
    assert.strictEqual(f.calls, 0);
  });
  await tt('invalid input -> invalid-argument', async () => {
    const f = fakes({ aiImpl: okAi(() => []) });
    await assert.rejects(run(f, { draft: [] }), (e) => e.code === 'invalid-argument');
  });
  await tt('review: stores, batches of 8, cache hit by hash skips AI, force bypasses', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => 'a' + i);
    const agents = Object.fromEntries(ids.map((i) => [i, ag(i)]));
    const f = fakes({ users: { u1: { role: 'admin' } }, agents, aiImpl: (n, a) => ({ text: JSON.stringify([...a.contents[0].parts[0].text.matchAll(/^key: (\S+)/gm)].map((m) => ({ key: m[1], verdict: 'unsure', processes: [], reason: '' }))) }) });
    const r = await run(f, { agentIds: ids, mode: 'existing' });
    assert.strictEqual(Object.keys(r.results).length, 10); assert.strictEqual(f.calls, 2); assert.strictEqual(Object.keys(f.sets).length, 10);
    const cache = Object.fromEntries(Object.entries(f.sets).map(([k, v]) => [k, v]));
    const f2 = fakes({ users: { u1: { role: 'admin' } }, agents, cache, aiImpl: okAi(() => []) });
    const r2 = await run(f2, { agentIds: ids, mode: 'existing' });
    assert.strictEqual(f2.calls, 0); assert.strictEqual(Object.keys(r2.results).length, 10);
    const f3 = fakes({ users: { u1: { role: 'admin' } }, agents, cache, aiImpl: (n, a) => ({ text: '[]' }) });
    await run(f3, { agentIds: ids, mode: 'existing', force: true });
    assert.strictEqual(f3.calls, 2);
  });
  await tt('review: item outside permission / already mapped skipped', async () => {
    const agents = { a1: { ...ag('a1'), approveArea: ['QA'] }, a2: { ...ag('a2'), sdlcProcessMapping: '2.2 X' } };
    const f = fakes({ users: { u1: { role: 'approver', approveAreas: ['Security'] } }, agents, aiImpl: okAi(() => []) });
    const r = await run(f, { agentIds: ['a1', 'a2'], mode: 'missing' });
    assert.deepStrictEqual(r.results, {}); assert.strictEqual(f.calls, 0);
  });
  await tt('partial: batch 2 AI failure keeps batch 1 + error ai-failed', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => 'a' + i);
    const agents = Object.fromEntries(ids.map((i) => [i, ag(i)]));
    const f = fakes({ users: { u1: { role: 'admin' } }, agents, aiImpl: (n, a) => { if (n === 2) throw new Error('boom'); return { text: JSON.stringify([...a.contents[0].parts[0].text.matchAll(/^key: (\S+)/gm)].map((m) => ({ key: m[1], verdict: 'unsure', processes: [], reason: '' }))) }; } });
    const r = await run(f, { agentIds: ids, mode: 'existing' });
    assert.strictEqual(r.error, 'ai-failed'); assert.strictEqual(Object.keys(r.results).length, 8);
  });
  await tt('bad JSON -> ai-failed, no throw', async () => {
    const f = fakes({ aiImpl: () => ({ text: 'not json' }) });
    const r = await run(f, { draft: { name: 'X' } });
    assert.strictEqual(r.error, 'ai-failed'); assert.deepStrictEqual(r.results, {});
  });
  await tt('storage failure does not mislabel or drop results', async () => {
    const f = fakes({ users: { u1: { role: 'admin' } }, agents: { a1: ag('a1') }, failSet: true, aiImpl: okAi(() => ['a1']) });
    const r = await run(f, { agentIds: ['a1'], mode: 'existing' });
    assert.ok(!r.error && r.results.a1);
  });
  console.log(fail ? `\n${fail} failed` : '\nall passed'); process.exit(fail ? 1 : 0);
})();
