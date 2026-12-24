// Guard the MCP install step-up + audit rules (2026-12-17).   node functions/verify-mcp-stepup.cjs
const R = require('./skillsMcp/stepUpRules');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };

const NOW = Date.UTC(2026, 11, 17, 6, 0, 0);
const H = 3600e3;
const req = (o = {}) => ({ uid: 'u1', status: 'pending', expiresAt: NOW + 10 * 60e3, ...o });
const sec = (hoursAgo) => Math.floor((NOW - hoursAgo * H) / 1000);

// checkDecision
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'approve' }), { ok: true, status: 'approved' }, 'owner + fresh sign-in approves');
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'deny' }), { ok: true, status: 'denied' }, 'owner can deny');
eq(R.checkDecision({ request: req(), uid: 'u2', authTimeSec: sec(1), now: NOW, decision: 'approve' }).code, 'wrong-account', 'another account is refused');
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: sec(13), now: NOW, decision: 'approve' }).code, 'needs-recent-signin', 'sign-in 13 h ago needs re-auth');
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: sec(11), now: NOW, decision: 'approve' }).ok, true, 'sign-in 11 h ago is fine');
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: undefined, now: NOW, decision: 'approve' }).code, 'needs-recent-signin', 'missing auth_time needs re-auth');
eq(R.checkDecision({ request: req({ expiresAt: NOW - 1 }), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'approve' }).code, 'expired', 'expired request');
eq(R.checkDecision({ request: req({ status: 'approved' }), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'approve' }).code, 'not-pending', 'already decided');
eq(R.checkDecision({ request: null, uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'approve' }).code, 'not-found', 'no such request');
eq(R.checkDecision({ request: req(), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'maybe' }).code, 'bad-decision', 'unknown decision');
eq(R.checkDecision({ request: req({ expiresAt: { toMillis: () => NOW + 1000 } }), uid: 'u1', authTimeSec: sec(1), now: NOW, decision: 'approve' }).ok, true, 'Timestamp-like expiresAt accepted');

// installGate
eq(R.installGate(null, NOW).state, 'missing', 'gate: missing');
eq(R.installGate(req(), NOW).state, 'pending', 'gate: pending');
eq(R.installGate(req({ status: 'denied' }), NOW).state, 'denied', 'gate: denied');
eq(R.installGate(req({ status: 'approved', expiresAt: NOW - 1 }), NOW).state, 'expired', 'gate: approved but expired');
eq(R.installGate(req({ status: 'approved' }), NOW).state, 'approved', 'gate: approved and live');

// newRequestId
const id = R.newRequestId();
eq([/^ir_[A-Za-z0-9_-]{30,}$/.test(id), id === R.newRequestId()], [true, false], 'request ids are random');

// auditRow
let threw = false; try { R.auditRow({ action: 'nope', uid: 'u1' }); } catch { threw = true; }
eq(threw, true, 'unknown audit action throws');
const row = R.auditRow({ action: 'search', uid: 'u1', email: 'A@Arise.Tech', clientName: 'Claude Code', query: 'x'.repeat(500), secret: 'no' });
eq([row.query.length, row.email, 'secret' in row, 'agentId' in row, 'requestId' in row], [200, 'a@arise.tech', false, false, false], 'auditRow trims query, lowercases email, drops unknown + empty fields');
eq(R.AUDIT_ACTIONS, ['search', 'get', 'check_updates', 'install_request', 'install_approved', 'install_denied', 'install_files', 'download', 'download_refused'], 'the 9 audit actions');

