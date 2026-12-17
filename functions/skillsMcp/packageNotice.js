'use strict';
// "Your skill can't be installed through AI tools" notice (2026-12-10). Pure: turns the package-check reasons
// (installRules.inspectSkillPackage) into plain Thai + a fix, and renders one message per creator.
const { frameHtml, esc, salutation } = require('../messageFrame');

const FM = 'บนสุดของ SKILL.md ต้องมีบล็อก --- name: <ชื่อภาษาอังกฤษ ตัวพิมพ์เล็ก/ขีดกลาง> description: <อธิบายสั้น ๆ ว่าใช้ทำอะไรและเมื่อไหร่> ---';
const RULES = [
  [/no SKILL\.md/, 'ไม่พบไฟล์ SKILL.md ในแพ็กเกจ', 'ถ้าไฟล์นี้ตั้งใจให้เป็น Skill ให้เพิ่ม SKILL.md แล้วอัปโหลดใหม่ (☰ Manage Endpoint File) ถ้าไม่ใช่ Skill (เช่น ชุดเอกสาร) ไม่ต้องทำอะไร ยังดาวน์โหลดจากเว็บได้ตามปกติ'],
  [/more than one skill/, 'มี SKILL.md หลายอันในระดับเดียวกัน ระบบแยกไม่ได้ว่าอันไหนคือ Skill หลัก', 'แยกเป็น 1 แพ็กเกจต่อ 1 Skill แล้วอัปโหลดใหม่ ส่วนที่เป็นตัวอย่างหรือผลทดสอบให้ย้ายไปไว้ในโฟลเดอร์ย่อยที่ลึกกว่า SKILL.md หลัก'],
  [/no frontmatter|no name|no description/, 'SKILL.md ไม่มี frontmatter (name / description) ครบ', FM],
  [/larger than 5 MB|more than \d+ files/, 'แพ็กเกจใหญ่เกินกำหนด (ไม่เกิน 5 MB หลังแตกไฟล์ และไม่เกิน 300 ไฟล์)', 'ตัดไฟล์ที่ไม่จำเป็นออก เช่น โฟลเดอร์ตัวอย่าง ผลทดสอบ หรือข้อมูลอ้างอิงที่ซ้ำ แล้วอัปโหลดใหม่'],
];

/** { why, fix } for a package-check reason (unknown reasons are passed through). */
function describeReason(reason) {
  const r = String(reason || '');
  for (const [re, why, fix] of RULES) if (re.test(r)) return { why, fix };
  return { why: r || 'ตรวจแพ็กเกจไม่ผ่าน', fix: 'ตรวจโครงสร้างไฟล์ตามคู่มือ แล้วอัปโหลดใหม่' };
}

/** items = [{ id, name, reason }] (non-empty). → { subject, text, inboxText, html, cardLines, link } */
function renderNotice({ displayName, items, origin }) {
  const n = items.length;
  const d = items.map((it) => ({ ...it, ...describeReason(it.reason) }));
  const subject = `Skill ของคุณ ${n} รายการยังติดตั้งผ่าน AI tool ไม่ได้`;
  const intro = 'AI Agent Library กำลังเปิดให้ติดตั้ง Skill ลง Claude Code และเครื่องมือ AI อื่นโดยตรง (Connect AI Tools) ระบบตรวจไฟล์ของรายการต่อไปนี้แล้วพบว่ายังติดตั้งไม่ได้ รายการยังใช้งานและดาวน์โหลดจากเว็บได้ตามปกติ';
  const closing = 'อัปโหลดไฟล์ที่แก้แล้วได้ที่ ☰ Manage Endpoint File ระบบจะตรวจให้ทันทีและบอกผลหลังอัปโหลด';
  const lines = d.map((x) => `• ${x.name} — ${x.why} วิธีแก้: ${x.fix}`);
  const link = `${origin}/?agent=${encodeURIComponent(items[0].id)}`;
  const list = `<ul style="margin:0 0 14px;padding-left:20px">${d.map((x) => `<li style="margin-bottom:8px"><strong>${esc(x.name)}</strong><br/>${esc(x.why)}<br/><span style="color:#4b5563">วิธีแก้: ${esc(x.fix)}</span></li>`).join('')}</ul>`;
  return {
    subject, link,
    text: [`เรียน ${salutation(displayName)}`, intro, lines.join('\n'), closing].join('\n\n'),
    inboxText: [`เรียน ${salutation(displayName)}`, intro, lines.join('\n'), closing].join('\n\n'),
    html: frameHtml(`<p style="margin:0 0 12px">${esc(intro)}</p>${list}<p style="margin:0">${esc(closing)}</p>`, { cta: { label: 'เปิดรายการ', link } }).replace('{{name}}', esc(salutation(displayName))),
    cardLines: [{ text: intro, spacing: 'Large' }, ...lines, closing],
  };
}

module.exports = { describeReason, renderNotice };
