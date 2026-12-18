import { csvCell } from './csv';

// MCP Audit tab (2026-12-17): labels + CSV for the rows returned by the mcpAuditReport callable.
export const ACTION_LABEL = {
  search: 'Search', get: 'Get details', check_updates: 'Check updates', install_request: 'Install requested',
  install_approved: 'Install approved', install_denied: 'Install denied', install_files: 'Files issued', download: 'Download', download_refused: 'Download refused',
};
export const AUDIT_CSV_HEADERS = ['Time (Bangkok)', 'Action', 'Email', 'Client', 'Skill', 'Skill ID', 'Search text', 'Request', 'Status', 'Reason', 'Result'];

// Status column (2026-12-18). New rows carry `outcome`; OLD rows (before it existed) are derived from action + result.
export const STATUS_LABEL = { ok: 'สำเร็จ', pending: 'รอผู้ใช้กดยืนยัน', fail: 'ไม่สำเร็จ' };
const REASON_TH = { 'already used': 'ลิงก์ถูกใช้ไปแล้ว', expired: 'ลิงก์หมดอายุ', 'unknown link': 'ไม่รู้จักลิงก์นี้', 'not found': 'ไม่พบรายการ' };
const shortReason = (t) => { const s = String(t || '').trim(); return s.length > 60 ? `${s.slice(0, 59)}…` : s; };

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

export function auditCsv(rows) {
  const lines = [AUDIT_CSV_HEADERS.map(csvCell).join(',')];
  (rows || []).forEach((r) => { const st = auditStatus(r); lines.push([
    bangkokStamp(r.atMs), ACTION_LABEL[r.action] || r.action, r.email, r.clientName, r.agentName, r.agentId, r.query, r.requestId, st.label, st.reason, r.result,
  ].map((v) => csvCell(safe(v))).join(',')); });
  return lines.join('\n');
}
