// Guard the MCP OAuth rules + store + endpoints (2026-12-12).   node functions/verify-mcp-oauth.cjs
const R = require('./skillsMcp/oauthRules');

let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  expected', JSON.stringify(b)); fails += 1; } };

// ── Task 1: pure rules
eq(['http://localhost:33418/callback', 'http://127.0.0.1:9/x', 'https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'].map(R.isAllowedRedirect), [true, true, true, true], 'allowlist accepts loopback + claude callbacks');
eq(['https://evil.com/cb', 'http://localhost.evil.com/', 'https://claude.ai/other', 'javascript:alert(1)', 'http://claude.ai/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback?x=1', 'http://localhost/cb#frag', '', null].map(R.isAllowedRedirect), [false, false, false, false, false, false, false, false, false], 'allowlist rejects look-alikes');
eq(R.validateRegistration({ redirect_uris: [] }).ok, false, 'registration rejects 0 URIs');
eq(R.validateRegistration({ redirect_uris: Array(6).fill('http://localhost:1/a') }).ok, false, 'registration rejects 6 URIs');
eq(R.validateRegistration({ redirect_uris: ['http://localhost:1/a', 'https://evil.com/cb'] }).error, 'invalid_redirect_uri', 'registration rejects any non-allowed URI');
eq(R.validateRegistration({ redirect_uris: ['http://localhost:1/a'] }), { ok: true, name: 'AI tool', redirectUris: ['http://localhost:1/a'] }, 'registration default name');
eq(R.validateRegistration({ client_name: 'x'.repeat(200), redirect_uris: ['http://localhost:1/a'] }).name.length, 80, 'registration name capped at 80');

