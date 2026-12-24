// What can be installed and how it is packaged for the AI tool (2026-12-09). Pure CommonJS.
// The MCP server cannot write on the user's machine, so install_skill returns file contents and the
// AI tool writes them. Everything here is testable offline (verify-skills-mcp.cjs).
//
// Package rule (user decision 2026-12-09): a skill package is a .md file or a .zip that contains a SKILL.md with
// frontmatter `name` + `description`. The installed folder is named after that `name` (that is what the AI tool
// shows and the user types), not after the Library name. A bad package is only warned about at upload.
const { unzipSync } = require('fflate');
const { extOf } = require('./../endpointFileRules');

const MAX_TOTAL_BYTES = 5 * 1024 * 1024;   // same cap as an upload
const MAX_FILES = 300;
const MAX_NAME = 64;
const INSTALLABLE_EXT = new Set(['zip', 'md']);
const MARKER_FILE = '.ailib.json';

/** Where each tool keeps skills. null folder = the AI must ask the user. */
const TARGETS = {
  'claude-code': { label: 'Claude Code', folder: (name) => `~/.claude/skills/${name}/`, verified: true },
  codex: { label: 'Codex', folder: (name) => `~/.codex/skills/${name}/`, verified: false },
  hermes: { label: 'Hermes', folder: null, verified: false },
  other: { label: 'Other', folder: null, verified: false },
};
const TARGET_KEYS = Object.keys(TARGETS);

/** A path inside the package must be relative, without .. or backslashes. */
function safeRelPath(p) {
  const s = String(p || '').replace(/^\.\/+/, '');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes('\\') || s.includes('\0')) return null;
  const parts = s.split('/');
  if (parts.some((x) => x === '..' || x === '' || x === '__proto__' || x === 'constructor' || x === 'prototype')) return null;
  return parts.join('/');
}

function encode(buf) {
  try { return { content: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'utf8' }; }
  catch { return { content: Buffer.from(buf).toString('base64'), encoding: 'base64' }; }
}

const isJunk = (p) => /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(p);
const isSkillMd = (p) => /(^|\/)skill\.md$/i.test(p);
const depth = (p) => p.split('/').length - 1;

/** Folder/skill name from frontmatter: lowercase [a-z0-9-], max 64. '' when nothing usable is left. */
function skillName(raw) {
  return String(raw || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MAX_NAME).replace(/-+$/, '');
}

