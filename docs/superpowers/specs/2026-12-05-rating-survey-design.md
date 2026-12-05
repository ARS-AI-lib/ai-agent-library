# Rating survey popup — design (2026-12-05)

## Intent
When someone rates an Agent/Skill (clicks a star), collect two structured answers so that
(1) the organisation can measure KPI ("is the library actually usable?") and
(2) admins can pass concrete feedback to creators.

## Who sees what
| Viewer | Sees |
|---|---|
| Everyone (peers, creators) | Stars + comment, anonymous — **unchanged** |
| Admin + Committee | Survey answers, per person and aggregated, in ☰ Usage & Feedback → Feedback tab + CSV |

Creators do **not** see survey answers (user decision 2026-12-05). Answers never go to `/agentStats/{id}/reviews` (the peer-readable copy).

## The popup (replaces the inline comment box under the stars)
Clicking a star opens a modal pre-set to that star (stars editable inside). Copy from the user's form:

1. **หลังจากทดลองใช้ คุณคิดว่า {skill|Agent} นี้ใช้ได้กับงานของคุณหรือไม่ \*** — radio, in this order:
   ใช้ได้ทันที · ใช้ได้ แต่ต้องปรับเพิ่ม · ใช้ไม่ได้
2. **ผลลัพธ์ที่ได้จากการนำ {skill|Agent} มาใช้ \*** — grid, columns น้อยที่สุด · น้อย · ปานกลาง · มาก · มากที่สุด (=1–5), rows:
   ความถูกต้องแม่นยำ · ตรงกับสิ่งที่งานต้องการจริง · ทำให้งานของฉันเร็วขึ้น สะดวกขึ้น · คุณภาพของงานดีขึ้น เมื่อเทียบกับวิธีเดิม
   **Hidden when Q1 = ใช้ไม่ได้** (and its answers are dropped on submit).
3. **Comment** — optional, **but required when Q1 = ใช้ไม่ได้** (added 2026-12-05 by user), same textarea + "shown anonymously" note.

Word "skill"/"Agent" follows `getType()` of the item (my call). Submit is enabled only when stars ≥1, Q1 answered, and (Q1 ≠ ใช้ไม่ได้ ⇒ all 4 rows answered). Re-opening pre-fills the person's previous answers. Existing raters without answers must complete the survey when they change their rating. Mobile: grid stacks one row per dimension.

## Data (approach: extend `submitRating`, picked over a separate collection — one write keeps stars and answers in sync)
- `/agentRatings/{agentId}__{uid}` adds `usability: 'immediate'|'needs_work'|'unusable'` and `outcomes: {accuracy, fit, speed, quality}` (ints 1–5; field absent when unusable).
- Server validates: usability required, outcomes required & all 4 ints 1–5 unless unusable; rejects outcomes when unusable. Rating rules (self-rating guard, active agent) unchanged.
- No aggregate counters: the Feedback report computes from `/agentRatings` (it already reads them all). No `firestore.rules` change.
- Pure validation in `functions/ratingSurveyRules.js` + labels/keys in `src/lib/ratingSurvey.js` (single source; server keeps a matching key list checked by a verify script).

## Feedback tab (admin/committee)
- **KPI strip** on top, over the filtered ratings: % ใช้ได้ทันที / ต้องปรับเพิ่ม / ใช้ไม่ได้ (of ratings with an answer) + average of each of the 4 dimensions + "n answered of m ratings".
- **Per-agent row**: same summary (usability split + 4 averages); expanded row shows each rater's answers next to stars/comment.
- **CSV**: per-rating columns Usability, Accuracy, Fit, Speed, Quality (blank when not answered).
- Ratings without survey answers (legacy) are counted as "not answered", never as a value.

## User Guide
Update the rating section text in `scripts/build-user-guide.cjs`, add a screenshot of the popup (emulator, fixture data), rebuild, run `verify-user-guide.cjs`.

## Deploy
Scoped functions `submitRating,feedbackReport` + hosting; test site first, then prod. No rules change.

## Not in scope
Creator view of answers, Dashboard widget, notifications on feedback, editing questions from Settings (fixed copy).
