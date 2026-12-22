// One-off team cleanup (2026-12-22). DRY-RUN by default.
//   node functions/merge-elza-dgl-teams.cjs [--db ai-agent-lib]      # dry run
//   node functions/merge-elza-dgl-teams.cjs --apply                 # writes
// 1. owner "Elza" -> "Talent - Elza" (a real Talent team; withTalentArea then applies via agentApproveAreas,
//    but we also prepend it on the stored approveArea here so it's consistent immediately, same as seed-talent.cjs).
// 2. owner "DGL (Digital Lending)" -> "DGL" (an existing team name — straight merge, no area change).
// 3. remove "Elza" and "DGL (Digital Lending)" from /config/schema.team.
// agentName is never touched (CLAUDE.md §25). Backs up old values to .superpowers/ before writing.
const fs = require('fs'); const path = require('path');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const T = require('./talentRules');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPLY = process.argv.includes('--apply');
const DB_ID = arg('--db', 'ai-agent-lib');
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), DB_ID);

const RENAMES = [
  { from: 'Elza', to: 'Talent - Elza' },
  { from: 'DGL (Digital Lending)', to: 'DGL' },
];

(async () => {
  console.log(`database ${DB_ID} · ${APPLY ? 'APPLY' : 'dry run'}`);
  const agents = (await db.collection('agents').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const plan = [];
  for (const a of agents) {
    const r = RENAMES.find((x) => a.owner === x.from || a.team === x.from);
    if (!r) continue;
    const patch = {};
    if (a.owner === r.from) patch.owner = r.to;
    if (a.team === r.from) patch.team = r.to;
    const probe = { owner: patch.owner || a.owner, team: patch.team || a.team };
    if (T.isTalentItem(probe)) {
      const cur = Array.isArray(a.approveArea) ? a.approveArea : [];
      if (cur[0] !== T.TALENT_AREA) patch.approveArea = T.withTalentArea(cur);
    }
    plan.push({ a, patch });
  }
  console.log(`\nagents to change: ${plan.length}`);
  plan.forEach(({ a, patch }) => console.log(`  ${a.id} | ${a.owner} -> ${patch.owner || a.owner} | area ${(a.approveArea || []).join(',') || '(none)'} -> ${(patch.approveArea || a.approveArea || []).join(',')} | ${a.agentName}`));

  const sref = db.doc('config/schema'); const ss = (await sref.get()).data() || {};
  const team = Array.isArray(ss.team) ? ss.team : [];
  const removeNames = new Set(RENAMES.map((r) => r.from));
  const nextTeam = team.filter((t) => !removeNames.has(t));
  console.log(`\nschema.team ${team.length} -> ${nextTeam.length} · remove: ${RENAMES.map((r) => r.from).filter((n) => team.includes(n)).join(' | ') || '-'}`);

  if (!APPLY) { console.log('\n(dry run — nothing written; add --apply)'); return; }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = { db: DB_ID, at: new Date().toISOString(), schema: { team: ss.team || null }, agents: {} };
  plan.forEach(({ a }) => { backup.agents[a.id] = { owner: a.owner ?? null, team: a.team ?? null, approveArea: a.approveArea ?? null }; });
  const file = path.join(__dirname, '..', '.superpowers', `merge-elza-dgl-backup-${stamp}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(backup, null, 1));
  console.log(`backup → ${file}`);

  let n = 0; let skipped = 0;
  for (const { a, patch } of plan) {
    const ref = db.collection('agents').doc(a.id);
    const live = (await ref.get()).data();
    const stillOwner = !patch.owner || live.owner === a.owner;
    const stillTeam = !patch.team || live.team === a.team;
    if (!stillOwner || !stillTeam) { skipped += 1; continue; }
    const out = { ...patch };
    if (patch.approveArea) out.approveArea = T.withTalentArea(Array.isArray(live.approveArea) ? live.approveArea : []);
    out.updatedAt = FieldValue.serverTimestamp();
    await ref.update(out); n += 1;
  }
  console.log(`agents written ${n} · skipped ${skipped} (changed since the scan)`);
  await sref.set({ team: nextTeam }, { merge: true });
  console.log('schema.team written');
})();
