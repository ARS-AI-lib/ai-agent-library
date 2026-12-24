// Single source of truth for "which pending items is THIS user responsible
// for?" — used by both the Pending queue itself (PendingApprovalModal) and the
// badge counter on the Pending button (App.jsx).
//
// 2026-08-12: these two disagreed. The modal filtered by the viewer's
// approveAreas, but the badge counted `pending.length + deployRequests.length`
// raw, so an approver saw a badge of N, clicked it, and found an empty (or
// much shorter) list — the difference being items belonging to OTHER areas
// that they can neither see nor act on. Reported as "เห็นเลข badge แต่กดเข้าไป
// ไม่เห็นข้อมูล". Rather than copy the filter into App.jsx (which is how the
// two drifted apart in the first place), both now call these functions — same
// anti-drift discipline as normalizeProgress / agentApproveAreas /
// isInternalToolName.
import { agentApproveAreas } from './approveAreas';
import { isApproverRole, talentBlocksDecision } from './talent';
import { isPairedSubSkill, pairedSubSkills, canDecideRename, isWorkflow, childSkillIdList, matchingAgentNames } from './agentUtils';

/**
 * Build the viewer context both filters need.
 *   fullAccess     admin/committee see and may act on everything, any area.
 *   areas          the viewer's own approveAreas (Set).
 *   uid            used for the base-user "own submissions" fallback.
 *   categoryAreaMap  live /config/schema.categoryAreaMap overrides, so a
 *                  brand-new category routes correctly before approveAreas.js's
 *                  code-level table is updated.
 */
export function queueViewer({ isAdmin, isCommittee, role, approveAreas = [], uid, email, categoryAreaMap }) {
  return {
    fullAccess: !!(isAdmin || isCommittee),
    areas: new Set(approveAreas || []),
    uid: uid || null,
    email: String(email || '').trim().toLowerCase(),
    categoryAreaMap,
    // Rename decisions use a NARROWER set than fullAccess — admin or an
    // approver of the area, never committee and never staff (canDecideRename,
    // mirroring the server's RENAME_DECIDER_ROLES). So the raw role and the
    // raw area list are carried through rather than collapsed into fullAccess.
    role: role || null,
    isAdmin: !!isAdmin,
    areaList: Array.isArray(approveAreas) ? approveAreas : [],
  };
}

/** Did this viewer register the item, or are they listed as one of its creators? */
export function isOwnItem(agent, v) {
  if (v.uid && agent?.createdBy === v.uid) return true;
  const emails = Array.isArray(agent?.creatorEmails) ? agent.creatorEmails : [];
  return !!v.email && emails.some((e) => String(e || '').toLowerCase() === v.email);
}

/**
 * May this viewer make an approval / deploy decision on `agent`? Mirror of mayDecide() + talentBlocked() in
 * firestore.rules (2026-12-24): admin anything; committee anything but their own; approver / Tech Coach only items
 * in their STORED Approve Areas and never their own. Staff and base users have no decide right in the rules; they are
 * left as before because their lists only drive visibility.
 */
export function canDecideItem(agent, v) {
  if (v.isAdmin || v.role === 'admin') return true;
  if (v.fullAccess) return !isOwnItem(agent, v);
  if (!isApproverRole(v.role) && v.role !== 'staff') return true;   // base users only ever see/withdraw their own
  if (talentBlocksDecision(agentApproveAreas(agent, v.categoryAreaMap), v.role)) return false;
  if (v.role === 'staff') return true;
  return !isOwnItem(agent, v) && (Array.isArray(agent?.approveArea) ? agent.approveArea : []).some((a) => v.areas.has(a));
}

/**
 * Skills decided together with a parent's deploy request: paired AND registered by the same person. A skill that
 * only claims the parent (name or creator text) keeps its own row, so it is never approved unseen.
 */
export function deployCascade(parent, agents) {
  return pairedSubSkills(parent, agents).filter((s) => !!parent.createdBy && s.createdBy === parent.createdBy);
}

function inMyAreas(agent, v) {
  return agentApproveAreas(agent, v.categoryAreaMap).some((area) => v.areas.has(area));
}

