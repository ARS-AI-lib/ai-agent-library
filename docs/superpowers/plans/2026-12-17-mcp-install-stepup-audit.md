# MCP install step-up + audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every MCP skill install needs a human approval in the browser (company Google account, recent sign-in), and every MCP action is audited and reportable by admin/committee.

**Architecture:** Pure rules in `functions/skillsMcp/stepUpRules.js` (request lifecycle, decision checks, audit row shape/filter). `dataSource.js` stores install requests (`/mcpInstallRequests`) and audit rows (`/mcpAudit`), both server-only. `install_skill` now only creates a request and returns an approve URL; a new tool `get_install_files(requestId)` issues the download ticket / inline files after approval. Callables `installRequestInfo`, `decideInstall`, `mcpAuditReport`; SPA page `/install/approve`; new **MCP Audit** tab in Usage & Feedback.

**Tech Stack:** Firebase Cloud Functions v2 (Node 22, CommonJS), `@modelcontextprotocol/sdk`, Firestore (Admin SDK), React + Vite, plain-node `verify-*.cjs` tests.

**Spec:** `docs/superpowers/specs/2026-12-17-mcp-install-stepup-audit-design.md`

## Global Constraints

- Scoped functions deploy only, after `firebase functions:list`: `decideInstall,installRequestInfo,mcpAuditReport,skillsMcp` (project `wolfy-481609` is shared with Portfolio). After deploy check the Cloud Run invoker (§9: `curl -X POST …/<Name> -d '{"data":{}}'` must return JSON `UNAUTHENTICATED`).
- Every callable: `requireCompanyUser(request)` + `assertOrgEmail(request)` (use the existing `mcpCaller(request, name)` helper for the user-facing ones).
- `/mcpInstallRequests` and `/mcpAudit` are server-only; **no `firestore.rules` change** (default deny).
- `STEPUP_MAX_AGE_MS` = 12 h; install request TTL = 15 min; download ticket = single use, 10 min (`DOWNLOAD_TTL_MS`), issued only at `get_install_files` time.
- Audit actions (exact strings): `search`, `get`, `check_updates`, `install_request`, `install_approved`, `install_denied`, `download`, `download_refused`.
- Search text stored in audit ≤ 200 chars. Audit/usage writes never fail an MCP call.
- Personal tokens (`ailib_`) follow the same flow as OAuth tokens (no exemption).
- UI labels English, explanation Thai (CLAUDE.md §6). Hosting + functions only; no new dependency.

## Review Focus

- A denied, expired or other-user request never yields a download ticket or inline files (Task 1 `installGate`, Task 2 `get_install_files` tests).
- Calling `install_skill` twice for the same agent while a request is pending reuses it (no duplicate request/audit spam) (Task 2 test).
- Approver account ≠ request owner (another employee opens the link) is refused (Task 1 `checkDecision`, Task 3 callable).
- `auth_time` older than 12 h is refused with a distinct code so the page can re-authenticate and retry (Task 1 + Task 4).
- An audit write failure never fails search/get/install (Task 2 test with a throwing `audit`).
- `mcpAuditReport` refuses roles other than admin/committee and bounds its date range/row count (Task 3).

---

### Task 1: Step-up rules (pure)

**Files:**
- Create: `functions/skillsMcp/stepUpRules.js`
- Test: `functions/verify-mcp-stepup.cjs`

**Interfaces:**
- Produces (CommonJS exports):
  - `STEPUP_MAX_AGE_MS = 12*3600e3`, `REQUEST_TTL_MS = 15*60e3`, `AUDIT_ACTIONS` (array of the 8 strings), `AUDIT_QUERY_MAX = 200`
  - `newRequestId(): string` (`ir_` + 24 random bytes base64url)
  - `checkDecision({ request, uid, authTimeSec, now, decision }) -> { ok: true, status: 'approved'|'denied' } | { ok: false, code: 'not-found'|'wrong-account'|'expired'|'not-pending'|'needs-recent-signin'|'bad-decision', reason: string }` — `request` = stored doc (`uid`, `status`, `expiresAt` as ms number or Timestamp-like with `toMillis`).
  - `installGate(request, now) -> { state: 'missing'|'pending'|'denied'|'expired'|'approved' }`
  - `auditRow({ action, uid, email, clientName, agentId, query, requestId, result, at }) -> object` (drops unknown fields, trims `query` to 200, lowercases email, throws on an action not in `AUDIT_ACTIONS`)
  - `filterAuditRows(rows, { fromMs, toMs, email, agentId, action, limit }) -> rows[]` (newest first; email is lower-cased match; `limit` default 2000, max 5000)

