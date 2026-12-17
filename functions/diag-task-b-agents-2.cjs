// One-off READ-ONLY probe #2: Task B descriptions + SDLC neighborhood. Never writes.
// Usage: node functions/diag-task-b-agents-2.cjs
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

if (process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Refusing to run against the emulator — this probe is for PROD only.');
  process.exit(1);
}

const IDS = {
  AQM: '4s8jcyfonZGd82Q14EjV',
  OPENSEARCH: 'U6lPerdnMMmoHwiXnNzZ',
};

async function main() {
  for (const [k, id] of Object.entries(IDS)) {
    const s = await db.collection('agents').doc(id).get();
    const a = s.data() || {};
    console.log(`\n===== ${k} (${id}) =====`);
    for (const f of ['agentName', 'description', 'input', 'output', 'endpoint', 'reusable', 'notes', 'coreAbility']) {
      console.log(`--- ${f}: ${JSON.stringify(a[f])}`);
    }
  }

  // Live (approved, not archived) agents per anchor process — who lives where now.
  const all = await db.collection('agents').get();
  const buckets = { '1.1': [], '4.1': [], '4.2': [], '9.1': [], '10.3': [] };
  for (const sn of all.docs) {
    const a = sn.data();
    if (a.approvalStatus !== 'approved' || a.archived) continue;
    const m = Array.isArray(a.sdlcProcessMapping)
      ? a.sdlcProcessMapping
      : a.sdlcProcessMapping ? [a.sdlcProcessMapping] : [];
    for (const p of m) {
      for (const k of Object.keys(buckets)) {
        if (String(p).trim().startsWith(k)) { buckets[k].push(a.agentName); break; }
      }
    }
  }
  for (const k of Object.keys(buckets)) {
    console.log(`\n## live agents on process ${k}: (${buckets[k].length})`);
    console.log('   ' + buckets[k].slice(0, 30).join(' · '));
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });