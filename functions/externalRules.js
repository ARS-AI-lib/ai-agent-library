'use strict';
// External skills rule (server). Mirror of src/lib/external.js — edit both together
// (functions/verify-external.cjs fails on drift).

function isExternal(agent) {
  return agent?.externalSource === true;
}

function countable(list, includeExternal) {
  if (!Array.isArray(list)) return [];
  return includeExternal ? list : list.filter((a) => !isExternal(a));
}

function splitCount(list) {
  let internal = 0;
  let external = 0;
  if (Array.isArray(list)) for (const a of list) { if (isExternal(a)) external += 1; else internal += 1; }
  return { internal, external };
}

function sourceLabel(agent) {
  return isExternal(agent) ? 'External' : 'Internal';
}

function filterRowsByAgent(rows, agentById, includeExternal) {
  if (!Array.isArray(rows)) return [];
  if (includeExternal) return rows;
  const get = (id) => (agentById instanceof Map ? agentById.get(id) : agentById?.[id]);
  return rows.filter((r) => !(r?.agentId && isExternal(get(r.agentId))));
}

// ── Report callables (server only — not mirrored to the client) ──
// Strict boolean: only true counts; undefined/null = false; any other type is rejected.
function parseIncludeExternal(data, HttpsError) {
  const v = data && typeof data === 'object' ? data.includeExternal : undefined;
  if (v === undefined || v === null) return false;
  if (typeof v !== 'boolean') throw new HttpsError('invalid-argument', 'includeExternal must be a boolean.');
  return v;
}

// Filter report rows by their agent (OFF drops external; unknown agent kept) and tag each with external: boolean.
function reportRows(rows, agentById, includeExternal, idKey = 'agentId') {
  if (!Array.isArray(rows)) return [];
  const get = (id) => (agentById instanceof Map ? agentById.get(id) : agentById?.[id]);
  const out = [];
  for (const r of rows) {
    const ext = !!(r && r[idKey] && isExternal(get(r[idKey])));
    if (ext && !includeExternal) continue;
    out.push({ ...r, external: ext });
  }
  return out;
}

module.exports = { isExternal, countable, splitCount, sourceLabel, filterRowsByAgent, parseIncludeExternal, reportRows };
