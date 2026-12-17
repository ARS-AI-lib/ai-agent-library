# Endpoint file naming standard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Every uploaded endpoint file is renamed automatically to `<id3>_<id5>_<slug>.<ext>`, Skills accept only `.zip`/`.md`, the upload UI explains both, and existing files are renamed once.
**Architecture:** One pure rule module on the server (`functions/endpointFileName.js`) is the authority; `src/lib/endpointFileName.js` is a client mirror guarded by a drift test. `attachEndpointFile` uses it. A dry-run-first script renames existing files (display names only).
**Tech Stack:** Cloud Functions (CommonJS), React, plain-node `verify-*.cjs`.
**Spec:** `docs/superpowers/specs/2026-12-18-endpoint-file-naming-design.md`

## Global Constraints
- Doc ids unchanged; storage paths of existing files unchanged; `/f/{id}` links unchanged.
- Name rule exact: lowercase; id part = id lowercased with non `[a-z0-9]` removed → first 3 + `_` + last 5; slug = Library name minus trailing `.md`/`.zip`, non `a-z0-9` runs → `-`, trimmed, ≤ 80 chars; empty slug → `<idpart>.<ext>`.
- Skill = `aiAgent === false && skillMd === true`; Skill/Workflow accept `zip`,`md`; Agent keeps `zip md txt pdf csv`. Workflow member uploads use the workflow's id + name.
- Scoped deploy only: `functions:attachEndpointFile` + hosting. No rules change. Prod `--apply` of the rename script needs the user's go-ahead.

## Review Focus
- Thai-only / empty names, legacy `agent_0102` ids, very short ids (< 8 chars), names ending `.md`, 300-char names.
- A Skill upload of `.pdf` is refused server-side even if the client is bypassed.
- The client mirror and the server rule produce identical names (drift test over real-looking inputs).
- Renaming existing files never touches `storagePath`, never produces duplicate names.

### Task 1: Name + type rules (server, pure)
**Files:** Create `functions/endpointFileName.js`, `functions/verify-endpoint-file-name.cjs`
**Produces:** `standardFileName({agentId, agentName, ext}) -> string`, `isSkillItem(agent) -> boolean`, `allowedExtFor(agent) -> string[]`, `SKILL_EXT=['zip','md']`.
- [ ] Write the failing test (examples from the spec: `[Talent-Capybara] impact-analysis` + `jNc2veSeeiBKqpXe8hDz` → `jnc_e8hdz_talent-capybara-impact-analysis.zip`; `agent_0102` + `1. knowledge selector` → `age_t0102_1-knowledge-selector.zip`; `1.identity.md` → slug `1-identity`; Thai-only → `age_t0093.zip`; Thai+English `AIPhbt - Document Extraction - สัญญาจ้าง` → `…_aiphbt-document-extraction.zip`; id shorter than 8 chars; 300-char name capped at 80; `allowedExtFor` Skill=zip,md Agent=5 types)
- [ ] Run → FAIL; implement; run → PASS; commit.

### Task 2: Server wiring
**Files:** Modify `functions/endpointFileRules.js` (`checkUploadFile` takes optional `allowedExt`), `functions/index.js` (`attachEndpointFile`)
- [ ] Failing test in `verify-endpoint-file-name.cjs`: `checkUploadFile({filename:'a.pdf', buf, allowedExt:['zip','md']})` → error mentioning allowed types; without `allowedExt` behaviour unchanged.
- [ ] Implement: `attachEndpointFile` computes `allowedExt = allowedExtFor(agent)` (agent = resolved workflow owner when member) and `name = standardFileName({agentId, agentName: agent.agentName, ext: extOf(filename)})`; keep returning `name`.
- [ ] `node --check functions/index.js`; run `verify-endpoint-file-name.cjs`; commit.

### Task 3: Client mirror + hint
**Files:** Create `src/lib/endpointFileName.js`; Modify `src/lib/endpointFiles.js` (`validateUploadFile(file, agent)`), `src/components/UploadEndpointFileModal.jsx`, `src/components/AgentDetailModal.jsx`
**Interfaces:** `standardFileName`, `allowedExtFor`, `acceptAttrFor(agent)`, `fileHint(agent)` (Thai text: accepted types, Skill recommendation, naming rule).
- [ ] Failing drift test: load both modules (`loadEsm`) and compare `standardFileName` on ≥ 12 inputs and `allowedExtFor` on Skill/Agent samples.
- [ ] Implement mirror; picker `accept` per item; error message from `validateUploadFile`; show "Will be saved as: `<name>`" after a file is chosen; hint text per item type.
- [ ] `npm run build`; tests; commit.

### Task 4: Rename existing files
**Files:** Create `functions/rename-endpoint-files.cjs`; add planner to `functions/endpointFileName.js`
**Produces:** `planRename(agent) -> { from, to } | null` (null when no `endpointFile.name`, or already standard).
- [ ] Failing test for `planRename` (already-standard → null; workflow member skipped (owner renamed + mirrored); no file → null; uniqueness across a list of 401 synthetic agents).
- [ ] Script: dry-run default prints a table + counts; `--apply` updates `endpointFile.name` (+ mirror to `childSkillIds` members of a workflow) and the matching `endpointVersions` row `name`; never writes `storagePath`; `--db` selects the database (default test-safe: refuses `ai-agent-lib` unless `--db ai-agent-lib` is given).
- [ ] Commit.

### Task 5: Docs, test release
- [ ] Guide Manage Endpoint File section: accepted types + naming rule line; `node scripts/build-user-guide.cjs && node scripts/verify-user-guide.cjs --manifest --page --menu`; CLAUDE.md §55.
- [ ] Run all suites; `scripts/deploy-test.sh functions` + `web`; commit. **Production: ask first.**
