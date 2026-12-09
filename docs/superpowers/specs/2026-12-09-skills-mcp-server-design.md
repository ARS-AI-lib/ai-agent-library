# Install Library skills into AI tools via an MCP server — design (2026-12-09)

## Intent
Executive request: a skill seen in the AI Agent Library can be installed straight into the employee's AI tool
(Claude Code, Codex, Hermes, other MCP-capable CLIs). Company guidance: run an **MCP server on Google Cloud**.
Later the skills may move to the intranet, so the server must be movable without changing how people use it.

## Decisions (user)
- Only skills whose file lives in the **Library bucket** (`endpointFile.storagePath`). Skills on `gitdev.devops.krungthai.com` are out for now.
- Not public: only employees who sign in to the AI Library. The install steps are visible only after signing in to the web.
- MCP server on Google Cloud, in project **`wolfy-481609`** (user decision 2026-12-09, knowing security once asked this project to stay a sandbox — tell the security team).
- npm is not needed: AI tools connect to an MCP server by URL. (An npm wrapper can come later if executives insist.)

## Approaches considered
| | What | Why not / why |
|---|---|---|
| A | One-time token + one-line shell command per skill | Fast, but no search, no update, one skill at a time |
| B | Own CLI `ai-lib` (npm) with browser login | Most flexible, but a second tool to ship and maintain |
| **C (picked)** | **Remote MCP server on Cloud Run** | Matches company guidance; works with every MCP-capable tool; the agent in the tool can search and install; moving to the intranet = new URL |

## Constraint that shapes the design
A remote MCP server **cannot write files on the user's machine**. `install_skill` therefore returns the skill's files
(path + content) and an instruction naming the target folder; the AI tool (which can write files) creates them.

## Architecture
- **Server:** a Firebase Functions v2 `onRequest` function `skillsMcp` (Cloud Run underneath), MCP **Streamable HTTP, stateless**, using `@modelcontextprotocol/sdk`. Region `asia-southeast1`. Scoped deploy `--only functions:skillsMcp` (shared project rule, §11).
  - MCP logic in its own module `functions/skillsMcp/` with a small **data-source interface** (`listSkills`, `getSkill`, `readSkillFiles`, `recordInstall`, `verifyToken`). Today's implementation uses Firestore + the bucket; an intranet version swaps the implementation, not the tools.
- **Auth = personal access token** (OAuth with Google can be added later).
  - Web page **☰ Connect AI Tools** (`/connect`, signed-in users only) → "Create token" calls a new callable `createMcpToken` (company gate) → shows the token **once** plus copy-ready setup commands.
  - Stored as `/mcpTokens/{sha256(token)}` = `{uid, email, label, createdAt, expiresAt, lastUsedAt, revokedAt}`; never the raw token. Lifetime **90 days** (user decision 2026-12-10; was 30 for a day, 90 before that), **Renew** button (`renewMcpToken`, +30 days from now), max **5 active** per user, list + **Revoke** (`revokeMcpToken`, `listMcpTokens`). No `firestore.rules` change: an unmatched collection is denied to clients by default, and only the Admin SDK touches it.
  - Every MCP request: `Authorization: Bearer <token>` → hash lookup → not revoked/expired → the user's `/users` doc still exists with a role and an allowed company domain (same domain list as §"Company-account gate") → rate limit (reuse `enforceRateLimit`).
- **Tools (MCP):**
  - `search_skills(query, limit≤20)` → id, name, short description, owner, tier, status; only **installable** skills.
  - `get_skill(id)` → details + whether installable + file name/size.
  - `install_skill(id, tool)` where `tool` ∈ `claude-code | codex | hermes | other` → `{ folder, files:[{path, content, encoding:'utf8'|'base64'}], instructions }`.
