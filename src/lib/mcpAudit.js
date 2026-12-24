import { csvCell } from './csv';

// MCP Audit tab (2026-12-17): labels + CSV for the rows returned by the mcpAuditReport callable.
export const ACTION_LABEL = {
  search: 'Search', get: 'Get details', check_updates: 'Check updates', install_request: 'Install requested',
  install_approved: 'Install approved', install_denied: 'Install denied', install_files: 'Files issued', download: 'Download', download_refused: 'Download refused',
};
export const AUDIT_CSV_HEADERS = ['Time (Bangkok)', 'Action', 'Email', 'Client', 'Skill', 'Skill ID', 'Search text', 'Request', 'Status', 'Reason', 'Result', 'In Library'];

// Status column (2026-12-18). New rows carry `outcome`; OLD rows (before it existed) are derived from action + result.
export const STATUS_LABEL = { ok: 'สำเร็จ', pending: 'รอผู้ใช้กดยืนยัน', fail: 'ไม่สำเร็จ' };
const REASON_TH = { 'already used': 'ลิงก์ถูกใช้ไปแล้ว', expired: 'ลิงก์หมดอายุ', 'unknown link': 'ไม่รู้จักลิงก์นี้', 'not found': 'ไม่พบรายการ',
  // checkToken reasons (functions/skillsMcp/tokenRules.js)
  'unknown token': 'ไม่รู้จัก token นี้', 'token revoked': 'token ถูกยกเลิกแล้ว', 'token expired': 'token หมดอายุ',
  'account has no access': 'บัญชีไม่มีสิทธิ์เข้าใช้', 'account is not a company account': 'ไม่ใช่บัญชีองค์กร' };
const shortReason = (t) => { const s = String(t || '').trim(); return s.length > 60 ? `${s.slice(0, 59)}…` : s; };

// Same number as REQUEST_TTL_MS in functions/skillsMcp/stepUpRules.js (an install request stays open 15 min).
export const REQUEST_TTL_MS = 15 * 60e3;

/**
 * Statuses for a whole report, parallel to `rows` (array of auditStatus results). An install_request row is
 * only "pending" while the employee can still press Allow: a later install_approved / install_files(ok) with the
 * same requestId makes it approved, install_denied makes it fail, and with no follow-up it expires after 15 min.
 */
export function resolveAuditStatuses(rows, nowMs = Date.now()) {
  const list = rows || [];
  const byReq = new Map();
  list.forEach((r) => { if (r.requestId && r.action !== 'install_request') { if (!byReq.has(r.requestId)) byReq.set(r.requestId, []); byReq.get(r.requestId).push(r); } });
  const same = (a, b) => (!a.uid || !b.uid || a.uid === b.uid) && (!a.email || !b.email || String(a.email).toLowerCase() === String(b.email).toLowerCase());
  return list.map((r) => {
    const base = auditStatus(r);
    if (r.action !== 'install_request' || base.kind !== 'pending') return base;
    const later = (byReq.get(r.requestId) || []).filter((x) => same(r, x));
    if (later.some((x) => x.action === 'install_denied')) return { kind: 'fail', label: STATUS_LABEL.fail, reason: 'ผู้ใช้ปฏิเสธ' };
    if (later.some((x) => x.action === 'install_approved' || (x.action === 'install_files' && auditStatus(x).kind === 'ok'))) return { kind: 'ok', label: 'อนุมัติแล้ว', reason: '' };
    if (r.atMs && nowMs - r.atMs > REQUEST_TTL_MS) return { kind: 'fail', label: STATUS_LABEL.fail, reason: 'คำขอหมดอายุ (ไม่มีการกดยืนยัน)' };
    return base;
  });
}

/** -> { kind: 'ok'|'pending'|'fail', label, reason } */
export function auditStatus(row) {
  const r = row || {};
  const result = String(r.result || '');
  let kind = ['ok', 'pending', 'fail'].includes(r.outcome) ? r.outcome : null;
  if (!kind) {
    if (r.action === 'search' && /^0 found/.test(result)) kind = 'fail';
    else if (r.action === 'get' && result === 'not found') kind = 'fail';
    else if (r.action === 'install_request') kind = 'pending';
    else if (r.action === 'install_denied' || r.action === 'download_refused') kind = 'fail';
    else kind = 'ok';
  }
  let reason = '';
  if (kind === 'fail') {
    if (!r.outcome && r.action === 'search') reason = 'ไม่พบผลลัพธ์';
    else if (!r.outcome && r.action === 'install_denied') reason = 'ผู้ใช้ปฏิเสธ';
    else reason = shortReason(REASON_TH[result] || result);
  }
  return { kind, label: STATUS_LABEL[kind], reason };
}

