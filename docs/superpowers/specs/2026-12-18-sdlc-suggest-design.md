# SDLC process suggestion (AI) — design (2026-12-18)

## Intent
Many registered Agents/Skills have no SDLC process, and some have the wrong one. The SDLC tab, the Dashboard
coverage map and ALPHA all count from `sdlcProcessMapping`, so their numbers are off (Aug 2026: 116 of 243 items had
no process). The user wants an AI step that reads what was registered and **suggests** the right SDLC process (and
optionally a use case) — or says the work is **not part of SDLC at all** — before the duplicate check runs, plus a
way to fix what is already in the Library, with a person confirming every change.

## Goals
- G1: New registrations get a suggestion before the duplicate check; the submitter accepts or keeps their own.
- G2: Three possible answers: (a) 1–2 SDLC processes (+ optional use case), (b) **Not in SDLC** with a reason and a
  work type, (c) **Unsure** (looks like software work but no process fits clearly). Never force-fit (§31 rule).
- G3: Existing items: AI suggests, a person confirms, item by item (user decision 2026-12-18).
- G4: "Not in SDLC" is stored as a deliberate state, so it is no longer counted as "missing".

## Non-goals / anti-goals
- Not only "business": non-SDLC work includes strategy and support functions (Finance, HR, Procurement, Governance,
  …) — the AI decides "not software development and matches none of the 58 sub-processes" (user correction).
- The AI never writes to an agent by itself (anti-goal: silent re-mapping).
- The AI never invents a process, use case or work type: only ids/names from the lists it is given.
- No change to the duplicate check prompt/thresholds, to Approve Area, or to Category.
- Not blocking: a submitter may ignore the suggestion.

