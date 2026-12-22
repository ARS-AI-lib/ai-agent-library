# Talent area + Tech Coach role — design (2026-12-22)

## Intent
The Talent team (development staff groomed by Tech Coaches) needs its own approval line. Every item that comes from a
Talent team is put in the **Talent** area as its primary area, and only a **Tech Coach** may approve it. Approvers of the
item's other areas still see it but cannot decide on it and are not notified about it. Tech Coaches give Talent work
special attention, so the approval decisions must sit with them.

## Goals
- G1 **Teams.** `/config/schema.team` contains these 25 names (reuse an existing entry, never duplicate):
  `Talent Team`, `Talent - On3รh0t(1Shot)`, `Talent - Next Level`, `Talent - Alpha`, `Talent - Gang Rocket`,
  `Talent - MiniVanz`, `Talent - Capybara`, `Talent - Isekai`, `Talent - 925`, `Talent - Coruscant`, `Talent - หมีพูห์`,
  `Talent - Cosmic`, `Talent - CHA-CHA-CHA`, `Talent - Coffee Mate`, `Talent - Elza`, `Talent - SARAHPAKJAI`,
  `Talent - แสงอุษา`, `Talent - มิตรภาพลาบก้อย`, `Talent - (Pickachu)`, `Talent - The 21`, `Talent - Big Boat`,
  `Talent - ปลาหมึกสายลับ`, `Talent - Delivery Manager`, `Talent - Tester`.
  Rename `Talent-Capybara` → `Talent - Capybara` (schema entry + `owner`/`team` on agent docs; never `agentName`, §25).
- G2 **Area.** New Approve Area `Talent` (21st). An item is a *Talent item* when its `owner` or `team` is in the Talent
  team list. A Talent item has `Talent` as its **first** area; its other areas stay as secondary areas.
  - At submit (PreRegModal, parent + sub-skills, workflow doc): owner in list → prepend `Talent` to the computed areas.
  - Existing docs: one-off backfill prepends `Talent` to every Talent item (all statuses, incl. the 1 pending), keeps
    the rest. Dry-run by default, backup of old values, re-check before write.
  - Resolver (`agentApproveAreas`, layer 1 = stored) is unchanged; the stored value carries Talent.
- G3 **Role `techCoach`** (label "Tech Coach"): same rights as `approver` everywhere, `approveAreas` fixed to `['Talent']`.
  The 4 users `pallat.a@infinitaskt.com`, `surasuk.o@infinitaskt.com`, `anuchit.p@arise.tech`, `bhuridech.s@arise.tech`
  (all `staff` today) become `techCoach` with areas `['Talent']`. They lose staff-only rights (export all data,
  edit Approve Area, area archive) — accepted.
- G4 **Decision rule.** On any item whose areas include `Talent`, an approval decision is allowed only for
  `techCoach` (Talent area), `admin`, `committee` (builder's call: full-access roles keep their rights).
  Approvers/staff of the secondary areas still **see** the item in queues and detail, but every decide control is
  disabled with a short Thai note ("รายการของทีม Talent — Tech Coach เป็นผู้อนุมัติ").
  Decisions covered: new-entry approve/reject, deploy decision, rename decision, link request, re-assessment decision,
  and the "area approver" rights in `checkAgentActor` / `checkUploadPermission` (upload, URL switch, mark 100%).
- G5 **Notifications.** For approver-side events of a Talent item, recipients = `/config/mail.talentApproverOverride`
  (set to `['bhuridech.s@arise.tech', 'tinnapat.p@arise.tech']`) and nobody from the secondary areas. Live immediately.
  Non-Talent items unchanged (`approverOverride` still applies).

## Non-goals / anti-goals
- Anti-goal: a Talent item decided by a secondary-area approver, or a secondary approver notified to approve it.
- Not changed: creator-side notifications, delay alerts (creators only), assessment backfill digests, MCP.
- No UI to manage the Talent team list (code constant, same pattern as `VERTICAL_CATEGORIES`).

## Approaches
| | What | Decision |
|---|---|---|
| A | New role `techCoach`; one helper `isApproverRole(role)` replaces every `role === 'approver'` / `in [...approver...]` check (client, functions, rules); Talent gate keyed on role + area | **Chosen** (user, 2026-12-22) |
| B | Keep role `approver` with area Talent | Rejected: no "Tech Coach" in the system; any approver given the Talent area silently becomes one |

## Design
### Single sources
- `src/lib/talent.js`: `TALENT_TEAMS`, `TALENT_AREA = 'Talent'`, `isTalentItem(agent)` (owner or team, trimmed, exact
  match), `withTalentArea(areas)` (prepend, dedupe), `isApproverRole(role)` (`approver` | `techCoach`),
  `canDecideTalent(role, isAdmin, isCommittee, areas)`.
- `functions/talentRules.js`: CommonJS mirror; drift test loads the client file (`loadEsm`), like `verify-external.cjs`.
- `src/lib/approveAreas.js`: add `Talent` to `AREA_ORDER`; re-run `seed-approve-area-schema.cjs` (dry-run first).
- ⛔ No call site re-implements these checks.

### Role plumbing
- `UserManagementModal` `ROLES` gains `techCoach` (label Tech Coach); choosing it forces areas `['Talent']`.
- Client role lists (usage, assessment results, SDLC review, pending queue, inbox, nav gates…) use `isApproverRole`.
- Functions: `AREA_ROLES`, `RENAME_DECIDER_ROLES`, `USAGE_REPORT_ROLES`, `canReviewSdlc`, `linkRules`, backfill /
  re-assessment deciders, feedback/role checks — every set that has `approver` gets `techCoach`.
- `firestore.rules`: every role list containing `'approver'` also lists `'techCoach'`; plus a Talent guard on the
  approval/deploy-decision branches: when `'Talent' in resource.data.get('approveArea', [])`, the writer must be
  `techCoach`, `committee` or `admin`. Publish via Console (named DB `ai-agent-lib`) BEFORE functions/hosting.

### Queue / UI
- `pendingQueue.js`: visibility unchanged (secondary approvers still match by area); a new `canDecide(agent, viewer)`
  drives the buttons; badge counts only items the viewer can decide (a secondary approver gets no badge for Talent items).
- Detail modal / Pending rows show a "Talent" chip first.

### Data steps (prod, in order)
1. Seed `/config/schema.team` (+25 minus existing) and rename Capybara (`functions/seed-talent.cjs`, dry-run default).
2. Seed area schema (`Talent`).
3. Backfill Talent area on existing items (`functions/backfill-talent-area.cjs`).
4. Set the 4 users to `techCoach`/`['Talent']` (same script or admin UI; audit trigger records it).
5. Set `/config/mail.talentApproverOverride`.

## Constraints
- Shared GCP project: scoped functions deploy only, `functions:list` first, check Cloud Run invoker after (§9, §11).
- English labels; Thai only for explanatory text.
- Test site first (`scripts/deploy-test.sh`), then production.

## Verification
- `functions/verify-talent.cjs`: team list, `isTalentItem`, area prepend, decide gate per role, notify recipients for a
  Talent vs non-Talent item, drift client↔server.
- Emulator rules test: secondary approver cannot write approval fields on a Talent item; techCoach can; non-Talent
  unchanged.
- Existing suites: `verify-notify`, `verify-agent-ready`, `verify-endpoint-files`, `verify-link-rules`,
  `verify-assessment-backfill`, `verify-inbox`, `npm run build`.

## Builder's calls (owner to confirm while reading)
- Owner later changed away from a Talent team: the stored `Talent` area is NOT removed automatically (admin/staff edit it).
- Archive / unarchive by a secondary-area staff is not an approval decision → unchanged.
- `Talent` is a normal area in pickers: admin/staff may add it to any item by hand.
- Approver-of-own-item rules stay as they are today for Tech Coaches.

## Left to the builder
Chip styling, exact disabled-button copy, how many role checks to fold into `isApproverRole` vs list edits.
