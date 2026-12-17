// One-off READ-ONLY probe: Task B agents + SDLC processes. Never writes.
// Usage: node functions/diag-task-b-agents.cjs
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

if (process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Refusing to run against the emulator — this probe is for PROD only.');
  process.exit(1);
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const TARGETS = [
  'opensearch defect root-cause investigator',
  'aqm architecture quality advisory',
];

// Routing-relevant fields, in fallback-chain order (approveAreas.js).
const ROUTING_FIELDS = [
  'approveArea', 'internalTool', 'sdlcProcessMapping', 'relatedRole',
  'category', 'customerFacing', 'internalUse',
];

async function main() {
  const [agentSnaps, procSnaps] = await Promise.all([
    db.collection('agents').get(),
    db.collection('sdlcProcesses').get(),
  ]);

  console.log(`agents: ${agentSnaps.size} docs · sdlcProcesses: ${procSnaps.size} docs\n`);

  // A. Target agents by exact name, plus fuzzy neighbours (renames happen).
  const exact = [];
  const fuzzy = [];
  for (const snap of agentSnaps.docs) {
    const a = snap.data();
    const n = norm(a.agentName);
    for (const t of TARGETS) {
      if (n === t) {
        exact.push({ docId: snap.id, data: a });
        break;
      }
      if (
        (t === TARGETS[0] && n.includes('opensearch')) ||
        (t === TARGETS[1] && (n.includes('aqm') || n.includes('architecture quality')))
      ) {
        fuzzy.push({ docId: snap.id, data: a });
        break;
      }
    }
  }

  for (const [label, list] of [['EXACT MATCH', exact], ['FUZZY NEIGHBOURS', fuzzy]]) {
    console.log(`### ${label} (${list.length})`);
    for (const { docId, data: a } of list) {
      console.log(`\n--- ${a.agentName || '(nameless)'}  [${docId}]`);
      console.log(`  sdlcProcessMapping (raw JSON): ${JSON.stringify(a.sdlcProcessMapping)}`);
      console.log(`  hml: ${JSON.stringify(a.hml)}`);
      console.log(`  devProgress: ${JSON.stringify(a.devProgress)}  deploymentStatus: ${JSON.stringify(a.deploymentStatus)}  approvalStatus: ${JSON.stringify(a.approvalStatus)}  archived: ${JSON.stringify(a.archived)}`);
      console.log(`  sameSubmitter keys: createdAt ${norm(a.createdAt)}, createdBy ${norm(a.createdBy)}, creator ${norm(a.creator)}, creatorEmails ${JSON.stringify(a.creatorEmails)}`);
      for (const f of ROUTING_FIELDS) {
        console.log(`  ${f}: ${JSON.stringify(a[f])}`);
      }
      console.log(`  sdlcStage: ${JSON.stringify(a.sdlcStage)}  useCase: ${JSON.stringify(a.useCase)}  roleGroup: ${JSON.stringify(a.roleGroup)}`);
    }
  }

  // B. Processes: canonical 11.3 string + Feasibility / Architecture candidates.
  const procs = procSnaps.docs
    .map((s) => ({ id: s.id, data: s.data() }))
    .sort((x, y) => String(x.data.id ?? x.id).localeCompare(String(y.data.id ?? y.id), undefined, { numeric: true }));

  console.log('\n\n### sdlcProcesses — targeted lookups');
  for (const p of procs) {
    const pid = String(p.data.id ?? p.id);
    const name = p.data.name || p.data.processName || p.id;
    if (pid === '11.3') {
      console.log(`  11.3 canonical string -> "${pid} ${name}"  (stage=${p.data.stage}, owner=${p.data.owner})`);
    }
  }
  // Full id/name list needs the contained `canon()` format; print only matches for focus.
  console.log('\n  Processes whose name mentions "feasib" or "architect":');
  for (const p of procs) {
    const name = p.data.name || p.data.processName || p.id;
    if (/feasib|architect/i.test(String(name))) {
      console.log(`    ${p.data.id ?? p.id}  ${name}  (stage=${p.data.stage}, owner=${p.data.owner})`);
    }
  }
  console.log('\n  All processes, one per line (id || name || stage):');
  for (const p of procs) {
    console.log(`    ${String(p.data.id ?? p.id).padEnd(6)} ${p.data.name || p.data.processName || p.id}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });