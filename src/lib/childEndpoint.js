// Linked skills with their own endpoint, and combined parent ratings (2026-12-25).
// Spec: docs/superpowers/specs/2026-12-25-child-endpoint-rating-design.md. Server side: functions/childEndpointRules.js.
// Nothing here is stored: the combined rating is worked out each time it is shown.
import { pairedSubSkills, isWorkflow } from './agentUtils';
import { STAR_LEVELS, readStats } from './agentStats';

const live = (a) => a?.approvalStatus === 'approved' && a.archived !== true;

// Ratings are pooled only between items of the same owner. childSkillIds is typed by the parent's creator, so linking
// another team's skill must not take over its stars.
function sameOwner(a, b) {
  if (a.createdBy && a.createdBy === b.createdBy) return true;
  const mine = new Set((a.creatorEmails || []).map((e) => String(e || '').toLowerCase()).filter(Boolean));
  return (b.creatorEmails || []).some((e) => mine.has(String(e || '').toLowerCase()));
}

/** parents: skillId → [parent agents]; children: parentId → [skill ids]. */
export function buildFamilies(allAgents = []) {
  const parents = new Map();
  const children = new Map();
  for (const p of allAgents) {
    if (!live(p)) continue;
    const kids = pairedSubSkills(p, allAgents).filter((k) => live(k) && sameOwner(p, k));
    if (!kids.length) continue;
    children.set(p.id, kids.map((k) => k.id));
    for (const k of kids) parents.set(k.id, [...(parents.get(k.id) || []), p]);
  }
  return { parents, children };
}

/**
 * Where this item's rating comes from.
 *   ids    — the items whose ratings are shown here ([] = none, rate on the parent)
 *   rateOn — null = rate on this item, else the parent to rate on
 *   parent — the parent this skill is linked under (null for a parent / an unlinked item)
 */
export function ratingSource(agent, allAgents = [], fam = buildFamilies(allAgents)) {
  const kids = fam.children.get(agent?.id);
  if (kids) return { ids: [agent.id, ...kids], rateOn: null, parent: null };
  const parents = fam.parents.get(agent?.id);
  if (!parents) return { ids: agent?.id ? [agent.id] : [], rateOn: null, parent: null };
  const parent = parents.find((p) => p.endpoint && p.endpoint === agent.endpoint) || parents[0];
  if (agent.ownEndpoint === true) return { ids: [agent.id], rateOn: null, parent };
  // The Starter skill of a workflow stands for the whole workflow.
  const starterOf = parents.find((p) => isWorkflow(p) && p.childSkillIds?.[0] === agent.id);
  if (starterOf) return { ids: [starterOf.id, ...fam.children.get(starterOf.id)], rateOn: starterOf, parent: starterOf };
  return { ids: [], rateOn: parent, parent };
}

/** Sum the star buckets of several /agentStats docs: every review counts once, with the same weight. */
export function sumRatings(list) {
  const out = Object.fromEntries(STAR_LEVELS.map((i) => [`r${i}`, 0]));
  for (const raw of list) {
    const s = readStats(raw);
    for (const i of STAR_LEVELS) out[`r${i}`] += s[`r${i}`];
  }
  return out;
}

/** The stats map for cards, table and Sort: usage stays per item, ratings follow ratingSource(). */
export function familyStatsMap(statsById, allAgents = []) {
  const fam = buildFamilies(allAgents);
  const out = new Map(statsById);
  for (const a of allAgents) {
    if (!fam.children.has(a.id) && !fam.parents.has(a.id)) continue;
    const { ids } = ratingSource(a, allAgents, fam);
    out.set(a.id, { ...(statsById.get(a.id) || {}), ...sumRatings(ids.map((id) => statsById.get(id))) });
  }
  return out;
}

/** The "separate endpoint" mark is for the item's creator and Staff or above only. */
export function canSeeEndpointMark({ isCreator, isAdmin, role }) {
  return !!isCreator || !!isAdmin || ['staff', 'approver', 'techCoach', 'committee', 'admin'].includes(role);
}
