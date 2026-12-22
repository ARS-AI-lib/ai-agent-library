import { csvCell } from './csv';
import { CATEGORY_GROUPS } from './approveAreas';

// Pure helpers for /sdlc-review. Server contract: functions/sdlcReviewRun.js.
// Work types mirror functions/sdlcWorkTypes.js (verify-sdlc-review-client.cjs fails on drift).
export const WORK_TYPES = [
  ...CATEGORY_GROUPS.filter((g) => g.group === 'Business & Product' || g.group === 'Support Functions').flatMap((g) => g.items),
  'Other',
];

const REVIEW_ROLES = ['admin', 'committee', 'approver', 'techCoach', 'staff'];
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
// includeExternal (the switch) ON adds the Source column; OFF keeps today's shape.
export function reviewCsv(rows, includeExternal = false) {
  const lines = [(includeExternal ? [...CSV_HEADERS, 'Source'] : CSV_HEADERS).map(csvCell).join(',')];
  for (const r of rows) {
    const s = r.suggestion || {};
    lines.push([r.name, r.owner, (r.approveArea || []).join('; '), r.current, s.verdict || '',
      (s.processes || []).map((p) => p.id).join('; '), s.workType || '', s.reason || '', ...(includeExternal ? [r.external === true ? 'External' : 'Internal'] : [])].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}

export function downloadReviewCsv(rows, filename = 'sdlc-mapping-review.csv', includeExternal = false) {
  const blob = new Blob(['\uFEFF', reviewCsv(rows, includeExternal)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Split ids into batches (suggestSdlc takes at most 20 per call). */
export function chunk(ids, size = 20) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}
export const progressText = (done, total) => `กำลังวิเคราะห์ ${done} / ${total} ชุด…`;
export const partialText = (done, total) => `วิเคราะห์ได้ ${done} จาก ${total} รายการ — เกิดข้อผิดพลาด`;

/** Stale-response guard: only the latest token may apply its result. */
export function makeLatest() {
  let n = 0;
  return { next: () => ++n, isLatest: (t) => t === n };
}

/** Running count of analysed items: only results the server actually returned count. */
export const batchDone = (done, results) => done + (results && typeof results === 'object' ? Object.keys(results).length : 0);
