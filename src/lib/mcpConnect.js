/**
 * Connect AI Tools (2026-12-09) — pure helpers for the /connect page and the skill detail box.
 * Setup commands per AI tool; the token placeholder is used when the raw token is not on screen
 * (it is shown only once, right after it is created).
 */
export const TOKEN_PLACEHOLDER = '<YOUR_TOKEN>';

export const TOOLS = [
  { key: 'claude-code', label: 'Claude Code' },
  { key: 'codex', label: 'Codex' },
  { key: 'other', label: 'Hermes / other' },
];

export function mcpUrl(origin) { return `${String(origin || '').replace(/\/+$/, '')}/mcp`; }

/** Text a user copies for the given tool. */
export function setupCommand(tool, url, token) {
  const t = token || TOKEN_PLACEHOLDER;
  if (tool === 'claude-code') return `claude mcp add --transport http ai-lib ${url} --header "Authorization: Bearer ${t}"`;
  if (tool === 'codex') return `[mcp_servers.ai-lib]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${t}" }`;
  return `URL: ${url}\nTransport: Streamable HTTP\nHeader: Authorization: Bearer ${t}`;
}

export const TOOL_NOTE = {
  'claude-code': 'รันคำสั่งนี้ใน Terminal หนึ่งครั้ง แล้วเปิด Claude Code ใหม่',
  codex: 'เพิ่มบล็อกนี้ลงในไฟล์ ~/.codex/config.toml แล้วเปิด Codex ใหม่ (รูปแบบอาจต่างตามเวอร์ชัน ดูเอกสารของ Codex ประกอบ)',
  other: 'เพิ่ม MCP server แบบ remote (Streamable HTTP) ในเครื่องมือของคุณด้วยค่าด้านล่าง ถ้าเครื่องมือรองรับ',
};

/** "install the skill …" prompt the user types to their AI tool. */
export function installPrompt(skillName) { return `Install the skill "${skillName}" from ai-lib`; }

/** Days left until expiry (rounded up), or 0 when expired. */
export function daysLeft(expiresAt, now = Date.now()) {
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((expiresAt - now) / 864e5));
}

/** Can the skill detail box offer "Install in your AI tool"? Mirrors functions/skillsMcp/installRules.js isInstallable. */
export function isInstallableSkill(agent) {
  if (!agent || agent.approvalStatus !== 'approved' || agent.archived === true) return false;
  const f = agent.endpointFile;
  if (!f || !f.storagePath) return false;
  const m = /\.([A-Za-z0-9]+)$/.exec(String(f.name || '').trim());
  const ext = m ? m[1].toLowerCase() : '';
  return ext === 'zip' || ext === 'md';
}
