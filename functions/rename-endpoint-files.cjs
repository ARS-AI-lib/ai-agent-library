// Rename existing endpoint files to the standard name (2026-12-18).
//   node functions/rename-endpoint-files.cjs                         dry run on the TEST database
//   node functions/rename-endpoint-files.cjs --db ai-agent-lib       dry run on production (read-only)
//   ... --apply                                                      write
// Display names only: sets endpointFile.name (and the matching endpointVersions row, found by storagePath).
// storagePath, doc ids and /f/{id} links are never touched. A workflow's file is named from the WORKFLOW's id + name
// and mirrored to its members (§38), so members are skipped here. Re-running is idempotent.
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { planRename } = require('./endpointFileName');

const APPLY = process.argv.includes('--apply');
const i = process.argv.indexOf('--db');
const DB_ID = i > -1 ? process.argv[i + 1] : 'ai-agent-lib-test';
if (!['ai-agent-lib', 'ai-agent-lib-test'].includes(DB_ID)) throw new Error(`unknown database ${DB_ID}`);

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, DB_ID);

(async () => {
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} · ${DB_ID}`);
  const docs = (await db.collection('agents').get()).docs.map((d) => ({ ref: d.ref, id: d.id, ...d.data() }));
  const memberOf = new Map();                          // member id -> workflow id
  docs.filter((a) => a.isWorkflow === true).forEach((w) => (w.childSkillIds || []).forEach((m) => memberOf.set(m, w.id)));
  let changed = 0; let same = 0; let skipped = 0;
  const targets = new Set();
  for (const a of docs) {
    if (memberOf.has(a.id)) { skipped += 1; continue; }                     // handled through its workflow
    const plan = planRename(a);
    if (!plan) { same += 1; continue; }
    if (targets.has(plan.to)) throw new Error(`duplicate target name ${plan.to} — stopping`);
    targets.add(plan.to);
    changed += 1;
    console.log(`${plan.from}  →  ${plan.to}   [${a.id}]`);
    if (!APPLY) continue;
    await a.ref.update({ 'endpointFile.name': plan.to });
    const rows = await a.ref.collection('endpointVersions').where('storagePath', '==', a.endpointFile.storagePath).get();
    for (const r of rows.docs) await r.ref.update({ name: plan.to });
    for (const mId of a.isWorkflow === true ? (a.childSkillIds || []) : []) {
      await db.collection('agents').doc(mId).update({ 'endpointFile.name': plan.to }).catch((e) => console.log(`  member ${mId}: ${e.message}`));
    }
  }
  console.log(`\nrename ${changed} · already standard / no file ${same} · workflow members (via workflow) ${skipped}`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
