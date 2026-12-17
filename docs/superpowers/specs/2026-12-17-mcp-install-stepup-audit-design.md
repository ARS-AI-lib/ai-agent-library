# MCP install step-up + audit — design (2026-12-17)

## Intent
Management wants assurance that Library skills reach **employees only**, including on machines where the
MCP was connected once from a terminal and people switch between their Claude Enterprise and personal Claude
accounts. Our MCP server cannot see which Claude account a client runs under (MCP does not send it).

What we can guarantee, without involving company IT:
1. Every install is approved by a **person signed in with a company Google account** at that moment
   (step-up), not just by a grant stored on the machine.
2. Every MCP action leaves an **audit record** (who, which tool/client, what, when) that admin/committee can
   report on.

Stated limit (goes into the doc for management): no option stops a verified employee from using skill
content in a personal account; the website download has the same property. This work makes the channel
attributable and human-confirmed, not leak-proof.

## Goals
- G1: `install_skill` delivers no skill content (zip link or inline files) until the grant owner approves
  that specific install in a browser, signed in as the same company account.
- G2: Audit log of search / get / check_updates / install request / approve / deny / download, with
  uid, email, client name, agent id, time.
- G3: Admin/committee report of the audit log with filters and CSV.

## Non-goals / anti-goals
- No change to how people connect (Claude Enterprise connector, Claude Code, Codex all keep working).
- No device / IT policy, no blocking of dynamic client registration or personal tokens (user decision:
  "ไม่เอาทางที่ส่งผลกระทบแรงกับผู้ใช้").
- Search, details and update checks stay frictionless (no approval).
- Anti-goal: an approval that a different person at the same machine can click through.

## Approaches considered
| | What | Trade-off | Decision |
|---|---|---|---|
| 1 | Device policy (force Claude Code login to the Enterprise org) | Only real prevention; needs IT/MDM | Rejected by user |
| 2 | Accept only the Enterprise connector (fixed client id+secret, no DCR, no personal tokens) | Enforced server-side; breaks terminal installs | Rejected: too disruptive |
| 3 | Step-up approval per install + audit | Human-confirmed and attributable; one browser click per install | **Chosen** |

## Design

### Install flow (step-up)
1. AI calls `install_skill(id, tool)` (unchanged inputs). Server creates (or **reuses** an existing pending,
   unexpired request of the same uid + agent) an **install request** `/mcpInstallRequests/{hash(requestId)}`
   (server-only): `{agentId, uid, email, clientName, tokenHash|grantId, tool, status:'pending', createdAt,
   expiresAt (+15 min)}`. Response: `requestId`, `approveUrl = <origin>/install/approve?r=<requestId>`, and
   instructions: "Show the user approveUrl, wait until they say they approved, then call get_install_files".
   **No download link and no inline files at this point.**
2. User opens `approveUrl` → SPA page (pattern of `/oauth/consent`): company sign-in gate, shows skill name,
   version, client name (a self-declared label, shown for information only), the account,
   **Allow install / Deny**.
3. Callable `decideInstall({requestId, decision})`:
   - signed-in uid must equal the request uid; otherwise refuse ("this request belongs to another account").
   - **recent sign-in required:** the ID token `auth_time` must be within `STEPUP_MAX_AGE` (12 h). If older,
     the callable refuses with a specific code and the page runs Google `reauthenticateWithPopup`, then
     retries (the session is kept; no sign-out).
   - request must be pending and unexpired; sets `approved|denied`, `decidedAt`.
4. AI calls new tool `get_install_files(requestId)`:
   - pending → "not approved yet, ask the user to open approveUrl"; denied/expired → error;
   - approved → issues the download ticket **now** (single use, 10 minutes from this call) and returns the
     link + install instructions, plus inline files when ≤ 40k chars (same cap as today). Inline delivery
     exists only here, for every client. Calling it again issues a fresh ticket while the request is
     approved and unexpired.
5. `GET /mcp/download/<ticket>`: unchanged checks (ticket single use, 10 min, token/grant still valid,
   company account) — tickets can only exist for approved requests.
6. Personal tokens (`ailib_`) follow exactly the same flow, bound to the token owner's uid (no exemption,
   otherwise terminal users would bypass G1).
7. Adoption counting (`recordInstall`) moves from request time to **approval** time.

### Audit
- Collection `/mcpAudit` (server-only, rules default-deny), one doc per event:
  `{at, action, uid, email, clientName, agentId?, query? (search text, ≤200 chars), requestId?, result}`.
  Actions: `search`, `get`, `check_updates`, `install_request`, `install_approved`, `install_denied`,
  `install_files` (ticket issued), `download`, `download_refused` (also reused/expired/unknown links).
- Written **beside** the existing usage counters (not replacing them), one row per call (no dedupe — MCP
  volume is small). Writes are best-effort and never fail the MCP call (same rule as usage counting).
- Callable `mcpAuditReport({from, to, email?, agentId?, action?})`, admin + committee only (same gate as
  Feedback), Bangkok-day period filter, returns rows + CSV-ready fields.
- UI: new tab **MCP Audit** in ☰ Usage & Feedback (admin/committee), table + filters + Download CSV.
- Retention: keep 1 year (a scheduled cleanup is out of scope; note as follow-up).

### Copy (UI labels English, explanation Thai)
- Page title "Approve skill install"; buttons "Allow install" / "Deny".
- Tool result instruction to the AI (English): "Ask the user to open this link and approve the install …".

## Constraints
- Scoped functions deploy only (shared project). New: `decideInstall`, `mcpAuditReport`; changed: `skillsMcp`.
  Check Cloud Run invoker bindings after deploy (§9).
- New collections are server-only: no `firestore.rules` change needed (default deny), keep it that way.
- Every callable calls `requireCompanyUser`.
- Guide + Connect page: one line that each install asks for approval in the browser.

## Left to the builder
- Exact page layout (reuse OAuthConsentPage styles), audit table columns, request id format (random,
  hashed at rest like download tickets), CSV column order.
- Pure rules in a new `functions/skillsMcp/stepUpRules.js` with a `verify-mcp-stepup.cjs` test
  (uid match, auth_time window, expiry, status transitions, download gating, audit row shape).
