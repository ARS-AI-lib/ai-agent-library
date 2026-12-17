# Connect page "What you can do" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show on the Connect page what the Library MCP can do (Search, Get details, Install, Update) with collapsible how-to rows and copy-ready prompts.

**Architecture:** Content is a `CAPABILITIES` array in `src/lib/mcpConnect.js` (single source). `ConnectPanel.jsx` renders it as native `<details>` rows using the existing `CopyBox`. Styles go in `Connect.css` with the `.cn-` prefix. No server change.

**Tech Stack:** React + Vite, plain CSS, Node `verify-*.cjs` scripts.

**Spec:** `docs/superpowers/specs/2026-12-09-connect-capabilities-design.md`

## Global Constraints

- Labels/headers English; Thai only for explanatory copy (CLAUDE.md §6).
- Do not claim an update tool exists: MCP tools are only `search_skills`, `get_skill`, `install_skill`. Update = "install again", files overwritten, no newer-version detection.
- Scope CSS with `.cn-`; never append (`>>`) files; do not touch functions or `firestore.rules`.
- Hosting-only; do not deploy without asking.

## Review Focus

- Update row wording promises auto-detection of new versions → test asserts it says install again and does not contain "check_updates".
- A capability row with empty `prompt` renders a blank copy box → test asserts every `prompt` is non-empty.
- Rows open by default in the narrow popup (`.mbox.xl`) → build + visual check of both `/connect` and the popup.
- Duplicate `key` values break React keys → test asserts keys are unique.
- Mention of non-Claude-Code install folders (unverified) → test asserts `how` text has no `~/.codex`.

---

### Task 1: CAPABILITIES data + verify

**Files:**
- Modify: `src/lib/mcpConnect.js` (append after `TOOL_NOTE`)
- Create: `functions/verify-connect-capabilities.cjs`

**Interfaces:**
- Produces: `export const CAPABILITIES: Array<{ key: 'search'|'details'|'install'|'update', label: string, summary: string, how: string[], prompt: string }>` in that order.

- [ ] **Step 1: Write the failing test** in `functions/verify-connect-capabilities.cjs`, using the same `loadEsm` loader as `functions/verify-usage-page.cjs` on `mcpConnect.js`. Assertions: keys equal `['search','details','install','update']`; keys unique; every `label` is ASCII English; every `summary`, `prompt` non-empty and `how.length >= 1`; the `update` entry's `summary + how.join(' ')` contains `ติดตั้งซ้ำ` and does not contain `check_updates`; no `how` text contains `~/.codex`; the `install` entry's `how` mentions `~/.claude/skills/`. Print `PASS n/n`, exit 1 on any failure.

- [ ] **Step 2: Run to verify it fails**

Run: `node functions/verify-connect-capabilities.cjs`
Expected: FAIL (CAPABILITIES undefined / TypeError)

- [ ] **Step 3: Implement `CAPABILITIES`** in `src/lib/mcpConnect.js`. Labels: Search, Get details, Install, Update. Prompts (English, copyable): `Search ai-lib for skills that help with <topic>`, `Show details of the skill "<name>" from ai-lib`, `Install the skill "<name>" from ai-lib`, and for update the same install prompt with "again" (e.g. `Install the skill "<name>" from ai-lib again`). Thai `summary` one line each. Update `how` must say: สั่งติดตั้งซ้ำเพื่อรับไฟล์ล่าสุด ไฟล์เดิมจะถูกเขียนทับ; ระบบยังไม่แจ้งเตือนเมื่อมีเวอร์ชันใหม่. Install `how` mentions Claude Code writes to `~/.claude/skills/<ชื่อ>/` and that only approved skills with a zip/md file are installable.

- [ ] **Step 4: Run to verify it passes**

Run: `node functions/verify-connect-capabilities.cjs`
Expected: `PASS` all cases

- [ ] **Step 5: Commit**

```bash
git add src/lib/mcpConnect.js functions/verify-connect-capabilities.cjs
git commit -m "feat(connect): capabilities content for the Connect page"
```

### Task 2: Render collapsible rows

**Files:**
- Modify: `src/components/ConnectPanel.jsx` (import `CAPABILITIES`; new section between `.cn-lead` and "1. Create a token")
- Modify: `src/styles/Connect.css` (add rules; overwrite-safe edit, no append redirect)

**Interfaces:**
- Consumes: `CAPABILITIES` from Task 1; `CopyBox({text,label,className})`.

- [ ] **Step 1: Add section** `<section className="cn-sec"><h2>What you can do</h2>` mapping `CAPABILITIES` to `<details className="cn-cap" key={c.key}>` (closed by default) with `<summary><b>{c.label}</b> <span className="cn-cap-sum">{c.summary}</span></summary>`, a `<ul className="cn-cap-how">` of `how`, and `<CopyBox text={c.prompt} label="Copy prompt" />`.

- [ ] **Step 2: Add CSS** `.cn-cap`, `.cn-cap summary` (pointer, flex, gap, chevron via `::before` rotating on `[open]`), `.cn-cap-sum` (muted, `var(--mu)`), `.cn-cap-how` (12.5px, `var(--tx2)`, line-height 1.7), using existing tokens only, readable in dark theme and in `.mbox.xl`.

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: build succeeds

- [ ] **Step 4: Visual check** with `preview_start`: open `/connect` (emulator sign-in) and the ☰ Connect AI Tools popup; rows closed by default, each expands, copy button copies the prompt, no horizontal scroll at 375px width, dark mode readable.

- [ ] **Step 5: Commit**

```bash
git add src/components/ConnectPanel.jsx src/styles/Connect.css
git commit -m "feat(connect): collapsible What you can do section"
```
