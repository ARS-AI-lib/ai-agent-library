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
eq(T.TOKEN_DAYS, 90, 'token lifetime is 90 days (user decision 2026-12-10)');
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

// ── search ranking (hybrid) + update status
const R = require('./skillsMcp/searchRules');
const rowsS = [
  { id: 'tc', a: { agentName: 'Test Case Generator', description: 'writes test cases from requirements' } },
  { id: 'fg', a: { agentName: 'Figma Use', description: 'design in figma' } },
  { id: 'rn', a: { agentName: 'Release Note Writer', description: 'summarise a release' } },
];
eq(R.lexicalRank(rowsS, 'test case'), ['tc'], 'keyword arm: only literal matches, best first');
eq(R.lexicalRank(rowsS, 'เขียนเทสเคส'), [], 'keyword arm finds nothing for a Thai question');
const vecs = new Map([['tc', [1, 0]], ['fg', [0, 1]], ['rn', [0.2, 0.9]]]);
eq(R.semanticRank([0.9, 0.1], vecs, ['tc', 'fg', 'rn']), ['tc', 'rn', 'fg'], 'embedding arm ranks by cosine');
eq(R.semanticRank([1, 0], vecs, ['tc', 'zz']), ['tc'], 'items without a vector are skipped');
eq(R.fuse([['a', 'b'], ['b', 'c']], 5), ['b', 'a', 'c'], 'fusion: a hit in both arms floats up');
eq(R.fuse([[], ['x', 'y']], 1), ['x'], 'fusion: semantic-only hits still come back (Thai → English), capped by limit');
eq(R.fuse([[], []], 5), [], 'fusion: nothing → nothing');
const baseS = { approvalStatus: 'approved', archived: false, endpointFile: { name: 'x.zip', storagePath: 'p', skillPackage: { ok: true, name: 'x' } } };
const up = (v) => I.updateStatus({ ...baseS, endpointFileVersion: v }, 2);
eq([up(3).status, up(2).status, up(undefined).status, I.updateStatus(null, 1).status], ['update-available', 'up-to-date', 'up-to-date', 'not-found'], 'updateStatus: newer / same / missing version / gone');
eq(I.updateStatus({ ...baseS, archived: true, endpointFileVersion: 4 }, 1), { status: 'unavailable', reason: 'archived', latestVersion: 4 }, 'updateStatus: a skill that is no longer installable says why');

// ── creator notice
const N = require('./skillsMcp/packageNotice');
eq(['no SKILL.md in the package', 'more than one skill in the package (several SKILL.md at the same level)', 'SKILL.md has no frontmatter (--- name / description ---)', 'SKILL.md frontmatter has no name', 'the package has more than 300 files', 'the package is larger than 5 MB when unpacked', 'something new'].map((r) => /SKILL\.md|หลาย|frontmatter|ใหญ่เกิน|something new/.test(N.describeReason(r).why)), [true, true, true, true, true, true, true], 'every package reason maps to plain Thai (unknown ones pass through)');
const nt = N.renderNotice({ displayName: 'Anurak T', items: [{ id: 'x1', name: 'Doc Keeper', reason: 'the package has more than 300 files' }, { id: 'x2', name: 'smoke-gen', reason: 'SKILL.md has no frontmatter (--- name / description ---)' }], origin: 'https://lib' });
eq([/2 รายการ/.test(nt.subject), /Doc Keeper/.test(nt.text), /smoke-gen/.test(nt.text), nt.link, /Manage Endpoint File/.test(nt.html), nt.cardLines.length], [true, true, true, 'https://lib/?agent=x1', true, 4], 'notice lists each item with its reason and fix, links to the first item');

