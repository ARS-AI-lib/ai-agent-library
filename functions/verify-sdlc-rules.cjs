// Emulator test: SDLC edit branch accepts sdlcNotApplicable (Task 8, 2026-12-18).
//   export JAVA_HOME=$(ls -d ~/.local/jdk-21*)/Contents/Home; export PATH="$JAVA_HOME/bin:$PATH"
//   firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-sdlc-rules.cjs"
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
  const creator = await connect('creator', 'cr@arise.tech');
  const other = await connect('other', 'ot@arise.tech');
  await adb.collection('users').doc(creator.uid).set({ role: 'user', email: 'cr@arise.tech' });
  await adb.collection('users').doc(other.uid).set({ role: 'user', email: 'ot@arise.tech' });
  for (const id of ['s1', 's2', 's3', 's4']) await adb.collection('agents').doc(id).set({
    agentName: id, approvalStatus: 'approved', createdBy: creator.uid, creatorEmails: ['cr@arise.tech'],
    devProgress: 40, deploymentStatus: 'none', aiAgent: true, skillMd: false, sdlcNotApplicable: { workType: 'X' },
  });
  const ref = (u, id) => fsdk.doc(u.db, 'agents', id);
  const up = () => ({ updatedAt: fsdk.serverTimestamp() });
  const sdlc = { sdlcStage: ['Plan'], sdlcProcessMapping: ['2.2 High-Level User Story Development'], useCase: [] };
  await allowed('creator: 3 SDLC fields + clear sdlcNotApplicable', fsdk.updateDoc(ref(creator, 's1'), { ...sdlc, sdlcNotApplicable: fsdk.deleteField(), ...up() }));
  await allowed('creator: set sdlcNotApplicable with emptied SDLC fields', fsdk.updateDoc(ref(creator, 's2'), { sdlcStage: [], sdlcProcessMapping: [], useCase: [], sdlcNotApplicable: { workType: 'Other', reason: 'r' }, ...up() }));
  await denied('creator: cannot update approveArea', fsdk.updateDoc(ref(creator, 's3'), { approveArea: ['QA'], ...up() }));
  await denied('creator: SDLC fields + approveArea together denied', fsdk.updateDoc(ref(creator, 's3'), { ...sdlc, approveArea: ['QA'], ...up() }));
  await denied('stranger: cannot update SDLC fields', fsdk.updateDoc(ref(other, 's4'), { ...sdlc, sdlcNotApplicable: fsdk.deleteField(), ...up() }));
  // Committee may correct SDLC at every status (2026-12-25); staff stay frozen; nothing else opens up.
  const committee = await connect('committee', 'co@arise.tech');
  const staff = await connect('staff', 'st@arise.tech');
  await adb.collection('users').doc(committee.uid).set({ role: 'committee', email: 'co@arise.tech' });
  await adb.collection('users').doc(staff.uid).set({ role: 'staff', email: 'st@arise.tech' });
  for (const ds of ['none', 'requested', 'approved']) {
    await adb.collection('agents').doc(`c-${ds}`).set({ agentName: ds, approvalStatus: 'approved', createdBy: creator.uid, devProgress: 100, deploymentStatus: ds, aiAgent: true, skillMd: false });
    await allowed(`committee: SDLC edit when deploy ${ds}`, fsdk.updateDoc(ref(committee, `c-${ds}`), { ...sdlc, sdlcNotApplicable: fsdk.deleteField(), ...up() }));
  }
  await denied('staff: SDLC still frozen after deploy approval', fsdk.updateDoc(ref(staff, 'c-approved'), { ...sdlc, ...up() }));
  await denied('creator: SDLC still frozen after deploy approval', fsdk.updateDoc(ref(creator, 'c-approved'), { ...sdlc, ...up() }));
  await denied('committee: SDLC + name together on a deployed item', fsdk.updateDoc(ref(committee, 'c-approved'), { ...sdlc, agentName: 'x', ...up() }));
  await denied('committee: approveArea on a deployed item', fsdk.updateDoc(ref(committee, 'c-approved'), { approveArea: ['QA'], ...up() }));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
