// Guard the Library MCP server rules + protocol (2026-12-09).   node functions/verify-skills-mcp.cjs
const http = require('http');
const { zipSync, strToU8 } = require('fflate');
const T = require('./skillsMcp/tokenRules');
const I = require('./skillsMcp/installRules');
const { makeHandler } = require('./skillsMcp/handler');

let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  expected', JSON.stringify(b)); fails += 1; } };
const now = Date.now();
const ts = (n) => ({ toMillis: () => n });

// ── tokens
const tok = T.generateToken();
eq([tok.startsWith('ailib_'), T.looksLikeToken(tok), T.looksLikeToken('abc'), T.looksLikeToken(undefined)], [true, true, false, false], 'token shape');
eq([T.hashToken(tok).length, T.hashToken(tok) === T.hashToken(tok), T.hashToken(tok) === T.hashToken(tok + 'x')], [64, true, false], 'hash is sha256 hex and deterministic');
eq(T.TOKEN_DAYS, 30, 'token lifetime is 30 days (user decision)');
const good = { uid: 'u', email: 'a@arise.tech', expiresAt: ts(now + 1e6), revokedAt: null };
const user = { role: 'user', email: 'a@arise.tech' };
eq(T.checkToken(good, user, now), { ok: true }, 'valid token + user');
eq(T.checkToken(null, user, now).ok, false, 'unknown token');
eq(T.checkToken({ ...good, expiresAt: ts(now - 1) }, user, now).reason, 'token expired', 'expired');
eq(T.checkToken({ ...good, revokedAt: ts(now - 5) }, user, now).reason, 'token revoked', 'revoked');
eq(T.checkToken(good, null, now).reason, 'account has no access', 'user doc gone');
eq(T.checkToken(good, { email: 'a@arise.tech' }, now).reason, 'account has no access', 'user with no role');
eq(T.checkToken(good, { role: 'user', email: 'a@gmail.com' }, now).reason, 'account is not a company account', 'outside domain');
eq(T.checkToken(good, { role: 'user', email: 'a@arise.tech.evil.com' }, now).ok, false, 'lookalike domain');
eq(T.isCompanyEmail('X@INFINITASKT.com'), true, 'case-insensitive company email');
eq(T.cleanLabel('  \u0007 my laptop  '), 'my laptop', 'label cleaned');

// ── installable
const base = { approvalStatus: 'approved', archived: false, agentName: 'Meeting Summarizer', endpointFile: { name: 'x.zip', storagePath: 'p/x.zip' } };
eq(I.isInstallable(base).ok, true, 'approved zip is installable');
eq(I.isInstallable({ ...base, endpointFile: { name: 'SKILL.md', storagePath: 'p' } }).ok, true, 'md is installable');
eq([I.isInstallable({ ...base, approvalStatus: 'pending' }).ok, I.isInstallable({ ...base, archived: true }).ok, I.isInstallable({ ...base, endpointFile: undefined }).ok, I.isInstallable({ ...base, endpointFile: { name: 'a.pdf', storagePath: 'p' } }).ok, I.isInstallable(null).ok], [false, false, false, false, false], 'pending / archived / no file / pdf / missing are not installable');
eq(I.slugify('Meeting Summarizer!', 'guide_my_meeting_summarizer'), 'meeting-summarizer-arizer', 'slug has name + short id');
eq(I.slugify('สรุปประชุม', 'abc123'), 'skill-abc123', 'non-latin name falls back to "skill"');

