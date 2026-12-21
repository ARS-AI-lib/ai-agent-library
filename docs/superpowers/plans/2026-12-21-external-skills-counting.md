# External skills: shown, marked, not counted by default — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every number, chart and report excludes External skills (`externalSource === true`) by default; a shared **Include External skills** switch counts them; lists stay complete and External items are visibly marked.

**Architecture:** One rule module on each side (`src/lib/external.js`, `functions/externalRules.js`, drift-tested). One root-level React context holds the switch (persisted in `localStorage`). Count sites call `countable()` / `splitCount()`; server reports take `includeExternal` and filter rows with the server rule. Lists are never filtered.

**Tech Stack:** React + Vite, Firebase Functions v2 (Node 22), Firestore, Node verify scripts (`functions/verify-*.cjs`, `loadEsm` pattern).

**Spec:** `docs/superpowers/specs/2026-12-21-external-skills-counting-design.md`

## Global Constraints
- Rule: `isExternal(agent) = agent?.externalSource === true`, **per document, no inheritance** (workflow/parent judged by its own flag). Past usage events use the item's *current* flag.
- Lists are NEVER filtered; only numbers/rows-of-reports are. Exception by design: reports/CSV rows follow the switch (off = internal rows only; on = all rows + `Source` column).
- No count/display site reads `externalSource` directly; exempt: registration/Edit forms, `SkillRow`, Sidebar "External Skills" chip filter, `buildAgentFilter`'s `externalSkills` option.
- Group header split: `internal + external` (e.g. `18 + 16`), external part muted/lighter; only the internal number when external = 0.
- Switch label (English, §6): **Include External skills**, with the muted external count; default OFF; `localStorage` key `ailib.includeExternal` (try/catch); one value shared by every page (provider mounted in `src/main.jsx`).
- Not changed: Pending/Inbox/My Submissions counts, delay-alert and backfill-reminder digests, MCP server, MCP Audit, static User Guide.
- CSS prefix `.ext-`; theme tokens only (dark mode). `firestore.rules` unchanged. Never change stored data.
- Scoped functions deploy only: `usageReport,feedbackReport,backfillList,listSdlcReview` (`functions:list` first; Cloud Run invoker check §9). Test site first; production only after the user confirms.
- JSX: run `node_modules/.bin/oxlint -D no-undef <files>` on touched files (Vite does not flag missing imports, §55); `console`/`setTimeout`/`window`/`document` hits are environment globals.

## Review Focus
- A count site missed → one chart still shows the old number: Task 8 includes a repo-wide check (grep for `agents.length`, `.filter(` over the agents list in the listed files) and a manual before/after table of every number.
- Switch ON must reproduce today's numbers exactly (regression guard): tests compare `countable(list, true)` to the raw list; Task 8 compares live numbers with the switch on against pre-change numbers.
- Server and client rule drift (Task 1 drift test).
- A report row for an agent that no longer exists (deleted) must not crash the filter — treated as internal.
- Chip ⇄ switch: turning the External chip off must restore the previous switch value (Task 2 test).
- CSV with the switch ON must have the `Source` column and OFF must not contain any external row.

---

### Task 1: Rule modules + tests

**Files:**
- Create: `src/lib/external.js`, `functions/externalRules.js`, `functions/verify-external.cjs`

**Interfaces:**
- Produces (identical in both files; client = ESM `export`, server = CommonJS `module.exports`):
  - `isExternal(agent) -> boolean`
  - `countable(list, includeExternal) -> any[]` (returns the same array when `includeExternal` is true; non-array → `[]`)
  - `splitCount(list) -> { internal: number, external: number }`
  - `sourceLabel(agent) -> 'Internal' | 'External'`
  - `filterRowsByAgent(rows, agentById, includeExternal) -> rows[]` — rows carry `agentId`; unknown agent → treated as internal (kept). (server file also exports it for callables; client file exports it for client-side reports.)

- [ ] **Step 1: Write `functions/verify-external.cjs` first** (plain `assert`, ✓/✗ lines, exit code, `loadEsm` for `src/lib/external.js`): `isExternal` true only for `externalSource === true` (not `'true'`, not undefined, null agent → false); `countable` OFF drops external, ON returns the identical array reference, non-array → `[]`; `splitCount` on a mixed fixture; `sourceLabel`; `filterRowsByAgent` keeps rows whose agent is unknown; **drift test**: every export of the client module and the server module returns the same result on the same fixtures.
- [ ] **Step 2: Run** `node functions/verify-external.cjs` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both files (pure, no imports, same logic).
- [ ] **Step 4: Run** the script — Expected: all pass.
- [ ] **Step 5: Commit** `git add src/lib/external.js functions/externalRules.js functions/verify-external.cjs && git commit -m "feat(external): rule modules with drift test"`

