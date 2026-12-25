# Linked skills with their own endpoint, and combined parent ratings

Date: 2026-12-25 · Status: approved and live

## Why
Some skills linked under an Agent (Agent+Skill) or a Workflow are useful on their own. Their creators need to publish
a separate file or URL for them, and people need to see how that skill itself is used and rated.

## Decided by the user
1. A linked skill can upload its own endpoint file (or URL).
2. A linked skill with its own endpoint has its own usage and rating.
3. A parent's rating always averages the whole set. Parent = the core Agent, and the Starter skill of a workflow.
4. Average = every review counts the same (sum of stars / number of reviews), shown with the review count.
5. "Own endpoint" is a mark stored on the skill. It is not shown to ordinary users on the detail page, only to the
   item's Creator and Staff or above (staff, approver, techCoach, committee, admin).
6. The combined rating is calculated when shown, never stored.

## Approaches considered
- **Chosen: mark on the skill + combine when shown.** "Separate" is always somebody's deliberate act, and the total
  cannot go stale. Cost: one backfill of existing separate skills.
- Compare the skill's endpoint with the parent's + store the total on the parent. No backfill, but a skill still holding
  an old parent link would look separate, and every rating/link/unlink would have to recalculate the total.

## Endpoint behaviour
- Field `ownEndpoint: true` on the skill doc, written only by Cloud Functions. No `firestore.rules` change.
- Upload file / Use URL on a linked skill writes to that skill (own folder, own version history from v1) and sets the
  mark. Workflow members appear in Manage Endpoint File again, with a note before saving that the skill will stop
  following the workflow's file. Permission and the "deploy approved" condition are unchanged.
- Uploading on the workflow updates every member that shares its package **except** marked ones. Renaming a workflow
  does not rename a marked member's file; renaming a marked member renames its own file.
- File History and old-version download read the skill's own history when marked, otherwise the workflow's, as today.
- **Use shared endpoint** (same permission as upload): clears the mark and copies the parent's current endpoint back.
  Refused when the parent has no endpoint. The skill's old files stay in its history.
- When a parent goes to 100% and lends its endpoint to a skill that has none, the skill is **not** marked.
- MCP install of a marked skill gives that skill's own package (no MCP change expected; test it).

## Rating and usage behaviour
| Item | Rating shown | Where a user rates |
|---|---|---|
| Parent (Agent, or Workflow) | Whole set combined | On the parent |
| Starter skill of a workflow | Same combined rating as the workflow | On itself if marked, otherwise on the workflow |
| Other linked skill, marked | Its own | On itself |
| Other linked skill, not marked | None on the card; detail links to the parent | On the parent |

- Changed at review: only skills of the same owner (createdBy or a shared creator email) are pooled or redirected.
- Whole set = the parent plus its linked skills that are approved and not archived. Each skill counts once per parent.
  A skill with two parents counts in both, and an unmarked one points to the parent whose endpoint it holds, else the first.
- Existing ratings are never changed or deleted. Ratings already given to an unmarked skill still count in the parent.
- One person who rated both the parent and a skill counts as two reviews (they are two reviews).
- The combined rating is used on the card, table, detail page and Sort by Rating. The parent's comment list includes the
  linked skills' comments, each labelled with the skill name, so the list matches the count. Reviewers stay anonymous.
- Usage does not change: it is already recorded per item, and the parent does not add up its skills' usage.
- Feedback report, CSV exports and Dashboard totals stay per item, so no review is counted twice there.

## Backfill (production, dry run first)
Mark the 9 linked skills that already have their own file: AI Governance Cost Estimation, AI Governance Proposal Deck
Builder, get_agent_detail, query_library, query_sdlc, capability_search, connection_suggest, duplicate_check,
search_library. (Earlier count of 10 was links: connection_suggest has two parents.)

## Not included
- Letting a linked skill skip deploy approval; adding child usage to the parent; changing progress sharing.

## Left to the builder
- One shared helper decides "marked / shared / parent / set" for the client, with a drift-tested server copy for the
  endpoint part. No call site re-derives it.
- A skill that is no longer linked behaves as a normal item whatever its mark says.
- Tests: own upload is not overwritten by a workflow upload; return to shared; permission refusals; pooled average;
  Starter equals workflow; two-parent skill; unmarked skill with old ratings; mark hidden from role `user`.
- Release: scoped functions + hosting, test site first, then production after the user confirms.
