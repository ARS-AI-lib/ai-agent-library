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
