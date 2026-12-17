// Guard the shared usage-event recorder (2026-12-17).   node functions/verify-agent-events.cjs
const { makeEventRecorder, EVENT_KINDS, EVENT_FIELD } = require('./agentEvents');

let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };

function fake() {
  const data = {};
  const col = (c) => (data[c] = data[c] || {});
  return {
    data,
    collection: (c) => ({ doc: (id) => ({
      create: async (v) => { if (col(c)[id]) { const e = new Error('6 ALREADY_EXISTS'); e.code = 6; throw e; } col(c)[id] = { ...v }; },
      set: async (v, o) => { const cur = (o && o.merge) ? (col(c)[id] || {}) : {}; const out = { ...cur }; for (const [k, x] of Object.entries(v)) out[k] = x && x.__inc ? (out[k] || 0) + x.__inc : x; col(c)[id] = out; },
    }) }),
  };
}
const FieldValue = { increment: (n) => ({ __inc: n }), serverTimestamp: () => 'ts' };
const mk = (db) => makeEventRecorder({ db, FieldValue, dayKey: () => '2026-12-17', weekKey: () => '2026-12-13' });

(async () => {
  eq([[...EVENT_KINDS].sort(), EVENT_FIELD], [['detail', 'endpoint', 'search'], { detail: 'detailOpens', endpoint: 'endpointClicks', search: 'searchHits' }], 'kinds and counter fields');

  let db = fake(); let rec = mk(db);
  eq(await rec('a1', 'u1', 'search'), { counted: true }, 'first search counts');
  eq(db.data.agentStats.a1.searchHits, 1, 'first search increments searchHits');
  eq(await rec('a1', 'u1', 'search'), { counted: false, reason: 'duplicate' }, 'second event in the same period is a duplicate');
  eq(db.data.agentStats.a1.searchHits, 1, 'duplicate leaves the counter unchanged');
  await rec('a1', 'u2', 'search');
  eq(db.data.agentStats.a1.searchHits, 2, 'a different person counts separately');

  db = fake(); rec = mk(db);
  await rec('a1', 'u1', 'search'); await rec('a1', 'u1', 'detail');
  eq(Object.keys(db.data.agentEvents).sort(), ['a1__u1__2026-12-13__detail', 'a1__u1__2026-12-17__search'], 'detail uses the week key, search the day key');
  await rec('a1', 'u1', 'endpoint');
  eq(['expireAt' in db.data.agentEvents['a1__u1__2026-12-13__endpoint'], 'expireAt' in db.data.agentEvents['a1__u1__2026-12-13__detail']], [false, true], 'endpoint marker has no expireAt, detail does');

  const bad = async (f) => { try { await f(); return 'no throw'; } catch (e) { return 'threw'; } };
  eq(await bad(() => rec('a1', 'u1', 'bogus')), 'threw', 'unknown kind throws');
  eq(await bad(() => rec('', 'u1', 'search')), 'threw', 'empty agentId throws');
  eq(await bad(() => rec('a1', '', 'search')), 'threw', 'empty uid throws');
  const boom = { collection: () => ({ doc: () => ({ create: async () => { throw new Error('unavailable'); }, set: async () => {} }) }) };
  eq(await bad(() => mk(boom)('a1', 'u1', 'search')), 'threw', 'a non-duplicate create error is rethrown');

  console.log(fails ? `\n${fails} FAILED` : '\n✓ all agent-event cases pass');
  process.exit(fails ? 1 : 0);
})();