/**
 * New-entry approval queue, scoped to the viewer.
 *   admin/committee → everything
 *   approver with matching items → just their areas
 *   otherwise → only their own submissions, so a base "user" can still track
 *     and withdraw what they filed. (An approver whose areas happen to be
 *     empty today also lands here — see queueAreaEmptyForApprover, which
 *     exists so the UI can tell those two apart.)
 */
export function visiblePending(pending, v) {
  if (v.fullAccess) return pending;
  const areaMatches = pending.filter((a) => inMyAreas(a, v));
  if (areaMatches.length > 0) return areaMatches;
  return pending.filter((a) => a.createdBy === v.uid);
}

/**
 * Review order for the New queue (2026-12-17). A submission that registers several docs at once
 * (Agent + sub-skills, or a Workflow + its Starter + member skills) lands in `pending` as separate
 * rows. The approver must read the MAIN item first, so each group is emitted together, head first:
 *   Agent + Skill   → the Agent, then its skills
 *   Workflow skills → the workflow, then the Starter skill (childSkillIds[0]), then the other members in step order
 * A group sits where its first member appeared (so the list stays chronological) and the head is
 * promoted to the front of it. Items that belong to no group are untouched; the input is not mutated.
 * If the head is not in `list` (e.g. outside the viewer's area) the lowest-ranked member leads.
 */
export function orderPendingForReview(list) {
  const items = Array.isArray(list) ? list : [];
  const byId = new Map(items.map((a, i) => [a.id, { a, i }]));
  const sameSubmitter = (x, y) => x.createdBy && x.createdBy === y.createdBy;
  const placement = (a) => {
    // Workflow member: ranked by its step, under the workflow doc.
    const wf = items.find((w) => isWorkflow(w) && w.id !== a.id && childSkillIdList(w).includes(a.id));
    if (wf) return { head: wf.id, rank: 1 + childSkillIdList(wf).indexOf(a.id) };
    if (isWorkflow(a)) return { head: a.id, rank: 0 };
    // Agent + Skill: linked by doc id (childSkillIds) or, for a same-submission batch, by the parent's name.
    const parent = items.find((p) => p.id !== a.id && !isWorkflow(p)
      && (childSkillIdList(p).includes(a.id) || (sameSubmitter(p, a) && matchingAgentNames(a).includes(p.agentName))));
    if (parent) return { head: parent.id, rank: 1000 };
    return { head: a.id, rank: 0 };
  };
  const groups = new Map();   // head id → [{ a, i, rank }]
  const order = [];
  items.forEach((a, i) => {
    const { head, rank } = placement(a);
    const key = byId.has(head) ? head : `${head}:absent`;
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push({ a, i, rank });
  });
  return order.flatMap((k) => groups.get(k).sort((x, y) => x.rank - y.rank || x.i - y.i).map((m) => m.a));
}

/**
 * Deployment-request queue, same visibility policy as new-entry approval.
 * Paired sub-skills are dropped first: they are cascaded to 'requested'
 * alongside their parent Agent, but the parent represents the whole package,
 * so they must never appear (or be counted) as separate line items.
 */
export function visibleDeployRequests(deployRequests, agents, v) {
  const carried = new Set(deployRequests.filter((p) => !isPairedSubSkill(p, agents))
    .flatMap((p) => deployCascade(p, agents).map((s) => s.id)));
  const parentsOnly = deployRequests.filter((a) => !carried.has(a.id));
  if (v.fullAccess) return parentsOnly;
  return parentsOnly.filter((a) => inMyAreas(a, v));
}

/**
 * True when the viewer IS a scoped approver but nothing in their areas is
 * pending right now — distinct from having no approver rights at all, which
 * otherwise renders identically (own-submissions-only, no explanation).
 */
export function queueAreaEmptyForApprover(pending, v) {
  return !v.fullAccess && v.areas.size > 0 && !pending.some((a) => inMyAreas(a, v));
}

/**
 * Rename-request queue (2026-08-20). Lives here for the same reason the other
 * two do: it was written inline in PendingApprovalModal and therefore invisible
 * to the badge, so a rename request sat in the queue with no counter — the
 * exact drift this module was created to stop, repeated for a third queue.
 *
 * Requests whose agent no longer resolves are dropped: the row cannot render
 * an owner/area without it, and it cannot be counted either or the badge would
 * promise an item the modal will not show.
 *
 * Returns [{ r, agent }] so the modal renders straight from it.
 */
export function visibleRenameRequests(renameReqs, agents, v) {
  return (renameReqs || [])
    .map((r) => ({ r, agent: agents.find((a) => a.id === r.agentId) }))
    .filter(({ agent }) => !!agent)
    .filter(({ agent }) => canDecideRename(
      v.role, v.isAdmin, v.areaList, agentApproveAreas(agent, v.categoryAreaMap),
    ));
}

/**
 * Skill → Agent link requests (2026-09-30). A skill whose AI-suggested parent
 * awaits confirmation carries linkSuggestion.status === 'pending'. Mirror of
 * functions/linkRules.js checkLinkDecider (server is authoritative):
 * admin · staff · approver of the TARGET's area · a creator of either side.
 * `pool` = approved + pending docs (a new skill is usually still pending).
 * Returns [{ skill, target }].
 */
export function canDecideLink(v, skill, target) {
  if (v.isAdmin || v.role === 'admin') return true;
  const mine = (d) => (Array.isArray(d?.creatorEmails) ? d.creatorEmails : []).some((e) => String(e || '').toLowerCase() === v.email);
  if (v.email && (mine(skill) || mine(target))) return true;
  const areas = Array.isArray(target?.approveArea) ? target.approveArea : [];
  if (talentBlocksDecision(areas, v.role)) return false;   // Talent targets: Tech Coach only
  if (v.role === 'staff') return true;
  return isApproverRole(v.role) && areas.some((a) => v.areaList.includes(a));
}
export function visibleLinkRequests(pool, v) {
  const list = pool || [];
  return list
    .filter((s) => s?.linkSuggestion?.status === 'pending' && s.approvalStatus !== 'rejected')
    .map((skill) => ({ skill, target: list.find((a) => a.id === skill.linkSuggestion.agentId) }))
    .filter(({ skill, target }) => !!target && canDecideLink(v, skill, target));
}

/**
 * Assessment re-assessment reviews (2026-11-27). Same audience as the server's
 * decideReassessment: admin (all) or an approver whose areas overlap the
 * review's STORED approveArea. Committee/staff see none. Unresolvable agents
 * are dropped so the badge never promises a row the modal cannot draw.
 * Returns [{ r, agent }].
 */
export function visibleAssessmentReviews(reviews, agents, v) {
  return (reviews || [])
    .map((r) => ({ r, agent: (agents || []).find((a) => a.id === r.agentId) }))
    .filter(({ agent }) => !!agent)
    // A requester can never confirm their own re-assessment (server refuses too) — hide it from list + badge —
    // except an admin, who may confirm their own (single-admin teams; user ruling 2026-11-27).
    .filter(({ r }) => (v.isAdmin || v.role === 'admin') || !(v.uid && r.requestedByUid && r.requestedByUid === v.uid))
    .filter(({ r }) => {
      if (v.isAdmin || v.role === 'admin') return true;
      if (!isApproverRole(v.role)) return false;
      const areas = Array.isArray(r.approveArea) ? r.approveArea : [r.approveArea];
      if (talentBlocksDecision(areas, v.role)) return false;
      return areas.some((a) => v.areaList.includes(a));
    });
}

/** The number the Pending badge shows — exactly what the modal will list. */
export function pendingBadgeCount(pending, deployRequests, renameReqs, agents, v, reviews = []) {
  return visiblePending(pending, v).filter((a) => canDecideItem(a, v)).length
    + visibleDeployRequests(deployRequests, agents, v).filter((a) => canDecideItem(a, v)).length
    + visibleRenameRequests(renameReqs, agents, v).length
    + visibleLinkRequests([...(agents || []), ...(pending || [])], v).length
    + visibleAssessmentReviews(reviews, agents, v).length;
}
