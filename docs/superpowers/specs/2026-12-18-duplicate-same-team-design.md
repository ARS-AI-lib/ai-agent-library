# Duplicate check: same-team versioning + approver view — design (2026-12-18)

## Intent
Three submissions in Dec 2026 (BA Power up, api-doc-generator, qa-ba-review) passed the duplicate check with 75–85%
overlap against existing items, several from the SAME team (BA Power up is "version 2" of an existing item). The
check never asks "is this a new version of your own item?", and approvers see only a % badge.

## Goals
- G1: When a draft overlaps (>= 70%, verdict likely_overlap or clear_duplicate) an item of the SAME team or the
  submitter's own item, the submitter chooses: **This is a new version of X** (no new item; go to X) or
  **This is a new item** (written reason, >= 20 chars).
- G2: Approvers see the overlapping existing items (>= 70%, up to 3, with %) on the queue row without clicking, and a
  "Same team" tag when the submitter chose "new item" against a same-team overlap.
- G3: Approver can reject with **Use existing instead**: pick one overlapping item, reason pre-filled with its link.

## Non-goals / anti-goals
- No change to the AI prompt/model, to hard-block rules (clear_duplicate >= 70 or risk high) or to the 80% reason rule
  for different-team overlaps (`src/lib/dupBlock.js` keeps them; same-team uses 70).
- No new Firestore field for the link (it lives in the rejection reason text) -> no rules change, hosting only.
- Do not auto-merge or delete anything.

## Approaches
A) Client-side same-team rule + panel + approver row (chosen by user 2026-12-18). B) Server-side in analyzeDuplicate:
rejected (needs functions deploy; the team data is already on the client).

## Design
- **Same team** (`isSameTeamCandidate(candidate, form, user, allAgents)` in `src/lib/dupBlock.js`): look the candidate
  up by name in `allAgents`; true when its `owner` equals the form owner (trim, case-insensitive) OR the submitter's
  email is in its `creatorEmails` (case-insensitive).
- **Decision**: `duplicateBlock(aiResult, isArchived, { sameTeam })` gains `needsVersionChoice` + `sameTeamCandidate`
  (highest-confidence same-team candidate with confidence >= 70 and verdict likely_overlap; clear_duplicate keeps
  blocking). When `needsVersionChoice`, the 80% reason rule is replaced by the choice.
- **Registration (PreRegModal, Analysis step)**: radio "This is a new version of <X>" / "This is a new item".
  Version: Submit is replaced by **Open <X>** (closes the form, opens X's detail; text tells how to update the file via
  Manage Endpoint File or ask a rename). New item: reason required (existing textarea), stored with
  `analysisResult.sameTeamOverlap = { agentId, name, confidence }`.
- **Queue (PendingApprovalModal)**: row shows up to 3 overlapping existing items (confidence >= 70, from
  `analysisRuns/{id}.result.candidates`, loaded for visible rows in one batch) as clickable "<name> NN%"; tag
  **Same team** when `analysisResult.sameTeamOverlap` exists. Reject area gets **Use existing instead**: choose one of
  those items, textarea pre-filled "ขอให้ใช้/ปรับปรุงรายการเดิมแทน: <name> — <origin>/?agent=<id>", approver may edit,
  then the existing `handleReject` runs.

## Constraints
- English labels, Thai explanatory text. Hosting-only deploy; production only after the user confirms.
- Rules/functions untouched. `verify-*` scripts load `src/lib/dupBlock.js` via `loadEsm` (single source).

## Left to the builder
Exact panel layout/CSS (prefix `.dsm-`), batch loading of analysisRuns, tests for the same-team lookup edge cases.