## Approaches
| | What | Decision |
|---|---|---|
| A | Separate AI step before the duplicate check + review page for existing items | **Chosen** |
| B | Fold into `analyzeDuplicate` | Rejected: the suggestion would arrive with, not before, the duplicate check, and that check would rank with the old (maybe wrong) process |
| C | Embeddings vs process cards only | Rejected: cannot say "not SDLC", gives no reason (§18: cosine can't tell real from irrelevant) |

## Knowledge: process cards
- Source: `SDLC Process Analysis.pdf` (474 pages, internal) — covers **40 of 58** processes (1.1 … 14.4) with
  overview, process owner, As-Is/To-Be key activities, pain points mapped to use case names.
- One-off build: a card per process, ~600–900 chars: what it does, who, typical inputs/outputs, main activities,
  mapped use case names. Stored in the repo as `functions/sdlcProcessCards.json` (`{id, name, stage, card}`).
- The 18 processes not in the PDF (Data, NFR, Performance, Pen test, CI/CD, Environment, Capacity, Monitoring, FinOps,
  Incident, Problem, Self Repairing) use the one-line text from `process-descriptions.json` (workshop) for now.
- **The user reviews the cards before they are used** (the deliverable of the first task).
- Process ids/names/stage at runtime come from Firestore `sdlcProcesses` (58), use cases from `sdlcUseCases` (82);
  the card file adds only the text. A card whose id is not in Firestore is ignored.

## Design

### 1. Callable `suggestSdlc` (Cloud Function, `GEN_MODEL`, `requireCompanyUser`)
- Input: `{ draft: {name, type, description, relatedRole, input, output, sdlcProcessMapping?, useCase?} }`
  (registration) or `{ agentIds: [...] }` (review batch, ≤ 20 per call, reads the docs server-side).
- Prompt (in `functions/sdlcSuggestPrompt.js`, so an eval can run the real prompt): the 58 cards + use case names
  per process + the non-SDLC work-type list; asks in order:
  1. Is this part of building, testing, delivering or running software?
  2. If yes: which sub-process(es) (max 2), confidence, one-line reason; optional use case **from that process only**.
  3. If no: `notSdlc` + work type + reason.
  4. If software-ish but nothing fits: `unsure` + reason.
  5. If the draft already has a process: `currentFits: true|false` + reason.
- Output (structured JSON, server-validated — unknown ids/types dropped):
  `{ verdict: 'sdlc'|'not_sdlc'|'unsure', processes: [{id, confidence, reason}], useCase: {name}|null,
     workType: string|null, reason, currentFits: bool|null }`.
- **Work type list** = the existing Category groups *Business & Product* and *Support Functions* (§34, read from
  `/config/schema.category` + `CATEGORY_GROUPS`) plus `Other`. Single source; not hardcoded twice.
- Thinking LOW, timeout 60 s. Failure → registration continues without a suggestion (never blocks).

### 2. Registration (PreRegModal)
- `goAssess()` (Fill in details → Assessment) calls `suggestSdlc` once per draft content (cached by a hash of the
  inputs, like the duplicate analysis cache). While waiting: a small "Checking SDLC fit…" state, max ~6 s feel.
- Result panel at the top of the Assessment step (English labels, Thai explanation):
  - `sdlc`: "Suggested SDLC process: 2.2 High-Level User Story Development — <reason>" + optional use case.
    Buttons **Use suggestion** (writes into the form's process/use case fields) / **Keep mine**.
    If the submitter had picked a process and `currentFits=false`: a warning line "ที่เลือกไว้อาจไม่ตรงกับงาน".
  - `not_sdlc`: "Not part of SDLC — <work type>: <reason>". **Accept** sets the form to no process +
    `sdlcNotApplicable`; **Keep mine**.
  - `unsure`: info line only.
- Stored on submit: `sdlcSuggestion: {verdict, processes, useCase, workType, reason, at, accepted: bool}` on the
  agent (audit of what the AI said vs what was kept) and, if accepted as not-SDLC,
  `sdlcNotApplicable: {workType, reason, by, at}`.
- The duplicate check then runs as today, with whatever process the form now holds.

### 3. SDLC Mapping Review page (`/sdlc-review`, ☰ menu)
- Lists live items (approved, not archived, not `internalTool`) that need a look:
  **No process** (no `sdlcProcessMapping`, no `sdlcNotApplicable`) and **Maybe wrong** (AI said `currentFits=false`).
- **Analyze** button (batches of 20 via `suggestSdlc({agentIds})`); results stored server-side in
  `/sdlcSuggestions/{agentId}` (server-only collection, rules default-deny; read through the callable) so they are
  not recomputed on every visit; re-analysis only on request or when the item changed (content hash).
- Per row: current mapping, AI answer + reason, **Accept** / **Edit** (pick process/use case or not-SDLC) / **Skip**.
- Writes go through callable `applySdlcMapping({agentId, processes, useCase, notApplicable})` (Admin SDK):
  validates ids against Firestore, writes `sdlcProcessMapping` (string, existing format), `useCase`,
  `sdlcNotApplicable` or clears it, `sdlcReviewedBy/At`. Never touches `approveArea`.
- Who may confirm (server-checked, same predicate as UI): admin, committee — any item; approver — items whose
  stored `approveArea` overlaps theirs; creator — own items (by `creatorEmails`).
- Filters: Status (No process / Maybe wrong / Not SDLC / Reviewed), Area, Owner; CSV.

### 4. Downstream
- Dashboard coverage and SDLC tab: items with `sdlcNotApplicable` are excluded from "unmapped" counts (shown as a
  separate "Not SDLC" count). ALPHA's `sdlcMapped:'unmapped'` excludes them too.
- `sdlcNotApplicable` is cleared automatically if a process is later set (Edit form or review).

## Decisions taken after the builder check (builder's calls — user to confirm while reading)
1. **Stage follows the process.** Accepting processes also sets `sdlcStage` to the union of those processes' stages
   (from `sdlcProcesses`); in the form the stage is added so the process dropdown shows it. Accepting "Not in SDLC"
   clears `sdlcStage`, `sdlcProcessMapping` and `useCase`.
2. **Accept replaces, it does not merge.** The row shows *current → suggested* side by side before the click; to keep
   part of the old mapping the reviewer uses **Edit**. `useCase` is written as an array (current format, §3).
   `sdlcProcessMapping` is written as an array of entries: numbered processes `"<id> <name>"`, name-keyed processes stored as their Firestore id.
3. **Sub-skills and workflow members are reviewed on their own** (a skill can belong to a different process than its
   parent); no cascade.
4. **Creator** = `creatorEmails` (case-insensitive), falling back to `createdBy` uid — same as `checkAgentActor`.
   Staff and approver: items whose stored `approveArea` overlaps theirs. One predicate in
   `functions/sdlcReviewRules.js`, mirrored on the client.
5. **"Maybe wrong" is opt-in cost.** Default Analyze covers only *No process* items. A second button
   "Check existing mappings" analyses items that already have a process (≈ 250, ~13 batches) only when asked.

## Constraints
- Scoped functions deploy only: `suggestSdlc`, `applySdlcMapping` (+ check Cloud Run invoker, §9). `functions:list` first.
- `firestore.rules`: the `agents` create rule has no key whitelist, so `sdlcSuggestion` / `sdlcNotApplicable` on create
  need no change (they are informational; a forged value only affects counts, and review can correct it).
  `/sdlcSuggestions` is server-only (default deny). The Edit form's SDLC branch
  (`hasOnly(['sdlcStage','sdlcProcessMapping','useCase','updatedAt'])`) gains `sdlcNotApplicable`, so setting a
  process in Edit clears the flag; whoever may edit SDLC fields may also set/clear it — accepted.
  Publish via Console (named DB) before hosting.
- Card source text: `functions/process-descriptions.json` (not the `functions-test/` copy, which is a deploy artifact).
- Labels English, explanations Thai (§6). Process/use case names always from Firestore.
- Cost: one extra Gemini call per registration (~58 cards ≈ 40–50k chars prompt); acceptable, cache by input hash.

## Verification
- `functions/verify-sdlc-suggest.cjs` (offline): output validation drops unknown ids/types/use cases outside the
  chosen process; permission predicate matrix; "not SDLC" storage/clear rules.
- `functions/eval-sdlc-suggest.cjs` (live, read-only): leave-one-out on items that already have a process
  (does the AI pick the same one?) + a hand-made set of non-SDLC drafts (finance/HR/procurement/strategy) that must
  come back `not_sdlc`. Report accuracy before release; user reviews the numbers.

## Left to the builder
Card text wording (user reviews), exact panel layout, batch size tuning, CSV columns, eval sample size.
