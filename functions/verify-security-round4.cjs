// Round 4: a deactivated account loses every way in. Offline.
const fs = require('fs'); const path = require('path');
const { setUserAccess } = require('./userAccess');
const { checkToken } = require('./skillsMcp/tokenRules');
let failed = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const FieldValue = { serverTimestamp: () => 'NOW', delete: () => undefined };
function world() {
  const data = { users: { u1: { role: 'approver', email: 'a@arise.tech' }, adm: { role: 'admin', email: 'tinnapat.p@arise.tech' } },
    mcpTokens: { t1: { uid: 'u1' }, t2: { uid: 'other' } }, mcpOAuthGrants: { g1: { uid: 'u1' }, g2: { uid: 'u1', revokedAt: 'old' } } };
  const ref = (n, id) => ({ get: async () => ({ exists: !!data[n][id], data: () => data[n][id] }), update: async (p) => { Object.entries(p).forEach(([k, v]) => (v === undefined ? delete data[n][id][k] : (data[n][id][k] = v))); } });
  const db = { collection: (n) => ({ doc: (id) => ref(n, id), where: (f, _o, v) => ({ get: async () => ({ docs: Object.entries(data[n]).filter(([, d]) => d[f] === v).map(([id, d]) => ({ ref: ref(n, id), data: () => d })) }) }) }) };
  const calls = [];
  const auth = { updateUser: async (id, p) => calls.push(['update', id, p.disabled]), revokeRefreshTokens: async (id) => calls.push(['revoke', id]) };
  return { data, calls, run: (x) => setUserAccess({ db, auth, FieldValue, actorUid: 'adm', isProtected: (e) => e === 'tinnapat.p@arise.tech', ...x }) };
}
const throwsCode = async (p) => { try { await p; return 'no error'; } catch (e) { return e.code; } };
(async () => {
  const w = world();
  const r = await w.run({ targetUid: 'u1', active: false });
  eq('role switched off and remembered', [w.data.users.u1.role, w.data.users.u1.roleBeforeDisable], ['disabled', 'approver']);
  eq('sign-in disabled and sessions revoked', w.calls, [['update', 'u1', true], ['revoke', 'u1']]);
  eq('own tokens and apps revoked, others untouched', [r.revoked, !!w.data.mcpTokens.t2.revokedAt, w.data.mcpOAuthGrants.g2.revokedAt], [2, false, 'old']);
  await w.run({ targetUid: 'u1', active: false });
  eq('deactivating twice keeps the old role', w.data.users.u1.roleBeforeDisable, 'approver');
  await w.run({ targetUid: 'u1', active: true });
  eq('reactivate restores the role, tokens stay revoked', [w.data.users.u1.role, 'roleBeforeDisable' in w.data.users.u1, !!w.data.mcpTokens.t1.revokedAt], ['approver', false, true]);
  eq('cannot switch off yourself', await throwsCode(w.run({ targetUid: 'adm', active: false })), 'failed-precondition');
  eq('cannot switch off the permanent admin', await throwsCode(w.run({ actorUid: 'x', targetUid: 'adm', active: false })), 'failed-precondition');
  eq('unknown user', await throwsCode(w.run({ targetUid: 'nobody', active: false })), 'not-found');
  eq('MCP refuses a disabled account', checkToken({ expiresAt: Date.now() + 1e6 }, { role: 'disabled', email: 'a@arise.tech' }, Date.now()).ok, false);
  const src = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  eq('OAuth refresh and token reminders skip disabled', [/disabled|DISABLED_ROLE/.test(src('skillsMcp/oauthStore.js')), /disabled|DISABLED_ROLE/.test(src('skillsMcp/expiryRun.js'))], [true, true]);
  const idx = src('index.js');
  eq('every callable awaits the account check', (idx.match(/(?<!await |function )requireCompanyUser\(request\)/g) || []).length, 0);
  eq('the account check reads the role', /async function requireCompanyUser[\s\S]{0,900}DISABLED_ROLE/.test(idx), true);
  eq('the test site never touches real sign-in accounts', /auth: IS_TEST \? NO_AUTH_CHANGES : getAuth/.test(idx), true);
  eq('setUserAccess is admin only', /exports\.setUserAccess[\s\S]{0,700}role !== 'admin'/.test(idx), true);
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
})();
