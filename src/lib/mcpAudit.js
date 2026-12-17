import { csvCell } from './csv';

// MCP Audit tab (2026-12-17): labels + CSV for the rows returned by the mcpAuditReport callable.
export const ACTION_LABEL = {
  search: 'Search', get: 'Get details', check_updates: 'Check updates', install_request: 'Install requested',
  install_approved: 'Install approved', install_denied: 'Install denied', install_files: 'Files issued', download: 'Download', download_refused: 'Download refused',
};
export const AUDIT_CSV_HEADERS = ['Time (Bangkok)', 'Action', 'Email', 'Client', 'Skill', 'Skill ID', 'Search text', 'Request', 'Result'];

/** 'YYYY-MM-DD HH:mm' in Bangkok time (UTC+7, no DST). */
export function bangkokStamp(ms) {
  if (!ms) return '';
  return new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
}

// A cell that starts with = + - @ would be run as a formula by Excel: prefix a quote.
const safe = (v) => { const s = v == null ? '' : String(v); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

export function auditCsv(rows) {
  const lines = [AUDIT_CSV_HEADERS.map(csvCell).join(',')];
  (rows || []).forEach((r) => lines.push([
    bangkokStamp(r.atMs), ACTION_LABEL[r.action] || r.action, r.email, r.clientName, r.agentName, r.agentId, r.query, r.requestId, r.result,
  ].map((v) => csvCell(safe(v))).join(',')));
  return lines.join('\n');
}
