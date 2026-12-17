// Remote MCP server for the AI Agent Library (2026-12-09): lets an employee's AI tool search and install
// Library skills. Stateless Streamable HTTP, Bearer = personal access token (tokenRules.js).
// The data layer is injected (`ds`) so the intranet version can swap it without touching the tools.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { hashToken, looksLikeToken, checkToken } = require('./tokenRules');
const OAuth = require('./oauthRules');
const { TARGET_KEYS, inspectSkillPackage, installInstructions, isInstallable, markerFile, zipPackage, inlineOk, updateStatus, DOWNLOAD_TTL_MS } = require('./installRules');

const text = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: msg }] });

function buildServer(ds, user, origin) {
  const server = new McpServer({ name: 'ai-agent-library', version: '1.0.0' });
  // Usage counting (2026-12-17): the same counters the web uses (search/detail), one per person per period.
  // Awaited (the function may be frozen after the response) but never allowed to fail the tool call.
  const count = async (ids, kind) => {
    if (!ids.length || !ds.recordEvents) return;
    try { await ds.recordEvents(ids, user.uid, kind); } catch (e) { console.error('mcp usage count failed:', e?.message); }
  };

  server.registerTool('search_skills', {
    description: 'Search the company AI Agent Library for skills that can be installed. Matches by meaning as well as keywords, so a question in Thai finds English skills and vice versa. Returns only installable skills.',
    inputSchema: { query: z.string().min(1).max(200).describe('What the skill should do, in any language'), limit: z.number().int().min(1).max(20).optional() },
  }, async ({ query, limit }) => {
    const rows = await ds.searchSkills(query, limit || 10);
    await count(rows.slice(0, 10).map((r) => r.id), 'search');
    return text(rows.length ? rows : 'No installable skill matches. Try other words.');
  });

  server.registerTool('get_skill', {
    description: 'Details of one library skill and whether it can be installed.',
    inputSchema: { id: z.string().min(1).max(200) },
  }, async ({ id }) => {
    const row = await ds.getSkill(id);
    if (row) await count([id], 'detail');
    return row ? text(row) : fail('Skill not found.');
  });

  server.registerTool('check_updates', {
    description: 'Check whether skills installed from the AI Agent Library have a newer version. First read the .ailib.json file inside each skill folder that was installed from ai-lib (Claude Code: ~/.claude/skills/*/.ailib.json) and pass its agentId and version. If there are none, tell the user nothing was installed from ai-lib yet. Never installs anything: ask the user which skills to update, then call install_skill for each.',
    inputSchema: { installed: z.array(z.object({ agentId: z.string().min(1).max(200), version: z.number().int().min(0).max(100000) })).min(1).max(50) },
  }, async ({ installed }) => {
    const rows = [];
    const seen = [];
    for (const it of installed) {
      const agent = await ds.getAgent(it.agentId);
      if (agent) seen.push(it.agentId);
      rows.push({ agentId: it.agentId, libraryName: agent?.agentName || null, installedVersion: it.version, ...updateStatus(agent, it.version) });
    }
    await count(seen, 'detail');
    const n = rows.filter((r) => r.status === 'update-available').length;
    return text({
      summary: n ? `${n} of ${rows.length} installed skill(s) have a newer version.` : 'Everything checked is up to date.',
      skills: rows,
      ...(n ? { next: 'Ask the user which skills to update, then call install_skill with the same agentId for each (the installed files are replaced).' } : {}),
    });
  });

  server.registerTool('install_skill', {
    description: 'Get the files of a library skill so you can install them for the user. Returns file contents and where to write them; you write the files.',
    inputSchema: { id: z.string().min(1).max(200), tool: z.enum(TARGET_KEYS).describe('The AI tool the user is running') },
  }, async ({ id, tool }) => {
    const agent = await ds.getAgent(id);
    const ok = isInstallable(agent);
    if (!ok.ok) return fail(`This skill cannot be installed: ${ok.reason}.`);
    let pkg;
    try { pkg = inspectSkillPackage(await ds.readFile(agent.endpointFile.storagePath), ok.ext); }
    catch (e) { return fail(`The skill package could not be read: ${e.message}.`); }
    if (!pkg.ok) return fail(`This skill cannot be installed: ${pkg.reason}.`);
    const version = agent.endpointFileVersion || 1;
    const files = [...pkg.files, markerFile(id, version)];
    const ticket = await ds.createDownloadTicket(id, user.uid, DOWNLOAD_TTL_MS, user.tokenHash, user.grantId);
    const url = `${origin}/mcp/download/${ticket}`;
    await ds.recordInstall(id, user, version).catch(() => {});
    const inline = inlineOk(files);
    return text({
      libraryName: agent.agentName, skillName: pkg.name, folderName: pkg.name, version, tool,
      download: { url, format: 'zip', singleUse: true, expiresInMinutes: DOWNLOAD_TTL_MS / 60000 },
      instructions: installInstructions({ tool, name: pkg.name, agentId: id, files, url }),
      ...(inline ? { files } : { fileCount: files.length }),
    });
  });

  return server;
}

