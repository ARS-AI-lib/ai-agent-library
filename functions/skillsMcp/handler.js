// Remote MCP server for the AI Agent Library (2026-12-09): lets an employee's AI tool search and install
// Library skills. Stateless Streamable HTTP, Bearer = personal access token (tokenRules.js).
// The data layer is injected (`ds`) so the intranet version can swap it without touching the tools.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { hashToken, looksLikeToken, checkToken } = require('./tokenRules');
const OAuth = require('./oauthRules');
const { newRequestId, installGate, auditRow } = require('./stepUpRules');
const { TARGET_KEYS, inspectSkillPackage, installInstructions, isInstallable, safeAgentId, fileKey, sameFile, markerFile, zipPackage, inlineOk, updateStatus, DOWNLOAD_TTL_MS } = require('./installRules');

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

  // Audit (2026-12-17): who did what through which tool. Same rule as count(): awaited, never fails the call.
  const audit = async (action, extra) => {
    if (!ds.audit) return;
    try { await ds.audit(auditRow({ action, uid: user.uid, email: user.email, clientName: user.clientName, ...extra })); }
    catch (e) { console.error('mcp audit failed:', e?.message); }
  };

  // Not installable through MCP → say so and hand over a link (2026-12-17): the item's own URL endpoint, else its Library page.
  const withLink = (r) => {
    const { endpoint, ...rest } = r;
    if (r.installable) return rest;
    return { ...rest, link: /^https?:\/\//i.test(endpoint || '') ? endpoint : `${origin}/?agent=${encodeURIComponent(r.id)}` };
  };
  const LINK_NOTE = 'Only items with installable=true can go to install_skill. For installable=false tell the user it cannot be installed through MCP and give them its link.';

  server.registerTool('search_skills', {
    description: 'USE THIS FIRST for any question about which Agents/Skills the company AI Agent Library (ai-lib) has for a task, e.g. "which skill helps build a presentation". Searches all Pilot and Ready to Use items by meaning and keywords (Thai or English). Optional filters: category, approveArea, owner, type, status, installableOnly (valid values: library_overview). ' + LINK_NOTE,
    inputSchema: {
      query: z.string().min(1).max(200).describe('What the skill/agent should do, in any language'),
      limit: z.number().int().min(1).max(20).optional(),
      category: z.string().max(100).optional(), approveArea: z.string().max(100).optional(), owner: z.string().max(100).optional(),
      type: z.enum(['agent', 'skill', 'workflow']).optional(), status: z.enum(['pilot', 'ready', 'any']).optional(),
      installableOnly: z.boolean().optional(),
    },
  }, async ({ query, limit, ...filters }) => {
    const rows = (await ds.searchSkills(query, limit || 10, filters)).map(withLink);
    await count(rows.slice(0, 10).map((r) => r.id), 'search');
    const used = Object.keys(filters).filter((k) => filters[k] !== undefined);
    await audit('search', rows.length
      ? { query, outcome: 'ok', result: `${rows.length} found${used.length ? ` (filters: ${used.join(',')})` : ''}` }
      : { query, outcome: 'fail', result: 'ไม่พบผลลัพธ์' });
    return text(rows.length ? { note: LINK_NOTE, results: rows } : 'Nothing in the Library matches (only Pilot / Ready to Use items are searched). Try other words or fewer filters.');
  });

  server.registerTool('library_overview', {
    description: 'Counts of what the AI Agent Library offers (Pilot and Ready to Use items): total, by status, type, category and approve area, plus the valid filter values for search_skills. Use for "how many" / "which categories" questions. Optional category narrows the counts.',
    inputSchema: { category: z.string().max(100).optional() },
  }, async ({ category }) => {
    const o = await ds.libraryOverview(category);
    await audit('search', { query: '(library_overview)', outcome: 'ok', result: `${o.total} items` });
    return text(o);
  });

  server.registerTool('get_skill', {
    description: 'Details of one library skill and whether it can be installed.',
    inputSchema: { id: z.string().min(1).max(200) },
  }, async ({ id }) => {
    const row = await ds.getSkill(id);
    if (row) await count([id], 'detail');
    await audit('get', row ? { agentId: id, outcome: 'ok', result: 'found' } : { agentId: id, outcome: 'fail', result: 'not found' });
    return row ? text(withLink(row)) : fail('Skill not found.');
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
    await audit('check_updates', { outcome: 'ok', result: `${installed.length} checked` });
    const n = rows.filter((r) => r.status === 'update-available').length;
    return text({
      summary: n ? `${n} of ${rows.length} installed skill(s) have a newer version.` : 'Everything checked is up to date.',
      skills: rows,
      ...(n ? { next: 'Ask the user which skills to update, then call install_skill with the same agentId for each (the installed files are replaced).' } : {}),
    });
  });

  // Installing is a two-step flow (2026-12-17): install_skill opens a request the signed-in employee must approve in the
  // browser; get_install_files hands over the files only after that approval.
  server.registerTool('install_skill', {
    description: 'Start installing a library skill for the user. This does NOT return files yet: it returns an approval link the user must open and approve in their browser (company sign-in). After they confirm, call get_install_files with the returned requestId.',
    inputSchema: { id: z.string().min(1).max(200), tool: z.enum(TARGET_KEYS).describe('The AI tool the user is running') },
  }, async ({ id, tool }) => {
    if (!safeAgentId(id)) return fail('This skill cannot be installed: its Library id is not valid.');
    const agent = await ds.getAgent(id);
    const ok = isInstallable(agent);
    if (!ok.ok) { await audit('install_request', { agentId: id, outcome: 'fail', result: `ติดตั้งไม่ได้: ${ok.reason}` }); return fail(`This skill cannot be installed: ${ok.reason}.`); }
    let pkg;
    try { pkg = inspectSkillPackage(await ds.readFile(agent.endpointFile.storagePath), ok.ext); }
    catch (e) { await audit('install_request', { agentId: id, outcome: 'fail', result: 'อ่านแพ็กเกจไม่ได้' }); return fail(`The skill package could not be read: ${e.message}.`); }
    if (!pkg.ok) { await audit('install_request', { agentId: id, outcome: 'fail', result: `ติดตั้งไม่ได้: ${pkg.reason}` }); return fail(`This skill cannot be installed: ${pkg.reason}.`); }
    const version = agent.endpointFileVersion || 1;
    const r = await ds.createOrReuseInstallRequest({ agentId: id, fileKey: fileKey(agent), user, clientName: user.clientName, tool, newId: newRequestId });
    if (!r.reused) await audit('install_request', { agentId: id, requestId: r.requestId, outcome: 'pending', result: pkg.name });
    const approveUrl = `${origin}/install/approve?r=${r.requestId}`;
    return text({
      requestId: r.requestId, approveUrl, expiresInMinutes: Math.max(1, Math.round((r.expiresAt - Date.now()) / 60000)),
      skill: { libraryName: agent.agentName, skillName: pkg.name, version },
      instructions: `The user must approve this install in their browser first. Show them this link and ask them to open it, sign in with their company Google account and press "Allow install": ${approveUrl} . Wait until they tell you they approved, then call get_install_files with requestId "${r.requestId}" and tool "${tool}". Do not write any files before that.`,
    });
  });

  server.registerTool('get_install_files', {
    description: 'After the user approved the install (see install_skill), get the files of the skill and where to write them. Fails until the user has approved.',
    inputSchema: { requestId: z.string().min(1).max(100), tool: z.enum(TARGET_KEYS).describe('The AI tool the user is running') },
  }, async ({ requestId, tool }) => {
    const request = await ds.getInstallRequest(requestId);
    const mine = request && request.uid === user.uid ? request : null;
    const gate = installGate(mine, Date.now());
    const refuse = async (reason) => audit('install_files', { agentId: mine?.agentId, requestId, outcome: 'fail', result: reason });
    if (gate.state === 'missing') { await refuse('ไม่พบคำขอติดตั้ง'); return fail('Install request not found. Call install_skill first.'); }
    const approveUrl = `${origin}/install/approve?r=${requestId}`;
    if (gate.state === 'pending') { await refuse('ผู้ใช้ยังไม่กดยืนยัน'); return fail(`The user has not approved this install yet. Ask them to open ${approveUrl} and press "Allow install", then call get_install_files again.`); }
    if (gate.state === 'denied') { await refuse('ผู้ใช้ปฏิเสธ'); return fail('The user denied this install. Do not install it.'); }
    if (gate.state === 'expired') { await refuse('คำขอหมดอายุ'); return fail('This install request expired. Call install_skill again.'); }
    const agent = await ds.getAgent(mine.agentId);
    const ok = isInstallable(agent);
    if (!ok.ok) { await refuse(`ติดตั้งไม่ได้: ${ok.reason}`); return fail(`This skill cannot be installed: ${ok.reason}.`); }
    if (!sameFile(mine, agent)) { await refuse('ไฟล์ถูกเปลี่ยนหลังขอติดตั้ง'); return fail('The skill file changed after the user was asked. Call install_skill again so they can approve the new version.'); }
    let pkg;
    try { pkg = inspectSkillPackage(await ds.readFile(agent.endpointFile.storagePath), ok.ext); }
    catch (e) { await refuse('อ่านแพ็กเกจไม่ได้'); return fail(`The skill package could not be read: ${e.message}.`); }
    if (!pkg.ok) { await refuse(`ติดตั้งไม่ได้: ${pkg.reason}`); return fail(`This skill cannot be installed: ${pkg.reason}.`); }
    const version = agent.endpointFileVersion || 1;
    const files = [...pkg.files, markerFile(mine.agentId, version)];
    const ticket = await ds.createDownloadTicket(mine.agentId, user.uid, DOWNLOAD_TTL_MS, user.tokenHash, user.grantId, fileKey(agent));
    const url = `${origin}/mcp/download/${ticket}`;
    await audit('install_files', { agentId: mine.agentId, requestId, outcome: 'ok', result: `v${version}` });
    const inline = inlineOk(files);
    return text({
      libraryName: agent.agentName, skillName: pkg.name, folderName: pkg.name, version, tool,
      download: { url, format: 'zip', singleUse: true, expiresInMinutes: DOWNLOAD_TTL_MS / 60000 },
      instructions: installInstructions({ tool, name: pkg.name, agentId: mine.agentId, files, url }),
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
  if (t.error) {
    // A reused / expired / unknown link is worth a row too (uid + skill are kept when the ticket exists).
    if (ds.audit && t.uid) { try { await ds.audit(auditRow({ action: 'download_refused', uid: t.uid, agentId: t.agentId, outcome: 'fail', result: t.error })); } catch (e) { console.error('mcp audit failed:', e?.message); } }
    return json(410, { error: t.error });
  }
  const auditDl = async (action, result) => {
    if (!ds.audit) return;
    try { await ds.audit(auditRow({ action, uid: t.uid, agentId: t.agentId, outcome: action === 'download' ? 'ok' : 'fail', result })); } catch (e) { console.error('mcp audit failed:', e?.message); }
  };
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
  if (!verdict.ok) { await auditDl('download_refused', verdict.reason); return json(403, { error: `Download not allowed: ${verdict.reason}.` }); }
  const agent = await ds.getAgent(t.agentId);
  const ok = isInstallable(agent);
  if (!ok.ok) { await auditDl('download_refused', `ติดตั้งไม่ได้: ${ok.reason}`); return json(410, { error: `This skill cannot be installed: ${ok.reason}.` }); }
  if (!sameFile(t, agent)) { await auditDl('download_refused', 'ไฟล์ถูกเปลี่ยนหลังออกลิงก์'); return json(410, { error: 'The skill file changed after this link was made. Run install_skill again.' }); }
  const pkg = inspectSkillPackage(await ds.readFile(agent.endpointFile.storagePath), ok.ext);
  if (!pkg.ok) { await auditDl('download_refused', `ติดตั้งไม่ได้: ${pkg.reason}`); return json(410, { error: `This skill cannot be installed: ${pkg.reason}.` }); }
  const zip = zipPackage([...pkg.files, markerFile(t.agentId, agent.endpointFileVersion || 1)]);
  await auditDl('download', pkg.name);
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
    if (!(await oauth.allowRegistration(req.ip || String(req.headers['x-forwarded-for'] || '').split(',')[0]))) return json(429, { error: 'temporarily_unavailable' });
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

      // One request, one call: a JSON-RPC batch would run many tools for one unit of quota.
      if (Array.isArray(req.body)) return json(400, { error: 'Batched requests are not supported.' });

      const server = buildServer(ds, { uid: tokenDoc.uid, email: tokenDoc.email, tokenHash: hash, grantId: tokenDoc.kind === 'oauth' ? tokenDoc.grantId : null, clientName: tokenDoc.label || 'AI tool' }, origin);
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