### Task 2: The switch (context, toggle, chip ⇄ switch)

**Files:**
- Create: `src/hooks/useIncludeExternal.jsx`, `src/components/IncludeExternalToggle.jsx`, `src/styles/External.css`
- Modify: `src/main.jsx` (wrap `<Root />` in the provider), `src/components/Sidebar.jsx` + `src/App.jsx` (`handleSetExternalSkills` chip logic)
- Test: `functions/verify-external-switch.cjs`

**Interfaces:**
- Produces: `IncludeExternalProvider({children})`; `useIncludeExternal() -> [include: boolean, setInclude(bool)]` (outside a provider returns `[false, noop]`); pure `readStored()/writeStored(v)` and `chipToggle(prev:{include, restore}, chipOn:boolean) -> {include, restore}` exported from `src/lib/external.js` for testing; `<IncludeExternalToggle externalCount={number} />` (label **Include External skills** + muted `(n)`).
- `chipToggle`: chip ON → `{include: true, restore: prev.include}`; chip OFF → `{include: prev.restore ?? false, restore: null}`.

- [ ] **Step 1: Write failing tests** in `functions/verify-external-switch.cjs` (`loadEsm` of `external.js`): `chipToggle` on/off restores the previous value for both starting values; `readStored` returns `false` when storage throws or holds garbage; `writeStored` swallows errors.
- [ ] **Step 2: Run it** — Expected: FAIL.
- [ ] **Step 3: Implement** `chipToggle`/`readStored`/`writeStored` in `src/lib/external.js` (export additions only; keep Task 1 exports unchanged and re-run `verify-external.cjs`), the provider/hook, the toggle component and the `.ext-` styles.
- [ ] **Step 4: Wire** the provider in `src/main.jsx` around the chosen Root, and replace `handleSetExternalSkills` in `App.jsx` with `chipToggle` (the Sidebar chip number stays `countFor(agents, isExternal)`).
- [ ] **Step 5: Run** both verify scripts, `oxlint -D no-undef` on touched JSX, `npm run build`. Expected: pass.
- [ ] **Step 6: Commit** `feat(external): shared Include External skills switch`.

### Task 3: Visual marks (card, table row, detail, report rows)

**Files:**
- Modify: the agent card component (find with `grep -rn "className=\"card" src/components | head`; expected `AgentCard.jsx`), `src/components/AgentListTable.jsx`, `src/components/AgentDetailModal.jsx` header, `src/styles/External.css`
- Create: `src/components/ExternalPill.jsx`

**Interfaces:**
- Consumes: `isExternal` (Task 1).
- Produces: `<ExternalPill />` (small "External" pill, `.ext-pill`); CSS classes `.ext-card` (faint left accent stripe, `box-shadow: inset 3px 0 0 var(--ext-stripe)`), `.ext-muted` (reduced-emphasis text for report rows). Tokens `--ext-stripe` defined for light and dark in `External.css`.

- [ ] **Step 1: Implement** the pill and CSS; add `ext-card` class + pill to the card and table row when `isExternal(agent)`; pill next to the name in the detail header; chat result cards (`ChatAssistant.jsx` card renderer) get the same pill.
- [ ] **Step 2: Verify** with `npm run build` and `grep` that the built CSS contains `.ext-card`, `.ext-pill`, `.ext-muted` (no CSS linter, per the CSS-verification note).
- [ ] **Step 3: Commit** `feat(external): External marks on cards, rows and detail`.

### Task 4: Library page numbers + group header split

**Files:**
- Modify: `src/App.jsx` (`agentCount`/`skillCount`, `resultCount`, `filterCounts`), `src/components/Sidebar.jsx` (category/stage/Platform Tools counts), `src/components/CardGrid.jsx` (`GroupHead`), `src/components/Nav.jsx` only if it computes its own counts
- Test: extend `functions/verify-external.cjs`? No — add `functions/verify-external-counts.cjs`

**Interfaces:**
- Consumes: `countable`, `splitCount`, `useIncludeExternal` (Tasks 1–2).
- Produces: `groupCountParts(list) -> { internal, external }` is `splitCount`; `<GroupHead n={number} ext={number} … />` renders `n` and, when `ext > 0`, ` + ` and a `.ext-count` span with the external number (muted, lighter weight).

