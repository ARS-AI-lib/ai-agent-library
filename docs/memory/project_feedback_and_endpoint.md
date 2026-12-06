---
name: project-feedback-and-endpoint
description: 2026-12-01/06 — Usage & Feedback tab + rating survey popup, CSV 32,767 cap, Manage Endpoint File (file or URL), wolfy-481609 URL retired; all LIVE
metadata:
  type: project
---
- **Usage & Feedback** (☰, admin+committee see the Feedback tab): who rated/commented via callable `feedbackReport`; the rest of the app stays anonymous (user decision 2026-12-01). CSV export. CLAUDE.md §45.
- **CSV cell cap:** `csvCell` truncates at Excel's 32,767 chars (a 42,844-char `input` broke all-ai.csv from row 101). The `tm-vault-smart-contract` input is probably mis-filed data — offered to clean, not done.
- **Manage Endpoint File** (was Attach Endpoint File): Upload file | Use URL; URL = new `kind:'url'` version, file kept as previous; callable `setEndpointUrl`. CLAUDE.md §47. LIVE 2026-12-02 (scoped functions + hosting).
- **Deploy gotcha:** `origin/main` may contain another session's work (User Guide) — check `git log origin/main..HEAD` before deploying prod; an isolated worktree build (cherry-pick) ships only one fix.
- **Rating survey (2026-12-05, §49):** star click → popup with Q1 usability + Q2 four 1–5 rows (hidden when "unusable", which then REQUIRES a comment) + optional comment. Stored on `/agentRatings` only; creators/peers still see stars+comment only; answers visible to admin/committee in Feedback (KPI strip + per-rater rows + CSV). Per-agent split line removed 2026-12-06 at user request.
- **Question description (§50):** optional ⓘ tooltip text per Assessment question, edited in Assessment Settings.
- **Only `https://wolfy-ai-library.web.app` serves the app** — `wolfy-481609.web.app` is a 301 redirect since 2026-12-06 (the two sites had drifted to different bundles). Check `git log origin/main..HEAD` + `git pull` before deploying; another session may have pushed.