const MCP = 'https://x.web.app/mcp';
const client = { redirectUris: ['http://localhost:1/a'] };
const ch = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const q = { response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', redirect_uri: 'http://localhost:1/a' };
eq(R.validateAuthorize(q, client, MCP), { ok: true }, 'authorize ok');
eq(R.validateAuthorize({ ...q, code_challenge_method: 'plain' }, client, MCP).ok, false, 'authorize rejects plain');
eq(R.validateAuthorize({ ...q, code_challenge: undefined }, client, MCP).ok, false, 'authorize rejects missing challenge');
eq(R.validateAuthorize({ ...q, redirect_uri: 'http://localhost:2/a' }, client, MCP).ok, false, 'authorize rejects unregistered redirect');
eq(R.validateAuthorize({ ...q, resource: 'https://other/mcp' }, client, MCP).ok, false, 'authorize rejects wrong resource');
eq(R.validateAuthorize({ ...q, resource: MCP }, client, MCP).ok, true, 'authorize accepts matching resource');
eq(R.validateAuthorize(q, null, MCP).ok, false, 'authorize rejects unknown client');

eq([R.pkceMatches('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', ch), R.pkceMatches('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXx', ch), R.pkceMatches('short', ch)], [true, false, false], 'PKCE RFC 7636 example');
const o = 'https://x.web.app';
const as = R.authServerMetadata(o);
eq([as.issuer, as.authorization_endpoint, as.token_endpoint, as.registration_endpoint, as.code_challenge_methods_supported, as.token_endpoint_auth_methods_supported], [o, `${o}/oauth/authorize`, `${o}/oauth/token`, `${o}/oauth/register`, ['S256'], ['none']], 'authorization server metadata');
eq([R.protectedResourceMetadata(o).resource, R.protectedResourceMetadata(o).authorization_servers], [`${o}/mcp`, [o]], 'protected resource metadata');
const s = R.newSecret(R.ACCESS_PREFIX);
eq([s.startsWith('ailibo_'), s.length > 40, s !== R.newSecret(R.ACCESS_PREFIX)], [true, true, true], 'newSecret shape + uniqueness');


// ── Task 2: store, against an in-memory Firestore fake
const { makeOAuthStore } = require('./skillsMcp/oauthStore');
const { looksLikeToken, hashToken } = require('./skillsMcp/tokenRules');
function fakeDb() {
  const data = {}; let n = 0;
  const colOf = (c) => (data[c] = data[c] || {});
  const mkSnap = (c, id) => { const v = colOf(c)[id]; return { id, exists: v !== undefined, data: () => (v === undefined ? undefined : { ...v }), ref: mkRef(c, id) }; };
  const mkRef = (c, id) => ({
    id, get: async () => mkSnap(c, id),
    set: async (v) => { colOf(c)[id] = { ...v }; }, update: async (v) => { if (colOf(c)[id] === undefined) throw new Error('no doc'); colOf(c)[id] = { ...colOf(c)[id], ...v }; },
  });
  const db = {
    _data: data,
    collection: (c) => ({
      doc: (id) => mkRef(c, id || `auto${++n}`),
      where: (f, op, val) => ({ get: async () => ({ docs: Object.keys(colOf(c)).filter((id) => colOf(c)[id][f] === val).map((id) => mkSnap(c, id)) }) }),
    }),
    runTransaction: async (fn) => {
      const tx = { get: (ref) => ref.get(), set: (ref, v) => ref.set(v), update: (ref, v) => ref.update(v) };
      return fn(tx);
    },
  };
  return db;
}
(async () => {
  let t = 1e12; const clock = () => t;
  const db = fakeDb();
  const store = makeOAuthStore({ db, FieldValue: {}, now: clock });
  const users = { u1: { role: 'user', email: 'a@arise.tech' } };
  const userLookup = async (uid) => users[uid] || null;
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const { clientId } = await store.registerClient({ name: 'Claude Code', redirectUris: ['http://localhost:1/a'] });
  const mkCode = () => store.createCode({ clientId, uid: 'u1', email: 'a@arise.tech', redirectUri: 'http://localhost:1/a', codeChallenge: challenge });
  const ex = (code, o = {}) => store.exchangeCode({ code, clientId, redirectUri: 'http://localhost:1/a', verifier, ...o });

  eq(looksLikeToken(R.newSecret('ailibo_')), true, 'looksLikeToken accepts ailibo_');

  const c1 = await mkCode();
  const tk = await ex(c1);
  eq([tk.token_type, tk.expires_in, tk.access_token.startsWith('ailibo_'), tk.refresh_token.startsWith('ailibr_')], ['Bearer', 3600, true, true], 'exchange returns bearer + refresh');
  eq((await ex(c1)).error, 'invalid_grant', 'code single use');
  const accessDoc = db._data.mcpTokens[hashToken(tk.access_token)];
  eq([accessDoc.kind, accessDoc.uid, accessDoc.clientId, typeof accessDoc.grantId], ['oauth', 'u1', clientId, 'string'], 'access doc stored in /mcpTokens (hashed)');

  const c2 = await mkCode(); t += 61e3;
  eq((await ex(c2)).error, 'invalid_grant', 'code expires after 60 s');
  eq((await ex(await mkCode(), { verifier: 'x'.repeat(43) })).error, 'invalid_grant', 'wrong verifier → invalid_grant');
  eq((await ex(await mkCode(), { redirectUri: 'http://localhost:2/a' })).error, 'invalid_grant', 'redirect mismatch → invalid_grant');

  // refresh rotation
  const r1 = await store.refresh({ refreshToken: tk.refresh_token, clientId, userLookup });
  eq(typeof r1.access_token, 'string', 'refresh issues new tokens');
  eq((await store.refresh({ refreshToken: r1.refresh_token, clientId, userLookup })).token_type, 'Bearer', 'new refresh token works (rotation)');
  eq((await store.refresh({ refreshToken: tk.refresh_token, clientId, userLookup })).error, 'invalid_grant', 'replayed refresh rejected');
  const g0 = Object.values(db._data.mcpOAuthGrants)[0];
  eq(!!g0.revokedAt, true, 'replayed refresh revokes grant');
  eq(await store.grantActive(accessDoc.grantId), false, 'grantActive false after replay');
  eq(!!db._data.mcpTokens[hashToken(tk.access_token)].revokedAt, true, 'replay also kills live access tokens of the grant');

  // role removal
  const c3 = await store.createCode({ clientId, uid: 'u1', email: 'a@arise.tech', redirectUri: 'http://localhost:1/a', codeChallenge: challenge });
  const tk3 = await ex(c3);
  delete users.u1.role;
  eq((await store.refresh({ refreshToken: tk3.refresh_token, clientId, userLookup })).error, 'invalid_grant', 'refresh fails after role removal');
  eq(await store.grantActive(db._data.mcpTokens[hashToken(tk3.access_token)].grantId), false, 'role removal revokes the grant');
  users.u1.role = 'user';

  // idle 91 days
  const tk4 = await ex(await mkCode());
  t += 91 * 864e5;
  eq((await store.refresh({ refreshToken: tk4.refresh_token, clientId, userLookup })).error, 'invalid_grant', 'idle 91 days → invalid_grant');

  // revokeGrant kills access tokens; only the owner may
  const tk5 = await ex(await mkCode());
  const gid5 = db._data.mcpTokens[hashToken(tk5.access_token)].grantId;
  eq(await store.revokeGrant(gid5, 'someone-else'), false, 'revokeGrant refuses non-owner');
  eq(await store.revokeGrant(gid5, 'u1'), true, 'revokeGrant by owner');
  eq(!!db._data.mcpTokens[hashToken(tk5.access_token)].revokedAt, true, 'revokeGrant kills access tokens');
  eq((await store.refresh({ refreshToken: tk5.refresh_token, clientId, userLookup })).error, 'invalid_grant', 'revoked grant cannot refresh');
  const rows = await store.listGrants('u1');
  eq([rows.length > 0, rows.every((r) => r.clientName === 'Claude Code'), rows.some((r) => r.id === gid5 && r.active === false)], [true, true, true], 'listGrants rows');


  // ── Task 3: endpoints through the real handler
  const http = require('http');
  const { makeHandler } = require('./skillsMcp/handler');
  const O = 'https://lib.test';
  const db3 = fakeDb(); let t3 = 2e12;
  const store3 = makeOAuthStore({ db: db3, FieldValue: {}, now: () => t3 });
  db3._data.users = { u1: { role: 'user', email: 'a@arise.tech' } };
  const h = makeHandler({ db: db3, FieldValue: { serverTimestamp: () => 0 }, enforceRateLimit: async () => {}, ds: { searchSkills: async () => [] }, origin: O, oauth: store3 });
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
      const ct = String(req.headers['content-type'] || '');
      req.body = b ? (ct.includes('json') ? JSON.parse(b) : b) : undefined;
      res.status = (c) => { res.statusCode = c; return res; };
      res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      h(req, res);
    });
  });
  await new Promise((r) => srv.listen(0, r));
  const port = srv.address().port;
  const hit = (method, path, { body, form, headers } = {}) => new Promise((resolve) => {
    const payload = form ? new URLSearchParams(form).toString() : body ? JSON.stringify(body) : undefined;
    const r = http.request({ port, method, path, headers: { ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : body ? { 'content-type': 'application/json' } : {}), accept: 'application/json, text/event-stream', ...headers } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, body: d }));
    });
    if (payload) r.write(payload); r.end();
  });
  const j = (r) => { try { return JSON.parse(r.body); } catch { return null; } };

  eq([(await hit('GET', '/.well-known/oauth-protected-resource')).code, j(await hit('GET', '/.well-known/oauth-protected-resource/mcp')).resource], [200, `${O}/mcp`], 'protected-resource metadata (with and without /mcp suffix)');
  eq(j(await hit('GET', '/.well-known/oauth-authorization-server')).token_endpoint, `${O}/oauth/token`, 'authorization-server metadata');
  const bad = await hit('POST', '/oauth/register', { body: { redirect_uris: ['https://evil.com/cb'] } });
  eq([bad.code, j(bad).error], [400, 'invalid_redirect_uri'], 'register rejects evil redirect');
  const reg = await hit('POST', '/oauth/register', { body: { client_name: 'Claude Code', redirect_uris: ['http://localhost:33418/callback'] } });
  const cid = j(reg).client_id;
  eq([reg.code, typeof cid, j(reg).token_endpoint_auth_method], [201, 'string', 'none'], 'register ok');

  const base3 = `client_id=${cid}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&state=xyz`;
  const badAuth = await hit('GET', `/oauth/authorize?${base3}&redirect_uri=${encodeURIComponent('https://evil.com/cb')}`);
  eq([badAuth.code, badAuth.headers.location], [400, undefined], 'authorize bad redirect is 400 not 302');
  const okAuth = await hit('GET', `/oauth/authorize?${base3}&redirect_uri=${encodeURIComponent('http://localhost:33418/callback')}`);
  eq([okAuth.code, okAuth.headers.location.startsWith(`${O}/oauth/consent?`), okAuth.headers.location.includes('state=xyz')], [302, true, true], 'authorize good → 302 to consent with the same query');

  // consent happens in the callable (Task 4); here the store stands in for it
  const code3 = await store3.createCode({ clientId: cid, uid: 'u1', email: 'a@arise.tech', redirectUri: 'http://localhost:33418/callback', codeChallenge: challenge });
  const tokRes = await hit('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: code3, client_id: cid, redirect_uri: 'http://localhost:33418/callback', code_verifier: verifier } });
  const tj = j(tokRes);
  eq([tokRes.code, tj.token_type, tokRes.headers['cache-control']], [200, 'Bearer', 'no-store'], 'token endpoint exchanges a code (form-encoded)');
  const list = await hit('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, headers: { authorization: `Bearer ${tj.access_token}` } });
  eq([list.code, /search_skills/.test(list.body)], [200, true], 'OAuth access token works on /mcp');
  const noTok = await hit('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} } });
  eq([noTok.code, noTok.headers['www-authenticate']], [401, `Bearer resource_metadata="${O}/.well-known/oauth-protected-resource"`], '401 carries resource_metadata');
  const ref = await hit('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tj.refresh_token, client_id: cid } });
  eq([ref.code, j(ref).token_type], [200, 'Bearer'], 'refresh via /oauth/token');
  eq((await hit('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tj.refresh_token, client_id: cid } })).code, 400, 'old refresh token rejected');
  const afterReplay = await hit('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, headers: { authorization: `Bearer ${j(ref).access_token}` } });
  eq(afterReplay.code, 401, 'after replay the grant is dead: new access token stops working');
  eq((await hit('POST', '/oauth/token', { form: { grant_type: 'password' } })).code, 400, 'unsupported grant_type → 400');
  srv.close();


  // ── Task 4: approve redirect + grant-bound download tickets
  const ar = R.approveRedirect({ client_id: 'c', redirect_uri: 'http://localhost:1/a', code_challenge: challenge, code_challenge_method: 'S256', state: 's t' }, { redirectUris: ['http://localhost:1/a'] }, MCP, 'CODE1');
  eq([ar.ok, ar.redirectTo], [true, 'http://localhost:1/a?code=CODE1&state=s+t'], 'approveRedirect adds code + state');
  eq(R.approveRedirect({ redirect_uri: 'https://evil.com/cb', code_challenge: challenge, code_challenge_method: 'S256' }, { redirectUris: ['http://localhost:1/a'] }, MCP, 'C').ok, false, 'approveRedirect refuses an unregistered redirect');
  eq(R.denyRedirect({ redirect_uri: 'http://localhost:1/a', state: 'z' }, { redirectUris: ['http://localhost:1/a'] }).redirectTo, 'http://localhost:1/a?error=access_denied&state=z', 'denyRedirect → access_denied');
  eq(R.denyRedirect({ redirect_uri: 'https://evil.com/cb' }, { redirectUris: ['http://localhost:1/a'] }).ok, false, 'denyRedirect never redirects to an unregistered URI');

  const { serveDownload } = require('./skillsMcp/handler');
  const mkRes = () => { const r = { code: 0, body: null, setHeader() {}, status(c) { r.code = c; return r; }, end() {} }; return r; };
  const dlTest = async (grantActive, role) => {
    const res = mkRes();
    const ds = { consumeDownloadTicket: async () => ({ agentId: 'a1', uid: 'u1', tokenHash: null, grantId: 'g1' }), getAgent: async () => null };
    const db = { collection: (c) => ({ doc: () => ({ get: async () => ({ data: () => (c === 'users' ? { role, email: 'a@arise.tech' } : undefined) }) }) }) };
    await serveDownload({ ds, db, oauth: { grantActive: async () => grantActive } }, 'dl_x', res, (code, body) => { res.code = code; res.body = body; });
    return res.code;
  };
  eq(await dlTest(true, 'user'), 410, 'ticket with grantId survives access-token expiry (passes the gate, then 410 for the missing skill)');
  eq(await dlTest(false, 'user'), 403, 'ticket with a revoked grant → 403');
  eq(await dlTest(true, undefined), 403, 'ticket whose owner lost the role → 403');

  console.log(fails ? `\n${fails} FAILED` : '\n✓ all mcp-oauth cases pass');
  process.exit(fails ? 1 : 0);
})();
