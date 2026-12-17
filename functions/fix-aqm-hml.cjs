// Set hml = true on "AQM Architecture Quality Advisory" (DATA FIX, one doc).
//
//   node functions/fix-aqm-hml.cjs            # dry-run (default)
//   node functions/fix-aqm-hml.cjs --apply    # write
//
// Background (2026-12-02): the user asked to turn HML on for this agent.
// The normal path (Edit form) is structurally unavailable: the HML checkbox
// lives inside the Tier A fieldset that EditAgentModal hides entirely when
// deploymentStatus === 'approved', and canEditDetails() returns false for
// EVERYONE (admin included) on 'requested'/'approved'. So this one-off
// Admin SDK script is the only way in.
//
// What hml does: the only dashboard consumer is hitlLevel()
// (src/lib/status.js) via DashboardRoleView's Blueprint — an In
// Progress/Pilot/Ready item with hml true renders as "Gen AI + Human"
// (orange) instead of "Gen AI".
//
// Safety:
//  - dry-run by default; only --apply writes.
//  - looks the agent up by name (case/space-insensitive). Agent names are
//    NOT unique in this library — refuses on 0 or >=2 matches.
//  - touches ONLY `hml` (+ updatedAt bookkeeping). humanJob is NOT written:
//    the form requires it when hml is on, but this script bypasses the form —
//    it prints a warning when humanJob is empty so the user can decide.
//  - idempotent: hml already boolean true -> "nothing to do".
//  - legacy string 'true' is normalized to boolean true (what the UI writes).
//
// Requires ADC (gcloud auth application-default login).
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const TARGET_NAME = 'AQM Architecture Quality Advisory';
const APPLY = process.argv.includes('--apply');

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const show = (v) => (v === undefined ? '(missing)' : JSON.stringify(v));

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

(async () => {
  // ── 1. Locate the doc by name (names are not unique — refuse ambiguity) ──
  const snap = await db.collection('agents').get();
  const hits = snap.docs.filter((d) => norm(d.data().agentName) === norm(TARGET_NAME));

  if (hits.length === 0) {
    console.log(`✗ No agent named "${TARGET_NAME}" (checked ${snap.size} docs). Nothing to do.`);
    return;
  }
  if (hits.length > 1) {
    console.log(`✗ REFUSED: ${hits.length} agents share the name "${TARGET_NAME}":`);
    for (const d of hits) {
      const x = d.data();
      console.log(`  ${d.id}  [${show(x.approvalStatus)}/${show(x.deploymentStatus)}]  hml=${show(x.hml)}  ${show(x.agentName)}`);
    }
    console.log('  Tell Claude which doc id is the right one before writing.');
    return;
  }

  const doc = hits[0];
  const d = doc.data();
  const humanJob = String(d.humanJob || '').trim();

  console.log(`\n── TARGET: ${doc.id} ──`);
  console.log(`agentName        : ${show(d.agentName)}`);
  console.log(`approvalStatus   : ${show(d.approvalStatus)}`);
  console.log(`deploymentStatus : ${show(d.deploymentStatus)}`);
  console.log(`devProgress      : ${show(d.devProgress)}`);
  console.log(`hml              : ${show(d.hml)}`);
  console.log(`humanJob         : ${show(d.humanJob)}`);
  console.log(`→ new hml        : true`);
  if (!humanJob) {
    console.log(`⚠️  humanJob is EMPTY. The Edit form requires it when HML is on, but this`);
    console.log(`   script does not write it (tell Claude if you want it filled).`);
  }

  if (d.hml === true) {
    console.log(`\n✓ hml is already boolean true — nothing to do (idempotent).`);
    return;
  }

  // ── 2. Apply (only with --apply) ─────────────────────────────────────────
  if (APPLY) {
    await db.collection('agents').doc(doc.id).update({ hml: true, updatedAt: FieldValue.serverTimestamp() });
    console.log(`\n✅ APPLIED — wrote hml=true on ${doc.id} (${d.agentName}). No other field touched (besides updatedAt).`);
  } else {
    console.log(`\n(dry-run) Would write hml=true on ${doc.id}. Re-run with --apply to write.`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