/** 'YYYY-MM-DD HH:mm' in Bangkok time (UTC+7, no DST). */
export function bangkokStamp(ms) {
  if (!ms) return '';
  return new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
}

// A cell that starts with = + - @ would be run as a formula by Excel: prefix a quote.
const safe = (v) => { const s = v == null ? '' : String(v); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

export function auditCsv(rows, nowMs = Date.now()) {
  const sts = resolveAuditStatuses(rows, nowMs);
  const lines = [AUDIT_CSV_HEADERS.map(csvCell).join(',')];
  (rows || []).forEach((r, i) => { const st = r._st || sts[i]; lines.push([
    bangkokStamp(r.atMs), ACTION_LABEL[r.action] || r.action, r.email, r.clientName, r.agentName, r.agentId, r.query, r.requestId, st.label, st.reason, r.result, r.inLibrary ? 'Yes' : 'No',
  ].map((v) => csvCell(safe(v))).join(',')); });
  return lines.join('\n');
}

/**
 * Status + Skill + Action filters for the report. Statuses are resolved over ALL loaded rows FIRST, so an
 * install_request still sees its later install_approved row even when Action = install_request.
 * Returns rows with `_st` attached.
 */
export function filterAuditRows(rows, { action = '', status = '', skill = '' } = {}, nowMs = Date.now()) {
  const all = rows || [];
  const sts = resolveAuditStatuses(all, nowMs);
  const q = String(skill).trim().toLowerCase();
  return all.map((r, i) => ({ ...r, _st: sts[i] }))
    .filter((r) => (!action || r.action === action) && (!q || `${r.agentName} ${r.agentId}`.toLowerCase().includes(q)) && (!status || r._st.kind === status));
}

/** What the "Skill / Search" cell shows. tone: 'lib' = we have it, 'ext' = we do not, '' = not about a name. */
export function auditSubject(r) {
  if (r.action === 'search') {
    if (r.query === '(library_overview)') return { text: 'ดูภาพรวม Library', tone: '' };
    if (r.query) return { text: `ค้นหา: "${r.query}"`, tone: r.inLibrary ? 'lib' : 'ext' };
    return { text: '—', tone: '' };
  }
  const text = r.agentName || r.query || r.agentId;
  return text ? { text, tone: r.inLibrary ? 'lib' : 'ext' } : { text: '—', tone: '' };
}

// A search always returns the nearest items, so "สำเร็จ" reads as "found it": show the count instead.
export function statusText(r) {
  const n = r.action === 'search' && r._st?.kind === 'ok' ? /^(\d+) (found|items)/.exec(String(r.result || '')) : null;
  return n ? `คืน ${n[1]} รายการ` : r._st?.label;
}

const GROUP_GAP_MS = 10 * 60e3;
const GROUP_MIN = 3;

/**
 * Rows newest first -> the same order, with one person's searches that follow each other (gap <= 10 min, nothing
 * else by them in between) folded into { group: true, rows, count, inLib, email, clientName, atMs, fromMs }.
 */
export function groupSearches(rows) {
  const out = []; const open = new Map();
  (rows || []).forEach((r) => {
    if (r.action !== 'search') { open.delete(r.email); out.push(r); return; }
    const g = open.get(r.email);
    if (g && g.fromMs - r.atMs <= GROUP_GAP_MS) { g.rows.push(r); g.fromMs = r.atMs; return; }
    const next = { group: true, rows: [r], email: r.email, clientName: r.clientName, atMs: r.atMs, fromMs: r.atMs };
    open.set(r.email, next); out.push(next);
  });
  return out.flatMap((x) => (x.group && x.rows.length < GROUP_MIN ? x.rows
    : [x.group ? { ...x, count: x.rows.length, inLib: x.rows.filter((r) => r.inLibrary).length } : x]));
}
