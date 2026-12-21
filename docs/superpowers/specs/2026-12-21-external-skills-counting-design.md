# External skills: shown, marked, not counted by default — design (2026-12-21)

## Intent
21 live skills carry `externalSource: true` (mostly third-party Figma skills, plus humanizer, ponytail, pstack:correct,
TDG, Timeline-Template-generator). Every number in the app counts them together with the organisation's own work, so
KPIs, charts and reports overstate what the organisation built. The owner wants the numbers to reflect internal work by
default, while the external items stay visible and recognisable.

## Goals
- G1: **Lists are never hidden.** External items keep appearing in the Library grid/table, SDLC tab, detail pages, chat
  answers, etc.
- G2: **External is visibly different.** Library card: a faint accent stripe on the left edge + a small "External" pill;
  Agent/Skill detail header: an "External" pill next to the name. Same mark in list tables (table view, report rows).
- G3: **Numbers count internal only by default.** Every single-number count, KPI, percentage, chip count and chart
  excludes external items unless the viewer turns on **Include External skills**.
- G4: **Group headers show the split** `internal + external`, e.g. `18 + 16`, the external part lighter (muted colour,
  normal weight, smaller); only the internal part when external is 0. This split is shown whether the switch is on or
  off (it already shows both).
- G5: **Reports and exports follow the switch (user choice "ก"):** off = rows and CSV contain internal items only;
  on = all rows, plus a **Source** column (`Internal` / `External`), external rows muted on screen.
- G6: One switch value shared by every page, remembered per browser.

