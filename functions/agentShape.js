/**
 * Type-safe view of an /agents document (security fix F5, 2026-12-23). firestore.rules refuses wrong types on write;
 * this is the second layer, so one bad document can never take down a page or a scheduled job.
 * Two copies kept identical by functions/verify-agent-shape.cjs: src/lib/agentShape.js and functions/agentShape.js.
 * Use it wherever agent docs are loaded for display or for a whole-library loop.
 */
const TEXT = ['agentName', 'description', 'owner', 'team', 'creator', 'createdBy', 'input', 'output', 'reusable', 'reuseCondition', 'humanJob', 'tool', 'llm',
  'businessValue', 'permittedDomains', 'prohibitedUses', 'requiredSkills', 'dataPrivacy', 'developmentPhase', 'approvedBy', 'approvalStatus', 'deploymentStatus',
  'endpoint', 'archiveReason', 'rejectionReason', 'roleGroup', 'roleGroupReason', 'previousName', 'evaluationMetric', 'remark'];
const LIST = ['coreAbility', 'relatedRole', 'creatorEmails', 'category', 'approveArea', 'useCase', 'sdlcStage', 'sdlcProcessMapping', 'compatibleAgents',
  'childSkillIds', 'matchingAgent', 'roleGroupSecondary'];
const DATE = ['launchDate', 'createdAt', 'updatedAt', 'phaseSince', 'progressUpdatedAt', 'deployRequestedAt', 'deployDecidedAt', 'archivedAt', 'rejectedAt'];

const okDate = (v) => {
  if (typeof v?.toDate === 'function') return true;
  if (typeof v !== 'string' && typeof v !== 'number' && !(v instanceof Date)) return false;
  return !Number.isNaN(new Date(v).getTime());
};

/** Returns a copy of an /agents doc in which every known field has a type its readers can handle. Good values are untouched. */
function cleanAgent(raw) {
  const a = { ...raw };
  for (const k of TEXT) if (a[k] != null && typeof a[k] !== 'string') a[k] = typeof a[k] === 'number' ? String(a[k]) : '';
  for (const k of LIST) {
    if (a[k] == null || typeof a[k] === 'string') continue;
    a[k] = Array.isArray(a[k]) ? a[k].filter((x) => typeof x === 'string') : [];
  }
  for (const k of DATE) if (a[k] != null && !okDate(a[k])) a[k] = null;
  if (a.devProgress != null && typeof a.devProgress !== 'number' && typeof a.devProgress !== 'string') a.devProgress = 0;
  return a;
}

/** Firestore doc snapshot -> clean agent. The real document id always wins over a stored `id` field. */
const agentFromDoc = (d) => ({ ...cleanAgent(d.data()), id: d.id });

module.exports = { cleanAgent, agentFromDoc };
