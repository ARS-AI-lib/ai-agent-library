// CSV emission, shared (2026-08-26).
//
// Extracted verbatim from ExportDataModal.jsx, where these were module-local,
// when the Agent/Skill Usage report needed the same two behaviours. Copying
// them would have put the BOM rule in two places — the same anti-drift reason
// normalizeProgress and agentApproveAreas each live in exactly one module.

// Excel holds at most 32,767 characters in one cell and spills the rest into the following rows,
// which garbles every row after it (2026-12-01: one 42,844-char `input` broke all-ai.csv from row 101).
export const EXCEL_CELL_MAX = 32767;
const truncNote = (n) => `\n…[truncated — ${n.toLocaleString('en-US')} characters in total, see the Library for the full text]`;

/** Quote a cell only when it actually needs it. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  // A spreadsheet runs a cell that starts like a formula, and names/text here are typed by users. Numbers are ours.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (s.length > EXCEL_CELL_MAX) {
    const note = truncNote(s.length);
    let head = s.slice(0, EXCEL_CELL_MAX - note.length);
    if (/[\uD800-\uDBFF]$/.test(head)) head = head.slice(0, -1);   // don't cut an emoji in half
    s = head + note;
  }
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Build a CSV and hand it to the browser.
 *
 * `rows` must already be in the order you want — sorting is the caller's job.
 * (The old private version sorted by owner+agentName internally, which is
 * wrong for a report whose whole point is "newest adoption first".)
 *
 * `columns` is the key list AND the header row. Pass `headers` when the column
 * keys are not what a human should read at the top of the file.
 */
export function downloadCsv(rows, filename, columns, headers = null) {
  const lines = [(headers || columns).map(csvCell).join(',')];
  rows.forEach((r) => lines.push(columns.map((c) => csvCell(r[c])).join(',')));
  // Excel (Windows especially) doesn't auto-detect UTF-8 without a BOM — Thai
  // text renders as mojibake ("ต่างดาว") even though the bytes are correct
  // UTF-8. Numbers on Mac sniffs the encoding anyway, which is why the same
  // file looked fine there. The BOM is a no-op for every other CSV reader.
  const blob = new Blob(['﻿', lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
