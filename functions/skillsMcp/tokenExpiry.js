'use strict';
// MCP token expiry reminders (2026-12-10). Pure — the daily scheduler (functions/index.js mcpTokenExpiryAlerts)
// only reads tokens, asks this module what to say, sends it and stamps the token so the same reminder is never
// sent twice. A renew clears the stamps, so the next cycle warns again.
const { frameHtml, esc, salutation } = require('../messageFrame');
const { ms } = require('./tokenRules');

const DAY = 864e5;
// Two reminders: a week before, and the day before (user asked for "notify before expiry", lead time = my call).
const STAGES = [{ key: 'd1', days: 1 }, { key: 'd7', days: 7 }];

/** Whole days left (rounded up), 0 or less when expired. */
function daysLeft(expiresMs, nowMs) { return Math.ceil((expiresMs - nowMs) / DAY); }

/**
 * Which reminder is due for this token, or null. Most urgent stage first: a token with 1 day left that was never
 * warned gets only the d1 message (and d7 is stamped too, so it cannot fire afterwards).
 */
function dueStage(tokenDoc, nowMs) {
  if (!tokenDoc || ms(tokenDoc.revokedAt)) return null;
  const exp = ms(tokenDoc.expiresAt);
  if (exp === null || exp <= nowMs) return null;
  const left = daysLeft(exp, nowMs);
  const done = tokenDoc.expiryNotices || {};
  for (const s of STAGES) if (left <= s.days) return done[s.key] ? null : { ...s, left };
  return null;
}

/** Stamps to write after sending a stage: sending d1 also closes d7. */
function stampsFor(stageKey) { return stageKey === 'd1' ? ['d7', 'd1'] : [stageKey]; }

/** { subject, text, inboxText, html, cardLines, link } for one token owner. */
function renderExpiry({ displayName, label, hint, left, expiresMs, connectUrl }) {
  const date = new Date(expiresMs).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  const when = left <= 1 ? 'ภายในพรุ่งนี้' : `ในอีก ${left} วัน`;
  const subject = `Token เชื่อมต่อ AI tool กำลังจะหมดอายุ ${when}`;
  const name = `${esc(label || 'My AI tool')} (…${esc(hint || '')})`;
  const intro = `Token สำหรับเชื่อมต่อ AI tool กับ AI Agent Library ชื่อ ${label || 'My AI tool'} (…${hint || ''}) จะหมดอายุ${when} (${date})`;
  const next = 'เมื่อหมดอายุ Skill ที่ติดตั้งไปแล้วยังใช้งานได้ตามปกติ แต่การค้นหา ติดตั้ง และอัปเดต Skill ผ่าน AI tool จะหยุดทำงาน หากต้องการใช้งานต่อ กรุณากด Renew ที่หน้า Connect AI Tools (ไม่ต้องตั้งค่าเครื่องมือใหม่)';
  const link = connectUrl;
  const text = [`เรียน ${salutation(displayName)}`, intro, next, `ต่ออายุที่: ${link}`].join('\n\n');
  const html = frameHtml(
    `<p style="margin:0 0 12px">Token สำหรับเชื่อมต่อ AI tool กับ AI Agent Library ชื่อ <strong>${name}</strong> จะหมดอายุ${esc(when)} (${esc(date)})</p><p style="margin:0">${esc(next)}</p>`,
    { cta: { label: 'ต่ออายุ Token', link } },
  ).replace('{{name}}', esc(salutation(displayName)));
  return {
    subject, text, html, link,
    inboxText: [`เรียน ${salutation(displayName)}`, intro, next].join('\n\n'),
    cardLines: [{ text: intro, spacing: 'Large' }, next],
  };
}

module.exports = { DAY, STAGES, daysLeft, dueStage, stampsFor, renderExpiry };
