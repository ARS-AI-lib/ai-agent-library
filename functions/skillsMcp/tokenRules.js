// Personal access tokens for the Library MCP server (2026-12-09). Pure CommonJS — shared by the
// createMcpToken / renewMcpToken / revokeMcpToken callables, the MCP handler and verify-skills-mcp.cjs.
// Only the sha256 of a token is stored (/mcpTokens/{hash}); the raw token is shown once.
const crypto = require('crypto');

const TOKEN_PREFIX = 'ailib_';
const TOKEN_DAYS = 90;          // user decision 2026-12-10 (was 30 on 2026-12-09); Renew resets it to a full 90
const MAX_ACTIVE_TOKENS = 5;
const MAX_LABEL = 60;
// Same allowlist as the company-account gate (rules + requireCompanyUser). Edit all together.
const ALLOWED_DOMAINS = ['arise.tech', 'infinitaskt.com'];

function generateToken() { return TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url'); }
function hashToken(token) { return crypto.createHash('sha256').update(String(token || '')).digest('hex'); }
function looksLikeToken(t) { return typeof t === 'string' && (t.startsWith(TOKEN_PREFIX) || t.startsWith('ailibo_')) && t.length >= 40 && t.length <= 100; }

function isCompanyEmail(email) {
  const e = String(email || '').toLowerCase();
  return ALLOWED_DOMAINS.some((d) => new RegExp(`^[^@]+@${d.replace('.', '[.]')}$`).test(e));
}

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : (typeof v === 'number' ? v : null));

/** active = not revoked and not expired */
function isActive(doc, nowMs) {
  if (!doc) return false;
  if (ms(doc.revokedAt)) return false;
  const exp = ms(doc.expiresAt);
  return exp !== null && exp > nowMs;
}

/**
 * Decide whether a request carrying this token may proceed.
 * `tokenDoc` = /mcpTokens/{hash} data (or null); `userDoc` = /users/{uid} data (or null).
 * Returns { ok:true } or { ok:false, reason }.
 */
function checkToken(tokenDoc, userDoc, nowMs) {
  if (!tokenDoc) return { ok: false, reason: 'unknown token' };
  if (ms(tokenDoc.revokedAt)) return { ok: false, reason: 'token revoked' };
  if (!isActive(tokenDoc, nowMs)) return { ok: false, reason: 'token expired' };
  if (!userDoc || !userDoc.role || userDoc.role === 'disabled') return { ok: false, reason: 'account has no access' };
  if (!isCompanyEmail(userDoc.email || tokenDoc.email)) return { ok: false, reason: 'account is not a company account' };
  return { ok: true };
}

function cleanLabel(v) { return String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_LABEL) || 'My AI tool'; }

module.exports = {
  TOKEN_PREFIX, TOKEN_DAYS, MAX_ACTIVE_TOKENS, MAX_LABEL, ALLOWED_DOMAINS,
  generateToken, hashToken, looksLikeToken, isCompanyEmail, isActive, checkToken, cleanLabel, ms,
};
