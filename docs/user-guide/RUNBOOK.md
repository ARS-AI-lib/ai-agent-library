# User guide: how to retake the screenshots

App code version photographed: `b038b83` (2026-12-22: `home`, `menu`, `controls` retaken for the Include External skills switch, the separate theme button and Connect AI Tools; the SDLC suggestion panel (reg_sdlc) was added 2026-12-22 and the registration/assessment shots refreshed alongside it; section 4 detail shots were retaken 2026-12-17; the rest were taken at `56d6606` and their screens are unchanged).
Everything runs on the local emulator with fictional data. Nothing here touches production.

1. Start the emulators (Firestore 8080, Auth 9099, Functions 5001) and the app (5173):
   ```bash
   npm run emulators        # keep running; needs ~/.local/jdk-21*
   npm run dev              # .env.development.local must contain VITE_USE_EMULATOR=1
   ```
   In the Claude desktop app both can be started from a `.claude/launch.json` (`guide-emulators`, `guide-app`) with `bash -lc "cd <repo> && npm run …"`.
2. Open http://localhost:5173 and sign in with the **emu.user@arise.tech** button (the other two buttons are not used in the guide).
3. Find that user's uid and seed the fictional library:
   ```bash
   curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/wolfy-481609/accounts:query" \
     -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' -d '{"returnUserInfo":true}'
   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-guide.cjs --uid <localId of emu.user>
   ```
   Re-running overwrites the same documents. The seed refuses to run unless `FIRESTORE_EMULATOR_HOST` is localhost.
4. Reload. The library shows 20 counted items plus 1 External skill (Tone Polisher, hidden from the counts until the switch is on); My Submissions shows 9. ALPHA and the duplicate check call real Vertex AI through the Functions emulator (user approved, 2026-12-01, sample data only).
5. Capture at 1440 wide, light theme. Crop out anything that shows an account other than `emu.*`: the login page lists a real address in its emulator-only button panel, so the login shot stops above that panel.
6. Check: `node scripts/verify-user-guide.cjs --manifest`
7. Build the page and ship it (the guide is served by the app itself at `/guide`):
   ```bash
   node scripts/build-user-guide.cjs          # writes public/guide-static/index.html (images live in public/guide-static/img)
   node scripts/verify-user-guide.cjs --manifest --page --menu
   npm run build && firebase deploy --only hosting --project wolfy-481609   # ask first: production
   ```
   Back up the live site first: `firebase hosting:clone "${site}:live" "${site}:prod-backup-guide" --project wolfy-481609` for `wolfy-ai-library` and `wolfy-481609` (use the braces in zsh).
