# Share link, MCP usage stats, announcement popup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One-click share links to an Agent/Skill, MCP usage counted in the web's existing stats, and an opt-in announcement popup people can dismiss for good.

**Architecture:** (1) Share reuses the existing `?agent=<id>` deep link; a pure decision function replaces the "unknown id → approval queue" fallback for non-approvers. (2) The body of the `recordAgentEvent` callable moves into a shared recorder used by the callable and by the MCP data source, so both paths dedupe identically. (3) Announcements gain a `popup` flag; per-user "don't show again" ids live next to `readIds` in `/users/{uid}/inbox/state`.

**Tech Stack:** React + Vite, Firebase Functions v2 (Node 22), Firestore named DB `ai-agent-lib`, MCP SDK handler in `functions/skillsMcp`, plain-node `verify-*.cjs` test scripts (ESM loader pattern from `functions/verify-pending-order.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-17-share-mcp-stats-announcement-popup-design.md`

## Global Constraints
- UI labels in English; Thai only for explanatory copy (CLAUDE.md §6). Never append with `>>`; edit files in place.
- Share link origin is the canonical app origin `https://wolfy-ai-library.web.app` (spec: not localhost/test host).
- MCP counting reuses web counters and dedup: `search` per person/agent/Bangkok **day**, `detail` per person/agent/Bangkok **week**; `install_skill` stays "first install per person per skill" (no weekly `endpoint` marker, Decision A).
- Rules edits and their JS mirrors change together: `validAnnouncement()` ⇔ `validateAnnouncement()` in `src/lib/inbox.js`; inbox-state rule ⇔ `useInboxState`. Rules must be published via Console (named DB `ai-agent-lib`) BEFORE hosting.
- Functions deploy scoped only (`recordAgentEvent`, `skillsMcp`); after deploy verify the Cloud Run invoker binding (CLAUDE.md §9). Ask the user before any production deploy.
- Counting must never fail a user-facing call (MCP tool or web action).

## Review Focus
- MCP search with 0 results records nothing and does not error (Task 2 test `search with no rows records nothing`).
- A Firestore failure while counting never fails the MCP tool call (Task 2 test `counting failure does not fail the tool`).
- Same person, same skill, searched twice the same day → counted once (Task 1 test `second event in the same period is a duplicate`).
- A popup announcement that is expired, already dismissed, or deleted never shows; dismissed ids of deleted announcements are pruned (Task 4 tests).
- Deep link with an id the viewer cannot see: non-approver gets "not found" and stays on the library; approver/admin/committee still get the queue (Task 3 tests); no toast while the agent list is still loading.

---

### Task 1: Shared event recorder

**Files:**
- Create: `functions/agentEvents.js`
- Modify: `functions/index.js` (`recordAgentEvent` callable, ~line 776; constants `EVENT_KINDS`/`EVENT_FIELD` ~726)
- Test: `functions/verify-agent-events.cjs`

**Interfaces:**
- Produces: `functions/agentEvents.js` exports `EVENT_KINDS: Set<'detail'|'endpoint'|'search'>`, `EVENT_FIELD: {detail:'detailOpens', endpoint:'endpointClicks', search:'searchHits'}`, and `makeEventRecorder({ db, FieldValue, dayKey: () => string, weekKey: () => string }) -> async record(agentId: string, uid: string, kind: string) -> { counted: boolean, reason?: 'duplicate' }`. Throws on a non-duplicate Firestore error and on unknown kind/empty agentId/uid.

- [ ] **Step 1: Write failing tests** in `functions/verify-agent-events.cjs` (CJS, fake Firestore in the file: `collection().doc().create()` throws `{code:6}` when the doc exists; `collection().doc().set(data,{merge:true})` applies `FieldValue.increment` stubs). Cases: `first search counts and increments searchHits`; `second event in the same period is a duplicate` (`{counted:false, reason:'duplicate'}`, counter unchanged); `detail uses the week key, search the day key` (assert marker ids `a1__u1__<week>__detail` / `a1__u1__<day>__search`); `endpoint marker has no expireAt, detail/search do`; `unknown kind throws`; `a non-duplicate create error is rethrown`.
- [ ] **Step 2: Run** `node functions/verify-agent-events.cjs` → FAIL (module missing).
- [ ] **Step 3: Implement** `functions/agentEvents.js` by moving the marker `.create()` + `agentStats` increment logic out of the callable unchanged (same doc id scheme `${agentId}__${uid}__${period}__${kind}`, same `expireAt` rule).
- [ ] **Step 4: Run** the script → all pass.
- [ ] **Step 5: Refactor `recordAgentEvent`** in `functions/index.js` to validate input, then `return makeEventRecorder({ db, FieldValue, dayKey: bangkokDayKey, weekKey: bangkokWeekKey })(agentId, uid, kind)` (build the recorder once at module level; keep the auth/company/rate-limit checks and the `invalid-argument` errors). Run `node --check functions/index.js`.
- [ ] **Step 6: Commit** `refactor(events): shared agent event recorder`

### Task 2: MCP tools count usage

**Files:**
- Modify: `functions/skillsMcp/dataSource.js` (add `recordEvents`), `functions/skillsMcp/handler.js` (`buildServer`: `search_skills`, `get_skill`, `check_updates`), `functions/index.js` (pass the recorder into `makeMcpDataSource`)
- Test: `functions/verify-skills-mcp.cjs` (extend; its fake `ds` gains `recordEvents`)

**Interfaces:**
- Consumes: `makeEventRecorder` from Task 1.
- Produces: `ds.recordEvents(ids: string[], uid: string, kind: 'search'|'detail') -> Promise<void>` (never rejects; each id counted via the recorder, errors logged and swallowed). Handler calls: `search_skills` → `recordEvents(rows.slice(0, 10).map(r => r.id), user.uid, 'search')` only when rows exist; `get_skill` → `recordEvents([id], user.uid, 'detail')` only when the skill was found; `check_updates` → `recordEvents(<ids whose agent exists>, user.uid, 'detail')`. `install_skill` is unchanged.

- [ ] **Step 1: Write failing tests** in `verify-skills-mcp.cjs` using the fake `ds` that appends `[ids, uid, kind]` to an array: `search records the returned ids as search` (expects `[['a1'],'u1','search']`), `search with no rows records nothing`, `get_skill found records detail`, `get_skill not found records nothing`, `check_updates records detail for existing skills only` (ids `a1`,`u1` yes, `nope` no), `counting failure does not fail the tool` (fake `recordEvents` rejects → tool result still ok), `install_skill still counts only through recordInstall` (no `recordEvents` call).
- [ ] **Step 2: Run** `node functions/verify-skills-mcp.cjs` → FAIL.
- [ ] **Step 3: Implement** `recordEvents` in `dataSource.js` (takes the injected `record` function from Task 1 as a new dep) and the three handler hooks; wrap each hook in try/catch so a rejection is logged only. Await it (do not fire-and-forget after the response — the function may be frozen).
- [ ] **Step 4: Wire** in `functions/index.js`: `makeMcpDataSource({ …existing, record: eventRecorder })`.
- [ ] **Step 5: Run** `node functions/verify-skills-mcp.cjs`, `node functions/verify-mcp-oauth.cjs`, `node functions/verify-agent-events.cjs` → all pass.
- [ ] **Step 6: Commit** `feat(mcp): count search/detail/update-check in the web usage stats`

### Task 3: Share link + safe deep-link fallback

**Files:**
- Create: `src/lib/deepLink.js`
- Modify: `src/App.jsx` (deep-link effect, ~line 227), `src/components/AgentDetailModal.jsx` (header next to `.v7-dtitle`, ~line 636)
- Test: `functions/verify-deep-link.cjs`

**Interfaces:**
- Produces in `src/lib/deepLink.js`: `SHARE_ORIGIN = 'https://wolfy-ai-library.web.app'`; `shareUrl(agentId: string) -> string` (`${SHARE_ORIGIN}/?agent=${encodeURIComponent(agentId)}`); `canShare(agent) -> boolean` (`approvalStatus === 'approved' && archived !== true`); `deepLinkOutcome({ agent, id, view, canOpenQueue }) -> 'open' | 'queue' | 'notfound' | 'none'` — `open` when `agent` found; `none` when neither `id` nor `view`; `queue` when (`view==='pending'` or id unresolved) and `canOpenQueue`; `notfound` when an `id` is unresolved and not `canOpenQueue`; `view==='pending'` without `canOpenQueue` → `none`.

- [ ] **Step 1: Write failing tests** (ESM loader pattern from `verify-pending-order.cjs`): `shareUrl encodes the id`, `canShare false for pending/rejected/archived`, `outcome open when found`, `outcome queue for approver with unknown id`, `outcome notfound for a base user with unknown id`, `outcome none without params`, `view=pending for a base user is none`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `src/lib/deepLink.js`.
- [ ] **Step 4: Use it in `App.jsx`:** the effect still waits for `role` and `!agentsLoading`; compute `canOpenQueue = role !== 'user' && role !== 'workshop'`; `open` → `setSelectedAgent(hit)`, `queue` → `setShowPending(true)`, `notfound` → `toast('ไม่พบรายการนี้ หรือยังไม่เผยแพร่')`; strip the URL as today.
- [ ] **Step 5: Add the Share button** in the `AgentDetailModal` header (only when `canShare(agent)`): copies `shareUrl(agent.id)` with `navigator.clipboard.writeText` (fallback: select-and-`execCommand('copy')`), then `toast('Link copied')`. Label `Share`, V7 pill button style already used in the modal header.
- [ ] **Step 6: Run** the test → pass; `npm run build` ok.
- [ ] **Step 7: Commit** `feat(share): copy-link button and safe deep-link fallback`

### Task 4: Popup data layer (rules, validation, state)

**Files:**
- Modify: `firestore.rules` (`validAnnouncement()` ~line 77; inbox state rule ~line 378), `src/lib/inbox.js`, `src/lib/announcements.js`, `src/components/AnnouncementComposer.jsx`, `src/hooks/useInboxState.js`
- Test: `functions/verify-inbox.cjs` (pure), `functions/verify-inbox-rules.cjs` (emulator; update its mirrored payload constants — "composer payload has all 9 keys" becomes 10 and `popup` joins the editable keys)

**Interfaces:**
- Produces in `src/lib/inbox.js`: `popupQueue(active: Announcement[], dismissedIds: Set<string>|string[], now?: number) -> Announcement[]` — keeps `a.popup === true`, not expired (`expiresAt` ≤ now dropped), not in `dismissedIds`, ordered newest `createdAt` first (pinned does not outrank); `pruneDismissedIds(ids, knownIds, cap = READ_IDS_CAP)` (same behaviour as `pruneReadIds`); `validateAnnouncement` rejects a non-boolean `popup`.
- `announcements.js` `editable()` adds `popup: !!popup`.
- `useInboxState` returns additionally `dismissedIds: Set<string>` and `dismissPopup(id: string, knownIds: string[])` which writes **both** `readIds` (id added, pruned) and `dismissedPopupIds` (id added, pruned) in one `setDoc(..., { merge: true })`; existing `markRead`/`markAllRead` keep writing `readIds` only.
- Rules: `validAnnouncement()` allows optional `popup` (`bool`); inbox state `hasOnly(['readIds','dismissedPopupIds','updatedAt'])`, `dismissedPopupIds` (if present) is a list ≤ 300; `readIds` requirement unchanged.

- [ ] **Step 1: Write failing pure tests** in `verify-inbox.cjs`: `popupQueue keeps only popup=true`, `popupQueue drops expired`, `popupQueue drops dismissed`, `popupQueue orders newest first and ignores pinned`, `pruneDismissedIds drops ids of deleted announcements`, `validateAnnouncement rejects popup:'yes'`, `validateAnnouncement accepts popup true/false/absent`.
- [ ] **Step 2: Run** `node functions/verify-inbox.cjs` → FAIL.
- [ ] **Step 3: Implement** the three pure functions in `inbox.js` and the `editable()` change.
- [ ] **Step 4: Write failing rules tests** in `verify-inbox-rules.cjs`: `committee creates announcement with popup:true`, `popup:'yes' denied`, `announcement without popup still valid`, `owner writes dismissedPopupIds alongside readIds`, `dismissedPopupIds with 301 ids denied`, `unknown key in inbox state still denied`, `another user cannot write my inbox state`. Update the mirrored payload constants as noted above.
- [ ] **Step 5: Edit `firestore.rules`** (both blocks) and run on the emulator: `JAVA_HOME=$(ls -d ~/.local/jdk-21*)/Contents/Home PATH=$JAVA_HOME/bin:$PATH firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-inbox-rules.cjs"` → all pass.
- [ ] **Step 6: Implement `useInboxState` changes and the composer checkbox** (label `Show as a popup when people open the site`, state `popup`, included in `fields()`; hint text in Thai: "แสดงเป็น popup ตอนเปิดเว็บ ผู้ใช้กด Don't show again เพื่อไม่ให้เด้งอีกได้").
- [ ] **Step 7: Run** `node functions/verify-inbox.cjs`; `npm run build` ok.
- [ ] **Step 8: Commit** `feat(announcements): popup flag, per-user dismissed state, rules`

### Task 5: Popup UI

**Files:**
- Create: `src/components/AnnouncementBody.jsx`, `src/components/AnnouncementPopup.jsx`
- Modify: `src/components/InboxModal.jsx` (import the moved components), `src/App.jsx` (render popup), `src/styles/v7.css` (popup styles, prefix `.v7-annpop-`)

**Interfaces:**
- Consumes: `popupQueue`, `useInboxState().dismissedIds/dismissPopup`, `activeAnnouncements`.
- Produces: `AnnouncementBody.jsx` exports `AnnouncementText({ text })` and `AnnouncementImage({ src, title })` — the existing `AnnouncementBody` and `AnnouncementImage` from `InboxModal.jsx` moved verbatim (rename the text one to avoid clashing with the file name). `AnnouncementPopup({ announcement, onClose, onDismiss })` renders a modal (title, pinned/audience chips as in the Inbox row, text, image only if `isValidAnnouncementImage`) with buttons `Close` and `Don't show again`; Escape = Close.

- [ ] **Step 1: Move** the two renderer components to `AnnouncementBody.jsx`; `InboxModal.jsx` imports them; `npm run build` ok (no visual change).
- [ ] **Step 2: Create `AnnouncementPopup.jsx`** per the interface, reusing existing modal classes (`mov open`, `mbox`, `mclose`) and `useEscapeKey`.
- [ ] **Step 3: Wire in `App.jsx`:** state `sessionSeen` (Set of ids closed this page load); `queue = popupQueue(activeAnns, dismissedIds)` filtered by `!sessionSeen.has(id)`; render the first one only when `roleReady`, inbox state `ready`, announcements loaded, and no other modal is open (`selectedAgent`, `showPending`, `showInbox`, composer, edit/prereg all falsy). `onClose` adds the id to `sessionSeen`; `onDismiss` calls `dismissPopup(id, activeAnnIds)` and adds to `sessionSeen`.
- [ ] **Step 4: Add styles** for the popup (max-width 520px, image fits width, buttons right-aligned, dark-theme safe via existing tokens).
- [ ] **Step 5: Verify in the browser** with local emulators (`npm run emulators`, `npm run dev`, `.env.development.local` has `VITE_USE_EMULATOR=1`): post an announcement with popup on as committee, reload as a user → popup shows; Close → reload shows again; Don't show again → reload shows nothing, Inbox shows it read; popup off or expired → never shows. Screenshot for the record. Shut the emulators and dev server down afterwards.
- [ ] **Step 7: Commit** `feat(announcements): popup on site open with Close and Don't show again`

### Task 6: Docs and release

**Files:**
- Modify: `CLAUDE.md` (new section after §52, plus §51 "Usage" bullet), `scripts/build-user-guide.cjs` (one line in the MCP section: usage through AI tools is counted with web usage; one line in the detail section about Share) and rebuild `public/guide-static/index.html`

- [ ] **Step 1: Update CLAUDE.md** with: the shared recorder (`functions/agentEvents.js`), MCP→counter mapping table, Decision A, `popup`/`dismissedPopupIds` fields and the rules that mirror them, Share link rule, and the new verify scripts.
- [ ] **Step 2: Update the guide text**, `node scripts/build-user-guide.cjs`, `node scripts/verify-user-guide.cjs --manifest --page --menu` → pass.
- [ ] **Step 3: Run the full set:** `verify-agent-events`, `verify-skills-mcp`, `verify-mcp-oauth`, `verify-deep-link`, `verify-inbox`, `verify-pending-order`, `npm run build`.
- [ ] **Step 4: Commit and push** `docs: share, MCP stats, announcement popup`.
- [ ] **Step 5: Test release:** `scripts/deploy-test.sh functions` then `scripts/deploy-test.sh web` (test rules: `scripts/deploy-test.sh rules`). Smoke: share link opens the item; an MCP `search_skills` raises `searchHits` in the test DB; a popup announcement shows.
- [ ] **Step 6: Production release — ask the user first (standing rule).** Order: user publishes `firestore.rules` via Console (named DB `ai-agent-lib`) → `firebase functions:list` then `firebase deploy --only functions:recordAgentEvent,functions:skillsMcp --project wolfy-481609` → verify invoker bindings (`gcloud run services get-iam-policy recordagentevent|skillsmcp …` shows `allUsers`) → hosting clone backup then `firebase deploy --only hosting --project wolfy-481609` → check live bundle hash and `curl` the two functions for a JSON `UNAUTHENTICATED` body.
