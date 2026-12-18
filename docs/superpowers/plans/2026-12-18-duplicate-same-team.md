# Duplicate check same-team versioning — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Same-team overlap lets the submitter choose "new version" vs "new item", and approvers see overlaps and can reject with "Use existing instead".

**Architecture:** Pure decision logic in `src/lib/dupBlock.js` (existing single source), UI in `PreRegModal.jsx` and `PendingApprovalModal.jsx`. Hosting-only.

**Tech Stack:** React + Vite, Firestore client SDK, Node verify scripts using `loadEsm`.

**Spec:** `docs/superpowers/specs/2026-12-18-duplicate-same-team-design.md`

## Global Constraints
- Thresholds: block unchanged (`clear_duplicate >= 70` or `overall_risk high`); same-team choice at likely_overlap >= 70; different-team reason at >= 80; `MIN_JUSTIFICATION` 20.
- Labels English; Thai only for explanations (§6). CSS prefix `.dsm-`. No `firestore.rules`/functions change.
- Do not edit the files the parallel SDLC plan owns beyond the lines named here; branch `feat/duplicate-same-team`.

## Review Focus
- Candidate not found in `allAgents` (renamed/deleted) -> treated as different team, no crash. (Task 1)
- Submitter email casing / missing `creatorEmails` -> case-insensitive, no throw. (Task 1)
- Archived same-team candidate never forces the choice. (Task 1)
- "Open X" for an item the submitter cannot see (not approved) -> falls back to different-team rule. (Task 1)
- Approver row with no `analysisRuns` doc -> shows nothing, no error. (Task 3)

### Task 1: Decision logic
**Files:** Modify `src/lib/dupBlock.js`; Test `functions/verify-dup-same-team.cjs`
**Interfaces:** Produces `isSameTeamCandidate(candidate, { owner, email }, allAgents) -> boolean` and `duplicateBlock(aiResult, isArchived, { sameTeam }?) -> { ...existing, needsVersionChoice: boolean, sameTeamCandidate: candidate|null }` (extra argument optional; existing callers unchanged). `SAME_TEAM_OVERLAP = 70`.
- [ ] Step 1: write failing tests (load via `loadEsm` like `verify-*`): same owner -> true; creator email match case-insensitive; unknown name -> false; likely_overlap 75 same team -> `needsVersionChoice` true and `needsJustification` false; same 75 different team -> both false; likely_overlap 85 different team -> `needsJustification` true (unchanged); clear_duplicate 72 same team -> `blocked` true; archived same-team candidate -> no choice; approved-only filter (candidate agent not approved -> no choice).
- [ ] Step 2: `node functions/verify-dup-same-team.cjs` -> FAIL.
- [ ] Step 3: implement in `dupBlock.js`.
- [ ] Step 4: run it plus `node functions/verify-duplicate-block.cjs` if present (`ls functions | grep dup`) -> pass.
- [ ] Step 5: commit `feat(dup): same-team decision logic`.

### Task 2: Registration choice panel
**Files:** Modify `src/components/PreRegModal.jsx` (near `duplicateBlock(` call ~line 883 and the `needsReason` block ~line 1306, submit payload ~line 643); Create `src/styles/DupSameTeam.css`
**Interfaces:** Consumes Task 1. State `versionChoice: null|'version'|'new'`.
- [ ] Step 1: compute `sameTeam` flags with `isSameTeamCandidate` and pass to `duplicateBlock`; when `needsVersionChoice` render the two radios (English labels, Thai explanation); choice `'version'` replaces Submit with **Open <X>** (close form, `onOpenAgent(id)` prop or existing detail-open callback — find it in `App.jsx`); choice `'new'` shows the reason textarea (reuse `overlapReason`, `MIN_JUSTIFICATION`) and disables Submit until valid.
- [ ] Step 2: on submit with `'new'` add `sameTeamOverlap: {agentId, name, confidence}` into `analysisResult` next to `overlapJustification`.
- [ ] Step 3: `node_modules/.bin/oxlint -D no-undef src/components/PreRegModal.jsx` and `npm run build` -> pass.
- [ ] Step 4: commit `feat(dup): version-vs-new choice in registration`.

### Task 3: Approver queue view + Use existing instead
**Files:** Modify `src/components/PendingApprovalModal.jsx` (row ~560–600, reject area ~605–630, `handleReject`); CSS in `DupSameTeam.css`
**Interfaces:** Consumes `analysisResult.sameTeamOverlap` (Task 2) and `analysisRuns/{id}.result.candidates`.
- [ ] Step 1: load `analysisRuns` for the visible pending agents in one effect (`getDoc` per id, cached in a Map; tolerate missing docs); show up to 3 candidates with confidence >= 70 as clickable `name NN%` opening `AgentDetailModal` (existing `setDetailAgent`); tag **Same team** when `sameTeamOverlap`.
- [ ] Step 2: in the reject area add **Use existing instead** (select among those candidates); fills the textarea with `ขอให้ใช้/ปรับปรุงรายการเดิมแทน: <name> — <origin>/?agent=<id>` using `shareUrl` from `src/lib/deepLink.js`; approver can edit; Confirm Reject unchanged.
- [ ] Step 3: oxlint no-undef + `npm run build` -> pass; check on the emulator with a seeded pending item (state in the report that the click path was checked there).
- [ ] Step 4: commit `feat(dup): approver overlap view and Use existing instead`.

### Task 4: Docs and test release
**Files:** Modify `CLAUDE.md` (new section: decision rule, files, verify command)
- [ ] Step 1: write the section; Step 2: run `node functions/verify-dup-same-team.cjs`, `npm run build`; Step 3: deploy to the TEST site only (`scripts/deploy-test.sh web`); Step 4: stop and ask the user before production (hosting only, no rules).
