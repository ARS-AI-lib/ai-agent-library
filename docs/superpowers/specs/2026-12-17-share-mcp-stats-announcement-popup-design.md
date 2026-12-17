# Share link, MCP usage stats, announcement popup — design (2026-12-17)

Approved by the user in chat on 2026-12-17 ("A ตามนั้น"). Three independent changes shipped together.

## Intent
- **Share:** let anyone pass a specific Agent/Skill to a colleague with one click.
- **MCP stats:** usage through AI tools (search, view, update-check, install) must show up in the same numbers the cards
  and Dashboard already show, so management sees one picture, not "web" and "MCP" separately.
- **Announcement popup:** important announcements should reach people who never open the Inbox, and a person must be able
  to stop seeing one.

## Goals / non-goals / anti-goals
- Goals: the three behaviours below, using existing counters, routes and collections.
- Non-goals: no new stat numbers on cards; no change to what "used" means; no per-device popup state; no popup for
  Teams/email; no rich-text announcements.
- Anti-goals: MCP traffic must never inflate a number (one person, one count per period, same as the web); a share link
  must never reveal an item the viewer could not already open; a popup must never block a user who cannot dismiss it.

## 1. Share link
- A **Share** button in the header of the Agent/Skill Details modal copies `<origin>/?agent=<id>` and shows "Link copied".
  `<origin>` is the canonical app origin (not `localhost`/test host) — same helper the notification deep links use.
- The recipient opens it: sign-in first (existing gate), then the existing deep-link effect in `App.jsx` opens that item's
  detail modal. The id is stripped from the URL after (existing behaviour).
- **Change to the existing deep link:** an id that is not in the viewer's library (pending, rejected, archived, not
  visible) currently falls back to opening the approval queue. For a viewer who is not an approver that is wrong: show a
  toast "ไม่พบรายการนี้ หรือยังไม่เผยแพร่" and stay on the library. Approvers/admins/committee keep the queue fallback
  (Teams notifications rely on it).
- The button is hidden for items not yet approved (nothing useful to share).

## 2. MCP usage stats
Reuse the web's counters and dedup; do not invent MCP-only numbers.
| MCP tool | counted as | dedup (same as web) |
|---|---|---|
| `search_skills` | `search` (`searchHits`) for the top 10 returned ids | per person per agent per Bangkok day |
| `get_skill` | `detail` (`detailOpens`) | per person per agent per Bangkok week |
| `check_updates` | `detail` for each skill checked | same as above |
| `install_skill` | unchanged: first install by a person = +1 `endpointClicks` ("used"); reinstall/update not counted again | existing `mcp-install` marker |

- **Decision A (user):** installs keep the current "first install per person per skill" rule. We do NOT also write the
  weekly `endpoint` marker — that would list one person twice on the Usage page (Web row + MCP row).
- Implementation shape: extract the body of the `recordAgentEvent` callable (marker `.create()` + counter increment) into a
  shared function used by the callable and by the MCP data source, so both paths dedupe identically. MCP calls are
  fire-and-forget: a failure to count never fails a tool call.
- The caller identity is the token/grant owner's uid (already on the MCP request context).

## 3. Announcement popup
- **Announcer:** the announcement composer gets a checkbox "Show as a popup when people open the site", saved as
  `popup: true|false` on the announcement (default false; existing announcements = false).
- **Reader:** after sign-in and once announcements have loaded, if any announcement is `popup`, visible to the viewer's
  audience, not expired, and not dismissed by that person, show **one** popup (newest first; next one appears after the
  current is closed). Plain text + optional image + links, same renderer as the Inbox.
- Two buttons: **Close** (shown again on the next visit) and **Don't show again** (remembered per account, so it holds
  across devices). **Don't show again also marks the announcement read** in the Inbox.
- Popups are limited to once per page load per announcement (Close does not re-pop it until the next visit).
- Per-user dismissed ids are stored with the existing read state (`/users/{uid}/inbox/state`): a new field
  `dismissedPopupIds` (cap 300, pruned to existing ids like `readIds`).

## Constraints
- `firestore.rules` change is required (two places, edited together with their JS mirrors, published via Console BEFORE
  hosting): `validAnnouncement()` allows `popup` (bool); the `/users/{uid}/inbox/{docId}` rule allows `dismissedPopupIds`
  (list ≤ 300). `isValidAnnouncement`-style mirror in `src/lib/inbox.js` updated to match.
- Functions touched: `recordAgentEvent` (refactor, no behaviour change), `skillsMcp` (+ its data source). Scoped deploy only
  (§11); verify the Cloud Run invoker binding after deploy (§9 lesson).
- English UI labels, Thai only for explanatory copy (§6). No `>>` appends.

## Approaches considered
- Share: (a) copy the existing deep link — chosen; (b) new short-link service — rejected, more moving parts for no gain.
- MCP stats: (a) reuse web counters + shared dedup — chosen; (b) separate MCP counters summed at display time — rejected,
  every reader (cards, Dashboard, sorting) would need to know; (c) weekly install counting like the web — rejected by the
  user (Decision A).
- Popup state: (a) per-account in Firestore — chosen (user wants "next visit" to honour it everywhere); (b) localStorage —
  rejected, per-browser only.

## Left to the builder
Exact placement/wording of the Share button and popup styling (follow V7 modal patterns), the shared event function's
file location, and test fixtures. Tests: pure logic for popup selection (audience/expiry/dismissed/order) and for the
deep-link "not found" decision; MCP counting through the real handler with a fake data source; rules tests for the two
new rule changes on the emulator.
