// One-off READ-ONLY probe #3: full canonical mapping for AQM + OpenSearch. Never writes.
// Usage: node functions/diag-task-b-agents-3.cjs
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
  const [agentDocs, procSnaps] = await Promise.all([
    Promise.all(Object.values(IDS).map((id) => db.collection('agents').doc(id).get())),
    db.collection('sdlcProcesses').get(),
  ]);

  // process id -> canonical "id name"
  const canon = new Map();
  for (const s of procSnaps.docs) {
    const d = s.data();
    const pid = String(d.id ?? s.id).trim();
    canon.set(pid, `${pid} ${d.name || d.processName || s.id}`);
  }

  const entries = Object.entries(IDS);
  for (let i = 0; i < entries.length; i++) {
    const [k, id] = entries[i];
    const a = agentDocs[i].data() || {};
    console.log(`\n===== ${k} =====`);
    console.log('  hml:', JSON.stringify(a.hml));
    console.log('  sdlcStage:', JSON.stringify(a.sdlcStage));
    console.log('  sdlcProcessMapping (raw):', JSON.stringify(a.sdlcProcessMapping));
    const m = Array.isArray(a.sdlcProcessMapping)
      ? a.sdlcProcessMapping
      : a.sdlcProcessMapping ? [a.sdlcProcessMapping] : [];
    for (const p of m) {
      const token = String(p).match(/^\s*(\d+\.\d+[A-Za-z]?)/);
      const key = token ? token[1] : null;
      const hit = key ? canon.get(key) : undefined;
      console.log(`    ${JSON.stringify(p)}  ->  ${hit || '(no canonical match for token ' + key + ')'}`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });