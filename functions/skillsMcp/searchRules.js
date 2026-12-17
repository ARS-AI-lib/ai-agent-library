'use strict';
// Ranking for the MCP search_skills tool (2026-12-10). Pure. Same recipe as ALPHA's capability_search (CLAUDE.md §18):
// hybrid, never semantic-only — a keyword arm (wins when the wording overlaps literally) and an embedding arm (lets a
// Thai question find an English skill), fused with reciprocal rank so a hit in both arms floats up and recall can only
// go up compared with the keyword search alone. No score floor: cosine cannot tell real from irrelevant (§18), the AI
// reading the results decides relevance.

const norm = (s) => String(s || '').toLowerCase();
const SEM_TOP = 12;      // how many embedding hits join the fusion (same calibration as skills.js)
const RRF_K = 60;

/** Ids with a keyword score > 0, best first. `rows` = [{ id, a }] (the installable agents). */
function lexicalRank(rows, query) {
  const words = norm(query).split(/\s+/).filter((w) => w.length > 1);
  return rows.map(({ id, a }) => {
    const name = norm(a.agentName);
    const rest = norm([a.description, a.owner, a.category, a.coreAbility, a.relatedRole].flat().join(' '));
    return { id, s: words.reduce((n, w) => n + (name.includes(w) ? 3 : 0) + (rest.includes(w) ? 1 : 0), 0) };
  }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).map((x) => x.id);
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/** Top embedding hits among `ids` (those with a stored vector), best first. */
function semanticRank(queryVec, vectors, ids, top = SEM_TOP) {
  return ids.filter((id) => vectors.has(id))
    .map((id) => ({ id, s: cosine(queryVec, vectors.get(id)) }))
    .sort((x, y) => y.s - x.s).slice(0, top).map((x) => x.id);
}

/** Reciprocal-rank fusion of ranked id lists → at most `limit` ids. */
function fuse(lists, limit) {
  const score = new Map();
  for (const list of lists) list.forEach((id, i) => score.set(id, (score.get(id) || 0) + 1 / (RRF_K + i + 1)));
  return [...score.entries()].sort((x, y) => y[1] - x[1]).slice(0, limit).map(([id]) => id);
}

module.exports = { SEM_TOP, lexicalRank, cosine, semanticRank, fuse };
