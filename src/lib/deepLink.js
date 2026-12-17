// Share link + deep-link decision (2026-12-17). Pure — no React, no Firebase.
//
// A share link is the existing deep link App.jsx already consumes (`?agent=<id>`, used by Teams
// notifications): sign-in happens first, then the item's detail modal opens. The canonical origin is
// fixed on purpose — a link copied on localhost or the test site must still be a link a colleague can open.
export const SHARE_ORIGIN = 'https://wolfy-ai-library.web.app';

export function shareUrl(agentId) {
  return `${SHARE_ORIGIN}/?agent=${encodeURIComponent(agentId)}`;
}

// Only published items are worth sharing: a pending/rejected/archived id would not open for the recipient.
export function canShare(agent) {
  return !!agent && agent.approvalStatus === 'approved' && agent.archived !== true;
}

/**
 * What to do with the URL params once the library has loaded.
 *   open      the item is in the viewer's library → open its detail modal
 *   queue     the viewer can work the approval queue (approver/staff/committee/admin) → open it
 *             (Teams "needs approval" links point at items that are still pending)
 *   notfound  a shared id the viewer cannot see (pending/archived/typo) and no queue to fall back on → tell them
 *   none      nothing to do
 */
export function deepLinkOutcome({ agent, id, view, canOpenQueue }) {
  if (!id && !view) return 'none';
  if (agent) return 'open';
  if (id) return canOpenQueue ? 'queue' : 'notfound';
  return view === 'pending' && canOpenQueue ? 'queue' : 'none';
}
