// Seeds the FICTIONAL user-guide library into the Firestore EMULATOR (2026-12-01). Never touches production.
//
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-guide.cjs [--uid <uid of emu.user@arise.tech>]
//
// Re-runnable: every doc has a fixed id and is written with set(), so a second run overwrites, never stacks.
// --uid swaps the placeholder owner uid so the signed-in emu.user sees their own items.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { buildGuideFixtures, UID } = require('./guideFixtures.cjs');

const emuHost = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emuHost)) {
  console.error(`Refusing: FIRESTORE_EMULATOR_HOST must be localhost (got "${emuHost}").`);
  process.exit(1);
}

const i = process.argv.indexOf('--uid');
const uid = i > -1 ? process.argv[i + 1] : UID;
if (!uid) { console.error('--uid needs a value'); process.exit(1); }

const swap = (v) => {
  if (typeof v === 'string') return v === UID ? uid : v.split(UID).join(uid);
  if (Array.isArray(v)) return v.map(swap);
  if (v instanceof Date) return v;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
  return v;
};

initializeApp({ projectId: 'wolfy-481609' });
const db = getFirestore('ai-agent-lib');

(async () => {
  const F = swap(buildGuideFixtures({ now: new Date() }));
  const writes = [];
  const put = (ref, data) => writes.push([ref, data]);
  for (const c of ['users', 'agents', 'config', 'sdlcProcesses', 'sdlcUseCases', 'agentStats', 'announcements']) {
    for (const d of F[c]) put(db.collection(c).doc(d.id), d.data);
  }
  for (const r of F.reviews) put(db.collection('agentStats').doc(r.agentId).collection('reviews').doc(r.id), r.data);
  for (const v of F.versions) put(db.collection('agents').doc(v.agentId).collection('endpointVersions').doc(v.id), v.data);

  for (let k = 0; k < writes.length; k += 400) {
    const batch = db.batch();
    for (const [ref, data] of writes.slice(k, k + 400)) batch.set(ref, data);
    await batch.commit();
  }
  console.log(`seeded ${writes.length} docs into emulator (owner uid: ${uid})`);
})().catch((e) => { console.error(e); process.exit(1); });
