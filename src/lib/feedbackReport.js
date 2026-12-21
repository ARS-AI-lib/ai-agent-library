/**
 * Feedback report — pure helpers (2026-12-01).
 *
 * Admin/Committee only. Items come from the `feedbackReport` callable: one item per
 * (agent, rater) with the rater's name/email resolved server-side. Ratings stay anonymous
 * everywhere else in the app (/agentStats/{id}/reviews carries no uid).
 * No React import, so functions/verify-feedback-report.cjs can load this exact file.
 */

import { USABILITY, OUTCOMES } from './ratingSurvey';

const BKK_MS = 7 * 3600 * 1000;
// 'YYYY-MM-DD' as a Bangkok calendar day → [start, end) in epoch ms.
const dayStart = (d) => Date.parse(`${d}T00:00:00Z`) - BKK_MS;

/** Owner / area / Bangkok-day range filter over items (date = last change of that rating). */
export function filterFeedback(items, { owner = '', area = '', from = '', to = '' } = {}) {
  const fromMs = from ? dayStart(from) : null;
  const toMs = to ? dayStart(to) + 24 * 3600 * 1000 : null;
  return (items || []).filter((x) => {
    if (owner && x.owner !== owner) return false;
    if (area && !String(x.area || '').split(', ').includes(area)) return false;
    const at = x.updatedAt || 0;
    if (fromMs !== null && at < fromMs) return false;
    if (toMs !== null && at >= toMs) return false;
    return true;
  });
}

/**
 * Survey summary (2026-12-05) over a list of rating items: how many answered, the usability split,
 * and the average of each outcome. Ratings without survey answers (given before the survey) are
 * counted in `total` but never as a value. Averages are over items that answered that row.
 */
export function surveySummary(items) {
  const list = items || [];
  const usability = Object.fromEntries(USABILITY.map((u) => [u.key, 0]));
  const sums = Object.fromEntries(OUTCOMES.map((o) => [o.key, { n: 0, sum: 0 }]));
  let answered = 0;
  list.forEach((x) => {
    if (!(x.usability in usability)) return;
    answered += 1;
    usability[x.usability] += 1;
    OUTCOMES.forEach((o) => {
      const v = x.outcomes?.[o.key];
      if (Number.isInteger(v)) { sums[o.key].n += 1; sums[o.key].sum += v; }
    });
  });
  const avg = Object.fromEntries(OUTCOMES.map((o) => [o.key, sums[o.key].n ? sums[o.key].sum / sums[o.key].n : null]));
  const pct = Object.fromEntries(USABILITY.map((u) => [u.key, answered ? (usability[u.key] / answered) * 100 : null]));
  return { total: list.length, answered, usability, pct, avg };
}

/** One row per agentId (names are not unique), newest feedback first; entries newest first. */
export function feedbackRows(items) {
  const by = new Map();
  (items || []).forEach((x) => {
    const r = by.get(x.agentId) || {
      agentId: x.agentId, agentName: x.agentName, owner: x.owner, area: x.area, external: x.external === true,
      ratingCount: 0, commentCount: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, lastAt: 0, entries: [],
    };
    r.ratingCount += 1;
    if (r.dist[x.rating] !== undefined) r.dist[x.rating] += 1;
    if (String(x.comment || '').trim()) r.commentCount += 1;
    r.lastAt = Math.max(r.lastAt, x.updatedAt || 0);
    r.entries.push(x);
    by.set(x.agentId, r);
  });
  const rows = [...by.values()];
  rows.forEach((r) => { r.entries.sort((p, q) => (q.updatedAt || 0) - (p.updatedAt || 0)); r.survey = surveySummary(r.entries); });
  return rows.sort((p, q) => q.lastAt - p.lastAt);
}

/** "Group by Owner": biggest group first, input order kept inside a group. */
export function groupFeedbackRows(rows) {
  const by = new Map();
  (rows || []).forEach((r) => {
    const k = r.owner || '(no owner)';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  });
  return [...by.entries()].map(([owner, rs]) => ({ owner, rows: rs })).sort((p, q) => q.rows.length - p.rows.length);
}

// ── CSV (2026-12-01) ──
export const FEEDBACK_CSV_COLUMNS = ['agentName', 'owner', 'area', 'rater', 'email', 'rating', 'usability', 'accuracy', 'fit', 'speed', 'quality', 'comment', 'date'];
export const FEEDBACK_CSV_HEADERS = ['Agent/Skill Name', 'Owner', 'Area', 'Rater', 'Rater Email', 'Rating (1-5)', 'Usability', 'Accuracy (1-5)', 'Fit to work (1-5)', 'Speed/convenience (1-5)', 'Quality vs old way (1-5)', 'Comment', 'Date'];
const USABILITY_LABEL = Object.fromEntries(USABILITY.map((u) => [u.key, u.label]));
// Formula-injection guard — names and comments are typed by users.
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** One CSV line per rating (not per agent), newest first; date = Bangkok day of the last change. */
export function feedbackCsvRows(items) {
  return [...(items || [])]
    .sort((p, q) => (q.updatedAt || 0) - (p.updatedAt || 0))
    .map((x) => ({
      external: x.external === true,
      agentName: safe(x.agentName || ''), owner: safe(x.owner || ''), area: safe(x.area || ''),
      rater: safe(x.name || ''), email: safe(x.email || ''), rating: x.rating,
      usability: USABILITY_LABEL[x.usability] || '',
      accuracy: x.outcomes?.accuracy ?? '', fit: x.outcomes?.fit ?? '', speed: x.outcomes?.speed ?? '', quality: x.outcomes?.quality ?? '',
      comment: safe(String(x.comment || '').trim()),
      date: x.updatedAt ? new Date(x.updatedAt + BKK_MS).toISOString().slice(0, 10) : '',
    }));
}
