// Fix the two Task-B agents' `sdlcProcessMapping` / `hml` / `sdlcStage` (DATA FIX, 2 docs).
//
//   node functions/fix-task-b-mapping.cjs            # dry-run (default)
//   node functions/fix-task-b-mapping.cjs --apply    # write
//
// Background (2026-12-15): two live agents carry SDLC process mappings that are
// broader than what they actually do. User-confirmed corrections:
//   • OpenSearch Defect Root-Cause Investigator (QA area)
//       - trim `sdlcProcessMapping` to the single process it really serves:
//         ["11.3 Defect Management"]. Drops 12.2 SIT / 13.2 UAT — over-broad;
//         the loss of their SDLC-coverage credit is accepted.
//       - `hml` is ALREADY true → intentionally NOT in the change set (no-op).
//   • AQM Architecture Quality Advisory (Architecture area)
//       - `hml` false → true (the work IS human-in-the-loop).
//       - trim the 8-item mapping (which spanned all 7 stages) down to the three
//         design / code-review processes it truly anchors:
//         ["4.1 High-level Design", "9.1 Detailed Design", "10.3 Code Review"].
//       - trim `sdlcStage` to the stages those three processes live in:
//         ["Design", "Build"].
//
// Safety:
//  - READ-ONLY against the emulator (prod-only fix): refuses to run if
//    FIRESTORE_EMULATOR_HOST is set.
//  - dry-run by default; only --apply writes.
//  - idempotent: each field is compared against its target; an agent whose
//    fields already match is reported "already correct — nothing to write".
//  - keeps `sdlcProcessMapping` an ARRAY (both docs store it as an array).
//  - touches ONLY the fields listed per agent. Everything else is left as-is.
//  - prints before/after for exactly the touched fields before writing, then
//    re-reads to verify.
//
// Requires ADC (gcloud auth application-default login).
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const APPLY = process.argv.includes('--apply');

// Per-agent target. Only fields listed in `set` are (potentially) written.
const PLAN = [
  {
    key: 'OpenSearch Defect Root-Cause Investigator',
    id: 'U6lPerdnMMmoHwiXnNzZ',
    set: {
      // hml already true → not listed (nothing to change there)
      sdlcProcessMapping: ['11.3 Defect Management'],
    },
  },
  {
    key: 'AQM Architecture Quality Advisory',
    id: '4s8jcyfonZGd82Q14EjV',
    set: {
      hml: true,
      sdlcProcessMapping: ['4.1 High-level Design', '9.1 Detailed Design', '10.3 Code Review'],
      sdlcStage: ['Design', 'Build'],
    },
  },
];

const show = (v) => (v === undefined ? '(missing)' : JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, 'ai-agent-lib');

if (process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Refusing to run against the emulator — this fix is for PROD only.');
  process.exit(1);
}

(async () => {
  console.log(APPLY ? '=== APPLY MODE — will write ===' : '=== DRY-RUN (default) — no writes; pass --apply to write ===');

  // ── 1. Show + apply ──────────────────────────────────────────────────────
  for (const target of PLAN) {
    const ref = db.collection('agents').doc(target.id);
    const snap = await ref.get();
    if (!snap.exists) {
      console.log(`\n✗ ${target.key}: doc ${target.id} NOT FOUND — skipping.`);
      continue;
    }
    const d = snap.data();
    console.log(`\n── ${target.key}  [${target.id}] ──`);
    console.log(
      `  name=${show(d.agentName)}  approval=${show(d.approvalStatus)}  deploy=${show(d.deploymentStatus)}  archived=${show(d.archived)}  approveArea=${show(d.approveArea)}`
    );

    const updates = {};
    for (const [field, want] of Object.entries(target.set)) {
      const have = d[field];
      const changed = !same(have, want);
      console.log(`  ${field}:`);
      console.log(`      before: ${show(have)}`);
      console.log(`      after : ${show(want)}   ${changed ? '← CHANGED' : '(already correct)'}`);
      if (changed) updates[field] = want;
    }

    const fields = Object.keys(updates);
    if (fields.length === 0) {
      console.log('  ✓ already correct — nothing to write.');
      continue;
    }

    if (APPLY) {
      await ref.update(updates);
      console.log(`  ✅ APPLIED — wrote ${fields.join(', ')} on ${target.id}.`);
    } else {
      console.log(`  (dry-run) would write ${fields.join(', ')} on ${target.id}.`);
    }
  }

  // ── 2. Re-read verification (always read-only) ───────────────────────────
  console.log('\n── VERIFY (re-read) ──');
  for (const target of PLAN) {
    const snap = await db.collection('agents').doc(target.id).get();
    if (!snap.exists) {
      console.log(`  ${target.id}: (doc missing)`);
      continue;
    }
    const d = snap.data();
    const ok = Object.entries(target.set).every(([f, w]) => same(d[f], w));
    console.log(`  ${target.id}: ${ok ? '✓ matches target' : '✗ still differs' + (APPLY ? '' : ' (expected in dry-run)')}`);
    for (const [f] of Object.entries(target.set)) {
      console.log(`      ${f}: ${show(d[f])}`);
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
