// Diagnostic — READ ONLY. Why does "FeatureXray" (rejected, I only rejected it,
// I am NOT its creator) keep showing in My Submissions?
//
//   node functions/diag-featurexray.cjs
//
// MySubmissions filters rejected items with isMyAgent(), which is TRUE only when
// `creatorEmails` contains the signed-in user's email (case-insensitive). If
// tinnapat.p@arise.tech is sitting in creatorEmails on this doc, that filter
// passes and the item stays — even though I never created it. This prints the
// exact fields so we know, from data, which branch to take.
//
// Writes nothing. Requires ADC (gcloud auth application-default login).
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const DOC_ID = 'ZSG95BVDAIIKmWCX4BoL';
const TARGET_EMAIL = 'tinnapat.p@arise.tech';

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

const show = (v) => (v === undefined ? '(missing)' : JSON.stringify(v));

(async () => {
  let doc = await db.collection('agents').doc(DOC_ID).get();
  if (!doc.exists) {
    // Fallback: find by name (in case the id changed).
    const q = await db.collection('agents').where('agentName', '==', 'FeatureXray').get();
    if (q.empty) {
      console.log(`✗ No doc ${DOC_ID} and no agent named "FeatureXray". Nothing to inspect.`);
      return;
    }
    doc = q.docs[0];
    console.log(`(doc id ${DOC_ID} not found — matched by name instead)\n`);
  }

  const d = doc.data();
  const creators = Array.isArray(d.creatorEmails) ? d.creatorEmails : [];
  const hasTarget = creators.some((e) => (e || '').toLowerCase() === TARGET_EMAIL);

  console.log(`doc.id              : ${doc.id}`);
  console.log(`agentName           : ${show(d.agentName)}`);
  console.log(`approvalStatus      : ${show(d.approvalStatus)}`);
  console.log(`archived            : ${show(d.archived)}`);
  console.log(`createdBy           : ${show(d.createdBy)}`);
  console.log(`creator (display)   : ${show(d.creator)}`);
  console.log(`creatorEmails       : ${show(d.creatorEmails)}`);
  console.log(`rejectedBy          : ${show(d.rejectedBy)}`);
  console.log(`rejectionReason     : ${show(d.rejectionReason)}`);
  console.log(`approveArea         : ${show(d.approveArea)}`);
  console.log(`category            : ${show(d.category)}`);
  console.log('');
  console.log(`👉 creatorEmails contains ${TARGET_EMAIL} ?  ${hasTarget ? 'YES  ← this is why it leaks' : 'NO'}`);
  if (hasTarget) {
    console.log('   → isMyAgent() returns true, so MySubmissions keeps it under "All".');
    console.log('   → Fallback fix: for rejected items require rejectedBy==uid && rejectionReason (approver signature).');
  } else {
    console.log('   → creatorEmails is clean. Leak is NOT from data pollution.');
    console.log('   → Check: stale bundle in the browser (hard reload / check the deployed index-*.js hash).');
  }
})().catch((e) => { console.error(e); process.exit(1); });
