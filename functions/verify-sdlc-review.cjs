// Offline checks for sdlcReviewRun.js.   node functions/verify-sdlc-review.cjs
const assert = require('assert');
const R = require('./sdlcSuggestRules');
const { runApply, runList } = require('./sdlcReviewRun');
const { toItem } = require('./sdlcSuggestRun');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fail += 1; };
const tt = async (m, fn) => { try { await fn(); ok(true, m); } catch (e) { ok(false, `${m} — ${e.message}`); } };
class HE extends Error { constructor(code, m) { super(m); this.code = code; } }
const catalog = {
  processes: new Map([
    ['2.2', { id: '2.2', name: 'High-Level User Story Development', stage: 'Plan' }],
    ['2.3', { id: '2.3', name: 'Detailed Story Refinement', stage: 'Design' }],
    ['Incident Management', { id: 'Incident Management', name: 'Incident Management', stage: 'Operate' }],
  ]),
  useCasesByProcess: new Map([['2.2', ['Write epics']], ['2.3', ['Refine']]]),
  workTypes: ['Lending & Credit', 'Other'],
};
const DEL = { __delete: true };
const deps = { HttpsError: HE, serverTimestamp: () => 'TS', deleteField: () => DEL, loadCatalog: async () => catalog };
const DEL_TOKEN = DEL;
function fake({ agents = {}, users = {}, sug = {} }) {
  const updates = {}; const stats = { getAll: 0, gets: 0 };
  const doc = (col, id) => ({
    get: async () => { const m = { agents, users, sdlcSuggestions: sug }[col]; return { exists: id in m, id, data: () => m[id] }; },
    update: async (v) => { updates[id] = v; },
  });
  const db = { getAll: async (...refs) => { stats.getAll += 1; return Promise.all(refs.map((r) => r.get())); }, collection: (c) => ({ doc: (id) => doc(c, id), get: async () => ({ docs: Object.entries(agents).map(([id, d]) => ({ id, data: () => d })) }) }) };
  return { db, updates, stats };
}
const req = (data, uid = 'u1', email = 'x@arise.tech') => ({ auth: { uid, token: { email } }, data });
const base = (o = {}) => ({ approvalStatus: 'approved', agentName: 'A', description: 'd', approveArea: ['QA'], creatorEmails: [], ...o });
const apply = (f, data, uid, email) => runApply({ db: f.db, request: req(data, uid, email), deps });
const list = (f, data, uid, email) => runList({ db: f.db, request: req(data, uid, email), deps });
const rejects = async (p, code) => { try { await p; } catch (e) { assert.strictEqual(e.code, code); return; } throw new Error('did not reject'); };

