// Standard names for uploaded endpoint files (2026-12-18). Pure CommonJS — the authority for attachEndpointFile,
// the rename script and verify-endpoint-file-name.cjs. src/lib/endpointFileName.js mirrors it for the UI
// (a drift test compares them), so edit both together.
//
//   <id first 3>_<id last 5>_<slug of the Library name>.<ext>      all lowercase
//
// The id part makes every name unique even when two items share a name or the name has no English at all.

const ALL_EXT = ['zip', 'md', 'txt', 'pdf', 'csv'];
const SKILL_EXT = ['zip', 'md'];     // Skill / Workflow skills: only installable package formats
const SLUG_MAX = 80;

/** Skill = aiAgent false + skillMd true (same as getType). A workflow is a Skill (§38). */
function isSkillItem(agent) {
  if (!agent) return false;
  return agent.isWorkflow === true || (agent.aiAgent === false && agent.skillMd === true);
}

function allowedExtFor(agent) { return isSkillItem(agent) ? [...SKILL_EXT] : [...ALL_EXT]; }

function idPart(agentId) {
  const s = String(agentId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${s.slice(0, 3)}_${s.slice(-5)}`;
}

function slugOf(name) {
  return String(name || '')
    .replace(/\.(md|zip)\s*$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
}

function standardFileName({ agentId, agentName, ext }) {
  const slug = slugOf(agentName);
  const e = String(ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${idPart(agentId)}${slug ? `_${slug}` : ''}${e ? `.${e}` : ''}`;
}

/** One existing item → what its file should be called, or null when there is nothing to do. Never touches storagePath. */
function planRename(agent) {
  const f = agent?.endpointFile;
  const from = String(f?.name || '').trim();
  if (!from) return null;
  const m = /\.([A-Za-z0-9]+)$/.exec(from);
  const to = standardFileName({ agentId: agent.id, agentName: agent.agentName, ext: m ? m[1] : '' });
  return to === from ? null : { from, to };
}

/** Library rename approved (decideRenameRequest): what the file should be called under the NEW name, or null. */
function planRenameForNewName(agent, agentId, newName) {
  return planRename({ ...(agent || {}), id: agentId, agentName: newName });
}

module.exports = { planRename, planRenameForNewName, ALL_EXT, SKILL_EXT, SLUG_MAX, isSkillItem, allowedExtFor, standardFileName };
