import { csvCell } from './csv';
import { bangkokDay } from './assessments';
import { normalizeProgress } from './agentUtils';

// Creator /assess page helpers (2026-11-27). mode: 'backfill' (not_done items) | 'review' (re-take allowed by an
// approver). A not_done item is always assessable — the review link (?review=1) only ADDS the reopened item on
// top of the creator's normal backlog, it never removes their other first-time items (2026-12-01).
export const isAssessable = (item, mode) => item.status === 'not_done' || (mode === 'review' && item.status === 'reopened');

// Next assessable item after `currentId` (wraps round the list), or null when none is left.
export function nextItem(items, currentId, mode) {
  const i = items.findIndex((x) => x.id === currentId);
  const ordered = [...items.slice(i + 1), ...items.slice(0, Math.max(i, 0))];
  return ordered.find((x) => x.id !== currentId && isAssessable(x, mode))?.id ?? null;
}

// Escape text for use inside a RegExp (labels may contain regex characters).
export const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// goToField table for declaration errors shaped `ใส่ ${label}` / `ใส่ ${label} (หรือติ๊ก …)`.
export const declErrorFields = (labels) => labels.map((l) => [l, new RegExp(`^ใส่ ${escapeRe(l)}(?: |$)`)]);

// Admin page (/assessment-backfill) helpers.
export const STATUS_LABEL = { pass: 'Pass', fail: 'Not pass', pending_review: 'Not pass (re-assessment requested)', reopened: 'Not pass (re-assessment open)', not_done: 'Not done' };
const CSV_HEADERS = ['Agent/Skill', 'Tier', 'Phase', 'Owner', 'Creators', 'Status', 'Level', 'Reasons', 'First assessed', 'Last assessed', 'Due date'];
// Formula-injection guard (same rule as agentCsv in assessments.js).
const safeCell = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const day = (ms) => (ms ? bangkokDay(new Date(ms)) : '');

// includeExternal = the Include-External switch: ON adds the Source column (OFF has no external rows anyway).
export function backfillCsv(rows, dueDate, includeExternal = false) {
  const lines = [(includeExternal ? [...CSV_HEADERS, 'Source'] : CSV_HEADERS).map(csvCell).join(',')];
  rows.forEach((r) => lines.push([
    r.name, r.tier, r.phase, r.owner, (r.creators || []).join('; '), STATUS_LABEL[r.status] || r.status,
    r.level, (r.reasons || []).join('; '), day(r.firstAssessedAt), day(r.lastAssessedAt), dueDate,
    ...(includeExternal ? [r.external === true ? 'External' : 'Internal'] : []),
  ].map((v) => csvCell(safeCell(v == null ? '' : v))).join(',')));
  return lines.join('\r\n');
}

export function summarize(rows) {
  const notDone = rows.filter((r) => r.status === 'not_done').length;
  return { items: rows.length, done: rows.length - notDone, notDone, noEmail: rows.filter((r) => !(r.creators || []).length).length };
}

// Status filter predicate: 'fail' (labelled "Not pass") also covers pending_review rows.
export const matchesStatus = (status, filter) => filter === 'all' || status === filter || (filter === 'fail' && (status === 'pending_review' || status === 'reopened'));

// Assessment not passed (2026-11-30): failed, re-assessment requested, or re-take open. Only the stored
// agent.assessment.status counts (the derived F8 status is not used for warnings).
export const NOT_PASS_STATUSES = ['fail', 'pending_review', 'reopened'];
export const isAssessmentNotPassed = (agent) => NOT_PASS_STATUSES.includes(agent?.assessment?.status);
// Needs the creator to act: request a re-take (fail) or do it (reopened).
export const assessmentNeedsCreator = (agent) => ['fail', 'reopened'].includes(agent?.assessment?.status);

// Library risk warning (2026-11-27): a Ready-to-Use item whose assessment did not pass.
export const ASSESSMENT_WARNING = 'รายการนี้ยังไม่ผ่าน assessment อาจมีความเสี่ยงจากการใช้งาน';
export function assessmentWarning(agent) {
  const st = agent?.assessment?.status;
  return normalizeProgress(agent?.devProgress) >= 100 && (st === 'fail' || st === 'pending_review' || st === 'reopened') ? ASSESSMENT_WARNING : null;
}

// Bulk send is paced 10 s per creator (user order 2026-11-27); estimate shown before confirming.
export const SEND_GAP_SECONDS = 10;
export const estimateSendMinutes = (creatorCount) => Math.ceil((Math.max(0, creatorCount) * SEND_GAP_SECONDS) / 60);

// Row selection on the admin page (2026-11-27). Only not_done rows are selectable.
const selectable = (r) => r.status === 'not_done';
export const defaultSelection = (rows) => new Set((rows || []).filter(selectable).map((r) => r.id));
export const toggleId = (set, id) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
export function selectAllFiltered(set, shown, checked) {
  const n = new Set(set);
  (shown || []).filter(selectable).forEach((r) => (checked ? n.add(r.id) : n.delete(r.id)));
  return n;
}
export function selectionState(set, shown) {
  const sel = (shown || []).filter(selectable);
  const c = sel.filter((r) => set.has(r.id)).length;
  return c === 0 ? 'none' : c === sel.length ? 'all' : 'some';
}
export function selectionCounts(rows, set) {
  // Same grouping as the server digests: items with no creator email are never sent.
  const chosen = (rows || []).filter((r) => selectable(r) && set.has(r.id) && (r.creators || []).length > 0);
  return { items: chosen.length, creators: new Set(chosen.flatMap((r) => r.creators || [])).size };
}
export const pruneSelection = (set, rows) => new Set([...set].filter((id) => (rows || []).some((r) => r.id === id && selectable(r))));

// Phase filter ('all' | 'Pilot' | 'Ready to Use') and the combined Search + Status + Phase filter.
export const matchesPhase = (phase, filter) => filter === 'all' || phase === filter;
// Owner filter: 'all' | an owner name | NO_OWNER (items whose owner is empty).
export const NO_OWNER = '__none__';
export const matchesOwner = (owner, filter) => filter === 'all' || (filter === NO_OWNER ? !String(owner || '').trim() : String(owner || '').trim() === filter);
// Distinct owners of the rows (sorted, case-insensitive) + whether some rows have none, for the dropdown.
export function ownerOptions(rows) {
  const set = new Set();
  let none = false;
  (rows || []).forEach((r) => { const o = String(r.owner || '').trim(); if (o) set.add(o); else none = true; });
  return { owners: [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })), hasNone: none };
}
export function filterRows(rows, { q = '', status = 'all', phase = 'all', owner = 'all' } = {}) {
  const t = String(q).trim().toLowerCase();
  return (rows || []).filter((r) => matchesStatus(r.status, status) && matchesPhase(r.phase, phase) && matchesOwner(r.owner, owner)
    && (!t || r.name.toLowerCase().includes(t) || (r.creators || []).some((c) => c.toLowerCase().includes(t))));
}
