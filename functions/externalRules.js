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

module.exports = { isExternal, countable, splitCount, sourceLabel, filterRowsByAgent };
