# Endpoint file naming standard — design (2026-12-18)

## Intent
Uploaded endpoint files keep whatever name the uploader gave them (`impact-analysis-skills-main.zip`,
Thai names, `[ ] ( ) &`, …). A report of 401 items (`skill-file-names.xlsx`) found 130 names with Thai or
special characters and names that collide. The user wants the system to give every file a standard name
**automatically at upload**, the upload page to say which file types are accepted and recommended, and
Skills to accept only installable packages.

## Goals
- G1: At upload the server names the file `<id3>_<id5>_<slug>.<ext>` regardless of the uploaded name.
- G2: Skill / Workflow skills accept only `.zip` and `.md` (server-enforced, client mirrors it).
- G3: The upload UI shows a hint: accepted types for this item's type, the recommendation for Skills
  (a `.zip` with `SKILL.md` that has `name` + `description`, or a single `.md`), and the name the file will get.
- G4: Rename existing files once to the same standard (display name only).

## Non-goals / anti-goals
- **Doc ids are not changed** (user decision 2026-12-18): changing 140 legacy `agent_XXXX` ids would break shared
  `?agent=` / `/f/{id}` links, `.ailib.json` on users' machines and every id-keyed collection.
- The MCP install folder name is unchanged (still the SKILL.md `name`, §51).
- Storage object paths are not moved; links `/f/{agentId}` are unchanged.
- Agent files keep today's types (`zip md txt pdf csv`) — my call: Agent files are often documents, and
  only 1 Agent has a file today.

## The naming rule (single source)
`standardFileName({ agentId, agentName, ext }) -> string`, all lowercase:
1. **id part:** remove every non `[a-z0-9]` char from the id (lowercased), then `first 3` + `_` + `last 5`.
   `jNc2veSeeiBKqpXe8hDz` → `jnc_e8hdz`; legacy `agent_0102` → `agent0102` → `age_t0102`.
2. **slug:** take the Library name (`agentName`), drop a trailing `.md`/`.zip`, lowercase, remove every
   character outside `a-z 0-9` (Thai and other scripts vanish), runs of anything else (spaces, punctuation)
   → one `-`, trim `-`, cap at 80 chars.
3. Result: `<id part>_<slug>.<ext>`; if the slug is empty (no English at all) → `<id part>.<ext>`.
   `[Talent-Capybara] impact-analysis` → `jnc_e8hdz_talent-capybara-impact-analysis.zip`.
   Uniqueness comes from the id part, so duplicate or Thai-only names never collide.
- For a **workflow member** upload the file belongs to the workflow (§38), so the workflow's id + name are used.
- `ext` = the uploaded file's real extension (already validated by magic bytes).

## Where it runs
- **Server (authority):** `functions/endpointFileRules.js` gains `standardFileName` and a per-type
  extension check (`allowedExtFor(agent)`: Skill/Workflow → `zip md`; Agent → current set). `attachEndpointFile`
  uses it instead of `safeName(filename)`; the storage path uses the new name for new versions.
  Type = Skill when `aiAgent === false && skillMd === true` (same as `getType`).
- **Client mirror:** `src/lib/endpointFileName.js` (same rule) for the preview + the file picker `accept`;
  a verify script loads both and fails on drift (pattern of `delayAlertRules`).
- **UI:** `UploadEndpointFileModal.jsx` and the 100% flow in `AgentDetailModal.jsx` show the hint and
  "Will be saved as: `<name>`" (English labels, Thai explanation).
- **Existing files:** one-off script `functions/rename-endpoint-files.cjs` (dry-run default, `--apply`,
  `--db`): sets `endpointFile.name` on each agent (and mirrored workflow members) and the `name` of
  `endpointVersions` rows; never touches `storagePath`. Downloads already use `endpointFile.name`.

## Constraints
- Scoped functions deploy only: `attachEndpointFile` (+ hosting). No `firestore.rules` change.
- Guide text (`/guide` Manage Endpoint File section) updated with the types + naming line.

## Left to the builder
- Exact hint copy, test cases (`verify-endpoint-file-name.cjs`: the examples above, legacy ids, Thai-only,
  trailing `.md`, length cap, workflow member, per-type extension refusal), dry-run report format.
