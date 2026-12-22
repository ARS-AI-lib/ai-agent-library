// All user-guide screenshots, section by section (2026-12-01). Needs the local app + emulators + seed
// (see docs/user-guide/RUNBOOK.md) and a headless Chrome on :9333 signed in as emu.user@arise.tech.
//   node scripts/guide-shots.cjs 1 2 3
const { connect } = require('./guide-shoot.cjs');
const APP = 'http://localhost:5173';

const R = (js) => `(() => { const e = (${js}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()`;
const card = (name) => `[...document.querySelectorAll('.ac-title')].find((e) => e.innerText.trim() === ${JSON.stringify(name)}).closest('.ac')`;
const inCard = (name, sel) => ({ js: R(`${card(name)}.querySelector(${JSON.stringify(sel)})`) });
const cardClip = (name, pad = 10) => ({ js: `(() => { const e = ${card(name)}; e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x-${pad},y:r.y-${pad},w:r.width+${pad * 2},h:r.height+${pad * 2}}; })()` });
const el = (sel, nth = 0) => ({ js: R(`document.querySelectorAll(${JSON.stringify(sel)})[${nth}]`) });

const byText = (scope, re) => ({ js: R(`[...document.querySelectorAll(${JSON.stringify(scope + ' *')})].filter((e) => ${re}.test((e.textContent || '').trim()) && ![...e.children].some((c) => ${re}.test((c.textContent || '').trim())))[0]`) });
const openDetail = async (s, name) => {
  await s.goto(APP);
  await s.waitFor('button', 'New');
  await s.sleep(2000);
  await s.click('.ac-title', name);
  await s.waitFor('.mbox');
  await s.sleep(1200);
};
const modalScroll = (to) => `(() => { const m = document.querySelector('.mbox'); m.scrollTop = ${to}; })()`;


const ddPick = async (s, text, sel = '.dd-opt') => {
  const ok = await s.ev(`(() => { const o=[...document.querySelectorAll(${JSON.stringify(sel)})].find((e)=>e.innerText.replace('✓','').trim()===${JSON.stringify(text)}); if(!o) return false; o.scrollIntoView({block:'nearest'}); return true; })()`);
  if (!ok) { await s.shot('probe', 0, 'probe'); throw new Error(`no dropdown option ${text}`); }
  await s.click(sel, text);
};
const regField = (label) => `(() => { const l=[...document.querySelectorAll('.mbox label')].find((x)=>x.innerText.trim().replace(/\\s*\\*$/,'').trim()===${JSON.stringify(label)}); return l && (l.closest('.fg')||l.parentElement); })()`;
const focusReg = async (s, label) => {
  const r = await s.ev(`(() => { const c=${regField(label)}; if(!c) return null; const e=c.querySelector('input:not([type=checkbox]):not([type=radio]),textarea'); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()`);
  if (!r) throw new Error(`no field ${label}`);
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + r.w / 2, y: r.y + r.h / 2 });
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x + r.w / 2, y: r.y + r.h / 2, button: 'left', clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + r.w / 2, y: r.y + r.h / 2, button: 'left', clickCount: 1 });
  await s.sleep(400);
};
const regFill = async (s, label, v) => { await focusReg(s, label); await s.send('Input.insertText', { text: v }); await s.sleep(300); };

async function fillRegistration(s) {
  await s.click('button', 'New');
  await s.waitFor('.mbox');
  await s.sleep(800);
  await regFill(s, 'Agent / Skill Name', 'Sprint Goal Writer');
  await regFill(s, 'Description', 'ช่วยร่าง sprint goal ให้ทีมจากรายการ backlog ที่เลือกไว้สำหรับรอบถัดไป โดยสรุปเป้าหมายหลักของรอบเป็นประโยคเดียว พร้อมเสนอเกณฑ์วัดว่าทีมทำสำเร็จหรือไม่ ใช้ในช่วง sprint planning เพื่อให้ทุกคนเข้าใจเป้าหมายตรงกัน');
  await s.click('.mbox button', 'Select ability');
  await s.sleep(400);
  await ddPick(s, 'Generate');
  await s.click('.mbox h2', null);
  await regFill(s, 'Related Role', 'Project Manager');
  await s.sleep(500);
  const roleOpt = await s.ev(`[...document.querySelectorAll('.dd-opt,[role=option]')].some((e)=>e.innerText.includes('Project Manager'))`);
  if (roleOpt) await s.click('.dd-opt,[role=option]', 'Project Manager'); else await s.key('Enter');
  await regFill(s, 'Input', 'รายการ backlog ที่ทีมเลือกสำหรับ sprint');
  await regFill(s, 'Output', 'ร่าง sprint goal และเกณฑ์วัดผล');
  await s.click('.mbox label', 'ไม่จำกัด domain');
  await s.click('.mbox label', 'ไม่มีข้อห้าม');
  await regFill(s, 'Business Value', 'ทีมเริ่มแต่ละ sprint ด้วยเป้าหมายที่ชัดเจนและวัดผลได้ ลดเวลาประชุมวางแผนลงประมาณ 20 นาทีต่อรอบ และลดงานที่ถูกดึงเข้ามากลาง sprint โดยไม่จำเป็น');
  await regFill(s, 'Owner team', 'ทีมนกฮูก');
  await s.sleep(500);
  await ddPick(s, 'ทีมนกฮูก', '.combo-item');
  await s.click('.mbox h2', null);
  await focusReg(s, 'Reusable');
  if (!(await s.ev(`document.querySelectorAll('.combo-item').length > 0`))) await focusReg(s, 'Reusable');
  await s.sleep(400);
  await ddPick(s, 'Reusable', '.combo-item');
  await regFill(s, 'Permitted Tools', 'Gemini');
  await s.click('.mbox label', 'ไม่เจาะจง');
  await s.click('.mbox label', 'ไม่ต้อง');
  await s.sleep(500);
}

