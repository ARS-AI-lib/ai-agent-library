// Talent teams + Tech Coach data setup (2026-12-22). DRY-RUN by default.
//   node functions/seed-talent.cjs [--db ai-agent-lib]                      # dry run, prints every change
//   node functions/seed-talent.cjs --apply [--db ...] [--users] [--mail]    # writes
// Phases (each re-reads the doc before writing; old values saved to .superpowers/talent-backup-<time>.json first):
//   1 schema.team   add the Talent teams (reuse existing), rename Talent-Capybara -> Talent - Capybara
//   2 agents        rename owner/team Talent-Capybara, then prepend the Talent area to every Talent item (all statuses)
//   3 --users       the 4 Tech Coaches -> role techCoach, approveAreas ['Talent']   (ONLY after firestore.rules with techCoach is published)
//   4 --mail        /config/mail.talentApproverOverride = bhuridech.s + tinnapat.p
// agentName is never touched (CLAUDE.md §25). Approve Area list itself is seeded by seed-approve-area-schema.cjs.
const fs = require('fs'); const path = require('path');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const T = require('./talentRules');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPLY = process.argv.includes('--apply');
const DB_ID = arg('--db', 'ai-agent-lib');
const OLD = 'Talent-Capybara'; const NEW = 'Talent - Capybara';
const COACHES = ['pallat.a@infinitaskt.com', 'surasuk.o@infinitaskt.com', 'anuchit.p@arise.tech', 'bhuridech.s@arise.tech'];
const MAIL_OVERRIDE = ['bhuridech.s@arise.tech', 'tinnapat.p@arise.tech'];
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), DB_ID);
const lc = (v) => String(v || '').trim().toLowerCase();

(async () => {
  console.log(`database ${DB_ID} · ${APPLY ? 'APPLY' : 'dry run'}`);
  const backup = { db: DB_ID, at: new Date().toISOString(), schema: null, agents: {}, users: {}, mail: null };

  // 1 — schema.team
  const sref = db.doc('config/schema'); const ss = (await sref.get()).data() || {};
  const team = Array.isArray(ss.team) ? [...ss.team] : [];
  backup.schema = { team: ss.team || null };
  const nextTeam = team.filter((x) => x !== OLD);
  const have = new Set(nextTeam.map(lc));
  const added = T.TALENT_TEAMS.filter((x) => !have.has(lc(x)));
  added.forEach((x) => nextTeam.push(x));
  nextTeam.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  console.log(`\n[1] schema.team ${team.length} -> ${nextTeam.length} · add ${added.length}: ${added.join(' | ') || '-'} · remove: ${team.includes(OLD) ? OLD : '-'}`);

  // 2 — agents
  const agents = (await db.collection('agents').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const plan = [];
  for (const a of agents) {
    const patch = {};
    if (a.owner === OLD) patch.owner = NEW;
    if (a.team === OLD) patch.team = NEW;
    const probe = { owner: patch.owner || a.owner, team: patch.team || a.team };
    if (T.isTalentItem(probe)) {
      const cur = Array.isArray(a.approveArea) ? a.approveArea : [];
      if (cur[0] !== T.TALENT_AREA) patch.approveArea = T.withTalentArea(cur);
    }
    if (Object.keys(patch).length) plan.push({ a, patch });
  }
  const sum = {}; plan.forEach(({ a, patch }) => { const k = `${a.approvalStatus}${patch.owner ? '+rename' : ''}`; sum[k] = (sum[k] || 0) + 1; });
  console.log(`\n[2] agents to change: ${plan.length}`, JSON.stringify(sum));
  plan.slice(0, 60).forEach(({ a, patch }) => console.log(`  ${a.id} | ${a.approvalStatus} | ${a.owner} | ${(a.approveArea || []).join(',') || '(none)'} -> ${(patch.approveArea || a.approveArea || []).join(',')}${patch.owner ? ` | owner -> ${patch.owner}` : ''} | ${a.agentName}`));

  // 3 — users
  const users = (await db.collection('users').get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
  const coachDocs = COACHES.map((e) => ({ e, u: users.find((u) => lc(u.email) === e) }));
  console.log('\n[3] tech coaches:'); coachDocs.forEach(({ e, u }) => console.log(`  ${e} -> ${u ? `${u.role} [${(u.approveAreas || []).join(',')}] => techCoach [Talent]` : 'NOT FOUND (no /users doc yet)'}`));

  // 4 — mail
  const mref = db.doc('config/mail'); const mail = (await mref.get()).data() || {};
  backup.mail = { talentApproverOverride: mail.talentApproverOverride || null };
  console.log(`\n[4] mail.talentApproverOverride ${JSON.stringify(mail.talentApproverOverride || [])} -> ${JSON.stringify(MAIL_OVERRIDE)}`);

  if (!APPLY) { console.log('\n(dry run — nothing written)'); return; }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  plan.forEach(({ a }) => { backup.agents[a.id] = { owner: a.owner ?? null, team: a.team ?? null, approveArea: a.approveArea ?? null }; });
  if (process.argv.includes('--users')) coachDocs.forEach(({ u }) => { if (u) backup.users[u.uid] = { role: u.role || null, approveAreas: u.approveAreas || [] }; });
  const file = path.join(__dirname, '..', '.superpowers', `talent-backup-${DB_ID}-${stamp}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(backup, null, 1));
  console.log(`\nbackup → ${file}`);

  await sref.set({ team: nextTeam }, { merge: true });
  console.log('[1] written');
  let n = 0; let skipped = 0;
  for (const { a, patch } of plan) {
    const ref = db.collection('agents').doc(a.id);
    const live = (await ref.get()).data();
    const still = (patch.approveArea ? (Array.isArray(live.approveArea) ? live.approveArea : [])[0] !== T.TALENT_AREA : true) && (!patch.owner || live.owner === OLD) ;
    if (!still) { skipped += 1; continue; }
    const out = { ...patch };
    if (patch.approveArea) out.approveArea = T.withTalentArea(Array.isArray(live.approveArea) ? live.approveArea : []);
    out.updatedAt = FieldValue.serverTimestamp();
    await ref.update(out); n += 1;
  }
  console.log(`[2] written ${n} · skipped ${skipped} (changed since the scan)`);
  if (process.argv.includes('--users')) {
    for (const { e, u } of coachDocs) {
      if (!u) { console.log(`[3] ${e} has no user doc — skipped`); continue; }
      await db.collection('users').doc(u.uid).update({ role: 'techCoach', approveAreas: ['Talent'], updatedAt: FieldValue.serverTimestamp(), updatedBy: 'script:seed-talent' });
      console.log(`[3] ${e} -> techCoach`);
    }
  } else console.log('[3] skipped (add --users after the rules are published)');
  if (process.argv.includes('--mail')) { await mref.set({ talentApproverOverride: MAIL_OVERRIDE }, { merge: true }); console.log('[4] written'); } else console.log('[4] skipped (add --mail)');
})();
