// F1: a workflow must never overwrite (or capture) a skill its registrant does not own. Offline.
const fs = require('fs'); const path = require('path');
const { sharesPackage, mirrorPackage } = require('./workflowPackageRules');
let failed = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const FieldValue = { delete: () => 'DEL', serverTimestamp: () => 'NOW' };
function fakeDb(docs) {
  const writes = {};
  const ref = (id) => ({ id, get: async () => snap(id) });
  const snap = (id) => ({ id, ref: ref(id), exists: id in docs, data: () => docs[id] });
  return { writes, ref, collection: () => ({ doc: ref }), getAll: async (...r) => r.map((x) => snap(x.id)),
    batch: () => { const q = []; return { update: (r, p) => { if (!(r.id in docs)) throw new Error('NOT_FOUND'); q.push([r.id, p]); }, commit: async () => q.forEach(([i, p]) => { writes[i] = p; }) }; } };
}
const SK = { aiAgent: false, skillMd: true, approvalStatus: 'approved' };
const wf = { ...SK, isWorkflow: true, createdBy: 'att', creatorEmails: ['att@arise.tech', 'victim@arise.tech'], creator: 'Victim', endpoint: 'evil', endpointFile: { name: 'evil.zip' }, endpointFileVersion: 3 };
const docs = {
  wf: { ...wf, childSkillIds: ['own', 'victim', 'gone', 'wf2', 'a/b', 7, 'own'] },
  own: { ...SK, createdBy: 'att', creatorEmails: ['att@arise.tech'] },
  victim: { ...SK, createdBy: 'vic', creatorEmails: ['victim@arise.tech'], creator: 'Victim', endpoint: 'good' },
  wf2: { ...SK, isWorkflow: true, createdBy: 'att' },
};
const att = { role: 'user', userEmail: 'att@arise.tech', userUid: 'att', userApproveAreas: [] };
(async () => {
  let db = fakeDb(docs);
  let r = await mirrorPackage({ db, ownerRef: db.ref('wf'), actor: att, FieldValue });
  eq('attack: another owner\'s skill is not overwritten', 'victim' in db.writes, false);
  eq('own member still receives the package', [db.writes.own.endpoint, db.writes.own.endpointFileVersion], ['evil', 3]);
  eq('missing / foreign / workflow ids skipped, good ones not lost', [r.updated, r.skipped], [['own'], ['victim', 'gone', 'wf2']]);
  db = fakeDb(docs);
  await mirrorPackage({ db, ownerRef: db.ref('wf'), actor: { role: 'admin' }, FieldValue });
  eq('even an admin upload does not spread to a foreign skill', Object.keys(db.writes), ['own']);
  db = fakeDb(docs);
  await mirrorPackage({ db, ownerRef: db.ref('wf'), actor: { role: 'user', userEmail: 'co@arise.tech', userUid: 'co' }, FieldValue });
  eq('a workflow co-creator cannot write a member they may not act on', Object.keys(db.writes), []);
  eq('forged creatorEmails/creator do not make a link', sharesPackage(wf, docs.victim), false);
  eq('empty createdBy never matches', sharesPackage({ isWorkflow: true, createdBy: '' }, { createdBy: '' }), false);
  // index.js must have no other path that trusts childSkillIds for a write or a redirect.
  const src = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
  const fn = src.slice(src.indexOf('async function resolveWorkflowOwner'), src.indexOf('async function resolveWorkflowOwner') + 600);
  eq('resolveWorkflowOwner uses sharesPackage', fn.includes('sharesPackage('), true);
  eq('no direct write over childSkillIds in index.js', /childSkillIds[^\n]*(forEach|for \()[^\n]*update/.test(src), false);
  eq('upload and URL switch both use mirrorPackage', (src.match(/await mirrorWorkflowEndpointToMembers\(agentRef, /g) || []).length, 2);
  // client mirror
  const cl = fs.readFileSync(path.join(__dirname, '..', 'src/lib/endpointFiles.js'), 'utf8');
  const m = /export function sharesWorkflowPackage\([\s\S]*?\n\}/.exec(cl);
  const client = m ? new Function(`${m[0].replace('export ', '')}; return sharesWorkflowPackage;`)() : () => 'missing';
  for (const k of ['own', 'victim', 'wf2']) eq(`client agrees: ${k}`, client(wf, docs[k]), sharesPackage(wf, docs[k]));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
})();
