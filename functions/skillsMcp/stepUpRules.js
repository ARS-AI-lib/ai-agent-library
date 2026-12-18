// MCP install step-up + audit rules (2026-12-17). Pure CommonJS — used by the MCP handler/data source, the
// decideInstall / mcpAuditReport callables and verify-mcp-stepup.cjs. No I/O here.
const crypto = require('crypto');

const STEPUP_MAX_AGE_MS = 12 * 3600e3;   // the approver must have signed in with Google within this window
const REQUEST_TTL_MS = 15 * 60e3;        // how long an install request stays open for approval
const AUDIT_QUERY_MAX = 200;
const AUDIT_ACTIONS = ['search', 'get', 'check_updates', 'install_request', 'install_approved', 'install_denied', 'install_files', 'download', 'download_refused'];
const AUDIT_FIELDS = ['action', 'uid', 'email', 'clientName', 'agentId', 'query', 'requestId', 'result', 'outcome'];
// Status of an audit row (2026-12-18): ok = done, pending = waiting for the EMPLOYEE to press Allow install, fail = refused/not found (`result` = short reason).
const AUDIT_OUTCOMES = ['ok', 'pending', 'fail'];
const DAY_MS = 864e5;
const BANGKOK_OFFSET_MS = 7 * 3600e3;
const MAX_RANGE_DAYS = 92;
const MAX_ROWS = 5000;

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : (typeof v === 'number' ? v : null));

function newRequestId() { return `ir_${crypto.randomBytes(24).toString('base64url')}`; }

/** Can this signed-in caller approve/deny this install request? */
function checkDecision({ request, uid, authTimeSec, now, decision }) {
  if (!request) return { ok: false, code: 'not-found', reason: 'install request not found' };
  if (decision !== 'approve' && decision !== 'deny') return { ok: false, code: 'bad-decision', reason: 'decision must be approve or deny' };
  if (request.uid !== uid) return { ok: false, code: 'wrong-account', reason: 'this request belongs to another account' };
  if (request.status !== 'pending') return { ok: false, code: 'not-pending', reason: `this request was already ${request.status}` };
  const exp = ms(request.expiresAt);
  if (exp === null || exp <= now) return { ok: false, code: 'expired', reason: 'this request has expired — ask the AI to run install_skill again' };
  const at = Number(authTimeSec);
  if (!Number.isFinite(at) || now - at * 1000 > STEPUP_MAX_AGE_MS) return { ok: false, code: 'needs-recent-signin', reason: 'sign in with Google again to confirm it is you' };
  return { ok: true, status: decision === 'approve' ? 'approved' : 'denied' };
}

/** What get_install_files may do with this request. */
function installGate(request, now) {
  if (!request) return { state: 'missing' };
  if (request.status === 'denied') return { state: 'denied' };
  const exp = ms(request.expiresAt);
  if (exp === null || exp <= now) return { state: 'expired' };
  return { state: request.status === 'approved' ? 'approved' : 'pending' };
}

/** One /mcpAudit document body (without the server timestamp). Unknown fields are dropped. */
function auditRow(input) {
  if (!AUDIT_ACTIONS.includes(input?.action)) throw new Error(`unknown audit action: ${input?.action}`);
  const out = {};
  for (const k of AUDIT_FIELDS) {
    let v = input[k];
    if (v === undefined || v === null || v === '') continue;
    v = String(v);
    if (k === 'outcome' && !AUDIT_OUTCOMES.includes(v)) continue;
    if (k === 'email') v = v.toLowerCase();
    if (k === 'query') v = v.slice(0, AUDIT_QUERY_MAX);
    out[k] = v;
  }
  return out;
}

/** rows carry `atMs`. Newest first. */
function filterAuditRows(rows, { fromMs, toMs, email, agentId, action, limit } = {}) {
  const e = email ? String(email).toLowerCase() : null;
  const cap = Math.min(Math.max(Number(limit) || MAX_ROWS, 1), MAX_ROWS);
  return (rows || [])
    .filter((r) => (fromMs == null || r.atMs >= fromMs) && (toMs == null || r.atMs <= toMs)
      && (!e || String(r.email || '').toLowerCase() === e) && (!agentId || r.agentId === agentId) && (!action || r.action === action))
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, cap);
}

/** 'YYYY-MM-DD' pair → Bangkok day boundaries in epoch ms, or { error }. */
function bangkokRange(fromIso, toIso) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromIso)) || !re.test(String(toIso))) return { error: 'from/to must be YYYY-MM-DD' };
  const start = (d) => Date.parse(`${d}T00:00:00Z`) - BANGKOK_OFFSET_MS;
  const fromMs = start(fromIso);
  const toMs = start(toIso) + DAY_MS - 1;
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return { error: 'invalid date' };
  if (toMs < fromMs) return { error: 'to is before from' };
  if (toMs - fromMs + 1 > MAX_RANGE_DAYS * DAY_MS) return { error: `range is limited to ${MAX_RANGE_DAYS} days` };
  return { fromMs, toMs };
}

/** checkDecision refusal code -> HttpsError code (the page branches on details.code, the status is for logs). */
const HTTPS_CODE = {
  'not-found': 'not-found', 'wrong-account': 'permission-denied', expired: 'deadline-exceeded',
  'not-pending': 'already-exists', 'needs-recent-signin': 'failed-precondition', 'bad-decision': 'invalid-argument',
};

module.exports = { HTTPS_CODE, STEPUP_MAX_AGE_MS, REQUEST_TTL_MS, AUDIT_QUERY_MAX, AUDIT_ACTIONS, AUDIT_OUTCOMES, MAX_ROWS, MAX_RANGE_DAYS, newRequestId, checkDecision, installGate, auditRow, filterAuditRows, bangkokRange };
