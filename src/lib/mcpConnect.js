/**
 * Connect AI Tools (2026-12-09) — pure helpers for the /connect page and the skill detail box.
 * Setup commands per AI tool; the token placeholder is used when the raw token is not on screen
 * (it is shown only once, right after it is created).
 */
export const TOKEN_PLACEHOLDER = '<YOUR_TOKEN>';

// Name of the custom connector the Claude Enterprise admin registered for the company (2026-12-17).
export const ENTERPRISE_CONNECTOR_NAME = 'Wolfy-ai-library MCP';

export const TOOLS = [
  { key: 'claude-code', label: 'Claude Code' },
  { key: 'claude-desktop', label: 'Claude Desktop' },
  { key: 'codex', label: 'Codex' },
  { key: 'other', label: 'Hermes / other' },
];

// "Sign in with Google" tabs: Claude Enterprise first (the admin already set up the connector), then the token tools.
export const OAUTH_TOOLS = [{ key: 'claude-enterprise', label: 'Claude Enterprise' }, ...TOOLS];

// Tokens last 90 days (server: TOKEN_DAYS). The page warns, and the server sends reminders, this many days before expiry.
export const EXPIRY_WARN_DAYS = 7;

export function mcpUrl(origin) { return `${String(origin || '').replace(/\/+$/, '')}/mcp`; }

/** Text a user copies for the given tool. */
export function setupCommand(tool, url, token) {
  const t = token || TOKEN_PLACEHOLDER;
  if (tool === 'claude-code') return `claude mcp add --transport http ai-lib ${url} --header "Authorization: Bearer ${t}" --scope user`;
  if (tool === 'claude-desktop') return `{\n  "mcpServers": {\n    "ai-lib": {\n      "url": "${url}",\n      "headers": { "Authorization": "Bearer ${t}" }\n    }\n  }\n}`;
  if (tool === 'codex') return `[mcp_servers.ai-lib]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${t}" }`;
  return `URL: ${url}\nTransport: Streamable HTTP\nHeader: Authorization: Bearer ${t}`;
}

/** Setup with "Sign in with Google": URL only — the tool opens a browser and keeps itself signed in. */
export function setupCommandOAuth(tool, url) {
  if (tool === 'claude-enterprise') return ENTERPRISE_CONNECTOR_NAME;
  if (tool === 'claude-code') return `claude mcp add --transport http ai-lib ${url} --scope user`;
  if (tool === 'claude-desktop') return `Settings → Connectors → Add custom connector\nName: AI Library\nURL: ${url}`;
  if (tool === 'codex') return `[mcp_servers.ai-lib]\nurl = "${url}"`;
  return `URL: ${url}\nTransport: Streamable HTTP\nAuth: OAuth (sign in with your company Google account)`;
}