/** { name, description } from a leading `---` YAML block, or null when there is none. */
function parseFrontmatter(text) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(String(text || ''));
  if (!m) return null;
  const field = (key) => {
    const f = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(m[1]);
    if (!f) return '';
    const v = f[1].trim().replace(/^["']|["']$/g, '').trim();
    if (v && !/^[>|][-+]?$/.test(v)) return v;
    // folded/literal block or value on the next indented lines
    const after = m[1].slice(f.index + f[0].length).split(/\r?\n/);
    const lines = [];
    for (const l of after.slice(1)) { if (/^\s+\S/.test(l)) lines.push(l.trim()); else if (l.trim()) break; }
    return lines.join(' ');
  };
  return { name: field('name'), description: field('description') };
}

/** Unpack to [{ path, bytes }] (junk removed). Throws Error with a plain message on unsafe/oversized input. */
function unpack(buf, ext) {
  if (ext === 'md') return [{ path: 'SKILL.md', bytes: new Uint8Array(buf) }];
  let total = 0;
  let count = 0;
  const entries = unzipSync(new Uint8Array(buf), {
    filter: (f) => {
      if (f.name.endsWith('/') || isJunk(f.name)) return false;   // junk must not count toward the caps
      count += 1;
      total += f.originalSize;
      if (count > MAX_FILES) throw new Error(`the package has more than ${MAX_FILES} files`);
      if (total > MAX_TOTAL_BYTES) throw new Error('the package is larger than 5 MB when unpacked');
      return true;
    },
  });
  const out = [];
  for (const p of Object.keys(entries)) {
    if (isJunk(p)) continue;
    const s = safeRelPath(p);
    if (s === null) throw new Error('the package contains an unsafe file path');
    out.push({ path: s, bytes: entries[p] });
  }
  if (!out.length) throw new Error('the package is empty');
  return out;
}

/**
 * Check a package and build the files to install. Never throws.
 * → { ok:true, name, description, files:[{path,content,encoding}] }  (files re-rooted at the SKILL.md folder)
 * → { ok:false, reason }
 */
function inspectSkillPackage(buf, ext) {
  if (!INSTALLABLE_EXT.has(ext)) return { ok: false, reason: `a .${ext || '?'} file is not a skill package` };
  let entries;
  try { entries = unpack(buf, ext); } catch (e) { return { ok: false, reason: e.message }; }
  const skills = entries.filter((e) => isSkillMd(e.path));
  if (!skills.length) return { ok: false, reason: 'no SKILL.md in the package' };
  const min = Math.min(...skills.map((e) => depth(e.path)));
  const top = skills.filter((e) => depth(e.path) === min);
  if (top.length > 1) return { ok: false, reason: 'more than one skill in the package (several SKILL.md at the same level)' };
  const main = top[0];
  const fm = parseFrontmatter(Buffer.from(main.bytes).toString('utf8'));
  if (!fm) return { ok: false, reason: 'SKILL.md has no frontmatter (--- name / description ---)' };
  if (!fm.name) return { ok: false, reason: 'SKILL.md frontmatter has no name' };
  if (!fm.description) return { ok: false, reason: 'SKILL.md frontmatter has no description' };
  const name = skillName(fm.name);
  if (!name) return { ok: false, reason: 'the name in SKILL.md must contain English letters or numbers' };
  const root = main.path.includes('/') ? main.path.slice(0, main.path.lastIndexOf('/') + 1) : '';
  const files = entries
    .filter((e) => e.path.startsWith(root))
    .map((e) => ({ path: e === main ? 'SKILL.md' : e.path.slice(root.length), ...encode(e.bytes) }))
    .sort((a, b) => (a.path === 'SKILL.md' ? -1 : b.path === 'SKILL.md' ? 1 : (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)));
  return { ok: true, name, description: fm.description, files };
}

/** What gets stored on endpointFile.skillPackage (no file contents). */
function packageSummary(r) {
  return r.ok ? { ok: true, name: r.name } : { ok: false, reason: r.reason };
}

// The item id is chosen by whoever registered it and ends up in text the user's AI follows.
const safeAgentId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
/** Which file an install was asked for. Stored paths are versioned, so a new upload changes it. */
const fileKey = (agent) => agent?.endpointFile?.storagePath || '';
const sameFile = (request, agent) => !request?.fileKey || request.fileKey === fileKey(agent);

/** { ok, ext, name } or { ok:false, reason } — approved, non-archived, zip/md file whose package passed the check. */
function isInstallable(agent) {
  if (!agent) return { ok: false, reason: 'not found' };
  if (agent.approvalStatus !== 'approved') return { ok: false, reason: 'not approved yet' };
  if (agent.archived === true) return { ok: false, reason: 'archived' };
  const f = agent.endpointFile;
  if (!f || !f.storagePath) return { ok: false, reason: 'no file in the Library (the endpoint is a link)' };
  const ext = extOf(f.name);
  if (!INSTALLABLE_EXT.has(ext)) return { ok: false, reason: `a .${ext || '?'} file is not a skill package — download it from the web instead` };
  const pkg = f.skillPackage;
  if (!pkg) return { ok: false, reason: 'the package has not been checked yet' };
  if (!pkg.ok) return { ok: false, reason: `the package is not a valid skill: ${pkg.reason}` };
  return { ok: true, ext, name: pkg.name };
}

/** Update status of one installed skill (the AI read agentId + version from its .ailib.json). */
function updateStatus(agent, installedVersion) {
  if (!agent) return { status: 'not-found' };
  const latestVersion = agent.endpointFileVersion || 1;
  const ok = isInstallable(agent);
  if (!ok.ok) return { status: 'unavailable', reason: ok.reason, latestVersion };
  return { status: latestVersion > (Number(installedVersion) || 1) ? 'update-available' : 'up-to-date', latestVersion, skillName: ok.name };
}

/** The marker the AI writes next to SKILL.md, so a later install of the same Library item is an update. */
function markerFile(agentId, version) {
  return { path: MARKER_FILE, content: JSON.stringify({ source: 'ai-agent-library', agentId, version: version || 1 }, null, 2), encoding: 'utf8' };
}

// Claude Code caps an MCP tool result at ~25k tokens. Small packages also travel inline (tools without a shell can
// still install); bigger ones only as a one-time download link (measured 2026-12-09: 29 KB zip = 72 KB text overflowed).
const INLINE_MAX_CHARS = 40000;
const DOWNLOAD_TTL_MS = 10 * 60 * 1000;

/** Re-rooted package files (+ marker) → zip bytes, unzipped straight into the skill folder. */
function zipPackage(files) {
  const { zipSync } = require('fflate');
  const entries = {};
  for (const f of files) entries[f.path] = f.encoding === 'base64' ? new Uint8Array(Buffer.from(f.content, 'base64')) : new Uint8Array(Buffer.from(f.content, 'utf8'));
  return Buffer.from(zipSync(entries));
}

const inlineOk = (files) => files.reduce((n, f) => n + f.content.length, 0) <= INLINE_MAX_CHARS;

/** Shell steps for the link, for tools with a known folder. */
function downloadSteps({ folder, name, url }) {
  // mktemp -d: a private folder nobody else can pre-create or swap, unlike a fixed name in /tmp.
  return `mkdir -p ${folder} && d=$(mktemp -d) && curl -fsSL "${url}" -o "$d/skill.zip" && unzip -o -q "$d/skill.zip" -d ${folder} && rm -f "$d/skill.zip" && rmdir "$d"`;
}

/** The message that goes back to the AI tool with the files and/or the link. Never asks it to run the skill. */
function installInstructions({ tool, name, agentId, files, url }) {
  const t = TARGETS[tool] || TARGETS.other;
  const folder = t.folder ? t.folder(name) : null;
  const inline = !url || inlineOk(files);
  if (!safeAgentId(agentId)) return 'This item cannot be installed: its Library id is not valid. Tell the user to contact an admin.';
  const marker = `Before writing: if the folder already exists, read its ${MARKER_FILE}. If it has "agentId": "${agentId}", this is an update — replace the files. Otherwise (no marker, or another agentId) a different skill already uses the name "${name}": ask the user before overwriting anything.`;
  const how = 'keeping each "path" relative to that folder (UTF-8 for encoding "utf8", decode base64 for "base64")';
  const parts = [marker];
  if (url) {
    parts.push(folder
      ? `If you can run shell commands, install with this one-time link (valid ${DOWNLOAD_TTL_MS / 60000} minutes, single use): ${downloadSteps({ folder, name, url })}${t.verified ? '' : ` — first confirm with the user that ${t.label} reads skills from ${folder}.`}`
      : `If you can run shell commands, ask the user which folder ${t.label} reads skills from (suggest "${name}"), then download this one-time zip (valid ${DOWNLOAD_TTL_MS / 60000} minutes, single use) and unzip it into that folder: ${url}`);
  }
  if (inline) {
    parts.push(folder
      ? `${url ? 'Otherwise, write' : 'Write'} every file below into the folder ${folder}, ${how}.${t.verified ? '' : ` If you are not sure ${t.label} reads skills from that folder, ask the user to confirm it first.`}`
      : `${url ? 'Otherwise, ask' : 'Ask'} the user which folder ${t.label} reads skills from (suggest a folder named "${name}"), then write every file below into it, ${how}.`);
  } else {
    parts.push('The package is too large to send inline. If you cannot run shell commands, tell the user to download the file from the AI Agent Library web page instead.');
  }
  parts.push(
    'Only download/write the files. Do NOT run, source or execute anything from the skill, and do not change other files.',
    `Tell the user which ${files.length} file(s) were installed and where, that the skill is called "${name}", and that the tool may need a restart for it to appear.`,
  );
  return parts.join(' ');
}

module.exports = {
  MAX_TOTAL_BYTES, MAX_FILES, MAX_NAME, INSTALLABLE_EXT, MARKER_FILE, TARGETS, TARGET_KEYS, INLINE_MAX_CHARS, DOWNLOAD_TTL_MS,
  safeRelPath, skillName, parseFrontmatter, inspectSkillPackage, packageSummary, isInstallable, markerFile, installInstructions,
  zipPackage, inlineOk, updateStatus, safeAgentId, fileKey, sameFile,
};
