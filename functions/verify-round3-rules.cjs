// Round 3: who may decide, assessment records, rename requests. Emulator.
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
const allowed = async (n, p) => { try { await p; report(n, true); } catch (e) { report(n, false, e.message.slice(0, 250)); } };
const denied = async (n, p) => { try { await p; report(n, false, 'expected denial'); } catch (e) { report(n, e.code === 'permission-denied', e.code || e.message); } };
async function connect(key, email) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake-key' }, key);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const r = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu3-${email}`, email, email_verified: true, name: key })));
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  return { uid: r.user.uid, email, db };
}
(async () => {
  const who = {};
  for (const [k, role, areas] of [['qa', 'approver', ['QA']], ['sec', 'approver', ['Security']], ['com', 'committee', []], ['adm', 'admin', []], ['usr', 'user', []]]) {
    who[k] = await connect(k, `r3${k}@arise.tech`);
    await adb.collection('users').doc(who[k].uid).set({ role, email: who[k].email, approveAreas: areas });
  }
  const { qa, sec, com, adm, usr } = who;
  const now = fsdk.serverTimestamp;
  let n = 0;
  const mk = async (x = {}) => { const id = `r3-${n++}`; await adb.collection('agents').doc(id).set({ agentName: id, approvalStatus: 'pending', createdBy: usr.uid, creatorEmails: [usr.email], approveArea: ['QA'], devProgress: 0, deploymentStatus: 'none', ...x }); return id; };
  const req = (x = {}) => mk({ approvalStatus: 'approved', deploymentStatus: 'requested', devProgress: 95, screening: { deployAt: new Date() }, ...x });
  const up = (w, id, p) => fsdk.updateDoc(fsdk.doc(w.db, 'agents', id), { ...p, updatedAt: now() });
  const app = (w, by = w.uid) => ({ approvalStatus: 'approved', approvedBy: by });
  const dep = (w, by = w.uid) => ({ deploymentStatus: 'approved', deployDecidedBy: by, deployDecidedAt: now() });
  const own = (w) => ({ createdBy: w.uid, creatorEmails: [w.email] });

  await denied('approver approves outside their area', up(sec, await mk(), app(sec)));
  await denied('approver deploy-decides outside their area', up(sec, await req(), dep(sec)));
  await denied('approver approves own registration', up(qa, await mk(own(qa)), app(qa)));
  await denied('approver deploy-decides own item', up(qa, await req(own(qa)), dep(qa)));
  await denied('approver deploy-decides an item they are listed on', up(qa, await req({ creatorEmails: [usr.email, qa.email] }), dep(qa)));
  await denied('committee approves own registration', up(com, await mk(own(com)), app(com)));
  await denied('approval stamped in another name', up(qa, await mk(), app(qa, com.uid)));
  await denied('deploy decision stamped in another name', up(qa, await req(), dep(qa, com.uid)));
  await denied('approver rejects an already approved item', up(qa, await mk({ approvalStatus: 'approved' }), { approvalStatus: 'rejected', rejectedBy: qa.uid }));
  await allowed('approver approves in their area', up(qa, await mk(), app(qa)));
  await allowed('approver rejects in their area', up(qa, await mk(), { approvalStatus: 'rejected', rejectedBy: qa.uid, rejectedAt: now(), rejectionReason: 'r' }));
  await allowed('approver deploy-decides in their area', up(qa, await req(), dep(qa)));
  await allowed('committee approves any area', up(com, await mk({ approveArea: ['Security'] }), app(com)));
  await allowed('committee decides an item with no area', up(com, await req({ approveArea: [] }), dep(com)));
  await allowed('admin approves own item', up(adm, await mk(own(adm)), app(adm)));
  await allowed('approver can still withdraw own registration', up(qa, await mk(own(qa)), { approvalStatus: 'rejected', rejectedBy: qa.uid, rejectedAt: now() }));

  const rec = (w, agentId, x = {}) => fsdk.addDoc(fsdk.collection(w.db, 'assessments'), { agentId, agentName: 'n', owner: 'o', approveArea: ['QA'], stage: 'pre', answers: {}, decl: {}, createdBy: w.uid, year: new Date().getUTCFullYear(), createdAt: now(), ...x });
  const pend = await mk(); const live = await mk({ approvalStatus: 'approved' }); const asked = await req();
  await allowed('pre record while pending', rec(usr, pend));
  await allowed('deploy record while requested', rec(usr, asked, { stage: 'deploy' }));
  await denied('extra pre record on a live item', rec(usr, live));
  await denied('deploy record with no deploy request', rec(usr, live, { stage: 'deploy' }));
  await denied('record with a map as approveArea', rec(usr, pend, { approveArea: { a: 1 } }));
  await denied('record with a map as name', rec(usr, pend, { agentName: { a: 1 } }));

  const ren = (w, agentId, x = {}) => fsdk.addDoc(fsdk.collection(w.db, 'renameRequests'), { agentId, currentName: agentId, requestedName: 'New', status: 'pending', createdBy: w.uid, createdByEmail: w.email, createdAt: now(), ...x });
  await allowed('creator asks to rename own item', ren(usr, live));
  await denied("rename request for someone else's item", ren(sec, live));
  await denied('rename request showing a different current name', ren(usr, live, { currentName: 'Other Item' }));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
