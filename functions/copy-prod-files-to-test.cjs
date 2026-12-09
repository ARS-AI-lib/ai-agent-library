// Copy the real endpoint files of production into the TEST environment (2026-12-09).
//   node functions/copy-prod-files-to-test.cjs            dry run: prints the plan, writes nothing
//   node functions/copy-prod-files-to-test.cjs --apply    copies files + sets endpointFile on the test docs
//
// seed-test-db.cjs strips endpointFile on purpose (the test site must never point at production's bucket
// objects), so after a re-seed nothing is installable/downloadable on the test site. This script restores it
// with COPIES: for every test agent whose production doc (same id) has an uploaded file, the object is copied
// to test-endpointFiles/{id}/v1/{name} (the prefix test functions use, index.js ENDPOINT_FILE_PREFIX) and the
// test doc gets endpointFile (+ skillPackage for zip/md, endpointFileVersion 1).
// Reads production only. Writes ONLY the ai-agent-lib-test database and the test-endpointFiles/ prefix —
// both asserted before every write. Re-running is idempotent (same paths, same values).
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { inspectSkillPackage, packageSummary, INSTALLABLE_EXT } = require('./skillsMcp/installRules');
const { extOf, safeName } = require('./endpointFileRules');

const APPLY = process.argv.includes('--apply');
const SRC_ID = 'ai-agent-lib';
const DST_ID = 'ai-agent-lib-test';
const DST_PREFIX = 'test-endpointFiles/';
const BUCKET = 'wolfy-481609.appspot.com';

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const src = getFirestore(app, SRC_ID);
const dst = getFirestore(app, DST_ID);
const bucket = getStorage(app).bucket(BUCKET);

(async () => {
  if (DST_ID === SRC_ID) throw new Error('refusing: target equals source');
  console.log(APPLY ? 'APPLY' : 'DRY RUN');
  const testDocs = (await dst.collection('agents').get()).docs;
  let copied = 0; let skipped = 0; let pkgOk = 0; let pkgBad = 0;
  for (const d of testDocs) {
    const prod = (await src.collection('agents').doc(d.id).get()).data();
    const f = prod?.endpointFile;
    if (!f?.storagePath) { skipped += 1; continue; }
    const name = safeName(f.name || 'file');
    const to = `${DST_PREFIX}${d.id}/v1/${name}`;
    if (!to.startsWith(DST_PREFIX) || to.includes('..')) throw new Error(`refusing unsafe target path ${to}`);
    const ext = extOf(name);
    let skillPackage = null;
    if (INSTALLABLE_EXT.has(ext)) {
      const [buf] = await bucket.file(f.storagePath).download();
      skillPackage = packageSummary(inspectSkillPackage(buf, ext));
      if (skillPackage.ok) pkgOk += 1; else pkgBad += 1;
    }
    console.log(`${skillPackage ? (skillPackage.ok ? 'ok ' : 'BAD') : '   '} ${prod.agentName} · ${name}${skillPackage && !skillPackage.ok ? ` — ${skillPackage.reason}` : skillPackage ? ` → ${skillPackage.name}` : ''}`);
    copied += 1;
    if (!APPLY) continue;
    await bucket.file(f.storagePath).copy(bucket.file(to), { metadata: { metadata: { agentId: d.id, copiedFrom: 'production' } } });
    if (dst.databaseId !== DST_ID) throw new Error('refusing: wrong target database');
    await dst.collection('agents').doc(d.id).update({
      endpointFile: {
        name, size: f.size || 0, contentType: f.contentType || 'application/octet-stream', sha256: f.sha256 || null,
        storagePath: to, uploadedAt: FieldValue.serverTimestamp(), uploadedBy: 'copy-from-production',
        ...(skillPackage ? { skillPackage } : {}),
      },
      endpointFileVersion: 1,
    });
  }
  console.log(`\n${APPLY ? 'copied' : 'would copy'} ${copied} file(s) · skill packages ok ${pkgOk}, not installable ${pkgBad} · ${skipped} test agents have no file in production`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
