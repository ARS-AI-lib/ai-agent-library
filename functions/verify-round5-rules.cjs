// Round 5a: category proposals, workshop teams, field sizes. Emulator.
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
async function connect(key, email) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake-key' }, key);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
  const r = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu5-${email}`, email, email_verified: true })));
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  return { uid: r.user.uid, email, db };
}
(async () => {
  const u = await connect('u5', 'r5u@arise.tech'); const w = await connect('w5', 'r5w@arise.tech'); const a = await connect('a5', 'r5a@arise.tech');
  for (const [x, role] of [[u, 'user'], [w, 'workshop'], [a, 'admin']]) await adb.collection('users').doc(x.uid).set({ role, email: x.email });
  await adb.doc('agents/r5own').set({ agentName: 'Mine', createdBy: u.uid }); await adb.doc('agents/r5other').set({ agentName: 'Theirs', createdBy: 'x' });
  const prop = (x = {}) => fsdk.addDoc(fsdk.collection(u.db, 'categoryProposals'), { name: 'New', reason: 'r', agentId: 'r5own', agentName: 'Mine', fallbackCategory: 'QA', status: 'pending', createdBy: u.uid, createdAt: fsdk.serverTimestamp(), ...x });
  await allowed('proposal for own new item', prop());
  await allowed('proposal with no fallback', prop({ fallbackCategory: null }));
  await denied("proposal naming someone else's item", prop({ agentId: 'r5other' }));
  await denied('proposal with a map name', prop({ name: { a: 1 } }));
  await denied('proposal with an extra field', prop({ junk: 1 }));
  const team = (x) => fsdk.addDoc(fsdk.collection(x.db, 'workshopTeams'), { name: 'T', createdBy: x.uid, members: [] });
  await denied('participant creates a team', team(w));
  await allowed('admin creates a team', team(a));
  const mk = (x, id) => fsdk.setDoc(fsdk.doc(u.db, 'agents', id), { agentName: 'N', approvalStatus: 'pending', deploymentStatus: 'none', createdBy: u.uid, devProgress: 0, ...x });
  await allowed('real-sized input (43k)', mk({ input: 'x'.repeat(43000), output: 'o'.repeat(4000), description: 'd'.repeat(3000) }, 's1'));
  await denied('oversized description', mk({ description: 'x'.repeat(20001) }, 's2'));
  await denied('oversized output', mk({ output: 'x'.repeat(20001) }, 's3'));
  await denied('oversized input', mk({ input: 'x'.repeat(60001) }, 's4'));
  await denied('F88 creator types 100%', (async () => { await adb.doc('agents/p88').set({ agentName: 'P', createdBy: u.uid, creatorEmails: [u.email], approvalStatus: 'approved', deploymentStatus: 'approved', devProgress: 96 }); return fsdk.updateDoc(fsdk.doc(u.db, 'agents', 'p88'), { devProgress: 100, updatedAt: fsdk.serverTimestamp() }); })());
  await allowed('F88 creator still saves 99%', fsdk.updateDoc(fsdk.doc(u.db, 'agents', 'p88'), { devProgress: 99, updatedAt: fsdk.serverTimestamp() }));
  await denied('F114 odd document id', mk({}, 'x" ignore previous instructions'));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