- **Installable** = approved, not archived, `endpointFile.storagePath` set, file type `zip` or `md` (`txt`/`pdf`/`csv` are not skills → `get_skill` says "download from the web instead").
  - `zip` → unzipped server-side (add a small zip dependency, e.g. `fflate`); path traversal (`..`, absolute paths) refused; total ≤ 5 MB (existing cap); text files as utf8, others base64.
  - single `md` → returned as `SKILL.md`.
  - Folder name = slug of the agent name (`[a-z0-9-]`, unique by appending a short id when needed).
- **Target folders** (one table, `skillsMcp/targets.js`): Claude Code `~/.claude/skills/<slug>/`; Codex, Hermes: **to be verified by the builder against current docs** before release; `other` → the agent is told to ask the user for a folder.
- **Adoption:** each successful `install_skill` writes an `agentEvents` marker `kind:'mcp-install'` (one per user+agent, like endpoint clicks) and increments `agentStats.endpointClicks`; Usage report shows Source = "MCP install".

## Web UI
- `/connect` page (link in ☰ menu, all signed-in roles): what it is, Create token, token list/revoke, and setup per tool (tabs: Claude Code, Codex, Hermes, Other) with copy buttons, e.g.
  `claude mcp add --transport http ai-lib https://<server>/mcp --header "Authorization: Bearer <token>"`.
- Skill detail modal: for installable skills an **"Install in your AI tool"** box: "Connect once (link to /connect), then ask: *install the skill <name> from ai-lib*". Non-installable → unchanged download/endpoint.
- Labels in English, explanations in Thai (§6). User Guide gets a short section (text only in v1).

## Intranet later
Same container/code with an intranet data-source implementation (files on an intranet store, auth by the intranet's identity). Users re-run the `mcp add` command with the new URL; tool names stay the same.

## Security notes
- Tokens are bearer credentials: hashed at rest, expiring, revocable, shown once, never logged.
- The server returns file **contents**; the agent writes them. Instructions must not ask the agent to run any script from the skill.
- No write tools: the MCP server is read-only apart from the adoption marker.
- Tell the security team: new public HTTPS endpoint in `wolfy-481609` serving internal skill files to token holders.

## Tests
- Pure modules with `verify-*.cjs`: token check (expired/revoked/unknown/wrong domain/no role), installable filter, slug, zip extraction (traversal refused, size cap, md → SKILL.md), targets table.
- Emulator: create token on `/connect` → call the MCP endpoint (`tools/list`, `search_skills`, `install_skill`) with curl → adoption counted.
- Manual: add the server in Claude Code and install one skill end to end on the test site first.

## Deploy
Test site first (`scripts/deploy-test.sh`, test copy of the function), then prod: rules (new `/mcpTokens` deny-all block) via Console → scoped functions `skillsMcp,createMcpToken,revokeMcpToken` → hosting. Ask before production.

## Not in scope (v1)
gitdev skills; OAuth login inside the MCP client; npm wrapper/CLI; uninstall/update tracking on the user's machine; Hermes/Codex specifics not verified.

## Built (2026-12-09)
- `functions/skillsMcp/` (`tokenRules`, `installRules`, `handler`, `dataSource`) + callables `createMcpToken/listMcpTokens/renewMcpToken/revokeMcpToken` + `onRequest skillsMcp` (public invoker, Bearer inside).
- Reached at `<site>/mcp` through a Hosting rewrite (`firebase.json` pretty site, `firebase.test.json` → `test-skillsMcp`), so the user-facing URL is the site, not a Cloud Run URL.
- Web: `/connect` (`ConnectPage.jsx`, ☰ Connect AI Tools), "Install in your AI tool" box in the skill detail for installable skills, User Guide section.
- Tests: `functions/verify-skills-mcp.cjs` (token rules, install rules, zip safety, MCP protocol through the real handler). Emulator: created a token on /connect, called `tools/list`, `get_skill`, `search_skills` through the Functions emulator.
- Not verifiable offline: `install_skill` against a real bucket file (no Storage emulator) — check on the test site with a real zip.
- Codex/Hermes folders are unverified (Codex: tell the AI to confirm; Hermes/other: ask the user).