const fld = (label) => ({ js: R(regField(label)) });
const fs = require('fs');
const path = require('path');
function loadScreening() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'screening.js'), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
async function answerAssessment(s, stage = 'pre') {
  const { DEFAULT_CONFIG } = loadScreening();
  const qs = DEFAULT_CONFIG.questions.filter((q) => q.stage === stage);
  for (let i = 0; i < qs.length; i++) {
    const opts = qs[i].options;
    const best = opts.reduce((b, o, j) => (o.score < opts[b].score ? j : b), 0);
    const r = await s.ev(R(`document.querySelectorAll('.as-q')[${i}].querySelectorAll('.as-opt')[${best}]`));
    await s.clickRect(r);
  }
}
const scrollTo = (js) => `(() => { const m = document.querySelector('.mbox'); const e = ${js}; m.scrollTop = e.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop - 80; })()`;

async function analysisShots(s) {
  await s.ev(`document.querySelector('.mbox').scrollTop = 0`);
  await s.sleep(400);
  await s.shot('reg_analysis', 6, 'ขั้นที่ 3 ผลตรวจความซ้ำซ้อนโดย AI: ระดับความซ้ำ ข้อเสนอการเชื่อมต่อ และรายการที่เกี่ยวข้อง', {
    clip: ['.mbox', null],
    callouts: [
      { n: 1, text: 'ระดับความซ้ำซ้อนโดยรวม (LOW, MEDIUM, HIGH) พร้อมสรุปเหตุผลของ AI', at: byText('.mbox', '/^ระดับความ/'), corner: 'tl' },
      { n: 2, text: 'ข้อเสนอการเชื่อมต่อกับของเดิมและแนวทางเทคนิค เป็นแนวทางเริ่มต้น ไม่ผูกมัด', at: byText('.mbox', '/^ข้อเสนอการเชื่อมต่อ/'), corner: 'tl' },
      { n: 3, text: 'Approve area ที่ AI แนะนำ ใช้กำหนดว่าใครเป็นผู้อนุมัติงานนี้', at: byText('.mbox', '/^Approve area/'), corner: 'tl' },
      { n: 4, text: 'Related Connections: งานที่ใช้ tool หรือบริบทร่วมกัน (คำนวณด้วยกฎ ไม่ใช่ AI)', at: byText('.mbox', '/^Related Connections/'), corner: 'tl' },
      { n: 5, text: 'Detected Overlaps: งานเดิมที่คล้ายที่สุด พร้อมเปอร์เซ็นต์และป้ายผล เช่น Related, Not Duplicate', at: byText('.mbox', '/^Detected Overlaps/'), corner: 'tl' },
    ],
  });
  await s.ev(`document.querySelector('.mbox').scrollTop = 99999`);
  await s.sleep(500);
  await s.shot('reg_analysis_2', 6, 'ท้ายผลตรวจ: ปุ่มกลับไปแก้และปุ่มส่งเข้าคิวอนุมัติ', {
    clip: ['.mbox', null],
    callouts: [
      { n: 1, text: 'Back to Form: กลับไปแก้ข้อมูลแล้วตรวจใหม่ได้', at: ['.mbox button', 'Back to Form'] },
      { n: 2, text: 'Submit for Approval: ส่งเข้าคิวอนุมัติ (ปุ่มจะถูกบล็อกถ้าผลเป็นซ้ำชัดเจนตามเกณฑ์ข้างบน)', at: ['.mbox button', 'Submit for Approval'] },
    ],
  });
}

const TOP = `[...document.querySelectorAll('.mbox')].pop()`;
const topClip = { js: `(() => { const e = ${TOP}; const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()` };
const inTop = (sel, nth = 0) => ({ js: R(`${TOP}.querySelectorAll(${JSON.stringify(sel)})[${nth}]`) });
const topText = (re) => ({ js: R(`[...${TOP}.querySelectorAll('*')].filter((e) => ${re}.test((e.textContent || '').trim()) && ![...e.children].some((c) => ${re}.test((c.textContent || '').trim())))[0]`) });

async function home(s) {
  await s.goto(APP);
  await s.waitFor('button', 'New');
  await s.sleep(2500);
}

