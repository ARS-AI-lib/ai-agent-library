// F5: /agents create+update must refuse wrong-typed fields. Emulator; same command as verify-talent-rules.cjs.
const { initializeApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } = require('firebase/auth');
const fsdk = require('firebase/firestore');
const admin = require('firebase-admin');
const { getFirestore: adminFs } = require('firebase-admin/firestore');
const PROJECT = 'wolfy-481609', DB = 'ai-agent-lib';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const adb = adminFs(admin.initializeApp({ projectId: PROJECT }, 'admin'), DB);
let failed = 0;
const report = (n, ok, x) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${!ok && x ? ` — ${x}` : ''}`); };
const allowed = async (n, p) => { try { await p; report(n, true); } catch (e) { report(n, false, e.message.slice(0, 300)); } };
const denied = async (n, p) => { try { await p; report(n, false, 'expected denial'); } catch (e) { report(n, e.code === 'permission-denied', e.code || e.message); } };
async function connect(key, email) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake-key' }, key);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const r = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu-${email}`, email, email_verified: true, name: key })));
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  return { uid: r.user.uid, email, db };
}
(async () => {
  const who = {};
  for (const [k, role] of [['usr', 'user'], ['stf', 'staff'], ['apr', 'approver'], ['adm', 'admin']]) {
    who[k] = await connect(k, `${k}@arise.tech`);
    await adb.collection('users').doc(who[k].uid).set({ role, email: who[k].email, approveAreas: ['QA'] });
  }
  const now = fsdk.serverTimestamp();
  // Same fields PreRegModal writes.
  const full = (extra = {}) => ({
    agentName: 'A', description: 'd', aiAgent: false, skillMd: true, owner: 'T', coreAbility: ['x'], relatedRole: ['y'], customerFacing: false, internalUse: true,
    internalTool: false, reusable: 'Reusable', reuseCondition: '', hml: false, humanJob: '', externalSource: false, tool: 't', llm: 'l', permittedDomains: 'p',
    prohibitedUses: 'p', requiredSkills: 'r', dataPrivacy: '', sdlcStage: ['Build'], sdlcProcessMapping: ['2.2 X'], useCase: [], category: ['c'], approveArea: ['QA'],
    input: 'i', output: 'o', compatibleAgents: [], businessValue: 'b', matchingAgent: '', linkSuggestion: { agentId: 'z', agentName: 'Z', status: 'pending', source: 'ai' },
    analysisResult: null, screening: { v: 2, answers: {}, preAt: now }, developmentPhase: 'To Do', devProgress: 0, phaseSince: now, progressUpdatedAt: now,
    deploymentStatus: 'none', launchDate: null, approvalStatus: 'pending', approvedBy: '', creator: 'Usr', creatorEmails: [who.usr.email], createdBy: who.usr.uid,
    createdAt: now, updatedAt: now, ...extra });
  let n = 0;
  const create = (extra, u = who.usr) => fsdk.setDoc(fsdk.doc(u.db, 'agents', `c${n++}`), full(extra));
  await allowed('normal registration', create({}));
  await allowed('workflow registration', create({ isWorkflow: true, childSkillIds: ['c0'] }));
  await allowed('long but real input (43k chars)', create({ input: 'x'.repeat(43000) }));
  const TEXT = ['agentName', 'description', 'owner', 'team', 'creator', 'input', 'output', 'reusable', 'reuseCondition', 'humanJob', 'tool', 'llm', 'businessValue',
    'permittedDomains', 'prohibitedUses', 'requiredSkills', 'dataPrivacy', 'developmentPhase', 'approvedBy', 'endpoint', 'archiveReason', 'rejectionReason', 'roleGroup'];
  for (const k of TEXT) await denied(`create: ${k} as map`, create({ [k]: { a: 1 } }));
  for (const k of ['coreAbility', 'relatedRole', 'creatorEmails', 'category', 'approveArea', 'useCase', 'sdlcStage', 'sdlcProcessMapping', 'compatibleAgents', 'childSkillIds', 'matchingAgent']) {
    await denied(`create: ${k} as map`, create({ [k]: { a: 1 } }));
    await denied(`create: ${k} list holding a map`, create({ [k]: ['ok', { toString: 1 }] }));
    await denied(`create: ${k} list holding a list`, create({ [k]: [{ a: ['x'] }] }));
  }
  await denied('create: numeric agentName', create({ agentName: 5 }));
  await denied('create: null agentName', create({ agentName: null }));
  await denied('create: oversized description', create({ description: 'x'.repeat(100001) }));
  await denied('create: launchDate map', create({ launchDate: { toDate: 1 } }));
  await denied('create: devProgress map', create({ devProgress: { a: 1 } }));
  await denied('create: boolean flag as map', create({ aiAgent: { a: 1 } }));
  await denied('create: deploymentStatus preset approved', create({ deploymentStatus: 'approved' }));
  await denied('create: deploymentStatus preset requested', create({ deploymentStatus: 'requested' }));

  // Round 1: a new item carries only what the forms write, in its starting state.
  await allowed('sdlc suggestion + not-applicable', create({ sdlcSuggestion: { verdict: 'not_sdlc' }, sdlcNotApplicable: { workType: 'Other', reason: 'r', by: 'e', at: now } }));
  const FORGED = { endpointFile: { storagePath: 'endpointFiles/x/v1/a.zip' }, endpoint: 'https://evil.example', endpointFileVersion: 3, assessment: { status: 'reopened' },
    id: 'victim', archived: true, archivedBy: 'x', archiveReason: 'r', rejectionReason: 'r', deployDecidedBy: 'x', roleGroup: 'qa', previousName: 'p', team: 'T', somethingElse: 1 };
  for (const [k, v] of Object.entries(FORGED)) await denied(`create: forged ${k}`, create({ [k]: v }));
  await denied('create: already 100%', create({ devProgress: 100 }));
  await denied('create: preset approver', create({ approvedBy: 'x' }));
  await denied('create: preset launch date', create({ launchDate: fsdk.Timestamp.now() }));
  await denied('create: preset deploy assessment', create({ screening: { v: 2, answers: {}, deployAt: now } }));
  await denied('create: 31 creators', create({ creatorEmails: Array.from({ length: 31 }, (_, i) => `u${i}@arise.tech`) }));

  // Updates. A legacy-shaped doc (strings where lists are now used, "M/D/YYYY" date, many keys missing) must stay editable.
  const seed = (id, x = {}) => adb.collection('agents').doc(id).set({ agentName: id, description: 'd', creatorEmails: [who.usr.email], createdBy: 'csv', creator: 'U', approvalStatus: 'approved',
    aiAgent: true, skillMd: false, devProgress: 20, coreAbility: 'x', relatedRole: 'y', sdlcStage: 'Build', useCase: 'U', sdlcProcessMapping: '2.2 X', launchDate: '1/2/2026', ...x });
  const upd = (id, patch, u = who.usr) => fsdk.updateDoc(fsdk.doc(u.db, 'agents', id), { ...patch, updatedAt: fsdk.serverTimestamp() });
  await seed('leg'); await seed('live', { deploymentStatus: 'approved', devProgress: 100 }); await seed('pend', { approvalStatus: 'pending', createdBy: who.usr.uid, approveArea: ['QA'] });
  await seed('req', { deploymentStatus: 'requested', devProgress: 95, screening: { deployAt: new Date() }, creatorEmails: ['x@arise.tech'], approveArea: ['QA'] }); await seed('dep');
  await denied('F5 exploit: owner sets description to a map', upd('leg', { description: { a: 1 } }));
  await denied('F5 exploit after go-live', upd('live', { description: { a: 1 } }));
  await denied('agentName as map', upd('leg', { agentName: { a: 1 } }));
  await denied('creatorEmails holding a map', upd('leg', { creatorEmails: [who.usr.email, { toString: 1 }] }));
  await denied('staff: tool as list', upd('leg', { tool: ['x'] }, who.stf));
  await denied('sdlcProcessMapping as map', upd('leg', { sdlcProcessMapping: { a: 1 } }, who.stf));
  await denied('launchDate as map', upd('leg', { launchDate: { a: 1 } }));
  await denied('progress save: developmentPhase as map', upd('leg', { devProgress: 30, developmentPhase: { a: 1 } }));
  await denied('approveArea holding a map', upd('leg', { approveArea: [{ a: 1 }] }, who.stf));
  await denied('childSkillIds holding a map', upd('leg', { childSkillIds: [{ a: 1 }] }));
  await denied('reject reason as map', upd('pend', { approvalStatus: 'rejected', rejectionReason: { a: 1 } }, who.apr));
  await denied('archive reason as map', upd('live', { archived: true, archiveReason: { a: 1 } }, who.stf));
  // Every legitimate branch still works, incl. the last ones in the chain (rule evaluation limit).
  await allowed('owner detail edit on a legacy doc', upd('leg', { description: 'new', agentName: 'New', creatorEmails: [who.usr.email, 'x@arise.tech'], coreAbility: ['x'], relatedRole: [], launchDate: fsdk.Timestamp.now(), devProgress: 30 }));
  await allowed('progress save', upd('leg', { devProgress: 40, developmentPhase: 'In Progress', launchDate: null, phaseSince: now, progressUpdatedAt: now }));
  await allowed('staff detail edit', upd('leg', { tool: 't', hml: true, humanJob: 'j' }, who.stf));
  await allowed('SDLC edit', upd('leg', { sdlcStage: ['Build'], sdlcProcessMapping: ['2.2 X'], useCase: [] }, who.apr));
  await allowed('staff approveArea edit', upd('leg', { approveArea: ['QA'] }, who.stf));
  await allowed('childSkillIds edit', upd('leg', { childSkillIds: ['c0'] }));
  await allowed('deploy request', upd('dep', { devProgress: 95, deploymentStatus: 'requested', deployRequestedBy: who.usr.uid, deployRequestedAt: now, deployChecklist: { tier: 'T2', checked: [], at: now }, screening: { v: 2, answers: {}, deployAt: now } }));
  await allowed('deploy decision', upd('req', { deploymentStatus: 'approved', deployDecidedBy: who.apr.uid, deployDecidedAt: now }, who.apr));
  await seed('pend2', { approvalStatus: 'pending', creatorEmails: ['x@arise.tech'], approveArea: ['QA'] });
  await allowed('approve', upd('pend2', { approvalStatus: 'approved', approvedBy: who.apr.uid }, who.apr));
  await allowed('archive by staff', upd('live', { archived: true, archivedAt: now, archivedBy: who.stf.uid, archiveReason: 'r' }, who.stf));
  await allowed('description after go-live (last branch)', upd('live', { description: 'touch-up' }));
  await seed('live2', { deploymentStatus: 'approved', devProgress: 100, createdBy: who.usr.uid, creatorEmails: ['x@arise.tech'] });
  await allowed('description after go-live, registrant only', upd('live2', { description: 'touch-up' }));
  await allowed('creator withdraws own pending', (async () => { await seed('wd', { approvalStatus: 'pending', createdBy: who.usr.uid }); return upd('wd', { approvalStatus: 'rejected', rejectedBy: who.usr.uid, rejectedAt: now }); })());
  await seed('bad', { description: { a: 1 } });
  await allowed('admin can repair a malformed doc', upd('bad', { description: 'fixed' }, who.adm));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