// ── zip extraction
const zip = zipSync({ 'figma-use/SKILL.md': strToU8('# hi ✓'), 'figma-use/scripts/a.js': strToU8('1'), 'figma-use/img.bin': new Uint8Array([0xff, 0xfe, 0x00, 0x80]), '__MACOSX/x': strToU8('junk') });
const files = I.extractSkillFiles(Buffer.from(zip), 'zip');
eq(files.map((f) => f.path), ['SKILL.md', 'img.bin', 'scripts/a.js'], 'single top folder is stripped, macOS junk skipped');
eq([files[0].encoding, files[0].content, files[1].encoding], ['utf8', '# hi ✓', 'base64'], 'text as utf8, binary as base64');
eq(I.extractSkillFiles(Buffer.from('# md'), 'md'), [{ path: 'SKILL.md', content: '# md', encoding: 'utf8' }], 'md becomes SKILL.md');
const flat = I.extractSkillFiles(Buffer.from(zipSync({ 'SKILL.md': strToU8('a'), 'b.md': strToU8('b') })), 'zip');
eq(flat.map((f) => f.path), ['SKILL.md', 'b.md'], 'flat zip keeps paths');
const bad = (z) => { try { I.extractSkillFiles(Buffer.from(z), 'zip'); return 'accepted'; } catch (e) { return e.message; } };
eq(/unsafe/.test(bad(zipSync({ '../evil.sh': strToU8('x') }))), true, '.. path refused');
eq(/unsafe/.test(bad(zipSync({ '/etc/passwd': strToU8('x') }))), true, 'absolute path refused');
eq(/5 MB/.test(bad(zipSync({ 'big.txt': new Uint8Array(6 * 1024 * 1024) }))), true, 'unpacked size cap');
eq(/empty/.test(bad(zipSync({}))), true, 'empty zip refused');
eq(I.safeRelPath('a/b.txt'), 'a/b.txt', 'safeRelPath ok');
eq([I.safeRelPath('a\\b'), I.safeRelPath('a//b'), I.safeRelPath('C:/x')], [null, null, null], 'safeRelPath refuses odd paths');
const ins = I.installInstructions({ tool: 'claude-code', slug: 's', files: [1, 2] });
eq([/~\/\.claude\/skills\/s\//.test(ins), /Do NOT run/.test(ins)], [true, true], 'claude-code instructions: folder + never execute');
eq([/ask the user which folder/i.test(I.installInstructions({ tool: 'hermes', slug: 's', files: [1] })), /confirm/.test(I.installInstructions({ tool: 'codex', slug: 's', files: [1] }))], [true, true], 'hermes asks for a folder; codex asks to confirm');

// ── protocol, end to end through the real handler on a local port
const tokenDoc = { uid: 'u1', email: 'a@arise.tech', expiresAt: ts(now + 1e9), revokedAt: null, lastUsedAt: ts(now) };
const hash = T.hashToken(tok);
const db = { collection: (c) => ({ doc: (id) => ({
  get: async () => ({ data: () => (c === 'mcpTokens' && id === hash ? tokenDoc : c === 'users' && id === 'u1' ? { role: 'user', email: 'a@arise.tech' } : undefined) }),
  update: async () => {},
}) }) };
const installed = [];
const ds = {
  searchSkills: async (q) => (q.includes('meeting') ? [{ id: 'a1', name: 'Meeting Summarizer' }] : []),
  getSkill: async (id) => (id === 'a1' ? { id, name: 'Meeting Summarizer', installable: true } : null),
  getAgent: async (id) => (id === 'a1' ? base : id === 'p1' ? { ...base, approvalStatus: 'pending' } : null),
  readFile: async () => Buffer.from(zip),
  recordInstall: async (id, u) => { installed.push([id, u.uid]); },
};
let limited = false;
const handler = makeHandler({ db, FieldValue: { serverTimestamp: () => 0 }, enforceRateLimit: async () => { if (limited) throw new Error('x'); }, ds });
const server = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    req.body = b ? JSON.parse(b) : undefined;
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    handler(req, res);
  });
});
const call = (port, body, auth, method = 'POST') => new Promise((resolve) => {
  const r = http.request({ port, method, path: '/mcp', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(auth ? { authorization: auth } : {}) } }, (res) => {
    let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ code: res.statusCode, body: d }));
  });
  if (body) r.write(JSON.stringify(body)); r.end();
});
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const dataOf = (r) => { const m = /data: (.*)/.exec(r.body); return JSON.parse(m ? m[1] : r.body); };

server.listen(0, async () => {
  const port = server.address().port;
  const A = `Bearer ${tok}`;
  eq((await call(port, rpc(1, 'tools/list', {}))).code, 401, 'no token → 401');
  eq((await call(port, rpc(1, 'tools/list', {}), 'Bearer ailib_' + 'x'.repeat(43))).code, 401, 'unknown token → 401');
  eq((await call(port, null, A, 'GET')).code, 405, 'GET → 405 (stateless)');
  const list = dataOf(await call(port, rpc(1, 'tools/list', {}), A));
  eq(list.result.tools.map((t) => t.name).sort(), ['get_skill', 'install_skill', 'search_skills'], 'exposes exactly three tools');
  const s = dataOf(await call(port, rpc(2, 'tools/call', { name: 'search_skills', arguments: { query: 'meeting notes' } }), A));
  eq(JSON.parse(s.result.content[0].text)[0].id, 'a1', 'search_skills finds the skill');
  const g = dataOf(await call(port, rpc(3, 'tools/call', { name: 'get_skill', arguments: { id: 'nope' } }), A));
  eq(g.result.isError, true, 'get_skill unknown → tool error');
  const i = dataOf(await call(port, rpc(4, 'tools/call', { name: 'install_skill', arguments: { id: 'a1', tool: 'claude-code' } }), A));
  const out = JSON.parse(i.result.content[0].text);
  eq([out.folderName, out.files.map((f) => f.path)], ['meeting-summarizer-a1', ['SKILL.md', 'img.bin', 'scripts/a.js']], 'install_skill returns slug + files');
  eq(installed, [['a1', 'u1']], 'install is recorded once for the token owner');
  const n = dataOf(await call(port, rpc(5, 'tools/call', { name: 'install_skill', arguments: { id: 'p1', tool: 'claude-code' } }), A));
  eq([n.result.isError, installed.length], [true, 1], 'a pending skill cannot be installed and is not recorded');
  const badTool = dataOf(await call(port, rpc(6, 'tools/call', { name: 'install_skill', arguments: { id: 'a1', tool: 'vim' } }), A));
  eq(!!(badTool.error || badTool.result?.isError), true, 'unknown tool name is rejected');
  limited = true;
  eq((await call(port, rpc(7, 'tools/list', {}), A)).code, 429, 'rate limit → 429');
  tokenDoc.revokedAt = ts(now);
  limited = false;
  eq((await call(port, rpc(8, 'tools/list', {}), A)).code, 401, 'revoked token stops working at once');
  server.close();
  console.log(fails ? `\n${fails} failed` : '\n✓ all skills-mcp cases pass');
  process.exit(fails ? 1 : 0);
});
