# MCP Audit status + Inbox approval list + Usage MCP rows — design (2026-12-18)

User-approved 2026-12-18 (shown whole in chat; this file is the brief for the implementer).

## 1. Inbox: show the waiting approval items
Today the Inbox `All` and `To approve` tabs show only a card "N item(s) waiting for your approval [Open approval queue]".
- `To approve` tab lists the real items as rows: title (agent/skill name), kind pill (New / Deploy / Rename / Link / Assessment), submitter, date; clicking a row = `onOpenQueue()` (same as the button). `All` tab shows the 5 newest rows plus "ดูทั้งหมด (N)" which opens the `To approve` tab. The `Open approval queue` button stays.
- Source = the SAME visible lists the badge count uses: add pure `inboxQueueItems(pending, deployRequests, renameReqs, agents, v, reviews) -> [{key, kind, title, by, at}]` in src/lib/inbox.js built from `visiblePending`/`visibleDeployRequests`/`visibleRenameRequests`/`visibleLinkRequests`/`visibleAssessmentReviews` (src/lib/pendingQueue.js) with the same `hasAreaMatch` gate as `inboxQueueCount`; test `items.length === inboxQueueCount(...)` for every fixture. Newest first. Read the shapes of each request type in PendingApprovalModal.jsx for title/submitter/date fields.

## 2. MCP Audit: Status column (+ failure logging)
- New audit field `outcome` ∈ `ok | pending | fail` (functions/skillsMcp/stepUpRules.js: add to AUDIT_FIELDS, `auditRow` keeps it only when in the set). `result` carries a short reason for fail.
- Server logs (functions/skillsMcp/handler.js, functions/index.js decideInstall): add `outcome` to every existing audit call (search ok unless 0 found → `fail` result `ไม่พบผลลัพธ์`; get found ok / not found fail; check_updates ok; install_request ok→`pending` (waiting for the employee to press Allow install); install_approved ok; install_denied fail `ผู้ใช้ปฏิเสธ`; install_files ok; download ok; download_refused fail with the reason) and ADD failure rows (never let an audit write fail the call — keep the existing best-effort wrappers): `install_skill` cannot be installed / package unreadable / invalid (action `install_request`, fail, reason); `get_install_files` request not found / not approved yet / denied / expired / skill cannot be installed (action `install_files`, fail, reason; include requestId and agentId when known); `serveDownload` non-token failures (410 cannot install) → `download_refused` fail.
- `mcpAuditReport` callable (functions/index.js ~3078) returns `outcome` per row.
- Client: pure `auditStatus(row) -> { kind:'ok'|'pending'|'fail', label, reason }` in src/lib/mcpAudit.js: uses `row.outcome` when present, otherwise derives from action+result for OLD rows (search `^0 found` → fail "ไม่พบผลลัพธ์"; get `not found` → fail "ไม่พบรายการ"; install_request → pending; install_denied/download_refused → fail with reason text mapped to Thai; everything else ok). Labels: ok = "สำเร็จ", pending = "รอผู้ใช้กดยืนยัน", fail = "ไม่สำเร็จ" + short reason (≤ 60 chars). In src/components/McpAuditReport.jsx: a Status column (green/amber/red pill + reason) replacing the raw Result column, a Status filter (All / สำเร็จ / รอผู้ใช้กดยืนยัน / ไม่สำเร็จ), CSV gets `Status` and `Reason` columns (existing `auditCsv`).
- Pending wording must say the EMPLOYEE confirms (not an approver): "รอผู้ใช้กดยืนยัน".

## 3. Usage: MCP rows
No code change: production `usageReport` was last deployed 2026-10-09, before MCP rows existed in the code. Release = scoped deploy `functions:usageReport` (+ the audit changes below).

## Release (controller does it)
Tests → deploy to the TEST site (functions `test-*` via scripts/deploy-test.sh functions + web); production needs the user's confirmation: hosting + scoped functions `usageReport,skillsMcp,mcpAuditReport,decideInstall` (check `functions:list` first, then Cloud Run invoker). No firestore.rules change (mcpAudit is server-only).
