---
name: project-user-guide
description: User guide lives in the app at /guide (sign-in gated frame of public/guide-static); how it is rebuilt, verified and deployed, plus the zsh clone gotcha
metadata:
  type: project
---
The Thai user guide for role `user` ships with the app: ☰ menu → User Guide opens `/guide` (GuidePage.jsx forces Google sign-in, then frames `/guide-static/index.html`). It replaced the Glossary panel; the glossary is the last section of the guide. Live on both sites since 2026-12-01 (hosting-only).

**Why in-app:** the first version was a claude.ai Artifact, which is private; the user wanted it on the main website for everyone. **How to apply:** to change it, edit text in `scripts/build-user-guide.cjs` or retake screenshots per `docs/user-guide/RUNBOOK.md` (local emulator + fictional seed, never production data), run `node scripts/verify-user-guide.cjs --manifest --page --menu`, then build + deploy hosting (ask before prod). The verifier fails when a number in the text drifts from the code.

Caveat: `public/guide-static/*` is a plain Hosting file, so it is reachable without login; it only holds fictional screenshots. Gotcha: in zsh write `"${site}:live"` with braces for `firebase hosting:clone`, otherwise `:l` is eaten and the backup silently fails. Details: CLAUDE.md §46.
