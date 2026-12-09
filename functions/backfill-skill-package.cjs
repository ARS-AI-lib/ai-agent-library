// Compute endpointFile.skillPackage for files uploaded before the package check existed (2026-12-09).
//   node functions/backfill-skill-package.cjs                         dry run on the TEST database
//   node functions/backfill-skill-package.cjs --db ai-agent-lib       dry run on production (read-only)
//   ... --apply                                                       write
// Only zip/md files are checked; only the skillPackage field is written (merge). Without it the MCP server
// treats a package as "not checked yet" and never offers it. Re-running is idempotent.
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { inspectSkillPackage, packageSummary, INSTALLABLE_EXT } = require('./skillsMcp/installRules');
const { extOf } = require('./endpointFileRules');

const APPLY = process.argv.includes('--apply');
const i = process.argv.indexOf('--db');
const DB_ID = i > -1 ? process.argv[i + 1] : 'ai-agent-lib-test';
if (!['ai-agent-lib', 'ai-agent-lib-test'].includes(DB_ID)) throw new Error(`unknown database ${DB_ID}`);

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, DB_ID);
const bucket = getStorage(app).bucket('wolfy-481609.appspot.com');

(async () => {
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} · ${DB_ID}`);
  const docs = (await db.collection('agents').get()).docs;
  let ok = 0; let bad = 0; let same = 0;
  for (const d of docs) {
    const f = d.data().endpointFile;
    if (!f?.storagePath || !INSTALLABLE_EXT.has(extOf(f.name))) continue;
    let pkg;
    try { const [buf] = await bucket.file(f.storagePath).download(); pkg = packageSummary(inspectSkillPackage(buf, extOf(f.name))); }
    catch (e) { console.log(`ERR ${d.data().agentName}: ${e.message}`); continue; }
    if (pkg.ok) ok += 1; else bad += 1;
    if (JSON.stringify(f.skillPackage || null) === JSON.stringify(pkg)) { same += 1; continue; }
    console.log(`${pkg.ok ? 'ok ' : 'BAD'} ${d.data().agentName}${pkg.ok ? ` → ${pkg.name}` : ` — ${pkg.reason}`}`);
    if (APPLY) await d.ref.update({ 'endpointFile.skillPackage': pkg });
  }
  console.log(`\nok ${ok} · not installable ${bad} · already up to date ${same}`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