- [ ] **Step 1: Write the failing test** `functions/verify-mcp-stepup.cjs` (plain node, `eq` helper like `verify-deep-link.cjs`) with these cases:
  - `checkDecision` owner + fresh sign-in + pending → `{ok:true,status:'approved'}`; `decision:'deny'` → `denied`.
  - other uid → `code:'wrong-account'`; `authTimeSec` 13 h ago → `needs-recent-signin`; 11 h ago → ok; `authTimeSec` missing → `needs-recent-signin`.
  - expired request (`expiresAt` < now) → `expired`; already `approved` → `not-pending`; `null` request → `not-found`; `decision:'maybe'` → `bad-decision`.
  - `installGate`: null→missing, pending→pending, denied→denied, approved but expired→expired, approved+live→approved.
  - `auditRow`: unknown action throws; 500-char query → 200; email lower-cased; extra field `secret` dropped; missing optional fields omitted (not `undefined`).
  - `filterAuditRows`: filters by period/email/agent/action, newest first, honours `limit`.
- [ ] **Step 2: Run** `node functions/verify-mcp-stepup.cjs` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `functions/skillsMcp/stepUpRules.js` to the interfaces above (no I/O; accept `expiresAt` as number or object with `toMillis()`).
- [ ] **Step 4: Run** the test — Expected: `✓ all mcp-stepup cases pass`.
- [ ] **Step 5: Commit** `git add functions/skillsMcp/stepUpRules.js functions/verify-mcp-stepup.cjs && git commit -m "feat(mcp): step-up and audit rules"`.

---

### Task 2: Data source + MCP tools (request flow, audit)

**Files:**
- Modify: `functions/skillsMcp/dataSource.js`, `functions/skillsMcp/handler.js`, `functions/skillsMcp/installRules.js` (instruction text only)
- Test: `functions/verify-skills-mcp.cjs` (extend; it already runs the real handler against a fake `ds`)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces on the data source (`makeDataSource` return object):
  - `createOrReuseInstallRequest({ agentId, user, clientName, tool }) -> { requestId, reused: boolean, expiresAt: number }` — `user` = `{uid,email,tokenHash,grantId}`; reuses a `pending` unexpired request with the same `uid`+`agentId`; doc id = `hashToken(requestId)` in `/mcpInstallRequests`; stores `{agentId, uid, email, clientName, tool, tokenHash, grantId, status:'pending', createdAt, expiresAt}`.
  - `getInstallRequest(requestId) -> doc | null`
  - `decideInstallRequest(requestId, status, decidedBy) -> void` (transaction: only pending → approved|denied)
  - `audit(row)` → writes `/mcpAudit` (`auditRow` already applied by caller); never throws.
  - `createDownloadTicket` unchanged.