// ── expiry reminders
const X = require('./skillsMcp/tokenExpiry');
const { runExpiryAlerts } = require('./skillsMcp/expiryRun');
const DAYMS = 864e5;
const tk = (daysFromNow, extra = {}) => ({ uid: 'u', email: 'a@arise.tech', label: 'Laptop', hint: 'ab12', expiresAt: ts(now + daysFromNow * DAYMS), revokedAt: null, ...extra });
eq([X.dueStage(tk(30), now), X.dueStage(tk(8), now)], [null, null], 'no reminder before 7 days');
eq([X.dueStage(tk(7), now)?.key, X.dueStage(tk(5), now)?.left, X.dueStage(tk(1), now)?.key, X.dueStage(tk(0.4), now)?.key], ['d7', 5, 'd1', 'd1'], 'd7 at 7 days, d1 at 1 day');
eq([X.dueStage(tk(5, { expiryNotices: { d7: 1 } }), now), X.dueStage(tk(1, { expiryNotices: { d7: 1 } }), now)?.key, X.dueStage(tk(1, { expiryNotices: { d7: 1, d1: 1 } }), now)], [null, 'd1', null], 'each stage is sent once');
eq([X.dueStage(tk(-1), now), X.dueStage(tk(3, { revokedAt: ts(now) }), now), X.dueStage(null, now)], [null, null, null], 'expired / revoked / missing → nothing');
eq([X.stampsFor('d1'), X.stampsFor('d7')], [['d7', 'd1'], ['d7']], 'sending d1 also closes d7');
const note = X.renderExpiry({ displayName: 'Tinnapat P', label: 'Laptop', hint: 'ab12', left: 5, expiresMs: now + 5 * DAYMS, connectUrl: 'https://lib/connect' });
eq([/5 วัน/.test(note.subject), /Renew/.test(note.text), note.link, /ต่ออายุ Token/.test(note.html), note.cardLines.length], [true, true, 'https://lib/connect', true, 2], 'message: when, what happens, link, button');
eq(/ภายในพรุ่งนี้/.test(X.renderExpiry({ displayName: '', label: 'x', hint: 'y', left: 1, expiresMs: now + DAYMS, connectUrl: 'u' }).subject), true, 'day-before wording');
const runnerTest = (async () => {
  const docs = [
    { id: 't1', data: tk(5), updates: [] }, { id: 't2', data: tk(40), updates: [] }, { id: 't3', data: tk(1, { uid: 'gone' }), updates: [] },
  ];
  const added = []; const sent = [];
  const fdb = { collection: (c) => ({
    where: () => ({ where: () => ({ get: async () => ({ size: 2, docs: docs.filter((d) => d.id !== 't2').map((d) => ({ data: () => d.data, ref: { update: async (u) => { d.updates.push(u); } } })) }) }) }),
    doc: (id) => ({ get: async () => ({ data: () => (c === 'users' && id === 'u' ? { role: 'user', displayName: 'Tinnapat P' } : undefined) }) }),
    add: async (o) => { added.push([c, o.kind || o.type]); },
  }) };
  const r = await runExpiryAlerts({ db: fdb, FieldValue: { serverTimestamp: () => 'TS' }, sendMail: async (_d, m) => { sent.push(m.to); return { status: 'sent', provider: 'x' }; }, origin: 'https://lib', nowMs: now });
  eq([r.notified, r.skipped, sent, docs[0].updates.length, docs[2].updates.length], [1, 1, [['a@arise.tech']], 1, 0], 'runner: reminds the active owner once, skips a removed account');
  eq(added.map((a) => a.join(':')), ['inboxMessages:mcp-token-expiry', 'mailLog:mcp.tokenExpiring'], 'runner: inbox message + mail log');
})();

// ── installable (the stored upload-time check decides)
const pkgOk = { ok: true, name: 'meeting-summarizer' };
const base = { approvalStatus: 'approved', archived: false, agentName: 'Meeting Summarizer', endpointFile: { name: 'x.zip', storagePath: 'p/x.zip', skillPackage: pkgOk } };
eq(I.isInstallable(base), { ok: true, ext: 'zip', name: 'meeting-summarizer' }, 'approved zip with a checked package is installable');
eq(I.isInstallable({ ...base, endpointFile: { name: 'SKILL.md', storagePath: 'p', skillPackage: pkgOk } }).ok, true, 'md is installable');
eq([I.isInstallable({ ...base, approvalStatus: 'pending' }).ok, I.isInstallable({ ...base, archived: true }).ok, I.isInstallable({ ...base, endpointFile: undefined }).ok, I.isInstallable({ ...base, endpointFile: { name: 'a.pdf', storagePath: 'p' } }).ok, I.isInstallable(null).ok], [false, false, false, false, false], 'pending / archived / no file / pdf / missing are not installable');
eq(I.isInstallable({ ...base, endpointFile: { name: 'x.zip', storagePath: 'p' } }).reason, 'the package has not been checked yet', 'unchecked package is not installable');
eq(/no SKILL.md/.test(I.isInstallable({ ...base, endpointFile: { name: 'x.zip', storagePath: 'p', skillPackage: { ok: false, reason: 'no SKILL.md in the package' } } }).reason), true, 'bad package reason is passed on');

