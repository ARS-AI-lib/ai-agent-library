# MCP discovery search — design (2026-12-17)

## Intent
An employee asks their AI tool "มี skill ไหนใน AI lib ที่ช่วยสร้าง presentation ได้บ้าง" and the connector answers
like ALPHA does. Today `search_skills` returns only **installable** skills (valid `.zip`/`.md` package), has one
free-text input, and its description says "skills that can be installed", so the model treats the connector as an
install tool and (screenshot, 2026-12-17) reported it could only view by ID / check updates / install.

## Goals
- G1: One question about what the Library offers is answered from every **approved, not archived** item, whether or
  not it is installable.
- G2: Narrow by Category, Approve Area, Owner, Type, Status (Ready to Use / In development).
- G3: "How many / which categories" questions answered by the server, not guessed by the model.
- G4: The model picks the right tool: descriptions say "use this first for any 'what skill/agent exists for X' question".

## Non-goals / anti-goals
- No ALPHA tool port (`query_sdlc`, `sdlc_gap_match`, `connection_suggest`) — follow-up if wanted.
- No change to install, approval, audit or token flows. Installing still needs `installable: true`.
- The model must never invent names: every name/id comes from a tool result (§31 rule).

## Approaches
| | What | Decision |
|---|---|---|
| A | Widen `search_skills` + filters + new `library_overview`, rewrite descriptions | **Chosen** (user, 2026-12-17) |
| B | Port ALPHA's tools to the server | Rejected: logic lives in `src/lib`, much larger |

## Design
1. **`search_skills`** (same name, so existing connectors keep working)
   - Candidate set = approved, not archived, not `internalTool` (ALPHA's own files), and **Pilot or Ready to Use only**
     (normalized `devProgress >= 90`, same buckets as the web; To Do / In Progress are never returned — user decision 2026-12-17). Hybrid keyword + embedding
     ranking unchanged (`searchRules.js`), now over this wider set.
   - New optional inputs: `category`, `approveArea`, `owner` (substring, case-insensitive), `type`
     (`agent|skill|workflow`), `status` (`pilot|ready|any`, default `any`), `installableOnly` (default false).
     Filters apply before ranking; values come from `library_overview`.
   - Each row adds `type`, `category[]`, `approveArea[]`, `installable`, `notInstallableBecause?` (existing fields kept).
     Description tells the model: only `installable: true` can go to `install_skill`.
   - **Not installable → say so and give the link instead** (user decision): row carries `installable:false`, the reason,
     and `link` = the item's `endpoint` when it is a real URL (an uploaded file's `/f/{id}` link or external URL), else the
     Library page `…/?agent=<id>`. The AI is told to state "ติดตั้งผ่าน MCP ไม่ได้" and show `link`.
2. **`library_overview`** (new, no input, optional `category`): totals, counts by status / type / category /
   approve area, installable count, and the list of valid filter values. Computed from the same cached rows.
3. **`get_skill`** unchanged except the row shape above.
4. **Descriptions** rewritten: `search_skills` = "Use this first for any question about what Agents/Skills the company
   AI Agent Library has for a task (Thai or English)…"; `library_overview` = "for how many / which categories".
5. **Usage/audit**: `search` counting + audit unchanged (top 10 ids); audit `result` records filter use.
6. **Copy**: `/connect` capabilities text and the guide MCP section mention that search covers the whole Library.

## Constraints
- Scoped deploy `functions:skillsMcp` only; then check Cloud Run invoker + the `curl` 401 sanity check (§9). No rules change.
- Same visibility as the web: any signed-in employee already sees every approved item.
- Cache: reuse the 60 s rows cache; add the wider `catalog()` beside `installable()`.
- Labels English; Thai only in explanatory copy.

## Left to the builder
Exact filter-matching helper placement (`searchRules.js`), output field order, test fixtures in
`verify-skills-mcp.cjs` (filters, non-installable shown with reason, archived/internalTool excluded, overview counts).

## Open check (not code)
If the connector's **Tool permissions** tab has `search_skills` off, or the client cached an old tool list, the
symptom persists — reconnect/refresh the connector after deploy.
