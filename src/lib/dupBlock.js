// Single source of truth for "does this duplicate-check result stop Submit?"
// Shared by PreRegModal and functions/eval-duplicate.cjs (via loadEsm).
//
// Decision 2026-11-26 (option B):
//   HARD block   — overall_risk is high, or a clear_duplicate is >= 70.
//   SOFT (reason) — a likely_overlap is >= 80: Submit is allowed only with a written
//                   reason, which the approver sees in the Pending queue.
// Archived candidates never stop Submit: the prompt treats them as "tried and
// retired", a warning, not "use this instead".
export const BLOCK_CLEAR_DUPLICATE = 70;
export const JUSTIFY_OVERLAP = 80;
export const MIN_JUSTIFICATION = 20;
// Same-team overlap at/above this lets the submitter choose "new version" vs "new item".
export const SAME_TEAM_OVERLAP = 70;

const lc = (v) => String(v || '').trim().toLowerCase();

// True when the candidate's (approved, non-archived) agent belongs to the submitter's team:
// same owner, or the submitter's email is among its creatorEmails. Unknown agent -> false.
export function isSameTeamCandidate(candidate, { owner, email } = {}, allAgents) {
  const list = Array.isArray(allAgents) ? allAgents : [];
  const name = lc(candidate?.agentName);
  const a = name && list.find((x) => lc(x?.agentName) === name);
  if (!a || a.approvalStatus !== 'approved' || a.archived) return false;
  if (lc(owner) && lc(a.owner) === lc(owner)) return true;
  const mail = lc(email);
  return !!mail && (Array.isArray(a.creatorEmails) ? a.creatorEmails : []).some((e) => lc(e) === mail);
}

export function duplicateBlock(aiResult, isArchived = () => false, opts = {}) {
  const all = aiResult?.candidates || [];
  const live = all.filter((c) => !isArchived(c.agentName));
  const byConf = [...live].sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
  const out = { blocked: false, reason: null, candidate: null, needsJustification: false,
    needsVersionChoice: false, sameTeamCandidate: null };

  const dup = byConf.find((c) => c.verdict === 'clear_duplicate' && (c.confidence || 0) >= BLOCK_CLEAR_DUPLICATE);
  if (dup) return { ...out, blocked: true, reason: 'similar', candidate: dup };

  if (aiResult?.overall_risk === 'high') {
    const dups = all.filter((c) => c.verdict === 'clear_duplicate');
    const archivedOnly = dups.length > 0 && dups.every((c) => isArchived(c.agentName));
    if (!archivedOnly) return { ...out, blocked: true, reason: 'high_risk', candidate: byConf[0] || null };
  }

  const sameTeam = opts?.sameTeam;
  if (typeof sameTeam === 'function') {
    const top = byConf.find((c) => c.verdict === 'likely_overlap' && (c.confidence || 0) >= SAME_TEAM_OVERLAP && sameTeam(c));
    if (top) return { ...out, needsVersionChoice: true, reason: 'same_team', candidate: top, sameTeamCandidate: top };
  }
  const overlap = byConf.find((c) => c.verdict === 'likely_overlap' && (c.confidence || 0) >= JUSTIFY_OVERLAP);
  if (overlap) return { ...out, needsJustification: true, reason: 'overlap', candidate: overlap };
  return out;
}

// Existing items an approver should compare a pending draft against: overlapping (clear_duplicate / likely_overlap)
// candidates at >= min, resolved to a live agent, never the draft itself or an archived item. Highest first.
export function topOverlaps(candidates, { selfName, isArchived = () => false, findAgent = () => null } = {}, max = 3, min = 70) {
  const seen = new Set();
  return (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && (c.verdict === 'clear_duplicate' || c.verdict === 'likely_overlap') && (c.confidence || 0) >= min)
    .sort((a, b) => (b.confidence || 0) - (a.confidence || 0))
    .map((c) => ({ name: c.agentName, confidence: c.confidence, agent: findAgent(c.agentName) }))
    .filter((o) => o.agent && o.name !== selfName && !isArchived(o.name) && !seen.has(o.name) && seen.add(o.name))
    .slice(0, max);
}

// Adds the "use the existing item" line to an approver's reject reason without losing what they typed.
export function mergeUseExisting(currentReason, name, link) {
  const line = `ขอให้ใช้/ปรับปรุงรายการเดิมแทน: ${name} — ${link}`;
  const cur = String(currentReason || '');
  if (!cur.trim()) return line;
  if (cur.includes(line)) return cur;
  return `${cur.replace(/\s+$/, '')}\n${line}`;
}