// filterAuditRows
const rows = [
  { atMs: 1000, action: 'search', email: 'a@arise.tech', agentId: 'x' },
  { atMs: 3000, action: 'install_request', email: 'b@arise.tech', agentId: 'y' },
  { atMs: 2000, action: 'search', email: 'b@arise.tech', agentId: 'x' },
];
eq(R.filterAuditRows(rows, {}).map((r) => r.atMs), [3000, 2000, 1000], 'newest first');
eq(R.filterAuditRows(rows, { fromMs: 1500, toMs: 2500 }).map((r) => r.atMs), [2000], 'period filter');
eq(R.filterAuditRows(rows, { email: 'B@arise.tech' }).length, 2, 'email filter is case-insensitive');
eq(R.filterAuditRows(rows, { agentId: 'x', action: 'search' }).length, 2, 'agent + action filter');
eq(R.filterAuditRows(rows, { limit: 1 }).length, 1, 'limit honoured');
const many = Array.from({ length: 2600 }, (_, i) => ({ atMs: i, action: 'search', email: 'a@arise.tech' }));
eq(R.filterAuditRows(many, {}).length, 2600, 'no limit given: all rows up to the 5000 cap are kept (no silent 2000 cut)');

// HTTPS_CODE: every refusal code of checkDecision maps to an HttpsError code
eq(['not-found', 'wrong-account', 'expired', 'not-pending', 'needs-recent-signin', 'bad-decision'].map((c) => R.HTTPS_CODE[c]), ['not-found', 'permission-denied', 'deadline-exceeded', 'already-exists', 'failed-precondition', 'invalid-argument'], 'refusal codes map to HttpsError codes');

// bangkokRange
const br = R.bangkokRange('2026-12-01', '2026-12-02');
eq([br.fromMs, br.toMs], [Date.UTC(2026, 10, 30, 17, 0, 0), Date.UTC(2026, 11, 2, 16, 59, 59, 999)], 'bangkokRange: Bangkok day boundaries');
eq(typeof R.bangkokRange('2026-12-02', '2026-12-01').error, 'string', 'bangkokRange: to before from');
eq(typeof R.bangkokRange('2026-01-01', '2026-12-31').error, 'string', 'bangkokRange: over 92 days');
eq(typeof R.bangkokRange('nope', '2026-12-31').error, 'string', 'bangkokRange: garbage');

