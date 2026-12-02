# Assessment question description (ⓘ tooltip) — short design

**Intent:** admins/committee can explain what a question means; creators see it while answering.

- **Data:** optional `description` (one field, Thai or any text, ≤ 1000 chars) on each question in `/config/screening`. Empty = no icon.
- **Settings:** new field "Description" in the question editor (`AssessmentSettingsModal.jsx`), under Question (EN). Counts as an unsaved change like other fields.
- **Server:** `functions/screeningConfigRules.js` accepts/validates `description` (string, trimmed, ≤ 1000) → scoped deploy `functions:manageScreeningConfig`.
- **Display:** `ScreeningQuestions.jsx` appends the existing `Hint` (ⓘ, hover tooltip) after the question title when `description` is non-empty → registration Assessment step, deploy dialog step 2, `/assess`.
- **Not shown:** Assessment Results page, Settings list.
- **Approaches:** reuse `Hint` (picked) vs native `title` attribute (no styling, no keyboard focus) vs inline help text (always visible — user asked for hover).
- **Rules:** no `firestore.rules` change. Deploy: scoped function + hosting (test first, ask before prod).
- **Tests:** extend `verify-screening-config.cjs` (accepts description, rejects non-string / > 1000, empty allowed).
