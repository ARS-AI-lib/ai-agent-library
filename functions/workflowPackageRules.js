/**
 * Who shares a workflow's endpoint package (security fix F1, 2026-12-23).
 *
 * `childSkillIds` is typed by the workflow's own creator, so being listed there proves nothing about the listed
 * skill. A member shares the workflow's package only when BOTH docs were registered by the same person.
 * `createdBy` is the signal because the create rule forces it to the caller's uid and no client branch can change
 * it; creatorEmails / creator / users.email are all user-typed and must never be used here.
 * Any other listed skill stays a member for display and progress, but keeps its own file and endpoint.
 * Client mirror: sharesWorkflowPackage() in src/lib/endpointFiles.js.
 */
const { checkAgentActor } = require('./agentReadyRules');

function sharesPackage(workflow, member) {
  return workflow?.isWorkflow === true && !!member && member.isWorkflow !== true
    && typeof workflow.createdBy === 'string' && workflow.createdBy !== '' && workflow.createdBy === member.createdBy;
}

/** The pointer fields a skill takes from the workflow (never the bytes). */
const sharedPatch = (data, FieldValue) => ({
  endpoint: data.endpoint || '',
  endpointFile: data.endpointFile ? data.endpointFile : FieldValue.delete(),
  endpointFileVersion: data.endpointFileVersion || 0,
  endpointUrlSetAt: data.endpointUrlSetAt ? data.endpointUrlSetAt : FieldValue.delete(),
  updatedAt: FieldValue.serverTimestamp(),
});

/**
 * Copies the workflow's endpoint pointer fields onto the members that share its package AND that `actor` may act on.
 * Returns the ids it left alone. Throws nothing the caller must handle beyond Firestore errors.
 */
async function mirrorPackage({ db, ownerRef, actor, FieldValue }) {
  const data = (await ownerRef.get()).data() || {};
  if (data.isWorkflow !== true) return { updated: [], skipped: [] };
  const ids = [...new Set((Array.isArray(data.childSkillIds) ? data.childSkillIds : [])
    .filter((id) => typeof id === 'string' && id && !id.includes('/')))];
  if (!ids.length) return { updated: [], skipped: [] };
  const snaps = await db.getAll(...ids.map((id) => db.collection('agents').doc(id)));
  const may = (s) => s.exists && sharesPackage(data, s.data()) && s.data().ownEndpoint !== true && checkAgentActor({ agent: s.data(), ...actor }) === null;
  const targets = snaps.filter(may);
  const patch = sharedPatch(data, FieldValue);
  if (targets.length) {
    const batch = db.batch();
    targets.forEach((s) => batch.update(s.ref, patch));
    await batch.commit();
  }
  return { updated: targets.map((s) => s.id), skipped: snaps.filter((s) => !may(s)).map((s) => s.id) };
}

/**
 * May `agentId` serve the bucket object at `filePath`? Only its own folder, or the folder of a workflow whose package
 * it shares. The stored path is data: never download it without this check (round 1, 2026-12-24).
 */
async function fileBelongsTo(db, prefix, agentId, agent, filePath) {
  if (typeof filePath !== 'string') return false;
  const seg = filePath.split('/');
  if (seg.length < 3 || seg[0] !== prefix || !seg[1] || seg.some((x) => x === '' || x === '.' || x === '..')) return false;
  if (seg[1] === agentId) return true;
  const snap = await db.collection('agents').doc(seg[1]).get();
  const wf = snap.exists ? snap.data() : null;
  return sharesPackage(wf, agent) && Array.isArray(wf.childSkillIds) && wf.childSkillIds.includes(agentId);
}

module.exports = { sharesPackage, sharedPatch, mirrorPackage, fileBelongsTo };
