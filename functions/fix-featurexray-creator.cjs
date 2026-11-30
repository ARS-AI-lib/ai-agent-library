// Remove Tinnapat from FeatureXray's creator fields (DATA FIX, one doc).
//
//   node functions/fix-featurexray-creator.cjs            # dry-run (default)
//   node functions/fix-featurexray-creator.cjs --apply    # write
//
// Background (2026-11-30): "FeatureXray" (rejected) keeps showing in
// My Submissions because `tinnapat.p@arise.tech` sits in its `creatorEmails`
// next to the real creator sasakorn.l, and "Tinnapat Pongtongmuang" is in the
// `creator` display string. The user is NOT a creator of this item — that data
// is wrong. Removing the email makes isMyAgent() false, so the item drops out
// of My Submissions on its own (no filter change needed).
//
// Safety:
//  - dry-run by default; only --apply writes.
//  - refuses to write if removal would leave creatorEmails empty (would orphan
//    ownership — sasakorn.l must remain).
//  - idempotent: if the email is already gone, reports "nothing to do".
//  - touches ONLY `creator` and `creatorEmails`. createdBy / rejectedBy /
//    updatedAt are left exactly as-is.
//  - also prints a READ-ONLY scan of every other agent whose creatorEmails
//    contains the target email, so the scope is visible before/after.
//
// Requires ADC (gcloud auth application-default login).
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const DOC_ID = 'ZSG95BVdaIIKmWCX4BoL'; // note: lowercase 'da'
const TARGET_EMAIL = 'tinnapat.p@arise.tech';
const TARGET_NAME = 'tinnapat pongtongmuang';
const APPLY = process.argv.includes('--apply');

const low = (s) => String(s || '').trim().toLowerCase();
const show = (v) => (v === undefined ? '(missing)' : JSON.stringify(v));

// Strip one display name out of the `creator` field (string "A, B" or array).
function stripCreatorName(creator) {
  if (Array.isArray(creator)) {
    return creator.filter((n) => low(n) !== TARGET_NAME);
  }
  if (typeof creator !== 'string') return creator;
  return creator
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && low(s) !== TARGET_NAME)
    .join(', ');
}

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

(async () => {
  // ── 1. Locate the doc (by id, then by name) ──────────────────────────────
  let doc = await db.collection('agents').doc(DOC_ID).get();
  if (!doc.exists) {
    const q = await db.collection('agents').where('agentName', '==', 'FeatureXray').get();
    if (q.empty) {
      console.log(`✗ No doc ${DOC_ID} and no agent named "FeatureXray". Nothing to do.`);
      return;
    }
    doc = q.docs[0];
    console.log(`(${DOC_ID} not found — matched by name instead)`);
  }

  const d = doc.data();
  const emails = Array.isArray(d.creatorEmails) ? d.creatorEmails : [];
  const hasEmail = emails.some((e) => low(e) === TARGET_EMAIL);
  const newEmails = emails.filter((e) => low(e) !== TARGET_EMAIL);
  const newCreator = stripCreatorName(d.creator);

  console.log(`\n── TARGET: ${doc.id}  (${show(d.agentName)} · ${show(d.approvalStatus)}) ──`);
  console.log(`creator        : ${show(d.creator)}`);
  console.log(`creatorEmails  : ${show(d.creatorEmails)}`);
  console.log('');
  console.log(`→ new creator       : ${show(newCreator)}`);
  console.log(`→ new creatorEmails : ${show(newEmails)}`);

  if (!hasEmail) {
    console.log(`\n✓ ${TARGET_EMAIL} is already absent from creatorEmails — nothing to do (idempotent).`);
  } else if (newEmails.length === 0) {
    console.log(`\n✗ REFUSED: removing ${TARGET_EMAIL} would leave creatorEmails EMPTY (would orphan ownership). Not writing.`);
    return;
  }

  // ── 2. Apply (only with --apply) ─────────────────────────────────────────
  if (hasEmail) {
    if (APPLY) {
      await db.collection('agents').doc(doc.id).update({ creator: newCreator, creatorEmails: newEmails });
      console.log(`\n✅ APPLIED — wrote creator + creatorEmails on ${doc.id}. (createdBy/rejectedBy/updatedAt untouched)`);
    } else {
      console.log(`\n(dry-run) Would update ${doc.id}. Re-run with --apply to write.`);
    }
  }

  // ── 3. READ-ONLY scan: other docs with the target email in creatorEmails ──
  const snap = await db.collection('agents').where('creatorEmails', 'array-contains', TARGET_EMAIL).get();
  const others = snap.docs
    .map((x) => ({ id: x.id, ...x.data() }))
    .filter((a) => a.id !== doc.id);

  console.log(`\n── SCAN: other agents whose creatorEmails contains ${TARGET_EMAIL} (${others.length}) ──`);
  if (!others.length) {
    console.log('  (none — this was the only one)');
  } else {
    for (const a of others) {
      const e = a.creatorEmails || [];
      const pos = e.findIndex((x) => low(x) === TARGET_EMAIL);
      console.log(`  ${a.id}  [${show(a.approvalStatus)}]  idx ${pos}/${e.length}  creator=${show(a.creator)}  ${String(a.agentName || '').slice(0, 40)}`);
    }
    console.log('  ↑ read-only report. If any of these are ALSO wrong, tell Claude before writing.');
  }
})().catch((e) => { console.error(e); process.exit(1); });