// Step-by-step setup per tool (Connect page, "Sign in with Google" section). A step with `copy: true` gets the
// copy box (setupCommandOAuth) right under it; `note` is a small caveat shown under the last step.
export const OAUTH_STEPS = {
  'claude-enterprise': {
    steps: [
      { text: 'เปิด Claude (เว็บหรือแอป) แล้วไปที่ Settings → Connectors' },
      { text: 'หา connector ชื่อด้านล่าง (ขึ้นเป็น connector จากองค์กรของคุณ) แล้วกด Connect — แอดมินตั้งค่าไว้ให้แล้ว ไม่ต้องใส่ URL เอง', copy: true },
      { text: 'เบราว์เซอร์เปิดหน้าลงชื่อเข้าใช้ ให้ใช้บัญชี Google ขององค์กร แล้วกด Allow' },
      { text: 'เปิดแชทใหม่ แล้วเปิดใช้ connector นี้จากเมนูเครื่องมือในช่องพิมพ์' },
      { text: 'สั่งงานได้เลย เช่น "Search ai-lib for skills that help with meeting notes"' },
    ],
    note: 'ชื่อเมนูอาจต่างกันตามเวอร์ชันของ Claude',
  },
  'claude-code': {
    steps: [
      { text: 'รันคำสั่งนี้ใน Terminal หนึ่งครั้ง (--scope user ทำให้ใช้ได้ทุกโปรเจกต์)', copy: true },
      { text: 'เปิด Claude Code พิมพ์ /mcp เลือก ai-lib แล้วกด Authenticate' },
      { text: 'เบราว์เซอร์เปิดให้ลงชื่อเข้าใช้ด้วย Google ขององค์กร แล้วกด Allow — ไม่ต้องใช้ token' },
    ],
  },
  'claude-desktop': {
    steps: [
      { text: 'ที่ Claude Desktop ไปที่ Settings → Connectors → Add custom connector' },
      { text: 'ใส่ชื่อและ URL ตามด้านล่าง', copy: true },
      { text: 'กด Connect แล้วลงชื่อเข้าใช้ด้วย Google ขององค์กร กด Allow' },
    ],
    note: 'ยังไม่ได้ทดสอบกับทุกเวอร์ชัน',
  },
  codex: {
    steps: [
      { text: 'เพิ่มบล็อกนี้ลงในไฟล์ ~/.codex/config.toml', copy: true },
      { text: 'เปิด Codex ใหม่ แล้วลงชื่อเข้าใช้ผ่านเบราว์เซอร์เมื่อ Codex เปิดหน้าให้' },
    ],
    note: 'ถ้า Codex เวอร์ชันของคุณยังไม่รองรับการลงชื่อแบบนี้ ให้ใช้ personal token ในส่วน Advanced',
  },
  other: {
    steps: [
      { text: 'เพิ่ม MCP server แบบ remote (Streamable HTTP) ในเครื่องมือของคุณด้วยค่าด้านล่าง', copy: true },
      { text: 'ถ้าเครื่องมือรองรับ OAuth จะเปิดเบราว์เซอร์ให้ลงชื่อเข้าใช้เอง' },
    ],
    note: 'ถ้าเครื่องมือไม่รองรับ OAuth ให้ใช้ personal token ในส่วน Advanced',
  },
};

export const TOOL_NOTE = {
  'claude-code': 'รันคำสั่งนี้ใน Terminal หนึ่งครั้ง (--scope user ทำให้ใช้ได้ทุกโปรเจกต์ ไม่ใช่แค่โฟลเดอร์ปัจจุบัน) แล้วเปิด Claude Code ใหม่ — แท็บนี้ใช้กับ Claude Code Desktop (แอปที่มีแท็บ Code/Terminal เหมือนที่กำลังเปิดอยู่นี้) ด้วย',
  'claude-desktop': 'เพิ่มบล็อกนี้ในไฟล์ ~/Library/Application Support/Claude/claude_desktop_config.json (มี mcpServers อื่นอยู่แล้ว ให้เพิ่มเฉพาะ key "ai-lib" อย่าลบของเดิม) แล้ว quit แอปให้สนิทแล้วเปิดใหม่ (รูปแบบอาจต่างตามเวอร์ชัน)',
  codex: 'เพิ่มบล็อกนี้ลงในไฟล์ ~/.codex/config.toml แล้วเปิด Codex ใหม่ (รูปแบบอาจต่างตามเวอร์ชัน ดูเอกสารของ Codex ประกอบ)',
  other: 'เพิ่ม MCP server แบบ remote (Streamable HTTP) ในเครื่องมือของคุณด้วยค่าด้านล่าง ถ้าเครื่องมือรองรับ',
};

