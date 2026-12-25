// Mark linked skills that already publish their own file (2026-12-25). Dry run by default.
//   node functions/backfill-own-endpoint.cjs [--db ai-agent-lib] [--apply]
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const { findParents } = require('./childEndpointRules');
const i = process.argv.indexOf('--db');
const DB = i > 0 ? process.argv[i + 1] : 'ai-agent-lib-test';
const APPLY = process.argv.includes('--apply');
const PREFIX = DB === 'ai-agent-lib-test' ? 'test-endpointFiles' : 'endpointFiles';
admin.initializeApp({ projectId: 'wolfy-481609' });
const db = getFirestore(DB);
(async () => {
  const snap = await db.collection('agents').where('approvalStatus', '==', 'approved').get();
  let n = 0;
  for (const d of snap.docs) {
    const a = d.data();
    if (a.archived === true || a.ownEndpoint === true) continue;
    if (!String(a.endpointFile?.storagePath || '').startsWith(`${PREFIX}/${d.id}/`)) continue;
    const parents = await findParents(db, d.id, a);
    if (!parents.length) continue;
    n += 1;
    console.log(`${APPLY ? 'mark' : 'would mark'} ${d.id} | ${a.agentName} <- ${parents.map((p) => p.data.agentName).join(' + ')}`);
    if (APPLY) await d.ref.update({ ownEndpoint: true });
  }
  console.log(`${DB}: ${n} skill(s)${APPLY ? ' marked' : ' (dry run)'}`);
})();