(async () => {
  await tt('stranger refused', async () => {
    const f = fake({ agents: { a1: base() }, users: { u1: { role: 'user' } } });
    await rejects(apply(f, { agentId: 'a1', processes: ['2.2'] }), 'permission-denied');
  });
  await tt('approver outside area refused', async () => {
    const f = fake({ agents: { a1: base() }, users: { u1: { role: 'approver', approveAreas: ['Security'] } } });
    await rejects(apply(f, { agentId: 'a1', processes: ['2.2'] }), 'permission-denied');
  });
  await tt('creator by email accepted; name-keyed process written as name; approveArea untouched', async () => {
    const f = fake({ agents: { a1: base({ creatorEmails: ['X@Arise.tech'] }) }, users: { u1: { role: 'user' } } });
    const r = await apply(f, { agentId: 'a1', processes: ['2.2', 'Incident Management'], useCase: 'Write epics' });
    assert.deepStrictEqual(r, { ok: true });
    const w = f.updates.a1;
    assert.deepStrictEqual(w.sdlcProcessMapping, ['2.2 High-Level User Story Development', 'Incident Management']);
    assert.deepStrictEqual(w.useCase, ['Write epics']);
    assert.deepStrictEqual(w.sdlcStage, ['Plan', 'Operate']);
    assert.strictEqual(w.sdlcNotApplicable, DEL_TOKEN);
    assert.strictEqual(w.sdlcReviewedBy, 'x@arise.tech'); assert.strictEqual(w.sdlcReviewedAt, 'TS'); assert.strictEqual(w.updatedAt, 'TS');
    assert.ok(!('approveArea' in w));
  });
  await tt('unknown process / foreign use case / empty / both -> invalid-argument', async () => {
    const f = fake({ agents: { a1: base() }, users: { u1: { role: 'admin' } } });
    await rejects(apply(f, { agentId: 'a1', processes: ['9.9'] }), 'invalid-argument');
    await rejects(apply(f, { agentId: 'a1', processes: ['2.2'], useCase: 'Refine' }), 'invalid-argument');
    await rejects(apply(f, { agentId: 'a1', processes: [] }), 'invalid-argument');
    await rejects(apply(f, { agentId: 'a1' }), 'invalid-argument');
    await rejects(apply(f, { agentId: 'a1', processes: ['2.2'], notApplicable: { workType: 'Other', reason: 'r' } }), 'invalid-argument');
    await rejects(apply(f, { agentId: 'a1', notApplicable: { workType: 'Nope', reason: 'r' } }), 'invalid-argument');
    assert.deepStrictEqual(f.updates, {});
  });
  await tt('not applicable clears fields and sets marker', async () => {
    const f = fake({ agents: { a1: base() }, users: { u1: { role: 'admin' } } });
    await apply(f, { agentId: 'a1', notApplicable: { workType: 'Lending & Credit', reason: 'ไม่ใช่งาน SDLC' } });
    const w = f.updates.a1;
    assert.strictEqual(w.sdlcStage, DEL_TOKEN); assert.strictEqual(w.sdlcProcessMapping, DEL_TOKEN); assert.strictEqual(w.useCase, DEL_TOKEN);
    assert.deepStrictEqual(w.sdlcNotApplicable, { workType: 'Lending & Credit', reason: 'ไม่ใช่งาน SDLC', by: 'x@arise.tech', at: 'TS' });
  });
  await tt('missing / unapproved / archived agent refused', async () => {
    const f = fake({ agents: { p: base({ approvalStatus: 'pending' }), z: base({ archived: true }) }, users: { u1: { role: 'admin' } } });
    await rejects(apply(f, { agentId: 'nope', processes: ['2.2'] }), 'not-found');
    await rejects(apply(f, { agentId: 'p', processes: ['2.2'] }), 'failed-precondition');
    await rejects(apply(f, { agentId: 'z', processes: ['2.2'] }), 'failed-precondition');
  });

  // list
  const hashOf = (a, id = 'x') => R.contentHash(toItem(id, a));
  const A = {
    none: base({ agentName: 'None' }),
    na: base({ agentName: 'NA', sdlcNotApplicable: { workType: 'Other', reason: 'r' } }),
    rev: base({ agentName: 'Rev', sdlcProcessMapping: ['2.2 High-Level User Story Development'], sdlcReviewedAt: 'T' }),
    wrong: base({ agentName: 'Wrong', sdlcProcessMapping: ['2.3 Detailed Story Refinement'] }),
    stale: base({ agentName: 'Stale', sdlcProcessMapping: ['2.3 Detailed Story Refinement'] }),
    other: base({ agentName: 'Other', approveArea: ['Security'] }),
  };
  const sug = {
    wrong: { hash: hashOf(A.wrong), suggestion: { verdict: 'sdlc', processes: [], currentFits: false }, at: { toDate: () => new Date('2026-12-01T00:00:00Z') } },
    stale: { hash: 'old', suggestion: { verdict: 'sdlc', processes: [], currentFits: false } },
    none: { hash: hashOf(A.none), suggestion: { verdict: 'not_sdlc', processes: [], currentFits: null } },
  };
  const users = { u1: { role: 'approver', approveAreas: ['QA'] } };
  await tt('list: groups, scoping, stale hash hidden', async () => {
    const f = fake({ agents: A, users, sug });
    const ids = (r) => r.rows.map((x) => x.id).sort();
    assert.deepStrictEqual(ids(await list(f, { status: 'no_process' })), ['none']);
    assert.deepStrictEqual(ids(await list(f, { status: 'not_sdlc' })), ['na']);
    assert.deepStrictEqual(ids(await list(f, { status: 'reviewed' })), ['rev']);
    assert.deepStrictEqual(ids(await list(f, { status: 'maybe_wrong' })), ['wrong']);
    const before = f.stats.getAll;
    const all = await list(f, {});
    assert.strictEqual(f.stats.getAll, before + 1);
    assert.deepStrictEqual(ids(all), ['na', 'none', 'rev', 'wrong']);
    const by = Object.fromEntries(all.rows.map((r) => [r.id, r]));
    assert.strictEqual(by.none.suggestion.verdict, 'not_sdlc');
    assert.strictEqual(by.wrong.analyzedAt, '2026-12-01T00:00:00.000Z');
    assert.strictEqual(by.wrong.current, '2.3 Detailed Story Refinement');
    assert.strictEqual(by.none.current, '');
    assert.strictEqual(by.na.suggestion, null);
  });
  await tt('list: stale suggestion not attached', async () => {
    const f = fake({ agents: { stale: A.stale }, users, sug });
    assert.deepStrictEqual((await list(f, { status: 'maybe_wrong' })).rows, []);
  });
  await tt('list: area/owner filters and admin sees other area', async () => {
    const f = fake({ agents: { o: { ...A.other, owner: 'Bob' }, n: { ...A.none, owner: 'Al' } }, users: { u1: { role: 'admin' } } });
    assert.deepStrictEqual((await list(f, { area: 'Security' })).rows.map((r) => r.id), ['o']);
    assert.deepStrictEqual((await list(f, { owner: 'Al' })).rows.map((r) => r.id), ['n']);
  });
  await tt('list: bad status rejected', async () => {
    await rejects(list(fake({ users }), { status: 'x' }), 'invalid-argument');
  });
  await tt('apply: omitted useCase writes []', async () => {
    const f = fake({ agents: { a1: base() }, users: { u1: { role: 'admin' } } });
    await apply(f, { agentId: 'a1', processes: ['2.2'] });
    assert.deepStrictEqual(f.updates.a1.useCase, []);
  });
  await tt('creator by createdBy uid; staff in-area; committee any', async () => {
    let f = fake({ agents: { a1: base({ createdBy: 'u1' }) }, users: { u1: { role: 'user' } } });
    assert.deepStrictEqual(await apply(f, { agentId: 'a1', processes: ['2.2'] }), { ok: true });
    f = fake({ agents: { a1: base() }, users: { u1: { role: 'staff', approveAreas: ['QA'] } } });
    assert.deepStrictEqual(await apply(f, { agentId: 'a1', processes: ['2.2'] }), { ok: true });
    f = fake({ agents: { a1: base({ approveArea: ['Security'] }) }, users: { u1: { role: 'staff', approveAreas: ['QA'] } } });
    await rejects(apply(f, { agentId: 'a1', processes: ['2.2'] }), 'permission-denied');
    f = fake({ agents: { a1: base({ approveArea: ['Security'] }) }, users: { u1: { role: 'committee' } } });
    assert.deepStrictEqual(await apply(f, { agentId: 'a1', processes: ['2.2'] }), { ok: true });
  });
  await tt('list: internalTool excluded from maybe_wrong; truncated flag', async () => {
    const it = base({ agentName: 'I', internalTool: true, sdlcProcessMapping: ['2.2 High-Level User Story Development'] });
    let f = fake({ agents: { i: it }, users: { u1: { role: 'admin' } }, sug: { i: { hash: hashOf(it, 'i'), suggestion: { verdict: 'sdlc', processes: [], currentFits: false } } } });
    const r = await list(f, { status: 'maybe_wrong' });
    assert.deepStrictEqual(r.rows, []); assert.strictEqual(r.truncated, false);
    const many = {}; for (let n = 0; n < 501; n++) many['n' + n] = base({ agentName: 'N' + n });
    f = fake({ agents: many, users: { u1: { role: 'admin' } } });
    const big = await list(f, {});
    assert.strictEqual(big.rows.length, 500); assert.strictEqual(big.truncated, true);
  });
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})();
