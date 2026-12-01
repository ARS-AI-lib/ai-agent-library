---
name: project-feedback-and-endpoint
description: 2026-12-01/02 — Usage & Feedback tab (who rated), CSV 32,767 cap, Manage Endpoint File (file or URL as versions); all LIVE
metadata:
  type: project
---
- **Usage & Feedback** (☰, admin+committee see the Feedback tab): who rated/commented via callable `feedbackReport`; the rest of the app stays anonymous (user decision 2026-12-01). CSV export. CLAUDE.md §45.
- **CSV cell cap:** `csvCell` truncates at Excel's 32,767 chars (a 42,844-char `input` broke all-ai.csv from row 101). The `tm-vault-smart-contract` input is probably mis-filed data — offered to clean, not done.
- **Manage Endpoint File** (was Attach Endpoint File): Upload file | Use URL; URL = new `kind:'url'` version, file kept as previous; callable `setEndpointUrl`. CLAUDE.md §47. LIVE 2026-12-02 (scoped functions + hosting).
- **Deploy gotcha:** `origin/main` may contain another session's work (User Guide) — check `git log origin/main..HEAD` before deploying prod; an isolated worktree build (cherry-pick) ships only one fix.
