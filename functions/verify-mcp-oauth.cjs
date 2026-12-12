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

console.log(fails ? `\n${fails} FAILED` : '\n✓ all mcp-oauth cases pass');
process.exit(fails ? 1 : 0);
