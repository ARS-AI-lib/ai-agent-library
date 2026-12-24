// Round 4: a deactivated account with a still-valid sign-in reads and writes nothing. Emulator.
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
const allowed = async (n, p) => { try { await p; report(n, true); } catch (e) { report(n, false, e.message.slice(0, 200)); } };
const denied = async (n, p) => { try { await p; report(n, false, 'expected denial'); } catch (e) { report(n, e.code === 'permission-denied', e.code || e.message); } };
(async () => {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake-key' }, 'left');
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const email = 'r4left@arise.tech';
  const uid = (await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu4-${email}`, email, email_verified: true })))).user.uid;
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  await adb.collection('users').doc(uid).set({ role: 'disabled', email, approveAreas: ['QA'] });
  await adb.doc('agents/r4').set({ agentName: 'A', description: 'd', approvalStatus: 'approved', deploymentStatus: 'none', createdBy: uid, creatorEmails: [email], devProgress: 20 });
  await adb.doc('config/timeline').set({ viewers: [email], milestones: [] });
  const up = (p) => fsdk.updateDoc(fsdk.doc(db, 'agents', 'r4'), { ...p, updatedAt: fsdk.serverTimestamp() });
  await denied('read the library', fsdk.getDoc(fsdk.doc(db, 'agents', 'r4')));
  await denied('edit own item', up({ description: 'x' }));
  await denied('save progress on own item', up({ devProgress: 30 }));
  await denied('edit Timeline milestones', fsdk.updateDoc(fsdk.doc(db, 'config', 'timeline'), { milestones: [] }));
  await denied('restore own role', fsdk.updateDoc(fsdk.doc(db, 'users', uid), { role: 'user' }));
  await allowed('can still read own profile (the app shows no access)', fsdk.getDoc(fsdk.doc(db, 'users', uid)));
  await adb.collection('users').doc(uid).update({ role: 'user' });
  await allowed('reactivated user edits again', up({ description: 'back' }));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