- Changes to the tools (handler `buildServer(ds, user, origin)`; `user` gains `clientName`, filled from `tokenDoc.label` in `makeHandler`):
  - `install_skill(id, tool)` → validates installable, `createOrReuseInstallRequest`, audits `install_request`, returns `{ requestId, approveUrl: <origin>/install/approve?r=<requestId>, skill: {libraryName, skillName, version}, instructions }` — **no `download`, no `files`, no ticket**. `instructions` (English) tells the AI: show approveUrl to the user, wait until they confirm, then call `get_install_files` with requestId.
  - NEW `get_install_files(requestId: string, tool: enum TARGET_KEYS)` → `installGate`: pending → fail("Not approved yet. Ask the user to open <approveUrl> and approve."); denied/expired/missing → fail with reason; approved → same payload `install_skill` returned before this change (download ticket `createDownloadTicket(...)`, `instructions` via `installInstructions`, inline `files` when `inlineOk`). The request must belong to `user.uid` (else treated as missing).
  - `recordInstall` is no longer called from the tools (moved to Task 3's `decideInstall`).
  - Audit calls (never awaited unsafely — wrap like `count()`): `search` (query text), `get` (agentId), `check_updates` (one row, no query), `download` / `download_refused` in `serveDownload` (uid from the ticket).

- [ ] **Step 1: Write failing tests** in `verify-skills-mcp.cjs` (extend the fake `ds` with the four new methods backed by in-memory maps and an `audits[]` array):
  - `tools/list` now names `check_updates, get_install_files, get_skill, install_skill, search_skills`.
  - `install_skill` returns `requestId` + `approveUrl` and **no** `download`/`files`/`fileCount` keys; no ticket is created (`tickets.size === 0`).
  - second `install_skill` for the same agent+user returns the same `requestId` (reuse) and adds no second `install_request` audit row.
  - `get_install_files` before approval → `isError` mentioning the approve URL; after the fake marks the request approved → payload with `download.url` (+ inline `files` for a small package, `fileCount` for the big one); a request owned by another uid → `isError`; denied → `isError`; unknown id → `isError`.
  - `recordInstall` is **not** called by `install_skill` or `get_install_files`.
  - audit rows exist for `search` (query text kept), `get`, `check_updates`, `install_request`; a `ds.audit` that throws does not fail any call.
  - `serveDownload` writes `download` on success and `download_refused` when the token check fails.
  - Update the existing assertions that expected files/links straight from `install_skill`.
- [ ] **Step 2: Run** `node functions/verify-skills-mcp.cjs` — Expected: FAIL on the new cases.
- [ ] **Step 3: Implement** the data-source methods in `dataSource.js` (hash ids with `hashToken`; reuse query = `where('uid','==',uid).where('agentId','==',id).where('status','==','pending')` filtered by `expiresAt` in code to avoid a composite index).
- [ ] **Step 4: Implement** the tool changes in `handler.js` per the interface block; pass `clientName: tokenDoc.label || 'AI tool'` into `buildServer`'s `user`; keep `count()` usage counters as they are. Adjust `installInstructions` copy only if its wording references a download that now arrives later.
- [ ] **Step 5: Run** `node functions/verify-skills-mcp.cjs && node functions/verify-mcp-oauth.cjs && node functions/verify-mcp-stepup.cjs` — Expected: all pass.
- [ ] **Step 6: Commit** `git add functions/skillsMcp functions/verify-skills-mcp.cjs && git commit -m "feat(mcp): install needs approval; get_install_files; audit rows"`.

---

### Task 3: Callables (decide, info, audit report)

**Files:**
- Modify: `functions/index.js`
- Test: `functions/verify-mcp-stepup.cjs` (add the report-scope cases; callable wiring is checked in Task 6's smoke test)

**Interfaces:**
- Consumes: Task 1 (`checkDecision`, `filterAuditRows`, `AUDIT_QUERY_MAX`), Task 2 (`getInstallRequest`, `decideInstallRequest`, `audit`, `recordInstall`) via `mcpDataSource`.
- Produces callables (all `onCall({ cors: true, timeoutSeconds: 30 })`):
  - `installRequestInfo({ requestId }) -> { skillName, libraryName, version, clientName, status, ownerEmail, isMine: boolean }` (uses `mcpCaller`; `isMine` = request uid equals caller; when not mine returns only `{ isMine:false }`).
  - `decideInstall({ requestId, decision: 'approve'|'deny' })` → uses `request.auth.token.auth_time` with `checkDecision`; on failure throws `HttpsError` with `details.code` set to the rule `code` (`failed-precondition` for `needs-recent-signin`, `permission-denied` for `wrong-account`, `not-found`, `deadline-exceeded` for `expired`, `already-exists` for `not-pending`); on success `decideInstallRequest`, `audit(auditRow({action:'install_approved'|'install_denied', …}))`, and for approve `mcpDataSource.recordInstall(agentId, {uid}, version)`; returns `{ status }`.
  - `mcpAuditReport({ from, to, email?, agentId?, action? })` → admin/committee only (role read like `feedbackReport`), `from`/`to` = ISO dates (Bangkok day boundaries), range ≤ 92 days, reads `/mcpAudit` with a `where('at','>=')`/`<=` window, resolves `agentName` via `/agents`, returns `{ rows: [{ at, action, email, clientName, agentId, agentName, query, requestId, result }], truncated }` capped at 5000 rows.
- `/mcpAudit` doc field `at` is a Firestore Timestamp (server time).

- [ ] **Step 1: Write failing tests** (add to `verify-mcp-stepup.cjs`): a pure helper `bangkokRange(fromIso, toIso) -> { fromMs, toMs } | { error }` exported from `stepUpRules.js` — valid range maps to Bangkok 00:00 / 23:59:59.999; `to < from` → error; > 92 days → error; garbage → error.
- [ ] **Step 2: Run** the test — Expected: FAIL (`bangkokRange` missing).
- [ ] **Step 3: Implement** `bangkokRange` in `stepUpRules.js`, then the three callables in `functions/index.js` next to the other MCP callables (reuse `mcpCaller`, `mcpDataSource`; `mcpAuditReport` copies `feedbackReport`'s role gate).
- [ ] **Step 4: Run** `node --check functions/index.js && node functions/verify-mcp-stepup.cjs` — Expected: pass.
- [ ] **Step 5: Commit** `git add functions && git commit -m "feat(mcp): decideInstall, installRequestInfo, mcpAuditReport callables"`.

---

### Task 4: Approval page `/install/approve`

**Files:**
- Create: `src/components/InstallApprovePage.jsx`
- Modify: `src/main.jsx` (route `/install/approve` → page), `src/lib/firebase.js` only if a re-auth helper is needed (prefer reusing `reauthenticateWithPopup` as in `src/lib/directory.js`)
- Test: `functions/verify-mcp-stepup.cjs` (route + file presence guard) and a browser check in Task 6

**Interfaces:**
- Consumes: callables `installRequestInfo`, `decideInstall` (Task 3); `useAuth()` (`user, role, loading, signIn, domainError`); `failMsg`.
- Produces: page states — loading, signed-out (Google sign-in button), no role, request not yours (“ลิงก์นี้เป็นของบัญชีอื่น — ลงชื่อเข้าใช้ด้วยบัญชีที่ใช้เชื่อมต่อ”), already decided/expired, ready (shows skill name, version, client name labelled “(label reported by the tool)”, the account, buttons **Allow install** / **Deny**), done (“อนุมัติแล้ว — กลับไปบอก AI ว่าอนุมัติแล้ว”).
- Re-auth: if `decideInstall` fails with `details.code === 'needs-recent-signin'`, call `reauthenticateWithPopup(auth.currentUser, googleProvider)` and retry once; show a Thai explanation ("ต้องยืนยันตัวตนด้วย Google อีกครั้ง") while the popup opens.

- [ ] **Step 1: Write failing test** (in `verify-mcp-stepup.cjs`): `src/main.jsx` contains `'/install/approve'` mapped to `InstallApprovePage`; `InstallApprovePage.jsx` contains the strings `Allow install`, `Deny`, and `needs-recent-signin`.
- [ ] **Step 2: Run** the test — Expected: FAIL.
- [ ] **Step 3: Implement** the page modelled on `OAuthConsentPage.jsx` (same card classes `fdl-wrap`/`fdl-card`, `BrandMark`) and add the route.
- [ ] **Step 4: Run** `node functions/verify-mcp-stepup.cjs && npm run build` — Expected: pass.
- [ ] **Step 5: Commit** `git add src functions/verify-mcp-stepup.cjs && git commit -m "feat(mcp): install approval page"`.

---

### Task 5: MCP Audit tab + CSV

**Files:**
- Create: `src/components/McpAuditReport.jsx`, `src/lib/mcpAudit.js` (pure: `auditCsv(rows)`, `ACTION_LABEL`)
- Modify: `src/components/UsageFeedbackPanel.jsx` (third tab, same `canSeeFeedback` gate)
- Test: `functions/verify-mcp-stepup.cjs` (CSV cases via `loadEsm`)

**Interfaces:**
- Consumes: callable `mcpAuditReport` (Task 3), `downloadCsv`/`csvCell` from `src/lib/csv.js`.
- Produces: `auditCsv(rows) -> string` with header `Time (Bangkok),Action,Email,Client,Skill,Skill ID,Search text,Request,Result` (formula-looking cells quote-prefixed by `csvCell`); the tab shows filters Period (default last 7 days) / Email / Action / Skill, a table, and **Download CSV**.

- [ ] **Step 1: Write failing tests**: `auditCsv` header exact; a row with `=cmd` in search text is quote-prefixed; Bangkok time formatting of a known epoch (`2026-12-17T03:00:00Z` → `2026-12-17 10:00`); empty rows → header only.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `mcpAudit.js` and the tab component (labels English: "MCP Audit", "Download CSV"); add the tab to `UsageFeedbackPanel.jsx`.
- [ ] **Step 4: Run** `node functions/verify-mcp-stepup.cjs && npm run build` — Expected: pass.
- [ ] **Step 5: Commit** `git add src functions/verify-mcp-stepup.cjs && git commit -m "feat(mcp): MCP Audit tab with CSV"`.

---

### Task 6: Docs, guide, full verification

**Files:**
- Modify: `scripts/build-user-guide.cjs` (MCP section: the install now asks for approval; add steps), `src/lib/mcpConnect.js` (`CAPABILITIES` install `how` + one line on approval; keep `verify-connect-capabilities.cjs` passing), `CLAUDE.md` (new §54), `public/guide-static/index.html` (rebuilt)
- Test: existing suites + manual smoke on the test site

- [ ] **Step 1:** Update the guide's "ติดตั้ง Skill…ผ่าน MCP" section: under "สิ่งที่เกิดตอนติดตั้ง" add a numbered step card list — AI shows an approve link → open it, sign in with the company account → **Allow install** → tell the AI it is approved; mention the 12-hour re-confirmation and that search/details/update checks need no approval. Update `CAPABILITIES.install` copy the same way.
- [ ] **Step 2:** Add CLAUDE.md §54 (flow, collections `/mcpInstallRequests` + `/mcpAudit`, the 8 audit actions, `STEPUP_MAX_AGE_MS`, the stated limit that a verified employee can still use content in a personal account, new verify script, deploy list from Global Constraints).
- [ ] **Step 3: Run the full set:** `node functions/verify-mcp-stepup.cjs && node functions/verify-skills-mcp.cjs && node functions/verify-mcp-oauth.cjs && node functions/verify-connect-capabilities.cjs && node scripts/build-user-guide.cjs && node scripts/verify-user-guide.cjs --manifest --page --menu && npm run build` — Expected: all pass.
- [ ] **Step 4: Test release (authorised for test only):** `scripts/deploy-test.sh functions` then `scripts/deploy-test.sh web`; smoke: `curl -X POST https://asia-southeast1-wolfy-481609.cloudfunctions.net/test-decideInstall -H 'content-type: application/json' -d '{"data":{}}'` returns JSON `UNAUTHENTICATED` (repeat for `test-installRequestInfo`, `test-mcpAuditReport`).
- [ ] **Step 5: Commit** `git add -A CLAUDE.md scripts src public/guide-static && git commit -m "docs: MCP install approval + audit"`.
- [ ] **Step 6: Production release — ask the user first (standing rule).** Order: scoped functions deploy (`functions:list` first) → invoker check (§9) → backup hosting channel → hosting deploy → verify bundle. No rules change.
