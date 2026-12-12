/**
 * Usage report — pure helpers (2026-11-10).
 *
 * The /usage page renders rows built server-side by the `usageReport`
 * callable (one row per person's FIRST use of an item). This module holds
 * the two things that page must not duplicate or drift on:
 *   1. the CSV column/header list (Source was removed 2026-11-10; the
 *      server still sends `source`, we just don't render or export it), and
 *   2. row grouping (shared shape for "Group by Agent/Skill" and
 *      "Group by Owner" so both behave identically).
 *
 * Kept as a plain module (no React import) so `functions/verify-usage-page.cjs`
 * can load the shipped file through the same loadEsm pattern as
 * verify-category-groups.cjs — one source of truth, no second copy in a test.
 */

export const CSV_COLUMNS = [
  'agentName', 'owner', 'area', 'category',
  'adopterName', 'adopterEmail', 'installationType', 'installationDetail', 'adoptedDate',
];

export const CSV_HEADERS = [
  'Agent/Skill Name', 'Owner', 'Area', 'Category',
  'Adopter', 'Adopter Email', 'Installation Type', 'Detail', 'Adopted Date',
];

/**
 * Installation type (2026-12-12) — replaces the old "Project / Task" column so management can see HOW each
 * person got an item. Derived from the server's `source` (the callable already sends it on every row):
 *   Library      → a click/download through the Library web (endpoint link, /f/ file)
 *   Portfolio    → a Portfolio task linked the item
 *   MCP install  → installed from an AI tool through the Library MCP server (rows exist once that ships)
 * Unknown or missing source counts as web, the oldest and by far the most common channel.
 */
export const INSTALL_TYPES = [
  { key: 'web', label: 'Web download / link' },
  { key: 'portfolio', label: 'Portfolio task' },
  { key: 'mcp', label: 'MCP install' },
];

export function installationType(row) {
  const s = String(row?.source ?? '');
  if (s === 'Portfolio') return 'portfolio';
  if (s === 'MCP install') return 'mcp';
  return 'web';
}

export function installTypeLabel(key) {
  return (INSTALL_TYPES.find((t) => t.key === key) || INSTALL_TYPES[0]).label;
}

/** Small second line under the type: the Portfolio project/task, or how many times an MCP skill was installed. */
export function installationDetail(row) {
  const t = installationType(row);
  if (t === 'portfolio') return String(row?.project ?? '');
  if (t === 'mcp') {
    const n = Number(row?.installCount) || 0;
    return n > 1 ? `${n} installs` : '';
  }
  return '';
}

/** A row plus the two readable CSV fields. */
export function withInstallationFields(row) {
  return { ...row, installationType: installTypeLabel(installationType(row)), installationDetail: installationDetail(row) };
}

/**
 * Bucket rows for the two group toggles.
 *
 * - `'agent'` groups by **agentId**, NOT by name: agent names are not unique
 *   in this library (Portfolio adoption skips names shared by 2+ agents for
 *   exactly that reason), so grouping by name would merge two unrelated
 *   agents under one header. Display label = the row's `agentName`.
 * - `'owner'` groups by the owner string (owners are labels, not ids).
 *
 * @param {Array<object>} rows  report rows (already filtered by the caller)
 * @param {'agent'|'owner'} by
 * @returns {Array<{ key: string, label: string, rows: Array<object> }>}
 *   biggest group first; within a group the input order is kept (a stable
 *   sort never reorders it).
 */
export function groupUsageRows(rows, by) {
  const map = new Map();
  (rows || []).forEach((r) => {
    let key;
    let label;
    if (by === 'agent') {
      key = String(r?.agentId ?? '') || String(r?.agentName ?? '');
      label = String(r?.agentName ?? '') || '(no name)';
    } else {
      key = String(r?.owner ?? '');
      label = key || '(no owner)';
    }
    if (!map.has(key)) map.set(key, { key, label, rows: [] });
    map.get(key).rows.push(r);
  });
  return [...map.values()].sort((a, b) => b.rows.length - a.rows.length);
}