/**
 * GET /mcp/download/<ticket>: the one-time link install_skill hands out. The ticket itself is the credential
 * (random, hashed at rest, single use, 10 minutes, issued only to a valid token holder for one agent).
 */
async function serveDownload({ ds, db, oauth }, ticket, res, json) {
  const t = await ds.consumeDownloadTicket(ticket);
  if (t.error) return json(410, { error: t.error });
  // Same gate as an MCP call, re-checked now: the token that asked for this link must still be valid and its owner
  // must still hold a role on a company (@arise.tech / @infinitaskt.com) account. A curl download carries no
  // credentials of its own, so this — plus single use, 10 minutes and a 256-bit ticket — is the strongest check possible.
  // A ticket from an OAuth session is bound to its grant (the 1-hour access token may already have expired);
  // a personal-token ticket is bound to that token.
  const userDoc = (await db.collection('users').doc(t.uid).get()).data() || null;
  let tokenDoc;
  if (t.grantId) {
    const live = !!oauth && await oauth.grantActive(t.grantId);
    tokenDoc = live ? { expiresAt: Date.now() + 60e3, revokedAt: null, email: userDoc?.email } : null;
  } else {
    tokenDoc = t.tokenHash ? ((await db.collection('mcpTokens').doc(t.tokenHash).get()).data() || null) : null;
  }
  const verdict = checkToken(tokenDoc, userDoc, Date.now());
  if (!verdict.ok) return json(403, { error: `Download not allowed: ${verdict.reason}.` });
  const agent = await ds.getAgent(t.agentId);
  const ok = isInstallable(agent);
  if (!ok.ok) return json(410, { error: `This skill cannot be installed: ${ok.reason}.` });
  const pkg = inspectSkillPackage(await ds.readFile(agent.endpointFile.storagePath), ok.ext);
  if (!pkg.ok) return json(410, { error: `This skill cannot be installed: ${pkg.reason}.` });
  const zip = zipPackage([...pkg.files, markerFile(t.agentId, agent.endpointFileVersion || 1)]);
  res.setHeader('content-type', 'application/zip');
  res.setHeader('content-disposition', `attachment; filename="${pkg.name}.zip"`);
  res.setHeader('cache-control', 'no-store');
  res.status(200);
  return res.end(zip);
}


