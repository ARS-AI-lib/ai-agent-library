// Talent area + Tech Coach role (2026-12-22):  node functions/verify-talent.cjs
const fs = require('fs'); const path = require('path'); const assert = require('assert');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const C = loadEsm('talent.js'); const S = require('./talentRules');
const link = require('./linkRules'); const ready = require('./agentReadyRules'); const notify = require('./notifyRules');
const bf = require('./assessmentBackfillRules');
let n = 0; const t = (name, fn) => { fn(); n += 1; console.log('ok -', name); };

t('24 teams, no duplicates, client = server', () => {
  assert.strictEqual(C.TALENT_TEAMS.length, 24); assert.strictEqual(new Set(C.TALENT_TEAMS).size, 24);
  assert.deepStrictEqual(C.TALENT_TEAMS, S.TALENT_TEAMS);
});
t('drift: every helper agrees on fixtures', () => {
  const items = [{ owner: 'Talent Team' }, { owner: ' talent - alpha ' }, { team: 'Talent - Tester' }, { owner: 'Talent-Capybara' }, { owner: 'QA Team' }, {}, null];
  for (const a of items) assert.strictEqual(C.isTalentItem(a), S.isTalentItem(a));
  for (const r of ['approver', 'techCoach', 'staff', 'committee', 'admin', 'user', undefined]) {
    assert.strictEqual(C.isApproverRole(r), S.isApproverRole(r));
    for (const areas of [['Talent', 'QA'], ['QA'], [], null]) assert.strictEqual(C.talentBlocksDecision(areas, r), S.talentBlocksDecision(areas, r));
  }
  assert.deepStrictEqual(C.withTalentArea(['QA', 'Talent', 'Development']), S.withTalentArea(['QA', 'Talent', 'Development']));
});
t('team matching: old Capybara spelling is NOT a Talent team (renamed), the new one is', () => {
  assert.strictEqual(S.isTalentItem({ owner: 'Talent-Capybara' }), false);
  assert.strictEqual(S.isTalentItem({ owner: 'Talent - Capybara' }), true);
});
t('withTalentArea puts Talent first and keeps the rest', () => {
  assert.deepStrictEqual(S.withTalentArea(['QA', 'Development']), ['Talent', 'QA', 'Development']);
  assert.deepStrictEqual(S.withTalentArea(['QA', 'Talent']), ['Talent', 'QA']);
  assert.deepStrictEqual(S.withTalentArea([]), ['Talent']);
});
t('decision gate: only techCoach / committee / admin on a Talent item', () => {
  const a = ['Talent', 'QA'];
  assert.strictEqual(S.talentBlocksDecision(a, 'approver'), true);
  assert.strictEqual(S.talentBlocksDecision(a, 'staff'), true);
  for (const r of ['techCoach', 'committee', 'admin']) assert.strictEqual(S.talentBlocksDecision(a, r), false);
  assert.strictEqual(S.talentBlocksDecision(['QA'], 'approver'), false);
});
const talent = { id: 'a1', approveArea: ['Talent', 'QA'], creatorEmails: ['maker@arise.tech'] };
const plain = { id: 'a2', approveArea: ['QA'], creatorEmails: ['maker@arise.tech'] };
t('upload / ready: QA approver blocked on Talent, Tech Coach allowed, creator + admin unaffected', () => {
  const who = (role, areas, email = 'x@arise.tech') => ({ agent: talent, role, userEmail: email, userUid: 'u', userApproveAreas: areas });
  assert.ok(ready.checkAgentActor(who('approver', ['QA'])));
  assert.ok(ready.checkAgentActor(who('staff', ['QA'])));
  assert.strictEqual(ready.checkAgentActor(who('techCoach', ['Talent'])), null);
  assert.strictEqual(ready.checkAgentActor(who('admin', [])), null);
  assert.strictEqual(ready.checkAgentActor(who('user', [], 'maker@arise.tech')), null);
  assert.strictEqual(ready.checkAgentActor({ ...who('approver', ['QA']), agent: plain }), null);
});
t('rename: Tech Coach decides Talent, QA approver cannot; non-Talent unchanged', () => {
  assert.strictEqual(ready.checkRenameDecider({ agent: talent, role: 'techCoach', userApproveAreas: ['Talent'] }), null);
  assert.ok(ready.checkRenameDecider({ agent: talent, role: 'approver', userApproveAreas: ['QA'] }));
  assert.strictEqual(ready.checkRenameDecider({ agent: plain, role: 'approver', userApproveAreas: ['QA'] }), null);
  assert.strictEqual(ready.checkRenameDecider({ agent: plain, role: 'techCoach', userApproveAreas: ['Talent'] }) === null, false);
});
t('link: staff + QA approver blocked on a Talent target, Tech Coach + creator allowed', () => {
  const skill = { id: 's', linkSuggestion: { status: 'pending', agentId: 'a1' }, creatorEmails: ['other@arise.tech'] };
  const base = { skill, target: talent, email: 'x@arise.tech' };
  assert.strictEqual(link.checkLinkDecider({ ...base, role: 'staff', userAreas: [] }).ok, false);
  assert.strictEqual(link.checkLinkDecider({ ...base, role: 'approver', userAreas: ['QA'] }).ok, false);
  assert.strictEqual(link.checkLinkDecider({ ...base, role: 'techCoach', userAreas: ['Talent'] }).ok, true);
  assert.strictEqual(link.checkLinkDecider({ ...base, role: 'user', email: 'maker@arise.tech' }).ok, true);
  assert.strictEqual(link.checkLinkDecider({ ...base, role: 'staff', userAreas: [], target: plain, skill: { ...skill, linkSuggestion: { status: 'pending', agentId: 'a2' } } }).ok, true);
});
t('assessment re-assess decision: Tech Coach yes, QA approver no (Talent)', () => {
  assert.strictEqual(bf.canDecideReview(talent, { role: 'techCoach', approveAreas: ['Talent'] }), null);
  assert.ok(bf.canDecideReview(talent, { role: 'approver', approveAreas: ['QA'] }));
  assert.strictEqual(bf.canDecideReview(plain, { role: 'approver', approveAreas: ['QA'] }), null);
});
const users = [
  { email: 'admin@arise.tech', role: 'admin' },
  { email: 'coach@arise.tech', role: 'techCoach', approveAreas: ['Talent'] },
  { email: 'qa@arise.tech', role: 'approver', approveAreas: ['QA'] },
  { email: 'both@arise.tech', role: 'approver', approveAreas: ['QA', 'Talent'] },
];
t('notify: QA approvers are never mailed for a Talent item; Tech Coach is; override wins', () => {
  const got = notify.areaApprovers(talent, users).map((u) => u.email).sort();
  assert.deepStrictEqual(got, ['admin@arise.tech', 'coach@arise.tech']);
  const plainGot = notify.areaApprovers(plain, users).map((u) => u.email).sort();
  assert.deepStrictEqual(plainGot, ['admin@arise.tech', 'both@arise.tech', 'qa@arise.tech']);
  const pending = { id: 'a1', approvalStatus: 'pending', approveArea: ['Talent', 'QA'], agentName: 'X', createdAt: new Date() };
  const mk = (extra, agent = pending) => notify.buildNotification({ type: 'agent.pending', doc: agent, agent, users, ...extra });
  const r = mk({ approverOverride: ['tinnapat.p@arise.tech'], talentApproverOverride: ['bhuridech.s@arise.tech', 'tinnapat.p@arise.tech'] });
  assert.deepStrictEqual([...r.to].sort(), ['bhuridech.s@arise.tech', 'tinnapat.p@arise.tech']);
  const r2 = mk({ approverOverride: ['tinnapat.p@arise.tech'], talentApproverOverride: [] });
  assert.deepStrictEqual(r2.to, ['tinnapat.p@arise.tech']);
  const nonTalent = { ...pending, approveArea: ['QA'] };
  const r3 = mk({ approverOverride: ['tinnapat.p@arise.tech'], talentApproverOverride: ['bhuridech.s@arise.tech'] }, nonTalent);
  assert.deepStrictEqual(r3.to, ['tinnapat.p@arise.tech']);
});
console.log(`\n${n} passed`);
