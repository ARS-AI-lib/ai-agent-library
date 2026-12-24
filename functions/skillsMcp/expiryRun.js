'use strict';
// Daily pass over MCP tokens: send the due expiry reminder (inbox + Teams/email through sendMail) and stamp the
// token so it is not repeated. Dependencies are injected so the same code runs in the scheduler and in a test script.
const { ms } = require('./tokenRules');
const { DAY, STAGES, dueStage, stampsFor, renderExpiry } = require('./tokenExpiry');

async function runExpiryAlerts({ db, FieldValue, sendMail, origin, nowMs = Date.now() }) {
  const horizon = new Date(nowMs + STAGES[STAGES.length - 1].days * DAY);
  const snap = await db.collection('mcpTokens').where('expiresAt', '>', new Date(nowMs)).where('expiresAt', '<=', horizon).get();
  const out = { checked: snap.size, notified: 0, skipped: 0 };
  for (const d of snap.docs) {
    const t = d.data();
    if (t.kind === 'oauth') continue;   // 1-hour OAuth access tokens never get expiry reminders
    const stage = dueStage(t, nowMs);
    const email = String(t.email || '').toLowerCase();
    if (!stage || !email) { out.skipped += 1; continue; }
    const user = (await db.collection('users').doc(t.uid).get()).data() || {};
    if (!user.role || user.role === 'disabled') { out.skipped += 1; continue; }   // account removed: nothing to renew
    const note = renderExpiry({ displayName: user.displayName, label: t.label, hint: t.hint, left: stage.left, expiresMs: ms(t.expiresAt), connectUrl: `${origin}/connect` });
    await db.collection('inboxMessages').add({ toEmail: email, title: note.subject, body: note.inboxText, link: note.link, kind: 'mcp-token-expiry', createdAt: FieldValue.serverTimestamp() });
    let result;
    try {
      result = await sendMail(db, { to: [email], subject: note.subject, text: note.text, html: note.html, title: note.subject, link: note.link, cardLines: note.cardLines, ctaLabel: 'ต่ออายุ Token' });
    } catch (e) { result = { status: 'error', error: e.message }; }
    await db.collection('mailLog').add({
      type: 'mcp.tokenExpiring', to: [email], subject: note.subject, stage: stage.key, status: result.status, provider: result.provider || null,
      error: result.error || null, createdAt: FieldValue.serverTimestamp(),
    });
    if (result.status === 'error') { out.skipped += 1; continue; }   // not stamped: tomorrow's run tries again
    await d.ref.update(Object.fromEntries(stampsFor(stage.key).map((k) => [`expiryNotices.${k}`, FieldValue.serverTimestamp()])));
    out.notified += 1;
  }
  return out;
}

module.exports = { runExpiryAlerts };
