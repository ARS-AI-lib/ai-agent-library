// Pure rules for "Sign in with Google" on the Library MCP server (2026-12-12). CommonJS, no I/O —
// shared by oauthStore.js, the MCP handler, the oauthApprove callable and verify-mcp-oauth.cjs.
// Design: docs/superpowers/specs/2026-12-10-mcp-oauth-design.md
const crypto = require('crypto');

const ACCESS_TTL_MS = 3600e3;          // access token: 1 hour
const CODE_TTL_MS = 60e3;              // authorization code: 60 seconds, single use
const GRANT_IDLE_MS = 90 * 864e5;      // a grant dies after 90 days without use
const ACCESS_PREFIX = 'ailibo_';
const REFRESH_PREFIX = 'ailibr_';

// Exact-match callbacks of the hosted AI tools; loopback (any port) covers CLI tools.
const FIXED_REDIRECTS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
];

function isAllowedRedirect(uri) {
  if (typeof uri !== 'string' || uri.length > 2000) return false;
  let u;
  try { u = new URL(uri); } catch { return false; }
  if (u.hash) return false;
  if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
  return u.protocol === 'https:' && FIXED_REDIRECTS.includes(`${u.origin}${u.pathname}`) && !u.search;
}

function validateRegistration(body) {
  const b = body && typeof body === 'object' ? body : {};
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5 || !uris.every(isAllowedRedirect)) {
    return { ok: false, error: 'invalid_redirect_uri' };
  }
  const name = String(b.client_name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'AI tool';
  return { ok: true, name, redirectUris: [...new Set(uris)] };
}

/** `q` = authorize query params, `client` = stored client ({redirectUris}), `mcpUrl` = canonical resource. */
function validateAuthorize(q, client, mcpUrl) {
  const p = q || {};
  if (!client) return { ok: false, error: 'unknown client_id' };
  if (p.response_type !== 'code') return { ok: false, error: 'response_type must be code' };
  if (p.code_challenge_method !== 'S256') return { ok: false, error: 'code_challenge_method must be S256' };
  const ch = String(p.code_challenge || '');
  if (ch.length < 43 || ch.length > 128 || !/^[A-Za-z0-9_-]+$/.test(ch)) return { ok: false, error: 'invalid code_challenge' };
  if (!(client.redirectUris || []).includes(p.redirect_uri)) return { ok: false, error: 'redirect_uri not registered for this client' };
  if (p.resource && p.resource !== mcpUrl) return { ok: false, error: 'invalid resource' };
  return { ok: true };
}

function pkceMatches(verifier, challenge) {
  if (typeof verifier !== 'string' || verifier.length < 43 || verifier.length > 128) return false;
  const h = crypto.createHash('sha256').update(verifier).digest('base64url');
  const a = Buffer.from(h); const b = Buffer.from(String(challenge || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function protectedResourceMetadata(origin) {
  return { resource: `${origin}/mcp`, authorization_servers: [origin], bearer_methods_supported: ['header'] };
}

function authServerMetadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
  };
}

/** Where to send the browser after consent. `code` comes from the store; `state` is echoed back untouched. */
function approveRedirect(params, client, mcpUrl, code) {
  const v = validateAuthorize({ response_type: 'code', code_challenge_method: params?.code_challenge_method, ...(params || {}) }, client, mcpUrl);
  if (!v.ok) return v;
  const u = new URL(params.redirect_uri);
  u.searchParams.set('code', code);
  if (params.state) u.searchParams.set('state', String(params.state));
  return { ok: true, redirectTo: u.toString() };
}
function denyRedirect(params, client) {
  if (!client || !(client.redirectUris || []).includes(params?.redirect_uri)) return { ok: false, error: 'redirect_uri not registered for this client' };
  const u = new URL(params.redirect_uri);
  u.searchParams.set('error', 'access_denied');
  if (params.state) u.searchParams.set('state', String(params.state));
  return { ok: true, redirectTo: u.toString() };
}

function newSecret(prefix) { return prefix + crypto.randomBytes(32).toString('base64url'); }

module.exports = {
  ACCESS_TTL_MS, CODE_TTL_MS, GRANT_IDLE_MS, ACCESS_PREFIX, REFRESH_PREFIX,
  isAllowedRedirect, validateRegistration, validateAuthorize, pkceMatches, approveRedirect, denyRedirect,
  protectedResourceMetadata, authServerMetadata, newSecret,
};