// MCP Audit CSV (Task 5) — pure helper in src/lib/mcpAudit.js
function loadEsm(file) {
  const code = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function('csvCell', `${code}\n;return { ${[...new Set(decls)].join(', ')} };`);
}
let AU = null;
try { AU = loadEsm('mcpAudit.js')((v) => { const t = v == null ? '' : String(v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }); } catch (e) { console.log('  (mcpAudit.js not loadable yet:', e.message, ')'); }
eq(AU ? AU.AUDIT_CSV_HEADERS : null, ['Time (Bangkok)', 'Action', 'Email', 'Client', 'Skill', 'Skill ID', 'Search text', 'Request', 'Status', 'Reason', 'Result', 'In Library'], 'audit CSV header');
const arow = { atMs: Date.parse('2026-12-17T03:00:00Z'), action: 'search', email: 'a@arise.tech', clientName: 'Claude Code', agentName: 'S', agentId: 'x', query: '=cmd()', requestId: '', result: '1 found' };
eq(AU ? AU.auditCsv([arow]).split('\n') : null, ['Time (Bangkok),Action,Email,Client,Skill,Skill ID,Search text,Request,Status,Reason,Result,In Library', '2026-12-17 10:00,Search,a@arise.tech,Claude Code,S,x,\'=cmd(),,สำเร็จ,,1 found,No'], 'audit CSV row: Bangkok time, label, formula cell quote-prefixed, Status + Reason');
eq(AU ? AU.auditCsv([]) : null, 'Time (Bangkok),Action,Email,Client,Skill,Skill ID,Search text,Request,Status,Reason,Result,In Library', 'empty audit CSV is the header only');
eq(AU ? AU.auditCsv([{ ...arow, query: 'q', action: 'install_files', outcome: 'fail', result: 'ผู้ใช้ยังไม่กดยืนยัน' }]).split('\n')[1] : null, '2026-12-17 10:00,Files issued,a@arise.tech,Claude Code,S,x,q,,ไม่สำเร็จ,ผู้ใช้ยังไม่กดยืนยัน,ผู้ใช้ยังไม่กดยืนยัน,No', 'CSV carries Status + Reason for a fail row');

// outcome field + auditStatus
eq(R.AUDIT_OUTCOMES, ['ok', 'pending', 'fail'], 'three audit outcomes');
eq(['ok', 'pending', 'fail'].map((o) => R.auditRow({ action: 'get', outcome: o }).outcome), ['ok', 'pending', 'fail'], 'auditRow keeps a valid outcome');
eq(['outcome' in R.auditRow({ action: 'get', outcome: 'maybe' }), 'outcome' in R.auditRow({ action: 'get' })], [false, false], 'auditRow drops a bad or missing outcome');
const st = (o) => AU && AU.auditStatus(o);
eq(st({ action: 'get', outcome: 'ok', result: 'found' }), { kind: 'ok', label: 'สำเร็จ', reason: '' }, 'new ok row');
eq(st({ action: 'install_request', outcome: 'pending', result: 'x' }), { kind: 'pending', label: 'รอผู้ใช้กดยืนยัน', reason: '' }, 'new pending row');
eq(st({ action: 'install_files', outcome: 'fail', result: 'คำขอหมดอายุ' }), { kind: 'fail', label: 'ไม่สำเร็จ', reason: 'คำขอหมดอายุ' }, 'new fail row shows its reason');
eq(st({ action: 'install_files', outcome: 'fail', result: 'x'.repeat(100) }).reason.length, 60, 'reason capped at 60 chars');
eq([st({ action: 'search', result: '10 found' }).kind, st({ action: 'get', result: 'found' }).kind, st({ action: 'check_updates', result: '2 checked' }).kind, st({ action: 'install_approved', result: '' }).kind, st({ action: 'install_files', result: 'v1' }).kind, st({ action: 'download', result: 'pkg' }).kind], ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'], 'OLD ok rows');
eq(st({ action: 'search', result: '0 found' }), { kind: 'fail', label: 'ไม่สำเร็จ', reason: 'ไม่พบผลลัพธ์' }, 'OLD search 0 found');
eq(st({ action: 'get', result: 'not found' }).reason, 'ไม่พบรายการ', 'OLD get not found');
eq(st({ action: 'install_request', result: 'pkg' }).kind, 'pending', 'OLD install_request is pending');
eq(st({ action: 'install_denied', result: '' }), { kind: 'fail', label: 'ไม่สำเร็จ', reason: 'ผู้ใช้ปฏิเสธ' }, 'OLD install_denied');
eq(['already used', 'expired', 'unknown link', 'token revoked'].map((x) => st({ action: 'download_refused', result: x }).reason), ['ลิงก์ถูกใช้ไปแล้ว', 'ลิงก์หมดอายุ', 'ไม่รู้จักลิงก์นี้', 'token ถูกยกเลิกแล้ว'], 'OLD download_refused reasons');

// approval page wiring (Task 4)
const fsx = require('fs'); const pth = require('path');
const root = pth.join(__dirname, '..');
const mainJsx = fsx.readFileSync(pth.join(root, 'src', 'main.jsx'), 'utf8');
eq(/path === '\/install\/approve' \? InstallApprovePage/.test(mainJsx), true, 'main.jsx routes /install/approve to InstallApprovePage');
const pagePath = pth.join(root, 'src', 'components', 'InstallApprovePage.jsx');
const page = fsx.existsSync(pagePath) ? fsx.readFileSync(pagePath, 'utf8') : '';
eq(['Allow install', 'Deny', 'needs-recent-signin', 'reauthenticateWithPopup', 'decideInstall', 'installRequestInfo'].map((t) => page.includes(t)), [true, true, true, true, true, true], 'approval page has the buttons, re-auth retry and both callables');

// resolveAuditStatuses: install_request follow-ups
{
  const T = Date.parse('2026-12-18T05:00:00Z'); const MIN = 60e3;
  const rq = (o) => ({ action: 'install_request', outcome: 'pending', email: 'a@arise.tech', requestId: 'ir_1', atMs: T - 2 * MIN, ...o });
  const res = (rows) => AU.resolveAuditStatuses(rows, T).map((x) => [x.kind, x.label, x.reason]);
  eq(res([rq({}), { action: 'install_approved', email: 'a@arise.tech', requestId: 'ir_1', atMs: T - MIN }])[0], ['ok', 'อนุมัติแล้ว', ''], 'approved later -> ok');
  eq(res([rq({ atMs: T - 60 * MIN }), { action: 'install_files', outcome: 'ok', email: 'a@arise.tech', requestId: 'ir_1', atMs: T - 59 * MIN }])[0][0], 'ok', 'files issued -> ok even when old');
  eq(res([rq({}), { action: 'install_denied', outcome: 'fail', email: 'a@arise.tech', requestId: 'ir_1', atMs: T - MIN }])[0], ['fail', 'ไม่สำเร็จ', 'ผู้ใช้ปฏิเสธ'], 'denied later -> fail');
  eq(res([rq({ atMs: T - 20 * MIN })])[0], ['fail', 'ไม่สำเร็จ', 'คำขอหมดอายุ (ไม่มีการกดยืนยัน)'], 'old with no follow-up -> expired');
  eq(res([rq({})])[0], ['pending', 'รอผู้ใช้กดยืนยัน', ''], 'recent with no follow-up -> pending');
  eq(res([rq({}), { action: 'install_approved', email: 'b@arise.tech', requestId: 'ir_1', atMs: T - MIN }])[0][0], 'pending', 'another user\'s row never matches');
  eq(res([{ action: 'install_request', email: 'a@arise.tech', requestId: 'ir_2', atMs: T - 30 * MIN, result: 'pkg' }])[0][0], 'fail', 'old-shape request (no outcome) older than 15 min -> expired');
  eq(res([{ action: 'install_request', requestId: 'ir_2', atMs: T - MIN, result: 'pkg' }])[0][0], 'pending', 'old-shape recent request -> pending');
  eq(res([{ action: 'install_request', outcome: 'fail', result: 'x', atMs: T - 99 * MIN }])[0][0], 'fail', 'a fail request row is untouched');
}
{
  const T = Date.parse('2026-12-18T05:00:00Z'); const MIN = 60e3;
  const rows = [
    { action: 'install_request', outcome: 'pending', email: 'a@arise.tech', requestId: 'ir_1', agentId: 's1', atMs: T - 40 * MIN },
    { action: 'install_approved', outcome: 'ok', email: 'a@arise.tech', requestId: 'ir_1', agentId: 's1', atMs: T - 39 * MIN },
    { action: 'search', outcome: 'ok', email: 'a@arise.tech', atMs: T - 10 * MIN },
  ];
  const f = AU.filterAuditRows(rows, { action: 'install_request' }, T);
  eq(f.map((r) => [r.action, r._st.kind]), [['install_request', 'ok']], 'Action filter after resolve: approved request stays ok');
  eq(AU.filterAuditRows(rows, { status: 'ok' }, T).length, 3, 'status filter ok keeps all three');
  eq(AU.filterAuditRows(rows, { skill: 's1' }, T).length, 2, 'skill filter');
  eq(['unknown token', 'token revoked', 'token expired', 'account has no access', 'account is not a company account', 'weird'].map((x) => AU.auditStatus({ action: 'download_refused', outcome: 'fail', result: x }).reason),
    ['ไม่รู้จัก token นี้', 'token ถูกยกเลิกแล้ว', 'token หมดอายุ', 'บัญชีไม่มีสิทธิ์เข้าใช้', 'ไม่ใช่บัญชีองค์กร', 'weird'], 'token-check reasons mapped to Thai, unknown passes through');
}
console.log(fails ? `\n${fails} FAILED` : '\n✓ all mcp-stepup cases pass');
process.exit(fails ? 1 : 0);
