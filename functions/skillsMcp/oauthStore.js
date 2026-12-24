// Firestore side of "Sign in with Google" for the Library MCP server (2026-12-12).
// Collections (all server-only — rules default-deny): /mcpOAuthClients, /mcpOAuthCodes, /mcpOAuthGrants,
// /mcpOAuthRefresh, and access tokens in /mcpTokens (kind:'oauth') so the handler's check path is reused.
// Timestamps are stored as epoch-ms numbers (tokenRules.ms accepts both). Only sha256 of secrets is stored.
const R = require('./oauthRules');
const { hashToken, isCompanyEmail } = require('./tokenRules');

const INVALID = { error: 'invalid_grant' };

function makeOAuthStore({ db, FieldValue, now = Date.now }) {
  const col = (n) => db.collection(n);

  async function registerClient({ name, redirectUris }) {
    const ref = col('mcpOAuthClients').doc();
    await ref.set({ name, redirectUris, createdAt: now() });
    return { clientId: ref.id };
  }
  // Registration is unauthenticated and each one is a stored document, so it is capped per address and overall.
  async function allowRegistration(ip) {
    const hour = Math.floor(now() / 3600e3);
    for (const [key, max] of [[`ip_${hashToken(String(ip || 'unknown')).slice(0, 24)}`, 30], ['all', 300]]) {
      const ref = col('rateLimits').doc(`oauthRegister_${key}_${hour}`);
      const count = await db.runTransaction(async (tx) => {
        const next = ((await tx.get(ref)).data()?.count || 0) + 1;
        tx.set(ref, { count: next, expireAt: new Date(now() + 2 * 3600e3) }, { merge: true });
        return next;
      });
      if (count > max) return false;
    }
    return true;
  }
  async function getClient(clientId) {
    if (!clientId || typeof clientId !== 'string') return null;
    const s = await col('mcpOAuthClients').doc(clientId).get();
    return s.exists ? { id: s.id, ...s.data() } : null;
  }

  async function createCode({ clientId, uid, email, redirectUri, codeChallenge, resource }) {
    const code = R.newSecret('ailibc_');
    await col('mcpOAuthCodes').doc(hashToken(code)).set({
      clientId, uid, email, redirectUri, codeChallenge, resource: resource || null, expiresAt: now() + R.CODE_TTL_MS, usedAt: null,
    });
    return code;
  }

  // Writes the access + refresh docs for a grant inside a transaction.
  function issue(tx, { grantId, uid, email, clientId, clientName }) {
    const access = R.newSecret(R.ACCESS_PREFIX);
    const refreshTok = R.newSecret(R.REFRESH_PREFIX);
    const t = now();
    tx.set(col('mcpTokens').doc(hashToken(access)), {
      kind: 'oauth', uid, email, clientId, grantId, label: clientName, hint: access.slice(-4),
      createdAt: t, expiresAt: t + R.ACCESS_TTL_MS, revokedAt: null,
    });
    tx.set(col('mcpOAuthRefresh').doc(hashToken(refreshTok)), { grantId, usedAt: null, expiresAt: t + R.GRANT_IDLE_MS });
    return { access_token: access, refresh_token: refreshTok, expires_in: Math.floor(R.ACCESS_TTL_MS / 1000), token_type: 'Bearer' };
  }

  async function exchangeCode({ code, clientId, redirectUri, verifier }) {
    const ref = col('mcpOAuthCodes').doc(hashToken(code));
    const client = await getClient(clientId);
    return db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) return INVALID;
      const c = s.data();
      tx.update(ref, { usedAt: now() });            // single use, even when the checks below fail
      if (c.usedAt || c.expiresAt < now() || !client || c.clientId !== clientId) return INVALID;
      if (c.redirectUri !== redirectUri || !R.pkceMatches(verifier, c.codeChallenge)) return INVALID;
      const grantRef = col('mcpOAuthGrants').doc();
      tx.set(grantRef, { uid: c.uid, email: c.email, clientId, clientName: client.name, createdAt: now(), lastUsedAt: now(), revokedAt: null });
      return issue(tx, { grantId: grantRef.id, uid: c.uid, email: c.email, clientId, clientName: client.name });
    });
  }

  async function revokeAccessDocs(grantId) {
    const q = await col('mcpTokens').where('grantId', '==', grantId).get();
    await Promise.all(q.docs.filter((d) => !d.data().revokedAt).map((d) => d.ref.update({ revokedAt: now() })));
  }
  async function revokeGrantInternal(grantId) {
    await col('mcpOAuthGrants').doc(grantId).update({ revokedAt: now() });
    const rq = await col('mcpOAuthRefresh').where('grantId', '==', grantId).get();
    await Promise.all(rq.docs.filter((d) => !d.data().usedAt).map((d) => d.ref.update({ usedAt: now() })));
    await revokeAccessDocs(grantId);
  }

  const idle = (g) => now() - (g.lastUsedAt || g.createdAt || 0) > R.GRANT_IDLE_MS;

  async function refresh({ refreshToken, clientId, userLookup }) {
    const ref = col('mcpOAuthRefresh').doc(hashToken(refreshToken));
    let revoke = null;
    const result = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) return INVALID;
      const r = s.data();
      const gs = await tx.get(col('mcpOAuthGrants').doc(r.grantId));
      if (!gs.exists) return INVALID;
      const g = gs.data();
      if (g.revokedAt || g.clientId !== clientId) return INVALID;
      if (r.usedAt) { revoke = r.grantId; return INVALID; }           // replay → the whole grant dies
      const u = await userLookup(g.uid);
      if (idle(g) || r.expiresAt < now() || !u || !u.role || u.role === 'disabled' || !isCompanyEmail(u.email || g.email)) { revoke = r.grantId; return INVALID; }
      tx.update(ref, { usedAt: now() });
      tx.update(col('mcpOAuthGrants').doc(r.grantId), { lastUsedAt: now() });
      return issue(tx, { grantId: r.grantId, uid: g.uid, email: g.email, clientId, clientName: g.clientName });
    });
    if (revoke) await revokeGrantInternal(revoke);
    return result;
  }

  async function grantActive(grantId) {
    if (!grantId) return false;
    const s = await col('mcpOAuthGrants').doc(grantId).get();
    return s.exists && !s.data().revokedAt && !idle(s.data());
  }

  async function revokeGrant(grantId, uid) {
    const s = await col('mcpOAuthGrants').doc(grantId).get();
    if (!s.exists || s.data().uid !== uid) return false;
    await revokeGrantInternal(grantId);
    return true;
  }

  async function listGrants(uid) {
    const q = await col('mcpOAuthGrants').where('uid', '==', uid).get();
    return q.docs.map((d) => {
      const g = d.data();
      return { id: d.id, clientName: g.clientName, createdAt: g.createdAt, lastUsedAt: g.lastUsedAt, active: !g.revokedAt && !idle(g) };
    }).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  }

  const userLookup = async (uid) => (await col('users').doc(String(uid)).get()).data() || null;

  return { allowRegistration, userLookup, registerClient, getClient, createCode, exchangeCode, refresh, grantActive, revokeGrant, listGrants };
}

module.exports = { makeOAuthStore };
