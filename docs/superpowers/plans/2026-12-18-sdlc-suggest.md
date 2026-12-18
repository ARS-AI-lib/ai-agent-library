# SDLC Process Suggestion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An AI step that suggests an SDLC process (+ optional use case) or "Not in SDLC" before the duplicate check, plus a review page where a person confirms suggestions for existing items.

**Architecture:** Pure rules in `functions/sdlcSuggestRules.js` (validate AI output, permissions, mapping write) shared by two callables (`suggestSdlc`, `applySdlcMapping`) and a list callable (`listSdlcReview`). Knowledge = a reviewed card per process (`functions/sdlcProcessCards.json`). Client: a panel in `PreRegModal` Assessment step and a new `/sdlc-review` page. AI never writes to an agent; every change is a person's click through `applySdlcMapping` (Admin SDK).

**Tech Stack:** React + Vite, Firebase Functions v2 (Node 22, `onCall`), Firestore named DB `ai-agent-lib`, Gemini via `GEN_MODEL` (`functions/modelConfig.js`), Node verify scripts (`functions/verify-*.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-18-sdlc-suggest-design.md`

## Global Constraints
- UI labels English; Thai only for explanation text (CLAUDE.md §6).
- Process ids/names/stage at runtime from Firestore `sdlcProcesses` (58); use cases from `sdlcUseCases` (82). The cards file adds text only; a card id not in Firestore is ignored.
- The AI may answer only with ids/use-case names/work types it was given; server drops anything else (§31). Use-case must belong to a chosen process.
- Model: `GEN_MODEL`, `thinkingConfig: THINK_OFF`-style config from `modelConfig.js` (LOW for this task: `{ thinkingLevel: 'LOW' }`); never send `thinkingBudget`. Timeout 60 s; failure never blocks registration.
- Every callable calls `requireCompanyUser(request)` first and `enforceRateLimit(uid, name)`.
- Mapping write format (amended 2026-12-18 after checking live data): `sdlcProcessMapping` = **array of strings**; entry = `"<id> <name>"` for numbered processes (e.g. `"2.2 High-Level User Story Development"`) and just `"<name>"` for the 18 processes whose Firestore id is their name (e.g. `"Incident Management"`); `useCase` = array of names; `sdlcStage` = array (union of chosen processes' stages). Never touch `approveArea`.
- Accept **replaces** the mapping (no merge); Not-in-SDLC clears `sdlcStage`, `sdlcProcessMapping`, `useCase` and sets `sdlcNotApplicable: {workType, reason, by, at}`; setting a process later clears `sdlcNotApplicable`.
- Review permission (one predicate, server + client mirror): admin/committee any item; approver/staff when stored `approveArea` overlaps theirs; creator by `creatorEmails` (case-insensitive) or `createdBy` uid.
- Work types = Category groups *Business & Product* + *Support Functions* (`CATEGORY_GROUPS` in `src/lib/approveAreas.js`, values read from `/config/schema.category`) + `Other`.
- Scoped functions deploys only (`suggestSdlc,applySdlcMapping,listSdlcReview`); `functions:list` first; check Cloud Run invoker after deploy (§9). Production deploy / rules publish needs the user's confirmation. Rules publish via Console before hosting.
- New collection `/sdlcSuggestions/{agentId}` is server-only (no rules match = default deny).

## Review Focus
- AI returns a process id not in the 58 / a use case outside the chosen process → dropped, verdict falls back to `unsure`. (Task 2)
- Gemini returns invalid JSON / times out → registration continues with no panel; review row shows "Analysis failed, retry". (Tasks 3, 5)
- Submitter edits the form after the suggestion was shown → cache key is a hash of inputs, so a stale suggestion is never reused. (Task 5)
- Accept on an item whose stage list changes (process from another stage) → `sdlcStage` is recomputed, not appended. (Task 2)
- A person confirming an item outside their Area/ownership → server refuses even if the UI shows it. (Tasks 2, 6)
- Item already `sdlcNotApplicable` is not listed as "No process" again. (Task 6)

---

### Task 1: Process cards (user reviews before Task 3 goes live)

**Files:**
- Create: `functions/sdlcProcessCards.json`, `functions/verify-sdlc-cards.cjs`
- Source (read only): `/Users/ar667094/Downloads/SDLC Process Analysis.pdf` (474 pages; plain text already extracted to the session scratchpad `sdlc.txt` with `pypdf`, pages split by `=====PAGE=====`), `functions/process-descriptions.json`

**Interfaces:**
- Produces: `functions/sdlcProcessCards.json` = `[{ id: string, name: string, card: string, source: 'pdf'|'workshop' }]`, one entry per Firestore process id (58), `card` 400–900 chars (workshop-only cards may be shorter).

- [ ] **Step 1: Write `verify-sdlc-cards.cjs`** asserting: 58 entries; ids unique; every `card` non-empty and ≤ 900 chars; every `source:'pdf'` card ≥ 300 chars; all ids exist in `functions/process-descriptions.json` keys or the 40 PDF ids (`1.1 … 14.4`); no card contains a person's name pattern from the PDF owner field (grep list: `Nantiphat`, `Warisa`, `Nicha`, `Arnon`).
- [ ] **Step 2: Run it** — `node functions/verify-sdlc-cards.cjs` — Expected: FAIL (file missing).
- [ ] **Step 3: Build the cards.** Split `sdlc.txt` by process (a page whose first line matches `^\d+\.\d+[A-Za-z]? ` and contains "Summary Table" starts a process). For each of the 40 PDF processes write a card: what it does, who does it, main inputs/outputs, 3–5 key To-Be activities, mapped use case names. For the 18 processes not in the PDF use the `process-descriptions.json` text (`source:'workshop'`). Process names/ids must equal Firestore `sdlcProcesses` (read-only query via ADC script or the existing `sdlc-migrate.cjs` source list). Use parallel subagents per stage group to keep context small.
- [ ] **Step 4: Run the verify script** — Expected: all cases pass.
- [ ] **Step 5: Stop for the user's review of the cards** (give the file path and 3 sample cards in Thai summary). Tasks 2–2b may proceed in parallel; Task 3 must not be deployed until the user approves.
- [ ] **Step 6: Commit** — `git add functions/sdlcProcessCards.json functions/verify-sdlc-cards.cjs && git commit -m "feat(sdlc-suggest): process knowledge cards"`

### Task 2: Pure rules + tests

**Files:**
- Create: `functions/sdlcSuggestRules.js`, `functions/verify-sdlc-suggest.cjs`

**Interfaces:**
- Produces (all pure, CommonJS):
  - `const VERDICTS = ['sdlc','not_sdlc','unsure']`
  - `validateSuggestion(raw, catalog) -> { verdict, processes:[{id,confidence,reason}], useCase:string|null, workType:string|null, reason:string, currentFits:boolean|null }` where `catalog = { processes: Map<id,{id,name,stage}>, useCasesByProcess: Map<id,string[]>, workTypes: string[] }`. Drops unknown ids (max 2 kept, confidence clamped 0–100); `useCase` kept only if in the first kept process's list; `workType` kept only if in `catalog.workTypes`; verdict `sdlc` with no surviving process → `unsure`; `not_sdlc` forces `processes=[]`, `useCase=null`.
  - `buildMappingWrite(choice, catalog, { by, at }) -> object` of Firestore fields: for `{processes:[ids], useCase}` → `{sdlcProcessMapping, useCase:[name]|[], sdlcStage:[...union], sdlcNotApplicable: FieldValue-free `null` marker}`; for `{notApplicable:{workType,reason}}` → clears the three fields and sets `sdlcNotApplicable`. Returns plain values; the caller maps `null` marker to `FieldValue.delete()`.
  - `canReviewSdlc({ role, email, uid, approveAreas }, agent) -> boolean` (predicate in Global Constraints).
  - `needsSdlcReview(agent) -> 'none'|'no_process'` — `no_process` only when approved, not archived, not `internalTool`, no `sdlcProcessMapping`, no `sdlcNotApplicable`.
  - `contentHash(draft) -> string` (sha1 of name|type|description|relatedRole|input|output|sdlcProcessMapping, trimmed/lowercased).

- [ ] **Step 1: Write failing tests** in `verify-sdlc-suggest.cjs` (plain `assert`, same style as `verify-link-rules.cjs`): unknown id dropped; 3 processes → 2 kept; use case outside process dropped; `sdlc` with zero valid → `unsure`; `not_sdlc` unknown workType → `Other` only if `Other` in list else null; mapping string equals `"2.2 High-Level User Story Development, 2.3 …"` and stage union recomputed from two stages; not-applicable write clears three fields; permission matrix (admin, committee, approver with/without area overlap, staff, creator by email case-insensitive, creator by uid, stranger); `needsSdlcReview` false for archived/internalTool/pending/`sdlcNotApplicable`; `contentHash` stable under whitespace/case, changes with description.
- [ ] **Step 2: Run** — `node functions/verify-sdlc-suggest.cjs` — Expected: FAIL "Cannot find module".
- [ ] **Step 3: Implement** the five functions in `sdlcSuggestRules.js` (no Firestore/network imports).
- [ ] **Step 4: Run** — Expected: all pass.
- [ ] **Step 5: Commit** — `git add functions/sdlcSuggestRules.js functions/verify-sdlc-suggest.cjs && git commit -m "feat(sdlc-suggest): pure rules"`

### Task 3: Prompt + `suggestSdlc` callable

**Files:**
- Create: `functions/sdlcSuggestPrompt.js`
- Modify: `functions/index.js` (add `exports.suggestSdlc`; reuse `requireCompanyUser`, `enforceRateLimit`, `GEN_MODEL`, the Vertex client already used by `classifyRoleGroup`)
- Test: extend `functions/verify-sdlc-suggest.cjs` (prompt shape only, no network)

**Interfaces:**
- Consumes: `validateSuggestion`, `contentHash`, `needsSdlcReview`, `canReviewSdlc` (Task 2); `sdlcProcessCards.json` (Task 1).
- Produces:
  - `buildSdlcPrompt({ items, cards, catalog }) -> { system: string, user: string, schema: object }` (structured JSON array, one result per item `{key, verdict, processes, useCase, workType, reason, currentFits}`; enum of process ids and work types in `schema`).
  - Callable `suggestSdlc` input `{ draft }` (registration) **or** `{ agentIds: string[] (≤20), mode: 'missing'|'existing' }` (review); output `{ results: { [key]: Suggestion & { hash } } }`. Review mode: caller must be admin/committee/approver/staff (role check) and only items passing `canReviewSdlc` are analysed; results upserted to `/sdlcSuggestions/{agentId}` `{hash, suggestion, at}`; reused when `hash` matches and not `force`.

- [ ] **Step 1: Write failing tests**: `buildSdlcPrompt` output contains every one of the 58 process ids exactly once in the schema enum, contains the questions in order (is it software work → which process → not-SDLC type → unsure → currentFits), and the system text states "never invent"; verify that a card whose id is not in `catalog.processes` is omitted.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement `buildSdlcPrompt`** in `sdlcSuggestPrompt.js` (Thai/English mixed like `duplicatePrompt.js`; one card per process + that process's use-case names; work types from catalog).
- [ ] **Step 4: Implement `exports.suggestSdlc`** in `index.js`: load catalog from Firestore (`sdlcProcesses`, `sdlcUseCases`, `/config/schema.category` filtered by `CATEGORY_GROUPS` group names — read the two group name lists from a small `functions/sdlcWorkTypes.js` constant mirroring `CATEGORY_GROUPS` Business & Product + Support Functions, with a drift check in `verify-sdlc-suggest.cjs` that loads `src/lib/approveAreas.js` via `loadEsm`), call Gemini once per ≤8 items (`responseMimeType: 'application/json'`, `thinkingConfig: { thinkingLevel: 'LOW' }`, `temperature: 0`), run every item through `validateSuggestion`. Registration mode never stores; review mode stores in `/sdlcSuggestions`. Catch AI failure → `{ results: {}, error: 'ai-failed' }` (no throw).
- [ ] **Step 5: Run** `node --check functions/index.js && node functions/verify-sdlc-suggest.cjs` — Expected: pass.
- [ ] **Step 6: Commit** — `git add functions && git commit -m "feat(sdlc-suggest): prompt and suggestSdlc callable"`

### Task 4: Eval (live, read-only) — numbers go to the user before release

**Files:**
- Create: `functions/eval-sdlc-suggest.cjs`, `functions/eval-sdlc-nonsdlc-cases.json`

**Interfaces:**
- Consumes: `buildSdlcPrompt`, `validateSuggestion` (Tasks 2–3). Runs with ADC like `eval-duplicate.cjs` (read it for the Vertex client pattern).
- Produces: console report: (a) leave-one-out on live items that already have a process — top-1 and top-2 agreement with stored mapping, by stage; (b) `eval-sdlc-nonsdlc-cases.json` = ≥ 12 hand-written drafts (finance budgeting, HR onboarding, procurement vendor comparison, strategy deck, compliance policy, marketing copy…) that must return `not_sdlc`; reports hit rate; (c) 6 drafts that are clearly software work and must NOT return `not_sdlc`.

- [ ] **Step 1: Write the cases file and the script** (no writes to Firestore; items from `agents` read-only).
- [ ] **Step 2: Run** `node functions/eval-sdlc-suggest.cjs` (needs ADC; if unavailable ask the user to run it in their terminal).
- [ ] **Step 3: Report the numbers in Thai to the user** and wait for approval if agreement < 70% top-2 or any non-SDLC case misses; tune the prompt (not the thresholds in rules) and rerun.
- [ ] **Step 4: Commit** — `git add functions/eval-sdlc-suggest.cjs functions/eval-sdlc-nonsdlc-cases.json && git commit -m "test(sdlc-suggest): eval script and non-SDLC cases"`

### Task 5: Registration panel

**Files:**
- Create: `src/lib/sdlcSuggest.js`, `src/components/SdlcSuggestPanel.jsx`, `src/styles/SdlcSuggest.css` (prefix `.sgs-`)
- Modify: `src/components/PreRegModal.jsx` (`goAssess`, form submit payload near lines ~608/779), `src/main.jsx` not needed
- Test: `functions/verify-sdlc-suggest-client.cjs` (loads `src/lib/sdlcSuggest.js` via `loadEsm`)

**Interfaces:**
- Produces in `src/lib/sdlcSuggest.js`: `suggestKey(form) -> string` (same fields as `contentHash`), `applySuggestionToForm(form, suggestion, catalog) -> form` (sets `sdlcProcessMapping` Set of `"<id> <name>"`, `sdlcStage` Set of stages, `useCase` Set; for `not_sdlc` empties the three Sets), `suggestionPayload(suggestion, accepted) -> { sdlcSuggestion, sdlcNotApplicable? }`.
- Component `SdlcSuggestPanel({ state, onUse, onKeep })` where `state = { status:'loading'|'ready'|'error'|'idle', suggestion?, currentHasProcess }`; renders the three cases + the "chosen process may not fit" line.

- [ ] **Step 1: Write failing client tests**: `applySuggestionToForm` for sdlc (2 processes from 2 stages → stage Set has both), for not_sdlc (Sets emptied), `suggestionPayload` shape (`accepted:false` when kept), `suggestKey` stable and changes with description.
- [ ] **Step 2: Run** `node functions/verify-sdlc-suggest-client.cjs` — Expected: FAIL.
- [ ] **Step 3: Implement `src/lib/sdlcSuggest.js`** (pure) and `SdlcSuggestPanel.jsx` (English buttons **Use suggestion** / **Keep mine** / **Accept** for not-SDLC; Thai explanation text).
- [ ] **Step 4: Wire `PreRegModal`:** in `goAssess()` after validation call `suggestSdlc({draft})` once per `suggestKey` (session cache `Map`), show the panel at the top of the Assessment step, never block navigation (error/timeout 12 s → state `error`, panel hidden). On submit merge `suggestionPayload(...)` into the agent doc (agent and sub-skills inherit nothing; store on the parent only). Run `node_modules/.bin/oxlint -D no-undef src/components/PreRegModal.jsx src/components/SdlcSuggestPanel.jsx` (Vite does not flag missing imports, §55).
- [ ] **Step 5: Run** `npm run build` and the client test — Expected: pass.
- [ ] **Step 6: Commit** — `git add src functions/verify-sdlc-suggest-client.cjs && git commit -m "feat(sdlc-suggest): registration panel"`

### Task 6: `applySdlcMapping` + `listSdlcReview` callables

**Files:**
- Modify: `functions/index.js`
- Test: extend `functions/verify-sdlc-suggest.cjs` (offline, fake Firestore like `verify-link-rules.cjs`)

**Interfaces:**
- Consumes: `buildMappingWrite`, `canReviewSdlc`, `needsSdlcReview`, `contentHash` (Task 2).
- Produces:
  - `applySdlcMapping({ agentId, processes: string[], useCase?: string, notApplicable?: { workType, reason } })` → `{ ok: true }`; refuses (`permission-denied`) unless `canReviewSdlc`; validates ids against Firestore; writes via `buildMappingWrite`; sets `sdlcReviewedBy`, `sdlcReviewedAt`; does not write `approveArea`.
  - `listSdlcReview({ status?: 'no_process'|'maybe_wrong'|'not_sdlc'|'reviewed', area?, owner? })` → `{ rows: [{ id, name, owner, approveArea, current: string, suggestion: Suggestion|null, analyzedAt: string|null }] }`; only items the caller `canReviewSdlc`; joins `/sdlcSuggestions` (suggestion shown only when its `hash` equals the item's current `contentHash`).

- [ ] **Step 1: Write failing tests**: apply refuses a stranger and an approver outside the Area; accepts creator by email; unknown process id → `invalid-argument`; not-applicable clears fields and sets marker; setting a process deletes `sdlcNotApplicable`; list excludes `sdlcNotApplicable` items from `no_process` and shows them under `not_sdlc`; stale-hash suggestion hidden.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement both callables** (`requireCompanyUser`, `enforceRateLimit`; map the `null` marker in `buildMappingWrite` output to `FieldValue.delete()`).
- [ ] **Step 4: Run** `node --check functions/index.js && node functions/verify-sdlc-suggest.cjs` — Expected: pass.
- [ ] **Step 5: Commit** — `git add functions && git commit -m "feat(sdlc-suggest): apply and list callables"`

### Task 7: SDLC Mapping Review page

**Files:**
- Create: `src/components/SdlcReviewPage.jsx`, `src/styles/SdlcReview.css` (prefix `.sgr-`), `src/lib/sdlcReview.js`
- Modify: `src/main.jsx` (route `/sdlc-review`), `src/components/Nav.jsx` (☰ Admin item **SDLC Mapping Review** shown when `canSeeSdlcReview(role)` = admin/committee/approver/staff/creator-with-items is out of scope for the menu: menu for admin/committee/approver/staff only; creators reach it via link in Inbox later — not in this plan)
- Test: `functions/verify-sdlc-review-client.cjs`

**Interfaces:**
- Produces in `src/lib/sdlcReview.js`: `canSeeSdlcReview(role) -> boolean`, `rowToChoice(row) -> { processes, useCase, notApplicable }` (from the suggestion), `statusLabel(status) -> string`, `reviewCsv(rows) -> string` (use `csvCell`/`downloadCsv` from `src/lib/csv.js`).
- Page: filters Status / Area / Owner, buttons **Analyze** (calls `suggestSdlc` mode `missing`, 20 per call looped with progress) and **Check existing mappings** (mode `existing`), per row **Accept** (shows current → suggested before click) / **Edit** (process + use case pickers from Firestore, or Not in SDLC + work type) / **Skip** (session-only), CSV download.

- [ ] **Step 1: Write failing tests** for `canSeeSdlcReview`, `rowToChoice` (sdlc → processes+useCase; not_sdlc → notApplicable; unsure → null), `reviewCsv` (BOM-free cells quoted, formula-looking cells prefixed per `csvCell`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `sdlcReview.js`, the page (reuse the `/usage` page layout classes), the route and the menu item. oxlint no-undef on the new JSX.
- [ ] **Step 4: Run** tests + `npm run build`; open the page on the emulator (`npm run emulators`, seed with `functions/seed-emulator.cjs`) and click Analyze → Accept on one row to see the write (functions emulator not available: verify UI states with the callable mocked via the existing emulator-less pattern, and state in the final report that the callables were not clicked end to end).
- [ ] **Step 5: Commit** — `git add src functions/verify-sdlc-review-client.cjs && git commit -m "feat(sdlc-suggest): review page"`

### Task 8: Downstream counts, Edit form, rules

**Files:**
- Modify: `src/components/EditAgentModal.jsx` (when a process is set, drop `sdlcNotApplicable` in the same write; keep it out of the form), `firestore.rules` (SDLC `hasOnly` branch gains `sdlcNotApplicable`), the unmapped-count sites: find with `grep -rn "agentProcessIds\|sdlcMapped" src` (expected: `DashboardTab.jsx`, `SDLCTab.jsx`, `src/lib/skills.js`, `functions/chatPrompt.js` tool text) and exclude `sdlcNotApplicable` items from "unmapped/no process" while counting them separately as "Not SDLC"
- Test: extend `functions/verify-sdlc-review-client.cjs`; rules test via emulator (`firebase emulators:exec --config firebase.rules-test.json …`) in `functions/verify-sdlc-rules.cjs`

**Interfaces:**
- Consumes: `agentProcessIds` (`src/lib/agentUtils.js`); produces `isSdlcNotApplicable(agent) -> boolean` in `src/lib/agentUtils.js` used by all count sites.

- [ ] **Step 1: Write failing tests**: `isSdlcNotApplicable`; skills.js `query_library({sdlcMapped:'unmapped'})` excludes such items (use the pattern of existing `verify-*` that loads skills via `loadEsm`); rules test: creator may update `sdlcNotApplicable` together with the three SDLC fields, may not update `approveArea`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the helper, the count-site changes, the Edit-form clear, and the `firestore.rules` key. Dashboard shows a small "Not SDLC: N" line beside the unmapped count.
- [ ] **Step 4: Run** tests, `npm run build`, oxlint no-undef on touched JSX; run `node functions/regression.cjs` once only if `chatPrompt.js` text changed (baseline first — it is flaky, §29).
- [ ] **Step 5: Commit** — `git add src firestore.rules functions && git commit -m "feat(sdlc-suggest): not-SDLC state in counts, edit form and rules"`

### Task 9: Docs and release to test

**Files:**
- Modify: `CLAUDE.md` (new §56 summarising decisions, key files, verify commands, release order), `docs/user-guide` only if the registration section text changes (skip unless a guide verify fails)

- [ ] **Step 1: Write CLAUDE.md §56** (what/why, the 3 verdicts, accept = replace, creator predicate, files list, verify scripts, release order: user publishes rules → scoped functions `suggestSdlc,applySdlcMapping,listSdlcReview` → hosting).
- [ ] **Step 2: Run all verify scripts** added in this plan plus `verify-skills-mcp.cjs` and `npm run build`; Expected: all pass.
- [ ] **Step 3: Deploy to the TEST site only** — `scripts/deploy-test.sh functions` then `scripts/deploy-test.sh web` (rules for test: `scripts/deploy-test.sh rules`). Production is not part of this plan: stop and ask the user (Thai summary with eval numbers, test URL, release order).
- [ ] **Step 4: Commit** — `git add CLAUDE.md && git commit -m "docs: SDLC suggestion (§56)"`

---

## Self-review notes
- Spec coverage: cards (T1), verdicts/validation (T2–3), eval (T4), registration panel + stored fields (T5), review page + callables + permissions + cache (T6–7), downstream counts + Edit clear + rules (T8), docs/test release (T9). "Check existing mappings" button is in T7 (`mode:'existing'`).
- Not in this plan (kept out deliberately): creator-facing Inbox link to the review page; Dashboard chart redesign.
- Execution: the 9 tasks share interfaces mostly through T2 (rules) and T3 (prompt); recommend subagent-driven for T1 (parallel card writing) and inline for the rest.