// What the Library MCP can do, shown as collapsible rows on the Connect page. MCP tools: search_skills, get_skill,
// install_skill, check_updates (an update itself = install again).
export const CAPABILITIES = [
  {
    key: 'search',
    label: 'Search',
    summary: 'ถามหา Agent/Skill ใน Library ได้เหมือนคุยกับ ALPHA',
    how: [
      'บอก AI ว่าต้องการ Skill แบบไหน จะใช้ภาษาไทยหรืออังกฤษก็ได้',
      'ค้นจากทุกรายการที่สถานะ Pilot และ Ready to Use กรองตาม Category, Approve Area, Owner, Type ได้ และถามจำนวน/หมวดหมู่ได้',
      'ถ้ารายการไหนติดตั้งผ่าน AI tool ไม่ได้ AI จะบอก และให้ลิงก์ไปเปิดใน Library แทน',
    ],
    prompt: 'มี Agent/Skill ไหนใน ai-lib ที่ช่วย <งานที่ต้องการ> ได้บ้าง',
  },
  {
    key: 'details',
    label: 'Get details',
    summary: 'ดูรายละเอียดของ Skill และตรวจว่าติดตั้งได้ไหม',
    how: [
      'ระบุชื่อหรือ id ของ Skill ที่สนใจ',
      'AI จะบอกรายละเอียด ไฟล์ที่มี และเหตุผลถ้าติดตั้งไม่ได้ (เช่น ยังไม่อนุมัติ หรือไม่มีไฟล์ zip/md)',
    ],
    prompt: 'Show details of the skill "<name>" from ai-lib',
  },
  {
    key: 'install',
    label: 'Install',
    summary: 'ติดตั้ง Skill ลงในเครื่องของคุณ',
    how: [
      'ติดตั้งได้เฉพาะ Skill ที่อนุมัติแล้วและมีไฟล์ zip หรือ md ใน Library',
      'ทุกครั้งที่ติดตั้ง AI จะส่งลิงก์ให้คุณเปิดในเบราว์เซอร์ ลงชื่อเข้าใช้ด้วยบัญชีบริษัทแล้วกด Allow install ก่อน จึงจะได้รับไฟล์ (ถ้าลงชื่อเข้าใช้ล่าสุดเกิน 12 ชั่วโมงจะขอให้ยืนยันกับ Google อีกครั้ง)',
      'เมื่ออนุมัติแล้ว เซิร์ฟเวอร์ส่งไฟล์ให้ AI แล้ว AI เป็นฝ่ายเขียนไฟล์ลงเครื่อง Claude Code จะเขียนที่ ~/.claude/skills/<ชื่อ skill>/',
      'เครื่องมืออื่นที่ไม่ระบุโฟลเดอร์ AI จะถามคุณว่าจะวางไว้ที่ไหน',
    ],
    prompt: 'Install the skill "<name>" from ai-lib',
  },
  {
    key: 'update',
    label: 'Check updates',
    summary: 'เช็คว่า Skill ที่ติดตั้งไว้มีเวอร์ชันใหม่ไหม และอัปเดต',
    how: [
      'สั่งให้ AI เช็คอัปเดต AI จะอ่านไฟล์ .ailib.json ในโฟลเดอร์ของ Skill ที่ติดตั้งผ่าน ai-lib แล้วบอกว่าตัวไหนมีเวอร์ชันใหม่ (ยังไม่ติดตั้งอะไรให้จนกว่าคุณจะตอบตกลง)',
      'ตัวไหนอยากอัปเดต ให้สั่งติดตั้งซ้ำ ไฟล์เดิมในโฟลเดอร์ของ Skill จะถูกเขียนทับ',
    ],
    prompt: 'Check ai-lib for updates to my installed skills',
  },
];

/**
 * The sentence the user types to their AI tool. The id is included because Library names are not unique
 * (the AI passes it straight to install_skill); "ai-lib" is the server name used in the Connect AI Tools commands.
 */
export function installPrompt(skillName, agentId) { return `Install the skill "${skillName}"${agentId ? ` (id: ${agentId})` : ''} from ai-lib`; }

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
  return (ext === 'zip' || ext === 'md') && f.skillPackage?.ok === true;
}

/** Warning shown after uploading a zip/md that is not a valid skill package (upload still succeeds). */
export function skillPackageWarning(skillPackage) {
  if (!skillPackage || skillPackage.ok) return '';
  return `ไฟล์นี้อัปโหลดแล้ว แต่ติดตั้งผ่าน AI tool (Connect AI Tools) ไม่ได้: ${skillPackage.reason}`;
}