- [ ] **Step 1: Write failing tests** for a pure helper `formatGroupCount({internal, external}) -> { main: string, ext: string|null }` (e.g. `{18,16}` → `{main:'18', ext:'16'}`; `{18,0}` → `{main:'18', ext:null}`; `{0,3}` → `{main:'0', ext:'3'}`) in `functions/verify-external-counts.cjs`.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement** the helper in `src/lib/external.js` and make it pass.
- [ ] **Step 4: Apply to the page:** Nav Agents/Skills counters and `resultCount` use `countable(filtered, include)`; `filterCounts` and every Sidebar chip count use `countable(agents, include)` (External chip number = external count always); `CardGrid` group headers show `formatGroupCount(splitCount(groupList))` for every group including Popularity and "(unassigned)". The grids still render ALL items.
- [ ] **Step 5: Run** tests, `oxlint -D no-undef` on touched files, `npm run build`. Commit `feat(external): Library counts and group header split`.

### Task 5: SDLC tab + Dashboard

**Files:**
- Modify: `src/components/SDLCTab.jsx`, `src/components/DashboardTab.jsx`, `src/components/DashboardRoleView.jsx`, `src/components/DashboardTeamProgress.jsx`; add `IncludeExternalToggle` to the SDLC filter bar and the Dashboard header

**Interfaces:**
- Consumes: Tasks 1–2. Rule: every figure is computed from `countable(agents, include)`; adoption figures (Most Used / Engagement / untouched, driven by `useAgentStats`) use only counted agents' stats; lists inside widgets (Needs Attention rows, process agent lists) still show all items with `ExternalPill`.
- `SDLCTab` still pushes `sdlcVisAgents` up to the Nav counters: push the **countable** subset.

- [ ] **Step 1: Inventory** every `agents`-derived number in the four files (`grep -n "agents\\.\\(length\\|filter\\|reduce\\|map\\)" src/components/SDLCTab.jsx src/components/Dashboard*.jsx`), write the list into `.superpowers/` scratch notes, then replace each with the `countable` list (compute `const counted = useMemo(() => countable(agents, include), [agents, include])` once per component and derive from it).
- [ ] **Step 2: Add the toggle** to both headers.
- [ ] **Step 3: Verify** with `npm run build`, `oxlint -D no-undef`, and a before/after check on the test DB: with the switch ON the numbers equal the pre-change numbers (record both in the commit message body); with it OFF each number drops by exactly the external items in that figure.
- [ ] **Step 4: Commit** `feat(external): SDLC tab and Dashboard count internal by default`.

### Task 6: Timeline, Workshop, Role Groups

**Files:**
- Modify: `src/components/TimelinePage.jsx`, `src/components/WorkshopPage.jsx` (library counts only: lines near its agent/skill counters — leave the Review Queue and team/score data untouched), `src/components/RoleGroupManagerModal.jsx`; toggle in each header

**Interfaces:**
- Consumes: Tasks 1–2 (`useIncludeExternal` works on these pages because the provider is at the root).

- [ ] **Step 1: Apply** `countable` to Timeline milestone stats (Total/Agent/Skill/no-date) and chart data; Workshop agent/skill counters; Role Groups items-per-group and "missing" counts. Timeline/Workshop lists keep every item, with the pill.
- [ ] **Step 2: Build + oxlint + commit** `feat(external): Timeline, Workshop and Role Groups counts`.

### Task 7: ALPHA chat

**Files:**
- Modify: `src/lib/skills.js` (`query_library`, `query_sdlc`, `sdlc_gap_match`, `list_categories` totals/group counts), `src/components/ChatAssistant.jsx` (pass `include` into the tool context), `functions/chatPrompt.js` (one sentence), `src/lib/skills.js` result rendering marks
- Test: `functions/verify-external-chat.cjs` (loads `skills.js` via `loadEsm` with a minimal ctx)

**Interfaces:**
- Consumes: Task 1. Tool results gain `externalExcluded: number` (count of external items left out of the totals) only when the switch is off; item lists still include external items, each result item carries `external: true|false` for the card pill.

- [ ] **Step 1: Write failing tests**: with `include:false`, a `query_library` total excludes external items and reports `externalExcluded`; with `include:true` totals equal today's and `externalExcluded` is absent; listed items always include external ones with `external:true`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** in `skills.js`; add to the system prompt in `functions/chatPrompt.js`: "Totals exclude External skills unless the user turned them on; when `externalExcluded` is present you may mention that number." Keep the tool declarations unchanged.
- [ ] **Step 4: Run** `node functions/verify-external-chat.cjs`, then `node functions/regression.cjs` **twice** and a baseline run from `main` (flaky, CLAUDE.md §29: compare, do not judge one run); `chatLibrary` is NOT part of this release unless the prompt change is wanted live — note it in the commit message.
- [ ] **Step 5: Commit** `feat(external): ALPHA chat totals follow the switch`.

