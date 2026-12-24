/**
 * Adds the product category to items owned by a product team (src/lib/productTeam.js). Append only; an item with no
 * category / Approve Area at all also gets 'Software Development' / 'Development' (user decision 2026-12-24).
 *   node functions/backfill-team-product.cjs [--db ai-agent-lib] [--apply]      default: TEST db, dry run
 */
const fs = require('fs'); const path = require('path');
const { initializeApp } = require('firebase-admin/app'); const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const src = fs.readFileSync(path.join(__dirname, '../src/lib/productTeam.js'), 'utf8').replace(/^export\s+/gm, '');
const { productForTeam, withTeamCategory } = new Function(`${src}; return { productForTeam, withTeamCategory };`)();
const i = process.argv.indexOf('--db'); const dbId = i > 0 ? process.argv[i + 1] : 'ai-agent-lib-test'; const APPLY = process.argv.includes('--apply');
const db = getFirestore(initializeApp({ projectId: 'wolfy-481609' }), dbId);
(async () => {
  const snap = await db.collection('agents').get(); let n = 0;
  for (const d of snap.docs) {
    const a = d.data();
    const product = productForTeam(a.owner);
    if (!product || a.approvalStatus === 'rejected') continue;
    const cats = Array.isArray(a.category) ? a.category : [];
    if (cats.includes(product)) continue;
    const patch = { category: withTeamCategory(cats.length ? cats : ['Software Development'], a.owner), updatedAt: FieldValue.serverTimestamp() };
    if (!(a.approveArea || []).length && !cats.length) patch.approveArea = ['Development'];
    n += 1;
    console.log(`${a.agentName} | ${a.owner} | ${JSON.stringify(cats)} -> ${JSON.stringify(patch.category)}${patch.approveArea ? ` | area -> ${JSON.stringify(patch.approveArea)}` : ''}`);
    if (APPLY) await d.ref.update(patch);
  }
  console.log(`${dbId}: ${n} item(s) ${APPLY ? 'updated' : 'would change (dry run)'}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
