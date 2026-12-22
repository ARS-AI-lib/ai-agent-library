// Emulator test: Talent items can only be approved / deploy-decided by a Tech Coach (+ committee/admin) (2026-12-22).
//   export JAVA_HOME=$(ls -d ~/.local/jdk-21*)/Contents/Home; export PATH="$JAVA_HOME/bin:$PATH"
//   firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-talent-rules.cjs"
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
const allowed = async (n, p) => { try { await p; report(n, true); } catch (e) { report(n, false, e.code || e.message); } };
const denied = async (n, p) => { try { await p; report(n, false, 'expected denial'); } catch (e) { report(n, e.code === 'permission-denied', e.code || e.message); } };
async function connect(key, email) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake-key' }, key);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const r = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu-${email}`, email, email_verified: true, name: email.split('@')[0] })));
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  return { uid: r.user.uid, db };
}
(async () => {
  const who = {};
  for (const [k, role] of [['coach', 'techCoach'], ['qa', 'approver'], ['com', 'committee'], ['adm', 'admin'], ['usr', 'user']]) {
    who[k] = await connect(k, `${k}@arise.tech`);
    await adb.collection('users').doc(who[k].uid).set({ role, email: `${k}@arise.tech`, approveAreas: role === 'techCoach' ? ['Talent'] : role === 'approver' ? ['QA'] : [] });
  }
  const mk = (id, areas, extra = {}) => adb.collection('agents').doc(id).set({
    agentName: id, approvalStatus: 'pending', createdBy: 'someone', creatorEmails: ['maker@arise.tech'], approveArea: areas,
    devProgress: 95, deploymentStatus: 'none', aiAgent: true, skillMd: false, ...extra });
  const ids = [];
  for (const k of ['t1', 't2', 't3', 't4', 't5', 't6', 'n1', 'n2']) ids.push(k);
  for (const k of ['t1', 't2', 't3', 't4']) await mk(k, ['Talent', 'QA']);
  await mk('t5', ['Talent', 'QA'], { approvalStatus: 'approved', deploymentStatus: 'requested', screening: { deployAt: new Date() } });
  await mk('t6', ['Talent', 'QA'], { approvalStatus: 'approved', deploymentStatus: 'requested', screening: { deployAt: new Date() } });
  await mk('n1', ['QA']); await mk('n2', ['QA'], { approvalStatus: 'approved', deploymentStatus: 'requested', screening: { deployAt: new Date() } });
  const ref = (u, id) => fsdk.doc(u.db, 'agents', id);
  const approve = (u) => ({ approvalStatus: 'approved', approvedBy: u.uid, updatedAt: fsdk.serverTimestamp() });
  const dep = (u) => ({ deploymentStatus: 'approved', deployDecidedBy: u.uid, deployDecidedAt: fsdk.serverTimestamp(), updatedAt: fsdk.serverTimestamp() });
  await denied('QA approver cannot approve a Talent item', fsdk.updateDoc(ref(who.qa, 't1'), approve(who.qa)));
  await allowed('Tech Coach approves a Talent item', fsdk.updateDoc(ref(who.coach, 't1'), approve(who.coach)));
  await allowed('committee approves a Talent item', fsdk.updateDoc(ref(who.com, 't2'), approve(who.com)));
  await allowed('admin approves a Talent item', fsdk.updateDoc(ref(who.adm, 't3'), approve(who.adm)));
  await allowed('QA approver still approves a normal item', fsdk.updateDoc(ref(who.qa, 'n1'), approve(who.qa)));
  await denied('QA approver cannot deploy-decide a Talent item', fsdk.updateDoc(ref(who.qa, 't5'), dep(who.qa)));
  await allowed('Tech Coach deploy-decides a Talent item', fsdk.updateDoc(ref(who.coach, 't6'), dep(who.coach)));
  await allowed('QA approver still deploy-decides a normal item', fsdk.updateDoc(ref(who.qa, 'n2'), dep(who.qa)));
  await denied('plain user cannot approve', fsdk.updateDoc(ref(who.usr, 't4'), approve(who.usr)));
  await allowed('Tech Coach can read agents (known user)', fsdk.getDoc(ref(who.coach, 't4')));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