### Task 8: Server reports + report pages

**Files:**
- Modify: `functions/index.js` (`usageReport`, `feedbackReport`, `backfillList`), `functions/sdlcReviewRun.js` (`listSdlcReview` via `runList`), `src/components/UsageReportPage.jsx`, `FeedbackReport.jsx`, `AssessmentBackfillPage.jsx`, `SdlcReviewPage.jsx` (including its direct Firestore scan near line 101), `AssessmentResultsPage.jsx` (client-side filter against the joined agent), and their `src/lib/*` CSV builders
- Test: extend `functions/verify-external.cjs` with callable-level cases; extend `verify-usage-page.cjs`, `verify-feedback-report.cjs`, `verify-sdlc-review.cjs`, `verify-assessment-backfill.cjs`

**Interfaces:**
- Consumes: `functions/externalRules.js` (`isExternal`, `filterRowsByAgent`).
- Produces: each callable accepts `{ includeExternal?: boolean }` (strict boolean, default `false`; any other type → `invalid-argument`), loads the agents it already reads, and filters rows with `filterRowsByAgent(rows, agentById, includeExternal)`; returned rows carry `external: boolean`. Report pages pass `includeExternal` from `useIncludeExternal()` and refetch when it changes; external rows get `.ext-muted`; CSV builders append the column `Source` (`Internal`/`External`) **only when the switch is on** (when off there are no external rows, so the column is omitted to keep today's CSV shape).
- KPI strip / group badges / counters on those pages are computed from the returned (already filtered) rows.

- [ ] **Step 1: Write failing tests** (fake db as in the existing verify scripts): OFF → no external row in `usageReport`/`feedbackReport`/`backfillList`/`listSdlcReview` results; ON → all rows with `external` flags; a row whose agent no longer exists is kept; non-boolean `includeExternal` rejected; Feedback KPI percentages/averages computed from the filtered rows only.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** server side, then the pages and CSV builders (add `Source` column helper in `src/lib/csv.js` or each builder, whichever the existing builders share — keep one implementation).
- [ ] **Step 4: Repo-wide check:** `grep -rn "externalSource" src functions --include=*.js --include=*.jsx -l` (use `grep -rln … src functions` in zsh) must list only the exempt files; fix any other hit.
- [ ] **Step 5: Run** all touched verify scripts, `node --check functions/index.js`, oxlint on touched JSX, `npm run build`. Commit `feat(external): server reports and report pages follow the switch`.

### Task 9: Export Data modal, remaining CSVs, docs, test release

**Files:**
- Modify: `src/components/ExportDataModal.jsx` (its own pending/rejected `getDocs` pool, "N items" badges, the three CSVs), chat CSV in `ChatAssistant.jsx`, `CLAUDE.md` (new §60), `src/components/Nav.jsx` only if the switch needs a menu entry

**Interfaces:**
- Consumes: `countable`, `sourceLabel`, `useIncludeExternal`. Export rows: OFF → internal only; ON → all rows plus `Source` column.

- [ ] **Step 1: Implement** the Export modal and the chat CSV; extend `functions/verify-external-counts.cjs` with a pure `exportRows(rows, include)` helper test (OFF no external; ON has Source).
- [ ] **Step 2: Write CLAUDE.md §60** (what/why, the rule and its two modules, the switch + localStorage key, per-document rule, what is NOT changed, release order, verify commands, deferred items).
- [ ] **Step 3: Run everything:** `functions/verify-external*.cjs` (all), the extended verify scripts, `verify-skills-mcp.cjs`, `npm run build`.
- [ ] **Step 4: Deploy to the TEST site only:** `scripts/deploy-test.sh functions` then `scripts/deploy-test.sh web` (if the all-functions test deploy fails transiently, retry once, then scope the failing function). Production: stop and ask the user (include the before/after number table from Task 5).
- [ ] **Step 5: Commit** `docs: external skills counting (§60)`.

---

## Self-review notes
- Spec coverage: G1 (lists untouched) Tasks 3–6; G2 marks Task 3; G3 numbers Tasks 4–7; G4 group split Task 4; G5 reports/exports Tasks 8–9; G6 shared switch Task 2; decisions 1–6 → Tasks 1, 5/8, 2, 7, 6, 1.
- Execution: tasks 1→2 are the foundation; 3–7 are independent after Task 2 (but touch shared files such as `App.jsx`, so run in order); Task 8 is the riskiest (server). Recommend subagent-driven; implementers for Tasks 5 and 8 on the most capable available model (many call sites).
