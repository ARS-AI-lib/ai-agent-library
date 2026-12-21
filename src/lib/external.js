// External skills rule (client). Mirror of functions/externalRules.js — edit both together
// (functions/verify-external.cjs fails on drift). No imports on purpose (loaded by verify scripts).
// Per document, no inheritance: an item is External only when its OWN flag is exactly true.

export function isExternal(agent) {
  return agent?.externalSource === true;
}

// Lists are never filtered; only counts use this. ON returns the same array.
export function countable(list, includeExternal) {
  if (!Array.isArray(list)) return [];
  return includeExternal ? list : list.filter((a) => !isExternal(a));
}

export function splitCount(list) {
  let internal = 0;
  let external = 0;
  if (Array.isArray(list)) for (const a of list) { if (isExternal(a)) external += 1; else internal += 1; }
  return { internal, external };
}

// Group header: `internal + external`; the external part is null when 0.
export function formatGroupCount({ internal, external }) {
  return { main: String(internal), ext: external > 0 ? String(external) : null };
}

export function sourceLabel(agent) {
  return isExternal(agent) ? 'External' : 'Internal';
}

// rows carry agentId; agentById is a Map or plain object. Unknown agent / no agentId = internal (kept).
export function filterRowsByAgent(rows, agentById, includeExternal) {
  if (!Array.isArray(rows)) return [];
  if (includeExternal) return rows;
  const get = (id) => (agentById instanceof Map ? agentById.get(id) : agentById?.[id]);
  return rows.filter((r) => !(r?.agentId && isExternal(get(r.agentId))));
}

// ── Include-External switch helpers (client only — not mirrored to functions/) ──
export const STORAGE_KEY = 'ailib.includeExternal';

export function readStored(storage) {
  try {
    const s = storage === undefined ? globalThis.localStorage : storage;
    return s.getItem(STORAGE_KEY) === '1';
  } catch { return false; }
}

export function writeStored(v, storage) {
  try {
    const s = storage === undefined ? globalThis.localStorage : storage;
    s.setItem(STORAGE_KEY, v ? '1' : '0');
  } catch { /* storage unavailable */ }
}

// Chip ON remembers the switch value; chip OFF restores it (null -> false).
export function chipToggle(prev, chipOn) {
  if (chipOn) return { include: true, restore: prev.include };
  return { include: prev.restore ?? false, restore: null };
}

// ── Report CSV (client only) ──
// Server report rows carry `external: boolean`. The `Source` column exists ONLY when the switch is ON
// (OFF = internal rows only, so the CSV keeps today's shape).
export function rowSource(row) {
  return row?.external === true ? 'External' : 'Internal';
}

export function csvWithSource(rows, columns, headers, includeExternal) {
  if (!includeExternal) return { rows, columns, headers };
  return {
    rows: (rows || []).map((r) => ({ ...r, __source: rowSource(r) })),
    columns: [...columns, '__source'],
    headers: [...headers, 'Source'],
  };
}

// ── Export / CSV rows (client only) ──
// OFF = internal items only, no Source column. ON = every item plus a `Source` value per row.
export function exportRows(items, includeExternal, toRow = (x) => x, isExt = isExternal) {
  const rows = (Array.isArray(items) ? items : [])
    .filter((a) => includeExternal || !isExt(a))
    .map((a) => {
      const r = toRow(a);
      return includeExternal ? { ...r, Source: isExt(a) ? 'External' : 'Internal' } : r;
    });
  return { rows, withSource: !!includeExternal };
}