// ── names + frontmatter
eq([I.skillName('cc-figma-tokens'), I.skillName('AutoSpec'), I.skillName('qse-testcase-reviewer-v2.5.0'), I.skillName('สรุปประชุม')], ['cc-figma-tokens', 'autospec', 'qse-testcase-reviewer-v2-5-0', ''], 'skill name is lowercase [a-z0-9-]');
const fm = (n, d) => `---\nname: ${n}\ndescription: ${d}\n---\n# body`;
eq(I.parseFrontmatter(fm('"x-y"', 'does x')), { name: 'x-y', description: 'does x' }, 'frontmatter name/description (quotes removed)');
eq(I.parseFrontmatter('---\nname: x\ndescription: >\n  folded line one\n  two\n---\n').description, 'folded line one two', 'folded description');
eq(I.parseFrontmatter('# no frontmatter'), null, 'no frontmatter → null');

// ── package inspection, shapes taken from the prod scan (2026-12-09)
const P = (entries, ext = 'zip') => I.inspectSkillPackage(Buffer.from(ext === 'zip' ? zipSync(entries) : entries), ext);
const zip = zipSync({ 'figma-use/SKILL.md': strToU8(fm('figma-use', 'Figma ✓')), 'figma-use/scripts/a.js': strToU8('1'), 'figma-use/img.bin': new Uint8Array([0xff, 0xfe, 0x00, 0x80]), '__MACOSX/x': strToU8('junk') });
const one = I.inspectSkillPackage(Buffer.from(zip), 'zip');
eq([one.ok, one.name, one.files.map((f) => f.path)], [true, 'figma-use', ['SKILL.md', 'img.bin', 'scripts/a.js']], 'top folder re-rooted, macOS junk skipped');
eq([one.files[1].encoding, one.files[2].encoding], ['base64', 'utf8'], 'binary as base64, text as utf8');
const deep = P({ '.claude/skills/tshirt-sizing/SKILL.md': strToU8(fm('tshirt-sizing', 'size')), '.claude/skills/tshirt-sizing/ref/a.md': strToU8('a'), 'README.md': strToU8('r') });
eq([deep.ok, deep.name, deep.files.map((f) => f.path)], [true, 'tshirt-sizing', ['SKILL.md', 'ref/a.md']], 'nested .claude/skills/<x>/SKILL.md is the root; files outside it are dropped');
const snap = P({ 'rus/SKILL.md': strToU8(fm('resolving-user-story', 'r')), 'rus/Evaluation/skill-snapshot/SKILL.md': strToU8(fm('resolving-user-story', 'old')) });
eq([snap.ok, snap.files.map((f) => f.path)], [true, ['SKILL.md', 'Evaluation/skill-snapshot/SKILL.md']], 'shallowest SKILL.md wins; a deeper snapshot stays a plain file');
eq(/more than one skill/.test(P({ 'sprint-planner-skill/SKILL.md': strToU8(fm('a', 'a')), 'sp-build/SKILL.md': strToU8(fm('b', 'b')) }).reason), true, 'two SKILL.md at the same level → not ok');
eq(P({ 'Skill/skill.md': strToU8(fm('handover-service', 'h')) }).files?.[0].path, 'SKILL.md', 'lowercase skill.md accepted and renamed');
eq(P({ 'lib/a.js': strToU8('1') }).reason, 'no SKILL.md in the package', 'zip without SKILL.md → not ok');
eq(P(Buffer.from('# Review testcase'), 'md').reason, 'SKILL.md has no frontmatter (--- name / description ---)', '.md without frontmatter → not ok');
eq(P(Buffer.from('---\nname: x\n---\n'), 'md').reason, 'SKILL.md frontmatter has no description', 'missing description → not ok');
eq(P(Buffer.from(fm('strict-answer', 's')), 'md').files.map((f) => f.path), ['SKILL.md'], '.md upload becomes SKILL.md');
eq(I.inspectSkillPackage(Buffer.from('x'), 'pdf').ok, false, 'pdf is not a package');
eq(/unsafe/.test(P({ '../evil.sh': strToU8('x') }).reason), true, '.. path refused');
eq(/unsafe/.test(P({ '/etc/passwd': strToU8('x') }).reason), true, 'absolute path refused');
eq(/5 MB/.test(P({ 'big.txt': new Uint8Array(6 * 1024 * 1024) }).reason), true, 'unpacked size cap');
eq(/empty/.test(P({}).reason), true, 'empty zip refused');
const junky = { 'r/SKILL.md': strToU8(fm('r', 'r')) };
for (let k = 0; k < 400; k += 1) junky[`__MACOSX/r/._f${k}`] = strToU8('j');
eq(P(junky).ok, true, '__MACOSX junk does not count toward the file cap');
eq(I.packageSummary(one), { ok: true, name: 'figma-use' }, 'summary stored on endpointFile has no contents');
eq(I.safeRelPath('a/b.txt'), 'a/b.txt', 'safeRelPath ok');
eq([I.safeRelPath('a\\b'), I.safeRelPath('a//b'), I.safeRelPath('C:/x')], [null, null, null], 'safeRelPath refuses odd paths');
const ins = I.installInstructions({ tool: 'claude-code', name: 's', agentId: 'a1', files: [1, 2] });
eq([/~\/\.claude\/skills\/s\//.test(ins), /Do NOT run/.test(ins), /\.ailib\.json/.test(ins), /"a1"/.test(ins)], [true, true, true, true], 'claude-code instructions: folder, never execute, marker check');
eq([/ask the user which folder/i.test(I.installInstructions({ tool: 'hermes', name: 's', agentId: 'a', files: [1] })), /confirm/.test(I.installInstructions({ tool: 'codex', name: 's', agentId: 'a', files: [1] }))], [true, true], 'hermes asks for a folder; codex asks to confirm');
eq(JSON.parse(I.markerFile('a1', 3).content), { source: 'ai-agent-library', agentId: 'a1', version: 3 }, 'marker file content');

// ── protocol, end to end through the real handler on a local port
const tokenDoc = { uid: 'u1', email: 'a@arise.tech', expiresAt: ts(now + 1e9), revokedAt: null, lastUsedAt: ts(now) };
const hash = T.hashToken(tok);
const db = { collection: (c) => ({ doc: (id) => ({
  get: async () => ({ data: () => (c === 'mcpTokens' && id === hash ? tokenDoc : c === 'users' && id === 'u1' ? { role: 'user', email: 'a@arise.tech' } : undefined) }),
  update: async () => {},
}) }) };
const installed = [];
const ds = {
  searchSkills: async (q, _l, f) => (q.includes('meeting') ? [{ id: 'a1', name: 'Meeting Summarizer', installable: true, endpoint: '' }, { id: 'n1', name: 'Deck Maker', installable: false, notInstallableBecause: 'no file', endpoint: 'https://example.com/app' }, { id: 'n2', name: 'Slide Helper', installable: false, notInstallableBecause: 'no file', endpoint: '' }].filter((r) => !f?.installableOnly || r.installable) : []),
  libraryOverview: async (c) => ({ total: 3, category: c || null }),
  getSkill: async (id) => (id === 'a1' ? { id, name: 'Meeting Summarizer', installable: true } : null),
  getAgent: async (id) => (id === 'a1' ? base : id === 'p1' ? { ...base, approvalStatus: 'pending' } : id === 'u1' ? { ...base, endpointFileVersion: 3 } : null),
  readFile: async (p) => Buffer.from(p === 'big' ? bigZip : zip),
  recordInstall: async (id, u, v) => { installed.push([id, u.uid, v]); },
  createDownloadTicket: async (agentId, uid, _ttl, tokenHash) => { const t = `dl_${'t'.repeat(30)}${tickets.size}`; tickets.set(t, { agentId, uid, tokenHash, used: false }); return t; },
  consumeDownloadTicket: async (t) => { const d = tickets.get(t); if (!d) return { error: 'unknown link' }; if (d.used) return { error: 'already used', uid: d.uid, agentId: d.agentId }; d.used = true; return d; },
  recordEvents: async (ids, uid, kind) => { if (failEvents) throw new Error('boom'); events.push([ids, uid, kind]); },
  createOrReuseInstallRequest: async ({ agentId, user, clientName, tool }) => {
    for (const [rid, r] of requests) if (r.uid === user.uid && r.agentId === agentId && r.status === 'pending') return { requestId: rid, reused: true, expiresAt: r.expiresAt };
    const rid = `ir_${'r'.repeat(30)}${requests.size}`;
    const r = { agentId, uid: user.uid, clientName, tool, status: 'pending', expiresAt: Date.now() + 9e5 };
    requests.set(rid, r);
    return { requestId: rid, reused: false, expiresAt: r.expiresAt };
  },
  getInstallRequest: async (rid) => requests.get(rid) || null,
  audit: async (row) => { if (failAudit) throw new Error('boom'); audits.push(row); },
};
const requests = new Map();
const audits = [];
let failAudit = false;
const events = [];
let failEvents = false;
const tickets = new Map();
const bigFiles = { 'big/SKILL.md': strToU8(fm('big-skill', 'b')) };
for (let k = 0; k < 30; k += 1) bigFiles[`big/ref/${k}.md`] = strToU8('x'.repeat(2000));
const bigZip = zipSync(bigFiles);
const origGetAgent = ds.getAgent;
ds.getAgent = async (id) => (id === 'b1' ? { ...base, endpointFile: { ...base.endpointFile, storagePath: 'big' } } : origGetAgent(id));
let limited = false;
const handler = makeHandler({ db, FieldValue: { serverTimestamp: () => 0 }, enforceRateLimit: async () => { if (limited) throw new Error('x'); }, ds, origin: 'https://lib.test' });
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
  await runnerTest;
  const port = server.address().port;
  const A = `Bearer ${tok}`;
  eq((await call(port, rpc(1, 'tools/list', {}))).code, 401, 'no token → 401');
  eq((await call(port, rpc(1, 'tools/list', {}), 'Bearer ailib_' + 'x'.repeat(43))).code, 401, 'unknown token → 401');
  eq((await call(port, null, A, 'GET')).code, 405, 'GET → 405 (stateless)');
  const list = dataOf(await call(port, rpc(1, 'tools/list', {}), A));
  eq(list.result.tools.map((t) => t.name).sort(), ['check_updates', 'get_install_files', 'get_skill', 'install_skill', 'library_overview', 'search_skills'], 'exposes exactly the six tools');
  const s = dataOf(await call(port, rpc(2, 'tools/call', { name: 'search_skills', arguments: { query: 'meeting notes' } }), A));
  const found = JSON.parse(s.result.content[0].text).results;
  eq(found[0].id, 'a1', 'search_skills finds the skill');
  eq(found[0].link, undefined, 'installable item has no link');
  eq(found[1].link, 'https://example.com/app', 'not installable + URL endpoint → that link');
  eq(/\/\?agent=n2$/.test(found[2].link), true, 'not installable, no endpoint → Library page link');
  eq(found.some((r) => 'endpoint' in r), false, 'raw endpoint field never leaks');
  const f2 = dataOf(await call(port, rpc(3, 'tools/call', { name: 'search_skills', arguments: { query: 'meeting', installableOnly: true } }), A));
  eq(JSON.parse(f2.result.content[0].text).results.length, 1, 'filters are passed to the data source');
  const ov = dataOf(await call(port, rpc(4, 'tools/call', { name: 'library_overview', arguments: { category: 'X' } }), A));
  eq(JSON.parse(ov.result.content[0].text).category, 'X', 'library_overview calls the data source');
  const g = dataOf(await call(port, rpc(3, 'tools/call', { name: 'get_skill', arguments: { id: 'nope' } }), A));
  eq(g.result.isError, true, 'get_skill unknown → tool error');
  const callTool = async (id, name, args) => dataOf(await call(port, rpc(id, 'tools/call', { name, arguments: args }), A));
  const parse = (r) => JSON.parse(r.result.content[0].text);
  // ── step-up flow (2026-12-17): install_skill only opens a request; files come after the user approves in the browser
  const req1 = parse(await callTool(4, 'install_skill', { id: 'a1', tool: 'claude-code' }));
  eq([/^ir_/.test(req1.requestId), req1.approveUrl === `https://lib.test/install/approve?r=${req1.requestId}`, req1.skill.libraryName, req1.skill.skillName], [true, true, 'Meeting Summarizer', 'figma-use'], 'install_skill returns a request id + approve URL');
  eq([req1.download, req1.files, req1.fileCount, tickets.size, installed.length], [undefined, undefined, undefined, 0, 0], 'no files, link or ticket before approval; nothing recorded as adoption yet');
  const req1b = parse(await callTool(40, 'install_skill', { id: 'a1', tool: 'claude-code' }));
  eq([req1b.requestId === req1.requestId, audits.filter((x) => x.action === 'install_request').length], [true, 1], 'a second install_skill reuses the pending request (one audit row)');
  const early = await callTool(41, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' });
  eq([early.result.isError, /install\/approve/.test(early.result.content[0].text)], [true, true], 'get_install_files before approval is refused and points at the approve URL');
  requests.get(req1.requestId).status = 'approved';
  const out = parse(await callTool(42, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' }));
  eq([out.folderName, out.skillName, out.libraryName, out.files.map((f) => f.path)], ['figma-use', 'figma-use', 'Meeting Summarizer', ['SKILL.md', 'img.bin', 'scripts/a.js', '.ailib.json']], 'after approval: folder = SKILL.md name, files + marker');
  eq([/^https:\/\/lib\.test\/mcp\/download\/dl_/.test(out.download.url), out.download.singleUse, /curl -fsSL/.test(out.instructions), /unzip -o -q/.test(out.instructions)], [true, true, true, true], 'after approval: a one-time link + shell steps');
  requests.get(req1.requestId).uid = 'someone-else';
  eq((await callTool(43, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' })).result.isError, true, "another user's request id yields nothing");
  requests.get(req1.requestId).uid = 'u1';
  requests.get(req1.requestId).status = 'denied';
  eq((await callTool(44, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' })).result.isError, true, 'a denied request yields nothing');
  requests.get(req1.requestId).status = 'approved';
  requests.get(req1.requestId).expiresAt = Date.now() - 1;
  eq((await callTool(45, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' })).result.isError, true, 'an expired request yields nothing');
  requests.get(req1.requestId).expiresAt = Date.now() + 9e5;
  eq((await callTool(46, 'get_install_files', { requestId: 'ir_nope', tool: 'claude-code' })).result.isError, true, 'an unknown request id yields nothing');
  const path = new URL(out.download.url).pathname;
  const get = (p) => new Promise((resolve) => { http.get({ port, path: p }, (r) => { const ch = []; r.on('data', (c) => ch.push(c)); r.on('end', () => resolve({ code: r.statusCode, type: r.headers['content-type'], body: Buffer.concat(ch) })); }); });
  const dl1 = await get(path);
  const { unzipSync } = require('fflate');
  eq([dl1.code, dl1.type, Object.keys(unzipSync(new Uint8Array(dl1.body))).sort()], [200, 'application/zip', ['.ailib.json', 'SKILL.md', 'img.bin', 'scripts/a.js']], 'link serves the re-rooted zip with the marker (no token needed)');
  eq(audits.filter((x) => x.action === 'download').map((x) => [x.uid, x.agentId]), [['u1', 'a1']], 'a successful download is audited');
  eq((await get(path)).code, 410, 'the same link cannot be used twice');
  eq((await get('/mcp/download/dl_' + 'z'.repeat(30))).code, 410, 'unknown link → 410');
  eq(audits.filter((x) => x.action === 'download_refused').map((x) => [x.uid || null, x.agentId || null, x.result]), [['u1', 'a1', 'already used'], [null, null, 'unknown link']], 'a reused and an unknown link are audited as refused (uid/skill kept when the ticket exists)');
  eq(audits.filter((x) => x.action === 'install_files' && x.outcome === 'ok').map((x) => [x.uid, x.agentId, x.requestId === req1.requestId]), [['u1', 'a1', true]], 'every file hand-over (ticket issued) is audited');
  // A link is re-checked when used: revoking the token that asked for it (or removing the account) kills it.
  const out2 = parse(await callTool(47, 'get_install_files', { requestId: req1.requestId, tool: 'claude-code' }));
  tokenDoc.revokedAt = ts(now);
  eq((await get(new URL(out2.download.url).pathname)).code, 403, 'link stops working when its token is revoked');
  eq(audits.filter((x) => x.action === 'download_refused').length, 3, 'a download refused because the token was revoked is audited too');
  tokenDoc.revokedAt = null;
  const reqBig = parse(await callTool(48, 'install_skill', { id: 'b1', tool: 'claude-code' }));
  requests.get(reqBig.requestId).status = 'approved';
  const big = parse(await callTool(9, 'get_install_files', { requestId: reqBig.requestId, tool: 'claude-code' }));
  eq([big.files, big.fileCount, /too large to send inline/.test(big.instructions)], [undefined, 32, true], 'a large package is link-only (no inline files)');
  const n = dataOf(await call(port, rpc(5, 'tools/call', { name: 'install_skill', arguments: { id: 'p1', tool: 'claude-code' } }), A));
  eq([n.result.isError, [...requests.values()].some((r) => r.agentId === 'p1')], [true, false], 'a pending skill cannot be installed and no request is created');
  const badTool = dataOf(await call(port, rpc(6, 'tools/call', { name: 'install_skill', arguments: { id: 'a1', tool: 'vim' } }), A));
  eq(!!(badTool.error || badTool.result?.isError), true, 'unknown tool name is rejected');
  const cu = JSON.parse(dataOf(await call(port, rpc(11, 'tools/call', { name: 'check_updates', arguments: { installed: [{ agentId: 'a1', version: 1 }, { agentId: 'u1', version: 1 }, { agentId: 'nope', version: 1 }, { agentId: 'p1', version: 1 }] } }), A)).result.content[0].text);
  eq([cu.skills.map((x) => x.status), /1 of 4/.test(cu.summary), /install_skill/.test(cu.next || '')], [['up-to-date', 'update-available', 'not-found', 'unavailable'], true, true], 'check_updates: per-skill status through the handler, tells the AI to ask before installing');
  // ── usage counting (2026-12-17): same counters as the web
  const text = (r) => JSON.parse(dataOf(r).result.content[0].text);
  events.length = 0;
  await call(port, rpc(20, 'tools/call', { name: 'search_skills', arguments: { query: 'meeting notes' } }), A);
  eq(events, [[['a1', 'n1', 'n2'], 'u1', 'search']], 'search records the returned ids as search');
  events.length = 0;
  await call(port, rpc(21, 'tools/call', { name: 'search_skills', arguments: { query: 'zzz unmatched' } }), A);
  eq(events, [], 'search with no rows records nothing');
  await call(port, rpc(22, 'tools/call', { name: 'get_skill', arguments: { id: 'a1' } }), A);
  eq(events, [[['a1'], 'u1', 'detail']], 'get_skill found records detail');
  events.length = 0;
  await call(port, rpc(23, 'tools/call', { name: 'get_skill', arguments: { id: 'nope' } }), A);
  eq(events, [], 'get_skill not found records nothing');
  await call(port, rpc(24, 'tools/call', { name: 'check_updates', arguments: { installed: [{ agentId: 'a1', version: 1 }, { agentId: 'u1', version: 1 }, { agentId: 'nope', version: 1 }, { agentId: 'p1', version: 1 }] } }), A);
  eq(events, [[['a1', 'u1', 'p1'], 'u1', 'detail']], 'check_updates records detail for existing skills only');
  events.length = 0;
  await call(port, rpc(25, 'tools/call', { name: 'install_skill', arguments: { id: 'a1', tool: 'claude-code' } }), A);
  eq([events, installed.length], [[], 0], 'install_skill is counted by neither recordEvents nor recordInstall (adoption is counted on approval)');
  // ── audit outcomes (2026-12-18)
  const last = () => audits[audits.length - 1];
  audits.length = 0;
  await callTool(70, 'search_skills', { query: 'zzz unmatched' });
  eq([last().action, last().outcome, last().result], ['search', 'fail', 'ไม่พบผลลัพธ์'], 'search with 0 results is a fail row');
  await callTool(71, 'search_skills', { query: 'meeting notes' });
  eq([last().outcome], ['ok'], 'search with results is ok');
  await callTool(72, 'get_skill', { id: 'nope' });
  eq([last().action, last().outcome, last().result], ['get', 'fail', 'not found'], 'get_skill not found is a fail row');
  await callTool(73, 'get_skill', { id: 'a1' });
  eq([last().outcome], ['ok'], 'get_skill found is ok');
  await callTool(74, 'install_skill', { id: 'p1', tool: 'claude-code' });
  eq([last().action, last().outcome, !!last().result, last().agentId], ['install_request', 'fail', true, 'p1'], 'install_skill on a non-installable skill logs a fail row with a reason');
  await callTool(75, 'install_skill', { id: 'u1', tool: 'claude-code' });
  eq([last().action, last().outcome], ['install_request', 'pending'], 'a new install request is pending');
  const reqO = [...requests.entries()].find(([, v]) => v.agentId === 'u1')[0];
  await callTool(76, 'get_install_files', { requestId: 'ir_nope', tool: 'claude-code' });
  eq([last().action, last().outcome, !!last().result], ['install_files', 'fail', true], 'get_install_files unknown request logs fail');
  await callTool(77, 'get_install_files', { requestId: reqO, tool: 'claude-code' });
  eq([last().outcome, last().requestId, last().agentId], ['fail', reqO, 'u1'], 'not approved yet logs fail with request + skill ids');
  requests.get(reqO).status = 'denied';
  await callTool(78, 'get_install_files', { requestId: reqO, tool: 'claude-code' });
  eq([last().outcome, last().result], ['fail', 'ผู้ใช้ปฏิเสธ'], 'denied logs fail');
  requests.get(reqO).status = 'approved'; requests.get(reqO).expiresAt = Date.now() - 1;
  await callTool(79, 'get_install_files', { requestId: reqO, tool: 'claude-code' });
  eq([last().outcome, last().result], ['fail', 'คำขอหมดอายุ'], 'expired logs fail');
  requests.get(reqO).expiresAt = Date.now() + 9e5;
  await callTool(80, 'get_install_files', { requestId: reqO, tool: 'claude-code' });
  eq([last().action, last().outcome], ['install_files', 'ok'], 'issued files log ok');
  requests.get(reqO).agentId = 'p1';
  await callTool(81, 'get_install_files', { requestId: reqO, tool: 'claude-code' });
  eq([last().outcome, /ติดตั้งไม่ได้/.test(last().result)], ['fail', true], 'skill no longer installable at hand-over logs fail');
  // ── audit (2026-12-17)
  audits.length = 0;
  await callTool(60, 'search_skills', { query: 'meeting notes' });
  await callTool(61, 'get_skill', { id: 'a1' });
  await callTool(62, 'check_updates', { installed: [{ agentId: 'a1', version: 1 }] });
  eq(audits.map((x) => [x.action, x.uid, x.clientName]), [['search', 'u1', 'AI tool'], ['get', 'u1', 'AI tool'], ['check_updates', 'u1', 'AI tool']], 'search / get / check_updates are audited with uid and client name');
  eq([audits[0].query, audits[1].agentId], ['meeting notes', 'a1'], 'audit keeps the search text and the skill id');
  failAudit = true;
  const aOk = await callTool(63, 'search_skills', { query: 'meeting notes' });
  const aInst = await callTool(64, 'install_skill', { id: 'a1', tool: 'claude-code' });
  eq([!!aOk.result.isError, !!aInst.result.isError], [false, false], 'an audit failure never fails a tool call');
  failAudit = false;
  failEvents = true;
  const okRes = await call(port, rpc(26, 'tools/call', { name: 'search_skills', arguments: { query: 'meeting notes' } }), A);
  eq([okRes.code, JSON.parse(dataOf(okRes).result.content[0].text).results[0].id], [200, 'a1'], 'counting failure does not fail the tool');
  failEvents = false;
  limited = true;
  eq((await call(port, rpc(7, 'tools/list', {}), A)).code, 429, 'rate limit → 429');
  tokenDoc.revokedAt = ts(now);
  limited = false;
  eq((await call(port, rpc(8, 'tools/list', {}), A)).code, 401, 'revoked token stops working at once');
  server.close();
  console.log(fails ? `\n${fails} failed` : '\n✓ all skills-mcp cases pass');
  process.exit(fails ? 1 : 0);
});