const sections = {
  async '6c'(s) { await analysisShots(s); },
  async 1(s) {
    await s.goto(APP);
    await s.ev(`new Promise((r)=>{const q=indexedDB.deleteDatabase('firebaseLocalStorageDb'); q.onsuccess=q.onerror=q.onblocked=()=>r(1)})`);
    await s.goto(APP);
    await s.waitFor('button', 'Sign in with Google');
    await s.sleep(1200);
    await s.shot('login', 1, 'หน้า sign in ของ AI Agent Library มีปุ่ม Sign in with Google', {
      clip: { x: 300, y: 70, w: 840, h: 475 },
      callouts: [{ n: 1, text: 'กด Sign in with Google แล้วเลือกบัญชีบริษัท (@arise.tech หรือ @infinitaskt.com)', at: ['button', 'Sign in with Google'], corner: 'tr' }],
    });
    await s.click('button', 'emu.user@arise.tech');
    await s.waitFor('button', 'New');
    await s.sleep(2500);
  },

  async 2(s) {
    await home(s);
    await s.shot('home', 2, 'หน้าแรกของคลัง: แท็บ ช่องค้นหา ตัวกรอง Sidebar และปุ่มด้านขวาบน', {
      callouts: [
        { n: 1, text: 'แท็บ: Agent Library คือคลังทั้งหมด, SDLC AI Adoption ดูว่าแต่ละขั้นตอน SDLC มี AI ช่วยแล้วกี่ตัว', at: ['.v7-seg'] },
        { n: 2, text: 'ช่องค้นหา พิมพ์ชื่อ เจ้าของ คำอธิบาย หรือความสามารถ (กด ⌘K เพื่อโฟกัส)', at: ['input[placeholder^="Search"]'] },
        { n: 3, text: 'แถบตัวกรอง: VIEW จัดกลุ่ม, SORT เรียงลำดับ, OWNER / ROLE / TIER / REUSABLE / TYPE กรองรายการ', at: ['button', 'VIEW'], corner: 'tl' },
        { n: 4, text: 'Sidebar เลือกหมวด (Category) ที่สนใจ แบ่งเป็นกลุ่มที่กดยุบ/ขยายได้', at: ['.v7-sb-group'], corner: 'tl' },
        { n: 5, text: 'งานที่คุณส่งไว้ (My Submissions) ตัวเลขแดงคือรายการที่รอคุณทำบางอย่าง', at: ['button[aria-label^="My submissions"]'] },
        { n: 6, text: 'สลับธีมสว่าง/มืด (ไอคอนพระอาทิตย์/พระจันทร์ แยกออกมาจากเมนู ☰)', at: ['button[aria-label^="Switch to"]'] },
        { n: 7, text: 'เมนู ☰ รวม Export Data, Connect AI Tools, User Guide และ Sign out', at: ['button[aria-label="Menu"]'] },
        { n: 8, text: 'Inbox รวมประกาศและสถานะคำขอของคุณ', at: ['button', 'Inbox'] },
        { n: 9, text: 'New ลงทะเบียน Agent หรือ Skill ใหม่', at: ['button', 'New'] },
        { n: 10, text: 'Ask ALPHA ผู้ช่วยแชทถามหาเครื่องมือที่เหมาะกับงาน', at: ['button', 'Ask ALPHA'] },
      ],
    });
    await s.click('button[aria-label="Menu"]', null);
    await s.waitFor('[role="menu"]');
    await s.sleep(600);
    await s.shot('menu', 2, 'เมนู ☰: My Submissions, Export Data, Manage Endpoint File, Connect AI Tools, User Guide และ Sign out', {
      clip: { js: `(() => { const r = document.querySelector('[role="menu"]').getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()` },
      callouts: [
        { n: 1, text: 'My Submissions: งานที่คุณส่งไว้ (ทางลัดเดียวกับปุ่มบนแถบ)', at: ['[role="menu"] button', 'My Submissions'] },
        { n: 2, text: 'Export Data: ดาวน์โหลดรายการเป็นไฟล์ CSV', at: ['[role="menu"] button', 'Export Data'] },
        { n: 3, text: 'Manage Endpoint File: อัปโหลดไฟล์เวอร์ชันใหม่ หรือเปลี่ยนเป็น URL (ขึ้นเมื่อคุณมีงานที่ Deploy อนุมัติแล้ว)', at: ['[role="menu"] button', 'Manage Endpoint File'] },
        { n: 4, text: 'AI Governance: แอปที่เกี่ยวข้อง เปิดในแท็บใหม่', at: ['[role="menu"] button', 'AI Governance'] },
        { n: 5, text: 'Connect AI Tools: เชื่อม Claude Code, Codex ฯลฯ กับ Library เพื่อค้นหาและติดตั้ง Skill ผ่าน MCP', at: ['[role="menu"] button', 'Connect AI Tools'] },
        { n: 6, text: 'User Guide: คู่มือนี้ เปิดในแท็บใหม่ รวมคำอธิบายศัพท์ (Glossary) ไว้ท้ายคู่มือ', at: ['[role="menu"] button', 'User Guide'] },
        { n: 7, text: 'Sign out ออกจากระบบ', at: ['[role="menu"] button', 'Sign out'] },
      ],
    });
  },

  async 3(s) {
    await home(s);
    await s.shot('card', 3, 'การ์ด Agent ตัวอย่าง: Tier, สถานะ, ชื่อ, คำอธิบาย, ทีมเจ้าของ และจำนวนการใช้งาน', {
      clip: cardClip('User Story Writer'),
      callouts: [
        { n: 1, text: 'Tier และประเภท: T2 Agent = Agent ใช้ภายใน', at: inCard('User Story Writer', '.tier-badge') },
        { n: 2, text: 'สถานะความพร้อมใช้ (Ready to Use = ใช้ได้เต็มที่)', at: inCard('User Story Writer', '.status-pill') },
        { n: 3, text: 'ไอคอนลิงก์ เปิด endpoint ของงานนี้ในแท็บใหม่', at: inCard('User Story Writer', '.v7-open') },
        { n: 4, text: 'ทีมเจ้าของ ติดต่อทีมนี้เมื่อมีคำถาม', at: inCard('User Story Writer', '.v7-ac-owner') },
        { n: 5, text: 'คะแนนเฉลี่ยและจำนวนรีวิวที่ได้รับ (รูปแบบ ★ 4.3 · 6 reviews)', at: inCard('User Story Writer', '.v7-ac-stat') },
        { n: 6, text: 'จำนวนคนที่ใช้งานแล้ว', at: inCard('User Story Writer', '.v7-ac-stat:last-child') },
      ],
    });
    await s.ev('window.scrollTo(0, 0)');
    await s.sleep(500);
    await s.shot('controls', 3, 'แถบ VIEW SORT และตัวกรอง พร้อมตัวนับสถานะ To Do, In Progress, Pilot, Ready to Use', {
      clip: { x: 0, y: 0, w: 1440, h: 215 },
      callouts: [
        { n: 1, text: 'VIEW: จัดกลุ่มการ์ดตาม Category, Owner, Role, Ability หรือ Popularity', at: ['button', 'VIEW'] },
        { n: 2, text: 'SORT: เรียงตาม Create Date, Launch Date ฯลฯ ภายในแต่ละกลุ่ม', at: ['button', 'SORT'] },
        { n: 3, text: 'TIER: กรองเฉพาะ T1–T4', at: ['button', 'TIER'] },
        { n: 4, text: 'ตัวนับสถานะ กดเพื่อกรองเฉพาะสถานะนั้น', at: ['*', 'In Progress'], corner: 'tl' },
        { n: 5, text: 'สลับมุมมอง Cards / List', at: ['button', 'List'] },
        { n: 6, text: 'Include External skills: เปิดเพื่อนับ Skill จากภายนอกองค์กรรวมในตัวเลขทุกจุด (ปิดไว้ = ไม่นับ แต่การ์ดยังแสดงครบ)', at: ['.ext-toggle'] },
      ],
    });
  },
  async 4(s) {
    await openDetail(s, 'User Story Writer');
    await s.shot('detail', 4, 'หน้ารายละเอียดของ Agent: สถานะการส่งมอบ ข้อมูลทีม และลิงก์ไปยังตัวงาน', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'Tier และ Reusable: ทีมอื่นนำไปใช้ต่อได้หรือไม่', at: el('.mbox .tier-badge') },
        { n: 2, text: 'ปุ่ม More: คำสั่งเพิ่มเติม เช่น เปลี่ยนชื่อ หรือเก็บเข้า Archive (ขึ้นเฉพาะเมื่อคุณมีสิทธิ์)', at: ['.mbox button', 'More'] },
        { n: 3, text: 'ปุ่ม Share (ไอคอน): ก๊อปลิงก์ของงานนี้ส่งให้เพื่อนร่วมงาน คนที่เปิดลิงก์ต้อง login แล้วจะเห็นหน้านี้ทันที', at: el('.mbox .v7-icon-btn') },
        { n: 4, text: 'Delivery: สถานะ ความคืบหน้า และวัน Launch', at: byText('.mbox', '/^delivery$/i') },
        { n: 5, text: 'Endpoint: ลิงก์ไปใช้งานจริง กดแล้วเปิดแท็บใหม่', at: el('.mbox a[href*="example.com"]') },
        { n: 6, text: 'Skill: Skill ที่ Agent ตัวนี้เรียกใช้ร่วมกัน', at: byText('.mbox', '/^Skill$/') },
        { n: 7, text: 'Permitted Domains / Prohibited Uses: ขอบเขตที่ใช้ได้และสิ่งที่ห้ามใช้', at: byText('.mbox', '/^Prohibited Uses$/') },
      ],
    });
    await s.ev(modalScroll('99999'));
    await s.sleep(500);
    await s.shot('detail_review', 4, 'ส่วน Feedback & Review: กราฟจำนวนดาว ช่องให้คะแนน และความเห็นของผู้ใช้อื่น', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'จำนวนรีวิวแยกตามดาว แสดงเป็นจำนวนจริง', at: el('.mbox .v7-fb-bar') },
        { n: 2, text: 'Opened / Used / Found in search: จำนวนครั้งที่เปิดดู ใช้งาน และปรากฏในผลค้นหา', at: byText('.mbox', '/^Opened/') },
        { n: 3, text: 'กดดาวเพื่อให้คะแนน (ให้ได้เฉพาะงานที่อนุมัติแล้ว และไม่ใช่งานของคุณเอง)', at: el('.mbox .v7-stars') },
        { n: 4, text: 'คะแนนเฉลี่ยของงานนี้ อยู่ด้านขวาของกล่องให้ดาว', at: el('.mbox .v7-fb-avg') },
        { n: 5, text: 'ความเห็นของผู้ใช้อื่น ไม่แสดงชื่อผู้รีวิว', at: el('.mbox .v7-review-stars') },
      ],
    });
    await s.click('.mbox .v7-stars button', null, 3);
    await s.waitFor('.rs-box');
    await s.click('.rs-radio', 'ใช้ได้ แต่ต้องปรับเพิ่ม');
    await s.waitFor('.rs-grid');
    for (const [row, col] of [[0, 3], [1, 3], [2, 4], [3, 2]]) {
      await s.click(`.rs-box .rs-row:not(.rs-head):nth-of-type(${row + 2}) .rs-cell`, null, col);
    }
    await s.sleep(500);
    await s.shot('detail_rate', 4, 'หลังกดดาว จะมีหน้าต่างแบบสอบถามสั้นๆ 2 ข้อ และช่องความเห็นแบบไม่เปิดเผยชื่อ', {
      clip: ['.rs-box', null],
      callouts: [
        { n: 1, text: 'ดาวที่คุณเลือก แก้ได้ในหน้าต่างนี้', at: el('.rs-box .v7-stars') },
        { n: 2, text: 'ข้อ 1: ใช้ได้กับงานของคุณหรือไม่ (ต้องตอบ)', at: el('.rs-box .rs-radios') },
        { n: 3, text: 'ข้อ 2: ให้คะแนนผลลัพธ์ 4 ด้าน ด้านละ 1 ถึง 5 (ต้องตอบ แต่ถ้าตอบข้อ 1 ว่า ใช้ไม่ได้ ข้อนี้จะไม่แสดง)', at: el('.rs-box .rs-grid') },
        { n: 4, text: 'ความเห็นเพิ่มเติม ไม่บังคับ ผู้อื่นจะไม่เห็นชื่อคุณ', at: el('.rs-box textarea') },
        { n: 5, text: 'กดส่งได้เมื่อตอบข้อบังคับครบ (ถ้าเคยให้แล้ว ปุ่มนี้จะเป็นการแก้คะแนนเดิม)', at: ['.rs-box button', 'Rating'] },
      ],
    });
    await s.key('Escape');
    await s.sleep(400);

    await openDetail(s, 'Meeting Summarizer');
    await s.waitFor('.mbox *', 'File History');
    await s.sleep(800);
    await s.ev(modalScroll('99999'));
    await s.sleep(500);
    await s.shot('detail_files', 4, 'งานที่มีไฟล์แนบ: ปุ่มดาวน์โหลดและประวัติไฟล์ (File History)', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'ไฟล์ปัจจุบัน ต้อง sign in ก่อนจึงดาวน์โหลดได้', at: byText('.mbox', '/^Endpoint$/') },
        { n: 2, text: 'File History: เวอร์ชันล่าสุดโหลดได้ทุกคน เวอร์ชันเก่ากว่าโหลดได้เฉพาะ Creator และ admin', at: byText('.mbox', '/^File History$/') },
      ],
    });
  },

  async 5(s) {
    await home(s);
    await s.click('button', 'Ask ALPHA');
    await s.waitFor('input[placeholder^="Ask ALPHA"],textarea[placeholder^="Ask ALPHA"]');
    const panel = `(() => { let e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'AI Agent Library Assistant'); while (e && getComputedStyle(e).position !== 'fixed') e = e.parentElement; return e; })()`;
    await s.shot('alpha_open', 5, 'หน้าต่างแชท ALPHA ที่เพิ่งเปิด', {
      clip: { js: `(() => { const e = ${panel}; const r = e.getBoundingClientRect(); return {x:r.x-8,y:r.y-8,w:r.width+16,h:r.height+16}; })()` },
      callouts: [
        { n: 1, text: 'ช่องพิมพ์คำถาม กด Enter เพื่อส่ง', at: ['input[placeholder^="Ask ALPHA"],textarea[placeholder^="Ask ALPHA"]'] },
        { n: 2, text: 'ลากขอบซ้ายของหน้าต่างเพื่อขยายความกว้าง (ปรับได้ 340 ถึง 640 px)', at: { js: `(() => { const r = ${panel}.getBoundingClientRect(); return {x: r.x + 14, y: r.y + r.height / 2, w: 0, h: 0}; })()` } },
      ],
    });
    await s.type('input[placeholder^="Ask ALPHA"],textarea[placeholder^="Ask ALPHA"]', null, 'มี agent ช่วยเขียน user story ไหม');
    await s.key('Enter');
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      if (await s.ev(`(() => { const e = ${panel}; return !!e && e.innerText.includes('Acceptance Criteria') && e.innerText.includes('Story Splitter'); })()`)) break;
      await s.sleep(1000);
    }
    await s.sleep(1500);
    await s.shot('alpha_answer', 5, 'ALPHA ตอบคำถามด้วยการ์ดของ Agent และ Skill ที่มีอยู่จริงในคลัง', {
      clip: { js: `(() => { const e = ${panel}; const r = e.getBoundingClientRect(); return {x:r.x-8,y:r.y-8,w:r.width+16,h:r.height+16}; })()` },
      callouts: [
        { n: 1, text: 'การ์ดผลลัพธ์: ชื่อ สถานะ และเหตุผลที่ตรงกับคำถาม มาจากข้อมูลจริงในคลังเท่านั้น', at: { js: R(`[...${panel}.querySelectorAll('a')].find((a) => a.innerText.includes('User Story Writer')) || ${panel}.querySelector('a')`) } },
        { n: 2, text: 'ไอคอนลิงก์ เปิด endpoint ของรายการนั้น', at: { js: R(`${panel}.querySelectorAll('a')[1] || ${panel}.querySelector('a')`) }, corner: 'tr' },
      ],
    });
  },

  async 6(s) {
    await home(s);
    await fillRegistration(s);
    await s.ev(`document.querySelector('.mbox').scrollTop = 0`);
    await s.sleep(400);
    await s.shot('reg_form_1', 6, 'ฟอร์มลงทะเบียนขั้นที่ 1 ส่วนบน: ประเภท ชื่อ ขอบเขต และคำอธิบาย', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'สามขั้นตอน: กรอกข้อมูล, ตอบแบบประเมิน (Assessment), ผลตรวจความซ้ำ (Analysis)', at: ['.mbox .v7-steps'] },
        { n: 2, text: 'เลือกประเภท: Agent, Skill, Agent+Skill หรือ Workflow skills', at: ['.mbox .ftype'] },
        { n: 3, text: 'ตั้งชื่อให้สื่อหน้าที่ชัดเจน', at: fld('Agent / Skill Name') },
        { n: 4, text: 'Scope: Internal Use ใช้ภายในองค์กร หรือ Customer Facing ลูกค้าโต้ตอบเองโดยตรง (มีผลต่อ Tier)', at: fld('Scope') },
        { n: 5, text: 'Description อย่างน้อย 100 ตัวอักษร เขียนว่าทำอะไร แก้ปัญหาอะไร', at: fld('Description') },
        { n: 6, text: 'Core Ability และ Related Role เลือกจากรายการ หรือพิมพ์ Role ใหม่แล้วกด Enter', at: fld('Core Ability') },
      ],
    });
    await s.ev(scrollTo(`[...document.querySelectorAll('.mbox .fsec-h')].find((e) => e.innerText.includes('Scope of use'))`));
    await s.sleep(500);
    await s.shot('reg_form_2', 6, 'ฟอร์มลงทะเบียนส่วนกลาง: ขอบเขตการใช้ ประโยชน์ทางธุรกิจ เจ้าของ และ Reusable', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'Permitted Domains: ขอบเขตที่ใช้ได้ ถ้าไม่จำกัดให้ติ๊ก "ไม่จำกัด domain" (ต้องเลือกอย่างใดอย่างหนึ่ง)', at: fld('Permitted Domains') },
        { n: 2, text: 'Prohibited Uses: สิ่งที่ห้ามใช้ ถ้าไม่มีให้ติ๊ก "ไม่มีข้อห้าม"', at: fld('Prohibited Uses') },
        { n: 3, text: 'Business Value อย่างน้อย 100 ตัวอักษร บอกว่าประหยัดเวลาหรือต้นทุนอย่างไร', at: fld('Business Value') },
        { n: 4, text: 'Owner team: ทีมเจ้าของที่คนอื่นจะติดต่อ', at: fld('Owner team') },
        { n: 5, text: 'Reusable: Reusable ทีมอื่นใช้ต่อได้ทันที, with Conditions ใช้ได้ตามเงื่อนไข, Non-reusable ทำให้ทีมเดียว', at: fld('Reusable') },
        { n: 6, text: 'SDLC Stage / Process / Use Case ไม่บังคับ แต่ช่วยให้หน้า SDLC AI Adoption ตรงขึ้น', at: fld('SDLC Stage') },
      ],
    });
    await s.ev(`document.querySelector('.mbox').scrollTop = 99999`);
    await s.sleep(500);
    await s.shot('reg_form_3', 6, 'ฟอร์มลงทะเบียนส่วนล่าง: เครื่องมือที่ใช้ โมเดล และปุ่มไปขั้น Assessment', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'Permitted Tools / Models / Required Skills: ถ้าไม่ใช้หรือไม่เจาะจง ให้ติ๊กช่องด้านบนของแต่ละช่อง', at: fld('Permitted Tools') },
        { n: 2, text: 'จำนวนช่องบังคับที่กรอกแล้ว', at: byText('.mbox', '/^Required fields/') },
        { n: 3, text: 'พอครบแล้วกด Next เพื่อทำแบบประเมิน', at: ['.mbox button', 'Next: Assessment'] },
      ],
    });
    await s.click('.mbox button', 'Next: Assessment');
    await s.sleep(1500);
    await s.ev(`document.querySelector('.mbox').scrollTop = 0`);
    await s.sleep(400);
    // AI SDLC suggestion panel — real Vertex AI call, give it time to leave 'loading'.
    for (let i = 0; i < 40 && await s.ev(`!!document.querySelector('.mbox .sgs-loading')`); i += 1) await s.sleep(1500);
    await s.sleep(500);
    if (await s.ev(`!!document.querySelector('.mbox .sgs-panel')`)) {
      await s.shot('reg_sdlc', 6, 'AI แนะนำ SDLC process ก่อนตอบแบบประเมิน', {
        clip: { js: `(() => { const e = document.querySelector('.mbox .sgs-panel'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); const pad=14; return {x:r.x-pad,y:r.y-pad,w:r.width+pad*2,h:r.height+pad*2}; })()` },
        callouts: [
          { n: 1, text: 'AI แนะนำ Process และ Use case พร้อม % ความมั่นใจ หรือบอกว่าไม่อยู่ใน SDLC', at: ['.mbox .sgs-list,.mbox .sgs-type'] },
          { n: 2, text: 'Use suggestion ใช้ตามที่แนะนำ หรือ Keep mine เก็บค่าที่เลือกไว้เอง — ไม่บังคับเลือก', at: ['.mbox .sgs-actions'] },
        ],
      });
    } else {
      console.log('no sgs-panel (unsure/error/idle) — reg_sdlc shot skipped');
    }
    await s.shot('reg_assess_1', 6, 'ขั้นที่ 2 Assessment: ตอบคำถามคัดกรอง C1 ถึง C9', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'ตอบคำถามแต่ละข้อโดยเลือก 1 ตัวเลือก คำถามแบ่งเป็นกลุ่ม', at: ['.mbox .as-q'], corner: 'tl' },
        { n: 2, text: 'แต่ละตัวเลือกมีคะแนนความเสี่ยงซ่อนอยู่ ถ้าไม่แน่ใจให้เลือก "ยังไม่รู้" ระบบจะนับเป็นความเสี่ยงสูงสุด', at: ['.mbox .as-opt'], corner: 'tl' },
      ],
    });
    await answerAssessment(s, 'pre');
    await s.sleep(800);
    console.log(await s.ev(`(document.querySelector('.mbox .fsticky') || document.querySelector('.mbox')).innerText.slice(-300)`));
    await s.ev(`document.querySelector('.mbox').scrollTop = 99999`);
    await s.sleep(500);
    await s.shot('reg_assess_2', 6, 'ท้ายแบบประเมิน: ตัวนับคำตอบ ปุ่มกลับไปแก้ฟอร์ม และปุ่ม Continue', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'ตอบครบทุกข้อในกลุ่มแล้ว ตัวนับจะเป็น 3 / 3', at: byText('.mbox', '/^3 \\/ 3 answered$/'), corner: 'tr' },
        { n: 2, text: 'กลับไปแก้ฟอร์มได้ คำตอบที่ตอบไว้ไม่หาย', at: ['.mbox button', 'Back to Form'] },
        { n: 3, text: 'Continue ไปขั้นตรวจความซ้ำซ้อนด้วย AI (ปุ่มจะกดได้เมื่อตอบครบทุกข้อ)', at: ['.mbox button', 'Continue'] },
      ],
    });
    await s.click('.mbox button', 'Continue');
    await s.waitFor('.mbox *', 'Assessment result');
    await s.sleep(800);
    await s.shot('reg_assess_result', 6, 'สรุปผลแบบประเมิน: คะแนนรวมและระดับความเสี่ยง Low, Medium หรือ High', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'คะแนนรวมและระดับ: Low 0–6, Medium 7–13, High 14 ขึ้นไป', at: byText('.mbox', '/^RESULT SO FAR$/i') },
        { n: 2, text: 'แถบแสดงตำแหน่งของคุณบนสเกล และจำนวนข้อที่ตอบแล้ว', at: byText('.mbox', '/^Low 0/') },
        { n: 3, text: 'ผ่านเงื่อนไขแล้วจึงไปขั้นตรวจความซ้ำซ้อนได้', at: ['.mbox button', 'Continue to Duplicate Check'] },
      ],
    });
    await s.click('.mbox button', 'Continue to Duplicate Check');
    await s.waitFor('.mbox *', 'Duplicate check result', 150000);
    await s.sleep(1500);
    await analysisShots(s);
  },
  async 7(s) {
    await home(s);
    await s.click('button[aria-label^="My submissions"]', null);
    await s.waitFor('.mbox');
    await s.sleep(1000);
    await s.shot('mysubs', 7, 'My Submissions: รายการที่คุณส่งไว้ แบ่งตามสิ่งที่ต้องทำ', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'แท็บกรองตามสถานะ: Needs you คือรอคุณลงมือ, Waiting for review รอผู้อนุมัติ, Not passed assessment คือแบบประเมินไม่ผ่าน', at: ['.mbox button', 'Needs you'] },
        { n: 2, text: 'Next step บอกสิ่งที่ต้องทำต่อ พร้อมปุ่มลัด เช่น Update progress หรือ Request deploy', at: byText('.mbox', '/^Next step/') },
        { n: 3, text: 'รายการที่ถูกปฏิเสธ (Not approved) อยู่ในแท็บ All พร้อมเหตุผล', at: byText('.mbox', '/^Not approved/') },
        { n: 4, text: 'New: ลงทะเบียนงานใหม่ได้จากตรงนี้', at: ['.mbox button', 'New'] },
      ],
    });
    await s.click('.mclose', null);
    await s.sleep(500);
    await s.click('button', 'Inbox');
    await s.waitFor('.mbox');
    await s.sleep(1000);
    await s.shot('inbox', 7, 'Inbox: ประกาศจากทีมดูแลระบบ และสถานะคำขอของคุณ', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'แท็บกรอง: Announcements ประกาศ, Messages ข้อความถึงคุณ, My requests คำขอของคุณ', at: ['.mbox button', 'Announcements'] },
        { n: 2, text: 'ประกาศ จุดสีน้ำเงินคือยังไม่ได้อ่าน ป้าย Pinned คือปักหมุดไว้', at: el('.mbox .v7-ann-head') },
        { n: 3, text: 'My requests: งานของคุณที่ยังรอผู้อนุมัติ รอ Deploy หรือถูกปฏิเสธ (มีเหตุผลแสดงใต้ชื่อ)', at: byText('.mbox', '/^my requests$/i') },
        { n: 4, text: 'Mark all read: ทำเครื่องหมายว่าอ่านประกาศทั้งหมดแล้ว', at: ['.mbox button', 'Mark all read'] },
      ],
    });
  },
  async 8(s) {
    await openDetail(s, 'Release Note Drafter');
    await s.click('.mbox button', 'Update Progress');
    await s.sleep(1000);
    await s.shot('progress_form', 8, 'ฟอร์มอัปเดต Progress ในหน้ารายละเอียดของงานที่เป็นของคุณ', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'สถานะปัจจุบัน (เปลี่ยนตาม Progress ที่กรอก)', at: byText('.mbox', '/^delivery$/i') },
        { n: 2, text: 'Dev Progress: กรอกตัวเลข 0 ถึง 100', at: byText('.mbox', '/^Dev Progress/') },
        { n: 3, text: 'Launch Date: วันที่คาดว่าจะเปิดใช้ ใช้คำนวณว่างานล่าช้าหรือไม่', at: byText('.mbox', '/^Launch Date$/') },
        { n: 4, text: 'กด Save เพื่อบันทึก หรือ Cancel เพื่อยกเลิก', at: ['.mbox button', 'Save'] },
      ],
    });

    await openDetail(s, 'Sprint Retro Facilitator');
    await s.click('.mbox button', 'Request deploy');
    await s.sleep(1200);
    await s.shot('deploy_step1', 8, 'Request deploy ขั้นที่ 1: Package checklist ตาม Tier ของงาน', {
      clip: topClip,
      callouts: [
        { n: 1, text: 'สองขั้น: Package (เตรียมของ) แล้วต่อด้วย Assessment (ตอบแบบประเมิน)', at: inTop('.v7-steps') },
        { n: 2, text: 'รายการที่ต้องเตรียมตาม Tier ของงานนี้ (T2 Agent ใช้ภายใน)', at: inTop('.fcheck-item', 0) },
        { n: 3, text: 'ข้อที่ติดป้าย Required ต้องติ๊กให้ครบ ส่วนข้ออื่นเตรียมได้ก็ควรเตรียม', at: topText('/^Required$/') },
        { n: 4, text: 'ตัวนับข้อ Required ที่ติ๊กแล้ว เมื่อครบปุ่ม Next จะกดได้', at: topText('/required ticked$/') },
      ],
    });
    await s.click('.fcheck-item', 'Role-Based Access Control');
    await s.sleep(500);
    await s.click('.btn-primary', 'Next');
    await s.waitFor('.mbox *', 'C10');
    await s.sleep(1000);
    await s.ev(`(() => { const sc = [...${TOP}.querySelectorAll('*')].find((e) => getComputedStyle(e).overflowY === 'auto' && e.scrollHeight > e.clientHeight + 2); if (sc) sc.scrollTop = sc.scrollHeight; })()`);
    await s.sleep(500);
    await s.shot('deploy_step2', 8, 'Request deploy ขั้นที่ 2: ตอบแบบประเมินชุดทดสอบคุณภาพ C10 และ C11', {
      clip: topClip,
      callouts: [
        { n: 1, text: 'C10 และ C11 เป็นคำถามเพิ่มตอนขอ Deploy เรื่องการทดสอบคุณภาพของงานจริง', at: topText('/^C10$/'), corner: 'tl' },
        { n: 2, text: 'ตัวนับคำตอบ ต้องตอบครบจึงจะกด Continue ได้', at: topText('/^0 \\/ 2 answered$/') },
        { n: 3, text: 'Back กลับไปขั้น Package', at: inTop('button', 1), corner: 'tl' },
        { n: 4, text: 'Continue ส่งคำขอ (ถ้า C10 ไม่ผ่าน หรือ C11 ตอบ "ต้องแก้" ระบบจะไม่ให้ส่ง)', at: ['button', 'Continue'] },
      ],
    });
  },
  async 9(s) {
    await home(s);
    await s.click('button[aria-label="Menu"]', null);
    await s.sleep(500);
    await s.click('button', 'Manage Endpoint File');
    await s.waitFor('.mbox');
    await s.sleep(800);
    await s.click('.uef-row', null);
    await s.sleep(700);
    await s.shot('attach', 9, 'หน้าต่าง Manage Endpoint File: เลือกงานของคุณ แล้วเลือกอัปโหลดไฟล์ใหม่หรือใช้ URL', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'ค้นหาและเลือกงานของคุณที่ Deploy อนุมัติแล้ว (รายการจะมีเฉพาะงานที่คุณมีสิทธิ์แนบไฟล์)', at: ['.mbox input[placeholder^="ค้นหา"]'] },
        { n: 2, text: 'ป้ายเหลืองเตือนว่างานนี้มีไฟล์หรือลิงก์อยู่แล้ว การอัปโหลดจะแทนที่ค่าเดิมเป็นเวอร์ชันใหม่', at: byText('.mbox', '/มี endpoint อยู่แล้ว/') },
        { n: 3, text: 'เลือกอย่างใดอย่างหนึ่ง: Upload file (ไฟล์ .zip .md .txt .pdf .csv ไม่เกิน 5 MB) หรือ Use URL (ลิงก์ http/https) ทุกครั้งเป็นเวอร์ชันใหม่ในประวัติ', at: ['.mbox button', 'Use URL'] },
        { n: 4, text: 'กด Upload (หรือ Save URL ถ้าเลือก Use URL) ระบบแจ้ง Creator คนอื่นและผู้อนุมัติให้อัตโนมัติ', at: byText('.mbox', '/^Upload$/') },
      ],
    });
  },
  async 10(s) {
    await home(s);
    await s.click('button[aria-label^="My submissions"]', null);
    await s.waitFor('.mbox');
    await s.sleep(800);
    await s.click('.mbox button', 'Not passed assessment');
    await s.sleep(800);
    await s.shot('asm_tab', 10, 'แท็บ Not passed assessment ใน My Submissions: ปุ่มที่ต่างกันตามขั้นของการขอประเมินใหม่', {
      clip: ['.mbox', null],
      callouts: [
        { n: 1, text: 'แท็บนี้รวมงานที่แบบประเมินไม่ผ่าน ตัวเลขแดงคือจำนวนรายการ', at: ['.mbox button', 'Not passed assessment'] },
        { n: 2, text: 'ยังไม่ผ่าน: กด Request re-assessment เพื่อขอประเมินใหม่', at: ['.mbox button', 'Request re-assessment'] },
        { n: 3, text: 'ส่งคำขอแล้ว: รอ Approver ประจำ Area หรือ admin อนุญาต (ยังไม่มีปุ่มให้กด)', at: byText('.mbox', '/รอ Approver อนุญาต/') },
        { n: 4, text: 'อนุญาตแล้ว: กด Re-assess now เพื่อทำแบบประเมินใหม่', at: ['.mbox button', 'Re-assess now'] },
      ],
    });
    await s.click('.mbox button', 'Re-assess now');
    await s.waitFor('.abf-chip');
    await s.sleep(1800);
    await s.ev('window.scrollTo(0, 0)');
    await s.sleep(400);
    await s.shot('reassess_form', 10, 'หน้า Re-assess: คำตอบเดิมถูกเติมไว้ให้ ส่วนบนมีรายการงานที่ต้องประเมินและส่วน Declaration', {
      callouts: [
        { n: 1, text: 'ข้อความอธิบาย: คำตอบเดิมถูกเติมไว้แล้ว แก้ได้ทุกข้อ และผลจะตัดสินทันทีที่กดส่ง', at: byText('body', '/^ประเมินใหม่/'), corner: 'tl' },
        { n: 2, text: 'รายการงานของคุณที่ต้องประเมิน ✕ แดงคือยังไม่ผ่าน ✓ เขียวคือผ่านแล้ว งานที่เลือกอยู่มีกรอบน้ำเงิน', at: ['.abf-chip.cur'] },
        { n: 3, text: 'ส่วน 1 Declaration: ตรวจและแก้ข้อมูลขอบเขตการใช้ให้ตรงกับความจริง', at: byText('body', '/^1\\. Declaration$/'), corner: 'tl' },
      ],
    });
    await s.ev(`document.querySelector('.as-opt.bad').scrollIntoView({block: 'center'})`);
    await s.sleep(500);
    await s.shot('reassess_red', 10, 'ตัวเลือกที่ทำให้ไม่ผ่านครั้งก่อนเป็นสีแดง แก้เป็นตัวเลือกที่ถูกต้องแล้วสีแดงจะหาย', {
      callouts: [
        { n: 1, text: 'ตัวเลือกสีแดงคือข้อที่ทำให้ไม่ผ่านหรือต้องแก้ในครั้งก่อน', at: ['.as-opt.bad'] },
        { n: 2, text: 'เปลี่ยนไปเลือกคำตอบที่ตรงกับสภาพงานจริงหลังแก้ไขแล้ว (ตอบตามจริงเท่านั้น)', at: { js: R(`document.querySelector('.as-opt.bad').closest('.as-q').querySelector('.as-opt')`) } },
      ],
    });
    await s.ev('window.scrollTo(0, 99999)');
    await s.sleep(500);
    await s.shot('reassess_evidence', 10, 'ส่วนที่ 3 Evidence of changes: อธิบายสิ่งที่แก้ แนบหลักฐาน และกดส่ง', {
      callouts: [
        { n: 1, text: 'What did you change? บังคับ อธิบายสิ่งที่แก้ไปอย่างน้อย 20 ตัวอักษร', at: ['textarea:last-of-type'] },
        { n: 2, text: 'แนบหลักฐานการแก้ไข (ไม่บังคับ): ภาพ png jpg gif webp, txt หรือ pdf รวมไม่เกิน 5 MB', at: byText('body', '/^แนบหลักฐาน/'), corner: 'tl' },
        { n: 3, text: 'กดส่ง ระบบตัดสินผลทันที ผลครั้งก่อนเก็บไว้เป็นประวัติ', at: ['button', 'Submit and next'] },
      ],
    });
  },
};

(async () => {
  const s = await connect();
  for (const n of process.argv.slice(2)) { await sections[n](s); console.log(`section ${n} done`); }
  s.close();
})().catch((e) => { console.error(e); process.exit(1); });
