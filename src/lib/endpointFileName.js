// Client mirror of functions/endpointFileName.js (2026-12-18): the standard name an uploaded file gets, which file
// types an item accepts, and the hint shown on the upload pages. The SERVER is the authority — this only lets the
// UI preview the name and filter the file picker. functions/verify-endpoint-file-name.cjs fails if the two drift.

export const ALL_EXT = ['zip', 'md', 'txt', 'pdf', 'csv'];
export const SKILL_EXT = ['zip', 'md'];
const SLUG_MAX = 80;

/** Skill = aiAgent false + skillMd true; a workflow is a Skill. */
export function isSkillItem(agent) {
  if (!agent) return false;
  return agent.isWorkflow === true || (agent.aiAgent === false && agent.skillMd === true);
}

export function allowedExtFor(agent) { return isSkillItem(agent) ? [...SKILL_EXT] : [...ALL_EXT]; }

export function acceptAttrFor(agent) { return allowedExtFor(agent).map((e) => `.${e}`).join(','); }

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

export function standardFileName({ agentId, agentName, ext }) {
  const slug = slugOf(agentName);
  const e = String(ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${idPart(agentId)}${slug ? `_${slug}` : ''}${e ? `.${e}` : ''}`;
}

/** Thai hint for the upload pages: accepted types, what is recommended, and that the system names the file. */
export function fileHint(agent) {
  const types = allowedExtFor(agent).map((e) => `.${e}`).join(' ');
  const skill = isSkillItem(agent);
  return skill
    ? `Skill รองรับเฉพาะ ${types.split(' ').join(' และ ')} — แนะนำ .zip ที่มีไฟล์ SKILL.md (ใส่ name และ description ในส่วนหัว) หรือ .md ไฟล์เดียว เพื่อให้ติดตั้งผ่าน AI tool (MCP) ได้ · ระบบจะตั้งชื่อไฟล์ให้อัตโนมัติ`
    : `รองรับ ${types} · ระบบจะตั้งชื่อไฟล์ให้อัตโนมัติ`;
}