/** OAuth endpoints (2026-12-12). `oauth` = oauthStore. Returns true when the request was an OAuth route. */
async function serveOAuth({ oauth, origin }, req, res, json, path) {
  const mcpUrl = `${origin}/mcp`;
  res.setHeader('cache-control', 'no-store');
  if (req.method === 'GET' && path.startsWith('/.well-known/oauth-protected-resource')) { json(200, OAuth.protectedResourceMetadata(origin)); return true; }
  if (req.method === 'GET' && path === '/.well-known/oauth-authorization-server') { json(200, OAuth.authServerMetadata(origin)); return true; }
  if (req.method === 'POST' && path === '/oauth/register') {
    const v = OAuth.validateRegistration(req.body);
    if (!v.ok) { json(400, { error: v.error, error_description: 'redirect_uris must be localhost or an approved AI tool callback' }); return true; }
    const { clientId } = await oauth.registerClient({ name: v.name, redirectUris: v.redirectUris });
    json(201, { client_id: clientId, client_name: v.name, redirect_uris: v.redirectUris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] });
    return true;
  }
  if (req.method === 'GET' && path === '/oauth/authorize') {
    const q = req.query || Object.fromEntries(new URL(req.url, origin).searchParams);
    const client = await oauth.getClient(q.client_id);
    const v = OAuth.validateAuthorize(q, client, mcpUrl);
    if (!v.ok) {           // never redirect to an unvalidated URI — show the error here
      res.status(400); res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8"><title>Sign-in error</title><p>Cannot sign in: ${String(v.error).replace(/[<>&"]/g, '')}.</p>`);
      return true;
    }
    const qs = new URLSearchParams(Object.entries(q).filter(([, x]) => typeof x === 'string'));
    res.statusCode = 302; res.setHeader('location', `${origin}/oauth/consent?${qs}`); res.end();
    return true;
  }
  if (req.method === 'POST' && path === '/oauth/token') {
    const b = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : (req.body || {});
    let out;
    if (b.grant_type === 'authorization_code') {
      out = await oauth.exchangeCode({ code: String(b.code || ''), clientId: String(b.client_id || ''), redirectUri: String(b.redirect_uri || ''), verifier: String(b.code_verifier || '') });
    } else if (b.grant_type === 'refresh_token') {
      out = await oauth.refresh({ refreshToken: String(b.refresh_token || ''), clientId: String(b.client_id || ''), userLookup: oauth.userLookup });
    } else out = { error: 'unsupported_grant_type' };
    json(out.error ? 400 : 200, out);
    return true;
  }
  return false;
}

/** Express-style (req, res) handler. deps: { db, FieldValue, enforceRateLimit, ds, origin } */
function makeHandler({ db, FieldValue, enforceRateLimit, ds, origin, oauth }) {
  return async (req, res) => {
    const json = (code, body) => { if (!res.headersSent) res.status(code).json(body); };
    const unauthorized = (msg) => {
      res.setHeader('www-authenticate', `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`);
      return json(401, { error: msg });
    };
    try {
      const path = String(req.path || req.url || '').split('?')[0];
      if (oauth && await serveOAuth({ oauth, origin }, req, res, json, path)) return;
      const dl = /\/download\/(dl_[A-Za-z0-9_-]{20,80})$/.exec(String(req.path || req.url || '').split('?')[0]);
      if (req.method === 'GET' && dl) return await serveDownload({ ds, db, oauth }, dl[1], res, json);
      if (req.method !== 'POST') return json(405, { error: 'Use POST (stateless MCP over HTTP).' });
      const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
      if (!m || !looksLikeToken(m[1])) return unauthorized('Missing or invalid token. Sign in from your AI tool, or create a personal token at the AI Library → Connect AI Tools page.');
      const hash = hashToken(m[1]);
      const tokenRef = db.collection('mcpTokens').doc(hash);
      const tokenDoc = (await tokenRef.get()).data() || null;
      const userDoc = tokenDoc?.uid ? ((await db.collection('users').doc(tokenDoc.uid).get()).data() || null) : null;
      const verdict = checkToken(tokenDoc, userDoc, Date.now());
      if (!verdict.ok) return unauthorized(`Token not accepted: ${verdict.reason}.`);
      if (tokenDoc.kind === 'oauth' && !(oauth && await oauth.grantActive(tokenDoc.grantId))) return unauthorized('Token not accepted: sign-in was revoked or expired.');
      try { await enforceRateLimit(tokenDoc.uid, 'mcpRequest'); }
      catch { return json(429, { error: 'Too many requests. Try again in a minute.' }); }
      // lastUsedAt at most once an hour (no write on every call)
      const last = tokenDoc.lastUsedAt?.toMillis ? tokenDoc.lastUsedAt.toMillis() : 0;
      if (Date.now() - last > 3600e3) tokenRef.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch(() => {});

      const server = buildServer(ds, { uid: tokenDoc.uid, email: tokenDoc.email, tokenHash: hash, grantId: tokenDoc.kind === 'oauth' ? tokenDoc.grantId : null }, origin);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('skillsMcp error', e?.message);
      json(500, { error: 'Internal error.' });
    }
  };
}

module.exports = { makeHandler, buildServer, serveDownload };
