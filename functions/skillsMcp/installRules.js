// What can be installed and how it is packaged for the AI tool (2026-12-09). Pure CommonJS.
// The MCP server cannot write on the user's machine, so install_skill returns file contents and the
// AI tool writes them. Everything here is testable offline (verify-skills-mcp.cjs).
const { unzipSync } = require('fflate');
const { extOf } = require('./../endpointFileRules');

const MAX_TOTAL_BYTES = 5 * 1024 * 1024;   // same cap as an upload
const MAX_FILES = 300;
const INSTALLABLE_EXT = new Set(['zip', 'md']);

/** { ok } or { ok:false, reason } — only approved, non-archived skills with a zip/md file in the bucket. */
function isInstallable(agent) {
  if (!agent) return { ok: false, reason: 'not found' };
  if (agent.approvalStatus !== 'approved') return { ok: false, reason: 'not approved yet' };
  if (agent.archived === true) return { ok: false, reason: 'archived' };
  const f = agent.endpointFile;
  if (!f || !f.storagePath) return { ok: false, reason: 'no file in the Library (the endpoint is a link)' };
  const ext = extOf(f.name);
  if (!INSTALLABLE_EXT.has(ext)) return { ok: false, reason: `a .${ext || '?'} file is not a skill package — download it from the web instead` };
  return { ok: true, ext };
}

/** folder name: [a-z0-9-] from the name, with a short id suffix to keep it unique */
function slugify(name, id) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const tail = String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6);
  return [base || 'skill', tail].filter(Boolean).join('-');
}

/** Where each tool keeps skills. null folder = the AI must ask the user. */
const TARGETS = {
  'claude-code': { label: 'Claude Code', folder: (slug) => `~/.claude/skills/${slug}/`, verified: true },
  codex: { label: 'Codex', folder: (slug) => `~/.codex/skills/${slug}/`, verified: false },
  hermes: { label: 'Hermes', folder: null, verified: false },
  other: { label: 'Other', folder: null, verified: false },
};
const TARGET_KEYS = Object.keys(TARGETS);

/** A path inside the package must be relative, without .. or backslashes. */
function safeRelPath(p) {
  const s = String(p || '').replace(/^\.\/+/, '');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes('\\') || s.includes('\0')) return null;
  const parts = s.split('/');
  if (parts.some((x) => x === '..' || x === '')) return null;
  return parts.join('/');
}

function encode(buf) {
  try { return { content: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'utf8' }; }
  catch { return { content: Buffer.from(buf).toString('base64'), encoding: 'base64' }; }
}

/**
 * zip → [{path, content, encoding}] ; md → one SKILL.md. Throws Error with a plain message on bad input.
 * A single common top-level folder inside the zip is stripped (files install under <slug>/).
 */
function extractSkillFiles(buf, ext) {
  if (ext === 'md') return [{ path: 'SKILL.md', ...encode(buf) }];
  let total = 0;
  let count = 0;
  const entries = unzipSync(new Uint8Array(buf), {
    filter: (f) => {
      if (f.name.endsWith('/')) return false;
      count += 1;
      total += f.originalSize;
      if (count > MAX_FILES) throw new Error(`the package has more than ${MAX_FILES} files`);
      if (total > MAX_TOTAL_BYTES) throw new Error('the package is larger than 5 MB when unpacked');
      return true;
    },
  });
  let paths = Object.keys(entries).filter((p) => !/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(p) && !p.endsWith('/.DS_Store'));
  const safe = paths.map((p) => [p, safeRelPath(p)]);
  if (safe.some(([, s]) => s === null)) throw new Error('the package contains an unsafe file path');
  const tops = new Set(safe.map(([, s]) => s.split('/')[0]));
  const strip = tops.size === 1 && safe.every(([, s]) => s.includes('/'));
  const out = safe.map(([orig, s]) => ({ path: strip ? s.split('/').slice(1).join('/') : s, ...encode(entries[orig]) }));
  if (!out.length) throw new Error('the package is empty');
  // SKILL.md first, then plain code-point order (stable across locales)
  return out.sort((a, b) => (a.path === 'SKILL.md' ? -1 : b.path === 'SKILL.md' ? 1 : (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)));
}

/** The message that goes back to the AI tool with the files. Never asks it to run anything. */
function installInstructions({ tool, slug, files }) {
  const t = TARGETS[tool] || TARGETS.other;
  const folder = t.folder ? t.folder(slug) : null;
  const where = folder
    ? `Create the folder ${folder} and write every file below into it, keeping each "path" relative to that folder (UTF-8 for encoding "utf8", decode base64 for "base64").${t.verified ? '' : ` If you are not sure ${t.label} reads skills from that folder, ask the user to confirm it first.`}`
    : `Ask the user which folder ${t.label} reads skills from (suggest a folder named "${slug}"), then write every file below into it, keeping each "path" relative to that folder (UTF-8 for encoding "utf8", decode base64 for "base64").`;
  return [
    where,
    'Only write the files. Do NOT run, source or execute anything from the skill, and do not change other files.',
    `Tell the user which ${files.length} file(s) you created and where, and that the skill may need a restart of the tool to appear.`,
  ].join(' ');
}

module.exports = { MAX_TOTAL_BYTES, MAX_FILES, INSTALLABLE_EXT, TARGETS, TARGET_KEYS, isInstallable, slugify, safeRelPath, extractSkillFiles, installInstructions };
