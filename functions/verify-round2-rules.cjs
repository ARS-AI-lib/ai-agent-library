// Round 2: shared lists, profile self-create, timeline config, rename requests. Emulator.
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
  const r = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `emu2-${email}`, email, email_verified: true, name: key })));
  const db = fsdk.getFirestore(app, DB);
  { const [h, p] = process.env.FIRESTORE_EMULATOR_HOST.split(':'); fsdk.connectFirestoreEmulator(db, h, Number(p)); }
  return { uid: r.user.uid, email, db };
}
(async () => {
  const u = await connect('r2usr', 'r2usr@arise.tech');
  const v = await connect('r2view', 'r2view@arise.tech');
  const a = await connect('r2adm', 'r2adm@arise.tech');
  const fresh = await connect('r2new', 'r2new@arise.tech');
  for (const [w, role] of [[u, 'user'], [v, 'user'], [a, 'admin']]) await adb.collection('users').doc(w.uid).set({ role, email: w.email, approveAreas: [] });
  await adb.doc('config/schema').set({ team: ['A', 'B'], relatedRole: ['Dev'] });
  await adb.doc('config/timeline').set({ viewers: [v.email], milestones: [] });
  const schema = (w) => fsdk.doc(w.db, 'config', 'schema');
  const add = (field, ...x) => fsdk.updateDoc(schema(u), { [field]: fsdk.arrayUnion(...x) });
  for (const f of ['team', 'relatedRole']) {
    await allowed(`${f}: add a name`, add(f, 'New Team'));
    await allowed(`${f}: add three names`, add(f, 'x1', 'x2', 'x3'));
    await denied(`${f}: add a map`, add(f, { toString: 'x' }));
    await denied(`${f}: add a list`, fsdk.updateDoc(schema(u), { [f]: [...(await adb.doc('config/schema').get()).data()[f], { a: ['b'] }] }));
    await denied(`${f}: add a huge string`, add(f, 'z'.repeat(5000)));
    await denied(`${f}: add 50 at once`, add(f, ...Array.from({ length: 50 }, (_, i) => `n${i}`)));
    await denied(`${f}: remove one`, fsdk.updateDoc(schema(u), { [f]: ['only'] }));
  }
  const tl = (w) => fsdk.doc(w.db, 'config', 'timeline');
  await allowed('viewer saves milestones (as the page does)', fsdk.setDoc(tl(v), { viewers: [v.email], milestones: [{ id: 'm', name: 'M1', start: '2026-01-01', end: '2026-02-01', color: '#fff' }] }, { merge: true }));
  await denied('viewer rewrites the access list', fsdk.updateDoc(tl(v), { viewers: 'x' }));
  await denied('viewer replaces the whole doc', fsdk.setDoc(tl(v), { milestones: 'x' }));
  await denied('viewer deletes the doc', fsdk.deleteDoc(tl(v)));
  await denied('non-viewer writes', fsdk.updateDoc(tl(u), { milestones: [] }));
  await allowed('admin edits the access list', fsdk.updateDoc(tl(a), { viewers: [v.email, u.email] }));

  const me = fsdk.doc(fresh.db, 'users', fresh.uid);
  const prof = (x = {}) => ({ role: 'user', email: fresh.email, displayName: 'N', approveAreas: [], createdAt: fsdk.serverTimestamp(), ...x });
  await denied("profile with someone else's email", fsdk.setDoc(me, prof({ email: 'lead@arise.tech' })));
  await denied('profile with preset areas', fsdk.setDoc(me, prof({ approveAreas: ['QA'] })));
  await denied('profile with a number as email', fsdk.setDoc(me, prof({ email: 5 })));
  await denied('profile with a map as name', fsdk.setDoc(me, prof({ displayName: { a: 1 } })));
  await denied('profile with an extra uid field', fsdk.setDoc(me, prof({ uid: 'victim' })));
  await denied('profile as admin', fsdk.setDoc(me, prof({ role: 'admin' })));
  await allowed('normal first sign-in', fsdk.setDoc(me, prof()));

  await adb.doc('agents/a1').set({ agentName: 'Old', createdBy: u.uid, creatorEmails: [u.email] });
  const rr = (x = {}) => fsdk.addDoc(fsdk.collection(u.db, 'renameRequests'), { agentId: 'a1', currentName: 'Old', requestedName: 'New', status: 'pending', createdBy: u.uid, createdByEmail: u.email, createdAt: fsdk.serverTimestamp(), ...x });
  await allowed('normal rename request', rr());
  await denied('rename request with an extra field', rr({ junk: 'x' }));
  await denied('rename request with a huge name', rr({ requestedName: 'x'.repeat(5000) }));
  await denied('rename request with a map name', rr({ currentName: { a: 1 } }));
  await denied("rename request in another person's name", rr({ createdByEmail: 'lead@arise.tech' }));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
