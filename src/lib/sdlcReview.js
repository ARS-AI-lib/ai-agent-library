import { csvCell, downloadCsv } from './csv';
import { CATEGORY_GROUPS } from './approveAreas';

// Pure helpers for /sdlc-review. Server contract: functions/sdlcReviewRun.js.
// Work types mirror functions/sdlcWorkTypes.js (verify-sdlc-review-client.cjs fails on drift).
export const WORK_TYPES = [
  ...CATEGORY_GROUPS.filter((g) => g.group === 'Business & Product' || g.group === 'Support Functions').flatMap((g) => g.items),
  'Other',
];

const REVIEW_ROLES = ['admin', 'committee', 'approver', 'staff'];
export const canSeeSdlcReview = (role) => REVIEW_ROLES.includes(role);

export const STATUS_LABELS = { no_process: 'No process', maybe_wrong: 'Maybe wrong', not_sdlc: 'Not SDLC', reviewed: 'Reviewed' };
export const STATUS_ORDER = ['no_process', 'maybe_wrong', 'not_sdlc', 'reviewed'];
export const statusLabel = (s) => STATUS_LABELS[s] || s || '';

/** The AI suggestion as a choice for applySdlcMapping, or null when there is nothing usable. */
export function rowToChoice(row) {
  const s = row && row.suggestion;
  if (!s) return null;
  if (s.verdict === 'sdlc') {
    const processes = (s.processes || []).map((p) => p.id).filter(Boolean);
    if (!processes.length) return null;
    return { processes, useCase: s.useCase || '', notApplicable: null };
  }
  if (s.verdict === 'not_sdlc') {
    return { processes: [], useCase: '', notApplicable: { workType: s.workType || '', reason: s.reason || '' } };
  }
  return null;
}

export const CSV_HEADERS = ['Name', 'Owner', 'Area', 'Current', 'AI verdict', 'AI process(es)', 'Work type', 'Reason'];

/** CSV text (no BOM; downloadCsv adds it when saving). */
export function reviewCsv(rows) {
  const lines = [CSV_HEADERS.map(csvCell).join(',')];
  for (const r of rows) {
    const s = r.suggestion || {};
    lines.push([r.name, r.owner, (r.approveArea || []).join('; '), r.current, s.verdict || '',
      (s.processes || []).map((p) => p.id).join('; '), s.workType || '', s.reason || ''].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}

export function downloadReviewCsv(rows, filename = 'sdlc-mapping-review.csv') {
  const keys = CSV_HEADERS.map((_, i) => `c${i}`);
  const objs = rows.map((r) => {
    const s = r.suggestion || {};
    const vals = [r.name, r.owner, (r.approveArea || []).join('; '), r.current, s.verdict || '', (s.processes || []).map((p) => p.id).join('; '), s.workType || '', s.reason || ''];
    return Object.fromEntries(vals.map((v, i) => [keys[i], v]));
  });
  downloadCsv(objs, filename, keys, CSV_HEADERS);
}