## Non-goals / anti-goals
- Anti-goal: hiding external items from any list (G1).
- Not changed (builder's calls, owner to confirm while reading):
  - **Work queues** — Pending approvals, Inbox, My Submissions counts/tabs, delay-alert and backfill reminder
    digests: they count *tasks to do*, not library composition; an external item waiting for approval must still be seen.
  - **MCP server** (`search_skills`, `library_overview`, install): discovery/installation, not reporting; external
    skills stay searchable/installable. `library_overview` already reports per-category counts; unchanged.
  - **MCP Audit** report: counts events, not items.
  - **Static User Guide** text and screenshots.
- No data/schema change: `externalSource` already exists on the doc (set in the registration and Edit forms).

## Approaches
| | What | Decision |
|---|---|---|
| A | One shared helper module + one shared switch (context); every count site calls the helper; server reports take an `includeExternal` flag and filter with a mirrored rule | **Chosen** (user, 2026-12-21) |
| B | Pass two lists (`agents` to show, `countAgents` to count) down every page | Rejected: the rule spreads to every call site, a new chart that picks the wrong list silently re-inflates numbers, and it does not reach server reports |

## Design

### 1. Rule (single source)
- `src/lib/external.js` (client) and `functions/externalRules.js` (server, CommonJS mirror) — a drift test loads the
  client file with `loadEsm` and compares on fixtures:
  - `isExternal(agent) -> boolean` = `agent?.externalSource === true`.
  - `countable(list, includeExternal) -> list` — `includeExternal ? list : list.filter(a => !isExternal(a))`.
  - `splitCount(list) -> { internal, external }`.
  - `sourceLabel(agent) -> 'Internal' | 'External'` (CSV column).
- ⛔ No count/display site checks `externalSource` directly (same rule as `normalizeProgress` / `agentApproveAreas`).
  Exempt: the registration/Edit forms and `SkillRow` (they read and write the flag), plus the existing Sidebar
  "External Skills" chip and `buildAgentFilter`'s `externalSkills` option, which keep working.

### 2. Switch
- `src/hooks/useIncludeExternal.js`: React context provider mounted at the root (`main.jsx`, so `/timeline`,
  `/workshop`, `/usage`, `/assessments`, `/assessment-backfill`, `/sdlc-review` all get it), value persisted in
  `localStorage` key `ailib.includeExternal` (try/catch; default `false`).
- UI: a small toggle labelled **Include External skills** (English label, §6) with the current external count in muted
  text, e.g. "Include External skills (21)". Placed in each page's existing filter/tool bar: Library ControlBar,
  SDLC tab filter bar, Dashboard header, Timeline header, Workshop header, Usage & Feedback panel header, Assessment
  Results header, Assessment Backfill header, SDLC Mapping Review filters, Export Data modal. One shared component
  `IncludeExternalToggle.jsx`.
- Clicking the Sidebar "External Skills" chip turns the switch on (otherwise filtering to external items would show
  "0" everywhere).

### 3. Client count sites (data from `useApprovedAgents` / the `agents` prop)
Every site below switches from the raw list to `countable(list, includeExternal)` for its NUMBER, while the rendered
list stays the full list. Line numbers are from the 2026-12-21 inventory and are approximate:
- **App.jsx / Nav:** Agents/Skills counters (incl. the SDLC-tab `sdlcVisAgents` path), result count (`resultCount`),
  filter-pill option counts (`filterCounts`).
- **Sidebar:** category, stage and Platform Tools chip counts (External Skills chip keeps counting external only).
- **CardGrid:** group headers → `splitCount` rendering `internal + external` (G4).
- **SDLCTab:** process-card totals and status breakdown, Not-SDLC counts/badges, coverage, dominant-status colouring.
- **DashboardTab / DashboardRoleView / DashboardTeamProgress:** every KPI, %, ring, donut, bar, launch-plan chart,
  role coverage, team progress, needs-attention counts, adoption (Most Used / Engagement / untouched).
- **TimelinePage:** milestone stats and chart; **WorkshopPage:** agent/skill counts (Review Queue untouched — workshop data).
- **RoleGroupManagerModal:** items-per-group counts.
- **ALPHA chat (`src/lib/skills.js`):** totals and group counts in `query_library`, `query_sdlc`, `sdlc_gap_match`,
  `list_categories` follow the switch (passed in `ctx`); listed items still include external ones, marked.
- **Card / table / detail marks (G2):** `AgentCard`, list table row, `AgentDetailModal` header, chat result cards.

### 4. Reports and exports (G5)
- **Server callables** gain an optional `includeExternal: boolean` (default `false`) and filter their ROWS with
  `functions/externalRules.js`; returned rows carry `external: true|false` for the muted style and the Source column:
  `usageReport`, `feedbackReport`, `backfillList`, `listSdlcReview`. (`backfillMyItems`, `backfillSend` are work
  queues/digests — unchanged.)
- **Assessment Results** (`AssessmentResultsPage`, reads `/assessments` + `/agents` client-side): filter rows with
  `countable` against the joined agent; archived tab the same.
- **Export Data modal:** "N items" badges and all three CSVs follow the switch; Source column added.
- **CSV everywhere:** a `Source` column (`sourceLabel`) appended to every CSV whose rows are agents/skills (Export Data,
  Usage, Feedback, Assessment Results, Backfill, SDLC Review, chat CSV). Off = internal rows only.

## Decisions taken after the builder check (builder's calls — owner to confirm while reading)
1. **Per document, no inheritance.** `isExternal` looks at the item's own flag only (`externalSource` is set on Skills).
   A workflow or Agent+Skill parent is counted by its own flag; its external members are counted (or not) one by one.
   No `allAgents` argument, so the server mirror stays simple.
2. **Usage, adoption and ratings follow the item.** When an item is not counted, its clicks/installs/ratings are not
   counted either: Dashboard Most Used / Engagement / untouched, Usage rows, Feedback rows and the Feedback KPI strip
   (percentages and averages) all use only counted items.
3. **Sidebar chip ⇄ switch.** Turning the "External Skills" chip ON turns the switch on and remembers the previous
   value; turning the chip OFF restores that value. The chip's own number is always the external count.
4. **ALPHA chat.** Tool results that report totals carry `externalExcluded: <n>` when the switch is off, and the system
   prompt gets one sentence: totals exclude external skills unless the user turned them on; mention the excluded number
   when relevant. Listed items still include external ones (marked). Run `regression.cjs` with a baseline (flaky, §29).
5. **Timeline / Workshop:** only counters built from the agent list change; workshop-specific data (Review Queue,
   team scores) is untouched. The builder confirms which counters are which while implementing.
6. **External = the item's current flag**, also for past usage events.

## Constraints
- English labels, Thai only for explanatory text (§6). CSS prefix `.ext-` for the new marks; reuse theme tokens
  (`--mu`, `--tint`, `--bd`) so dark mode works.
- `firestore.rules` unchanged. Release = hosting + scoped functions `usageReport,feedbackReport,backfillList,listSdlcReview`
  (`functions:list` first; check Cloud Run invoker, §9). Test site first; production only with the user's confirmation.
- Never change a stored value; this is display/counting only.

## Verification
- `functions/verify-external.cjs`: rule + drift test (client vs server), `countable`/`splitCount` on fixtures, each
  callable's row filter (fake db, as in other verify scripts), CSV Source column.
- Extend the existing page/logic tests where a pure helper changes (e.g. `verify-usage-page.cjs`, `verify-feedback-report.cjs`).
- Manual check on the test site: Library numbers drop by the external count; group header shows `n + m`; turning the
  switch on raises every number and adds external rows to reports; CSV has the Source column.

## Left to the builder
Exact stripe colour/width and pill styling within the tokens, toggle placement within each bar, and how far to refactor
each count site (as long as the number goes through `countable`).
