// Discovery search rules of the MCP data source (2026-12-17): Pilot/Ready only, filters, overview, installable flag.
const { makeDataSource } = require('./skillsMcp/dataSource');
let bad = 0;
const eq = (g, w, m) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${m}${ok ? '' : `\n  got ${JSON.stringify(g)}\n  want ${JSON.stringify(w)}`}`); };
const base = { approvalStatus: 'approved', aiAgent: false, skillMd: true, owner: 'Team A', category: ['Writing & Content'], approveArea: ['Content & UX Writing'] };
const docs = {
  ready: { ...base, agentName: 'Deck Maker', description: 'build a presentation deck', devProgress: 100, endpoint: 'https://x.test/app' },
  pilot: { ...base, agentName: 'Slide Helper', description: 'presentation slides', devProgress: '90%', owner: 'Team B' },
  inprog: { ...base, agentName: 'Draft Deck', description: 'presentation', devProgress: 50 },
  archived: { ...base, agentName: 'Old Deck', description: 'presentation', devProgress: 100, archived: true },
  internal: { ...base, agentName: 'x.md', description: 'presentation', devProgress: 100, internalTool: true },
  pending: { ...base, agentName: 'New Deck', description: 'presentation', devProgress: 100, approvalStatus: 'pending' },
  agent: { ...base, aiAgent: true, skillMd: false, agentName: 'Deck Agent', description: 'presentation agent', devProgress: 100, category: ['Design & UI'] },
};
const db = { collection: () => ({ where: () => ({ get: async () => ({ forEach: (f) => Object.entries(docs).filter(([, d]) => d.approvalStatus === 'approved').forEach(([id, a]) => f({ id, data: () => a })) }) }) }) };
const ds = makeDataSource({ db, FieldValue: {}, readBucketFile: async () => Buffer.alloc(0), weekKey: () => 'w' });
(async () => {
  const ids = async (f) => (await ds.searchSkills('presentation', 20, f)).map((r) => r.id).sort();
  eq(await ids({}), ['agent', 'pilot', 'ready'], 'only approved, not archived, not internalTool, Pilot/Ready');
  eq(await ids({ status: 'pilot' }), ['pilot'], 'status pilot');
  eq(await ids({ status: 'ready' }), ['agent', 'ready'], 'status ready');
  eq(await ids({ type: 'agent' }), ['agent'], 'type filter');
  eq(await ids({ category: 'design & ui' }), ['agent'], 'category filter (case-insensitive)');
  eq(await ids({ owner: 'team b' }), ['pilot'], 'owner substring');
  eq(await ids({ approveArea: 'content & ux writing' }), ['agent', 'pilot', 'ready'], 'approve area filter');
  eq(await ids({ installableOnly: true }), [], 'installableOnly drops items without a valid package');
  const r = (await ds.searchSkills('presentation', 20, {})).find((x) => x.id === 'ready');
  eq([r.installable, typeof r.notInstallableBecause, r.endpoint, r.status, r.type], [false, 'string', 'https://x.test/app', 'Ready to Use', 'skill'], 'row carries installable flag, reason, endpoint, status, type');
  const o = await ds.libraryOverview();
  eq([o.total, o.byStatus, o.byType], [3, { 'Ready to Use': 2, Pilot: 1 }, { skill: 2, agent: 1 }], 'overview counts');
  eq((await ds.libraryOverview('Design & UI')).total, 1, 'overview narrowed by category');
  process.exit(bad ? 1 : 0);
})();
