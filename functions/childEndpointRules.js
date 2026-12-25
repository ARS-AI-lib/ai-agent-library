/**
 * Linked skills with their own endpoint (2026-12-25). `ownEndpoint: true` = this skill publishes its own file or URL
 * and no longer follows its parent's. Written only by Cloud Functions. Spec:
 * docs/superpowers/specs/2026-12-25-child-endpoint-rating-design.md
 */
const norm = (v) => String(v || '').trim();
const lower = (v) => norm(v).toLowerCase();

/** Same rule as sameSubmitter() in src/lib/agentUtils.js. */
const sameSubmitter = (a, b) => (!!a?.createdBy && a.createdBy === b?.createdBy)
  || (!!lower(a?.creator) && lower(a?.creator) === lower(b?.creator));

/** Every live Agent / workflow this skill is linked under. Returns [{ id, ref, data }]. */
async function findParents(db, agentId, agent) {
  if (!agent || agent.isWorkflow === true || !(agent.aiAgent === false && agent.skillMd === true)) return [];
  const col = db.collection('agents');
  const names = [...new Set((Array.isArray(agent.matchingAgent) ? agent.matchingAgent : [agent.matchingAgent])
    .filter((n) => typeof n === 'string' && norm(n)))].slice(0, 30);
  const [byId, byName] = await Promise.all([
    col.where('childSkillIds', 'array-contains', agentId).get(),
    names.length ? col.where('agentName', 'in', names).get() : { docs: [] },
  ]);
  const isAgent = (d) => !(d.aiAgent === false && d.skillMd === true);
  const out = new Map();
  byId.docs.forEach((d) => { const x = d.data(); if (x.isWorkflow === true || isAgent(x)) out.set(d.id, d); });
  byName.docs.forEach((d) => { const x = d.data(); if (x.isWorkflow !== true && isAgent(x) && sameSubmitter(agent, x)) out.set(d.id, d); });
  return [...out.values()]
    .filter((d) => d.id !== agentId && d.data().approvalStatus === 'approved' && d.data().archived !== true)
    .map((d) => ({ id: d.id, ref: d.ref, data: d.data() }));
}

// Compare as URLs: what gets stored is normalised ("https://host" → "https://host/"), older parent values may not be.
const href = (v) => { try { return new URL(norm(v)).href; } catch { return norm(v); } };
const isParentUrl = (url, parents) => !!norm(url) && parents.some((p) => href(p.data.endpoint) === href(url));

/**
 * What a linked skill already owns, before it publishes something itself. Pointers copied from a parent are NOT its
 * own: treating a workflow's file as "the previous version" would file it under the skill's history.
 */
function ownStart({ fresh, agentId, prefix, parents, maxRow }) {
  // The version counter never goes below this doc's own history: a pointer copied from a workflow can be lower.
  const own = { ...fresh, endpointFileVersion: Math.max(Number(fresh.endpointFileVersion || 0), maxRow) };
  if (fresh.ownEndpoint === true || !parents.length) return own;
  const path = fresh.endpointFile?.storagePath || '';
  const borrowedFile = !!path && !path.startsWith(`${prefix}/${agentId}/`);
  if (!borrowedFile && !isParentUrl(fresh.endpoint, parents)) return own;
  return { ...fresh, endpoint: '', endpointFile: undefined, endpointFileVersion: maxRow };
}

/**
 * The parent whose endpoint a skill may go back to. It must be a parent registered by the same person, or one the
 * actor may act on: childSkillIds is typed by the parent's creator, so being listed proves nothing.
 */
function pickSharedParent(agent, parents, mayActOn) {
  const ok = parents.filter((p) => norm(p.data.endpoint)
    && ((!!agent.createdBy && agent.createdBy === p.data.createdBy) || mayActOn(p.data)));
  return ok.find((p) => p.data.isWorkflow === true) || ok[0] || null;
}

module.exports = { findParents, isParentUrl, ownStart, pickSharedParent };
