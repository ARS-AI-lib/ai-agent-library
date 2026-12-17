# Connect page — "What you can do" capabilities section (short design, 2026-12-09)

- **Intent:** people who connect an AI tool should see what the Library MCP can do and how to ask for it, without guessing prompts.
- **Goals:** one new section in `ConnectPanel.jsx` (used by `/connect` and the popup), four collapsible rows: Search, Get details, Install, Update. Each row: Thai explanation + copy-ready example prompt.
- **Non-goals:** no server/functions change, no new MCP tool, no version tracking, no `firestore.rules` change.
- **Anti-goal:** claiming an update tool exists. There are only `search_skills`, `get_skill`, `install_skill`. Update = ask to install again; files are overwritten; the system does not detect newer versions.
- **Approaches:** (A, picked) describe update honestly as reinstall; (B) build a `check_updates` tool comparing `endpointFileVersion` — needs functions deploy and client-side installed-version tracking, rejected for now.
- **Design:** collapsible rows use native `<details>`/`<summary>`, closed by default, placed under the lead paragraph and above "1. Create a token". Content lives in `src/lib/mcpConnect.js` as a `CAPABILITIES` array `{key, label, summary, how[], prompt}` (single source, next to `TOOLS`). Copy button reuses `CopyBox`. Labels English, explanations Thai (CLAUDE.md §6). Styles use `.cn-` prefix in `Connect.css`. Mention install folders from the existing `targets.js` table only for Claude Code (others unverified).
- **My calls:** rows closed by default; example prompts in English since tool names/prompt are English; no mention of Codex/Hermes folders.
- **Tests:** extend a verify script to assert `CAPABILITIES` has the 4 keys and Update text says "install again"; `npm run build`; check `/connect` in browser.
- **Deploy:** hosting only; ask before production.
