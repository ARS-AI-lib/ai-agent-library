// Remote MCP server for the AI Agent Library (2026-12-09): lets an employee's AI tool search and install
// Library skills. Stateless Streamable HTTP, Bearer = personal access token (tokenRules.js).
// The data layer is injected (`ds`) so the intranet version can swap it without touching the tools.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { hashToken, looksLikeToken, checkToken } = require('./tokenRules');
const { TARGET_KEYS, inspectSkillPackage, installInstructions, isInstallable, markerFile } = require('./installRules');

const text = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: msg }] });

function buildServer(ds, user) {
  const server = new McpServer({ name: 'ai-agent-library', version: '1.0.0' });

  server.registerTool('search_skills', {
    description: 'Search the company AI Agent Library for skills that can be installed. Returns only installable skills.',
    inputSchema: { query: z.string().min(1).max(200).describe('What the skill should do, in any language'), limit: z.number().int().min(1).max(20).optional() },
  }, async ({ query, limit }) => {
    const rows = await ds.searchSkills(query, limit || 10);
    return text(rows.length ? rows : 'No installable skill matches. Try other words.');
  });

  server.registerTool('get_skill', {
    description: 'Details of one library skill and whether it can be installed.',
    inputSchema: { id: z.string().min(1).max(200) },
  }, async ({ id }) => {
    const row = await ds.getSkill(id);
    return row ? text(row) : fail('Skill not found.');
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
    await ds.recordInstall(id, user, version).catch(() => {});
    return text({
      libraryName: agent.agentName, skillName: pkg.name, folderName: pkg.name, version, tool,
      instructions: installInstructions({ tool, name: pkg.name, agentId: id, files }), files,
    });
  });

  return server;
}

/** Express-style (req, res) handler. deps: { db, FieldValue, enforceRateLimit, ds } */
function makeHandler({ db, FieldValue, enforceRateLimit, ds }) {
  return async (req, res) => {
    const json = (code, body) => { if (!res.headersSent) res.status(code).json(body); };
    try {
      if (req.method !== 'POST') return json(405, { error: 'Use POST (stateless MCP over HTTP).' });
      const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
      if (!m || !looksLikeToken(m[1])) return json(401, { error: 'Missing or invalid token. Create one at the AI Library → Connect AI Tools page.' });
      const hash = hashToken(m[1]);
      const tokenRef = db.collection('mcpTokens').doc(hash);
      const tokenDoc = (await tokenRef.get()).data() || null;
      const userDoc = tokenDoc?.uid ? ((await db.collection('users').doc(tokenDoc.uid).get()).data() || null) : null;
      const verdict = checkToken(tokenDoc, userDoc, Date.now());
      if (!verdict.ok) return json(401, { error: `Token not accepted: ${verdict.reason}.` });
      try { await enforceRateLimit(tokenDoc.uid, 'mcpRequest'); }
      catch { return json(429, { error: 'Too many requests. Try again in a minute.' }); }
      // lastUsedAt at most once an hour (no write on every call)
      const last = tokenDoc.lastUsedAt?.toMillis ? tokenDoc.lastUsedAt.toMillis() : 0;
      if (Date.now() - last > 3600e3) tokenRef.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch(() => {});

      const server = buildServer(ds, { uid: tokenDoc.uid, email: tokenDoc.email });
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

module.exports = { makeHandler, buildServer };
