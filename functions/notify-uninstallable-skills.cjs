// Tell creators which of their skills cannot be installed through AI tools, and why (2026-12-10).
//   node functions/notify-uninstallable-skills.cjs                      dry run on the TEST database: prints who would hear what
//   node functions/notify-uninstallable-skills.cjs --db ai-agent-lib    dry run on production (read-only)
//   ... --apply                                                          writes ONE Inbox message per creator
// Reads the real files (bucket) and runs the same package check as the upload. Skips archived, unapproved and
// internalTool items (ALPHA's own tool files). Inbox only: Teams/email would need the TEAMS_FLOW_URL secret, which a
// local script does not have — send those from the app when this goes live. One message per person, ever: the doc id is
// fixed, so a second --apply skips people already told (delete their message to re-send).
// ⚠ Do NOT --apply on production before the MCP feature itself is live there — the message announces it.
const { createHash } = require('crypto');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { inspectSkillPackage, INSTALLABLE_EXT } = require('./skillsMcp/installRules');
const { renderNotice } = require('./skillsMcp/packageNotice');
const { extOf } = require('./endpointFileRules');

const APPLY = process.argv.includes('--apply');
const i = process.argv.indexOf('--db');
const DB_ID = i > -1 ? process.argv[i + 1] : 'ai-agent-lib-test';
if (!['ai-agent-lib', 'ai-agent-lib-test'].includes(DB_ID)) throw new Error(`unknown database ${DB_ID}`);
const ORIGIN = DB_ID === 'ai-agent-lib' ? 'https://wolfy-ai-library.web.app' : 'https://wolfy-ai-library-test.web.app';

const app = initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' });
const db = getFirestore(app, DB_ID);
const bucket = getStorage(app).bucket('wolfy-481609.appspot.com');

(async () => {
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} · ${DB_ID}`);
  const byEmail = new Map();
  for (const d of (await db.collection('agents').where('approvalStatus', '==', 'approved').get()).docs) {
    const a = d.data();
    const f = a.endpointFile;
    if (a.archived === true || a.internalTool === true || !f?.storagePath || !INSTALLABLE_EXT.has(extOf(f.name))) continue;
    const [buf] = await bucket.file(f.storagePath).download().catch(() => [null]);
    if (!buf) continue;
    const r = inspectSkillPackage(buf, extOf(f.name));
    if (r.ok) continue;
    for (const e of (Array.isArray(a.creatorEmails) ? a.creatorEmails : []).map((x) => String(x).toLowerCase()).filter(Boolean)) {
      (byEmail.get(e) || byEmail.set(e, []).get(e)).push({ id: d.id, name: a.agentName, reason: r.reason });
    }
  }
  const users = new Map((await db.collection('users').get()).docs.map((u) => [String(u.data().email || '').toLowerCase(), u.data()]));
  let written = 0; let skipped = 0;
  for (const [email, items] of byEmail) {
    const note = renderNotice({ displayName: users.get(email)?.displayName, items, origin: ORIGIN });
    console.log(`→ ${email}: ${items.map((x) => x.name).join(', ')}`);
    if (!APPLY) continue;
    try {
      await db.collection('inboxMessages').doc(`skill-package-${createHash('sha1').update(email).digest('hex').slice(0, 20)}`).create({
        toEmail: email, title: note.subject, body: note.inboxText, link: note.link, kind: 'skill-package', createdAt: FieldValue.serverTimestamp(),
      });
      written += 1;
    } catch (e) { if (e.code === 6) skipped += 1; else throw e; }
  }
  const first = [...byEmail.entries()][0];
  if (first) { const n = renderNotice({ displayName: users.get(first[0])?.displayName, items: first[1], origin: ORIGIN }); console.log(`\nExample message (${first[0]}):\n${n.subject}\n\n${n.text}`); }
  console.log(`\n${byEmail.size} creator(s) would be told${APPLY ? ` · written ${written}, already told ${skipped}` : ''}`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
