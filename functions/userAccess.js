/**
 * Cutting off a leaver (round 4, 2026-12-24). A deactivated account keeps its /users doc with role 'disabled' — every
 * role check in the rules and functions then fails at once, even with a still-valid ID token — and is also disabled in
 * Firebase Auth, signed out everywhere, and loses its MCP tokens and connected apps. Reactivating restores the old
 * role; tokens stay revoked.
 */
const DISABLED_ROLE = 'disabled';
const bad = (code, message) => Object.assign(new Error(message), { code });

async function setUserAccess({ db, auth, FieldValue, actorUid, targetUid, active, isProtected }) {
  if (typeof targetUid !== 'string' || !targetUid || targetUid.includes('/') || typeof active !== 'boolean') throw bad('invalid-argument', 'uid and active are required.');
  if (targetUid === actorUid) throw bad('failed-precondition', 'You cannot change your own access.');
  const ref = db.collection('users').doc(targetUid);
  const snap = await ref.get();
  if (!snap.exists) throw bad('not-found', 'User not found.');
  const user = snap.data();
  if (isProtected(user.email)) throw bad('failed-precondition', 'This account is always an admin.');
  const stamp = { updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid };
  // The role goes first: it is the check that cuts access immediately, so a later failure never leaves it on.
  if (!active) {
    if (user.role !== DISABLED_ROLE) await ref.update({ ...stamp, role: DISABLED_ROLE, roleBeforeDisable: user.role || 'user', disabledAt: FieldValue.serverTimestamp() });
  } else if (user.role === DISABLED_ROLE) {
    await ref.update({ ...stamp, role: user.roleBeforeDisable || 'user', roleBeforeDisable: FieldValue.delete(), disabledAt: FieldValue.delete() });
  }
  try {
    await auth.updateUser(targetUid, { disabled: !active });
    if (!active) await auth.revokeRefreshTokens(targetUid);
  } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
  }
  let revoked = 0;
  if (!active) {
    for (const name of ['mcpTokens', 'mcpOAuthGrants']) {
      const owned = await db.collection(name).where('uid', '==', targetUid).get();
      for (const d of owned.docs) {
        if (d.data().revokedAt) continue;
        await d.ref.update({ revokedAt: FieldValue.serverTimestamp() });
        revoked += 1;
      }
    }
  }
  return { ok: true, active, revoked };
}

module.exports = { DISABLED_ROLE, setUserAccess };
