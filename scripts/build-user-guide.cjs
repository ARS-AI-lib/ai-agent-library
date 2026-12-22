// Builds docs/user-guide/index.html from content below + docs/user-guide/shots.json (2026-12-01).
//   node scripts/build-user-guide.cjs
// Every figure is a real screenshot of the local app; callout positions come from the manifest.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const GUIDE = path.join(ROOT, 'docs', 'user-guide');
const manifest = JSON.parse(fs.readFileSync(path.join(GUIDE, 'shots.json'), 'utf8'));
const byId = Object.fromEntries(manifest.map((s) => [s.id, s]));
const APP_VERSION = fs.readFileSync(path.join(GUIDE, 'RUNBOOK.md'), 'utf8').match(/photographed: `([0-9a-f]{7})`/)[1];

function loadGlossary() {
  const code = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'glossary.js'), 'utf8').replace(/^export\s+/gm, '');
  return new Function(`${code}\n;return GLOSSARY;`)();
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const used = new Set();
function fig(id) {
  const s = byId[id];
  if (!s) throw new Error(`no screenshot "${id}" in shots.json`);
  used.add(id);
  const marks = s.callouts.map((c) => `<span class="co" style="left:${c.x}%;top:${c.y}%" aria-hidden="true">${c.n}</span>`).join('');
  const list = s.callouts.map((c) => `<li><span class="n">${c.n}</span><span>${esc(c.text)}</span></li>`).join('');
  return `<figure class="shot"><div class="frame"><img src="${s.file}" alt="${esc(s.alt)}" loading="lazy"><div class="marks">${marks}</div></div><ol class="co-list">${list}</ol></figure>`;
}

const pill = (cls, text) => `<span class="pill ${cls}">${text}</span>`;

const SECTIONS = [
  {
    id: 'start', title: 'เข้าสู่ระบบ',
    html: () => `
<p>เปิดเว็บ <code>wolfy-ai-library.web.app</code> แล้วกด <b>Sign in with Google</b> เลือกบัญชีบริษัท ระบบรับเฉพาะอีเมล <code>@arise.tech</code> และ <code>@infinitaskt.com</code> ที่ยืนยันอีเมลแล้ว</p>
${fig('login')}
<p>เข้าครั้งแรก ระบบสร้างบัญชีให้อัตโนมัติด้วยสิทธิ์ <b>user</b> ค้นหา ใช้แชท ให้รีวิว ลงทะเบียน และอัปเดตงานของตัวเองได้ทันที</p>
<div class="note">ถ้าเข้าไม่ได้ ให้ตรวจว่าเลือกบัญชีบริษัท ไม่ใช่ Gmail ส่วนตัว หรือบัญชีที่ยังไม่ได้ยืนยันอีเมล</div>`,
  },
  {
    id: 'screen', title: 'รู้จักหน้าจอ',
    html: () => `
<p>หน้าแรกคือคลัง Agent และ Skill ทั้งหมดที่อนุมัติแล้ว ปุ่มและช่องที่ใช้บ่อยอยู่แถวบนสุด</p>
${fig('home')}
<p>เมนู ☰ มุมขวาบนรวมคำสั่งรอง: My Submissions, Export Data, Manage Endpoint File, ลิงก์ไปแอป AI Governance, <b>Connect AI Tools</b> (เชื่อมเครื่องมือ AI กับ Library), <b>User Guide</b> (คู่มือนี้ และ Glossary อยู่ท้ายคู่มือ) และ Sign out ส่วนปุ่มสลับธีมสว่าง/มืดเป็นไอคอนแยกอยู่ข้างปุ่มเมนู</p>
${fig('menu')}
<ul>
  <li><b>SDLC AI Adoption</b> แสดงว่าแต่ละขั้นตอนของการพัฒนาซอฟต์แวร์ (SDLC) มี AI ช่วยอยู่กี่ตัว ขั้นไหนยังว่าง เหมาะกับการหาโอกาสสร้างของใหม่</li>
  <li>บางคนจะเห็นแท็บ <b>Dashboard</b> และเมนู Timeline เพิ่ม ซึ่งขึ้นตามสิทธิ์ ถ้าไม่เห็นก็ไม่ผิดปกติ</li>
</ul>`,
  },
  {
    id: 'find', title: 'ค้นหาและอ่านการ์ด',
    html: () => `
<p>พิมพ์ในช่องค้นหา หรือเลือกหมวดจาก Sidebar ซ้ายมือ แต่ละรายการเป็นการ์ดใบเดียว อ่านได้ 4 จุดหลัก</p>
${fig('card')}
${fig('controls')}
<h3>สถานะความพร้อมใช้</h3>
<p>สีของป้ายสถานะบอกว่าหยิบไปใช้ได้หรือยัง คำนวณจากความคืบหน้า (Progress) ของงานนั้น</p>
<div class="tbl"><table>
<tr><th>สถานะ</th><th>Progress</th><th>ความหมาย</th></tr>
<tr><td>${pill('p-ru', 'Ready to Use')}</td><td class="num">100%</td><td>ใช้ได้เต็มที่</td></tr>
<tr><td>${pill('p-pilot', 'Pilot')}</td><td class="num">90–99%</td><td>ใช้ได้ แต่ยังทดสอบอยู่</td></tr>
<tr><td>${pill('p-ip', 'In Progress')}</td><td class="num">11–89%</td><td>กำลังพัฒนา ยังไม่ควรนำไปใช้</td></tr>
<tr><td>${pill('p-td', 'To Do')}</td><td class="num">0–10%</td><td>เพิ่งเริ่มหรือยังไม่เริ่ม</td></tr>
</table></div>
<h3>Tier T1 ถึง T4</h3>
<p>ระบบจัดให้เองจากสองเรื่อง คือเป็น Skill หรือ Agent และใช้ภายในหรือลูกค้าโต้ตอบเอง ยิ่งเลขสูง การตรวจก่อนปล่อยยิ่งเข้มข้น</p>
<div class="tbl"><table>
<tr><th></th><th>Internal Use (ใช้ภายใน)</th><th>Customer Facing (ลูกค้าโต้ตอบเอง)</th></tr>
<tr><th>Skill</th><td><b>T1</b></td><td><b>T3</b></td></tr>
<tr><th>Agent</th><td><b>T2</b></td><td><b>T4</b></td></tr>
</table></div>
<p>ป้ายอื่นที่อาจเห็น: <b>Agent+Skill</b> คือ Agent ที่มี Skill ผูกอยู่, <b>Workflow skills</b> คือชุด Skill ที่ต่อกันเป็นลำดับขั้น ศัพท์ทั้งหมดอยู่ในหัวข้อ Glossary ท้ายคู่มือ</p>
<h3>Skill จากภายนอกองค์กร (External)</h3>
<p>Skill ที่นำมาจากภายนอก (ไม่ได้พัฒนาเอง) มีป้าย <b>External</b> ข้างชื่อ ทั้งบนการ์ด หน้ารายละเอียด และคิวอนุมัติ รายการเหล่านี้ยังอยู่ในคลังครบ ค้นหาและใช้ได้เหมือนเดิม แต่<b>ตัวเลขทุกจุดไม่นับรวม</b>ตามค่าเริ่มต้น ได้แก่ จำนวน Agents/Skills บนแถบด้านบน ตัวนับสถานะ จำนวนใน Sidebar กราฟใน Dashboard รวมถึงรายงานและไฟล์ CSV เพื่อให้ตัวเลขสะท้อนงานที่องค์กรสร้างเอง</p>
<ul>
  <li>อยากนับรวม ให้เปิดสวิตช์ <b>Include External skills</b> ในแถบตัวกรอง (และที่ส่วนหัวของหน้ารายงานต่าง ๆ) ตัวเลขเปลี่ยนตามทันที และไฟล์ CSV จะมีคอลัมน์ Source (Internal / External) เพิ่ม ระบบจำค่าที่เลือกไว้ในเบราว์เซอร์ของคุณ</li>
  <li>หัวกลุ่มของการ์ดแสดงสองตัวเลข เช่น <code>18 + 16</code> หมายถึง 18 รายการที่องค์กรสร้างเอง และ 16 Skill จากภายนอก</li>
  <li>ชิป <b>External Skills</b> ใน Sidebar กรองให้เหลือเฉพาะ Skill จากภายนอก (ระบบเปิดสวิตช์นับรวมให้อัตโนมัติ)</li>
</ul>`,
  },
  {
    id: 'detail', title: 'ดูรายละเอียด นำไปใช้ และรีวิว',
    html: () => `
<p>คลิกการ์ดเพื่อเปิดหน้ารายละเอียด</p>
${fig('detail')}
<h3>นำไปใช้งาน</h3>
<ul>
  <li><b>Endpoint</b> คือทางเข้าไปใช้งานจริง ถ้าเป็นลิงก์ภายนอก จะเปิดในแท็บใหม่และการ์ดจะมีป้าย "ลิงก์ภายนอก"</li>
  <li>ถ้าเป็นไฟล์ที่แนบไว้ในระบบ ลิงก์จะเป็นรูป <code>/f/…</code> ทุกคนต้อง sign in ด้วยบัญชีบริษัทก่อนจึงโหลดได้ แม้จะเอาลิงก์ไปแปะในแชทให้คนอื่นก็ตาม</li>
  <li><b>File History</b> เก็บไฟล์ล่าสุดและเวอร์ชันก่อนหน้า ทุกคนโหลดเวอร์ชันล่าสุดได้ ส่วนเวอร์ชันเก่ากว่านั้นโหลดได้เฉพาะ Creator และ admin</li>
</ul>
${fig('detail_files')}
<h3>แชร์ให้เพื่อนร่วมงาน</h3>
<ul>
  <li>กดปุ่มไอคอน <b>Share</b> (วงกลมสามจุดเชื่อมกัน) ที่อยู่ต่อจากปุ่ม <b>More</b> ในหน้ารายละเอียด ระบบจะก๊อปลิงก์ของ Agent/Skill นั้นให้ขึ้นข้อความ <b>Link copied</b> แล้วนำไปวางส่งในแชทได้เลย (ปุ่มนี้มีเฉพาะงานที่อนุมัติแล้ว)</li>
  <li>คนที่ได้รับลิงก์ต้องลงชื่อเข้าใช้ด้วยบัญชีบริษัทก่อน แล้วหน้ารายละเอียดของรายการนั้นจะเปิดขึ้นทันที ถ้ารายการนั้นยังไม่เผยแพร่หรือถูกเก็บเข้า Archive จะเห็นข้อความ "ไม่พบรายการนี้"</li>
</ul>
<h3>ให้คะแนนและรีวิว</h3>
${fig('detail_review')}
${fig('detail_rate')}
<ul>
  <li>กดดาวแล้วจะมีหน้าต่างให้ตอบ 2 ข้อสั้นๆ: ข้อ 1 ใช้ได้กับงานของคุณหรือไม่ (ใช้ได้ทันที, ใช้ได้ แต่ต้องปรับเพิ่ม, ใช้ไม่ได้) และข้อ 2 ให้คะแนนผลลัพธ์ 4 ด้าน ด้านละ 1 ถึง 5 ทั้งสองข้อต้องตอบจึงจะกดส่งได้ ถ้าตอบข้อ 1 ว่า <b>ใช้ไม่ได้</b> จะไม่มีข้อ 2 แต่ต้องเขียน Comment บอกเหตุผล</li>
  <li>ถ้าตอบข้อ 1 ว่า <b>ใช้ได้ แต่ต้องปรับเพิ่ม</b> ก็ต้องเขียน Comment บอกว่าต้องปรับส่วนไหนด้วย ส่วนกรณี <b>ใช้ได้ทันที</b> ช่อง Comment ไม่บังคับ เขียนเพิ่มได้ถ้าต้องการ</li>
  <li>ที่ด้านขวาของกล่องให้ดาว (<b>Your rating</b> / <b>Rate this</b>) จะแสดง<b>คะแนนเฉลี่ย</b> เช่น ★ 4.3 ของงานนี้ และบนการ์ดในหน้า Library ก็แสดง ★ 4.3 · 12 reviews คู่กับจำนวนรีวิว เพื่อไม่ให้คะแนนจากรีวิวเดียวดูน่าเชื่อถือเกินจริง</li>
  <li>ให้ได้เฉพาะงานที่อนุมัติแล้วและยังไม่ถูกเก็บเข้า Archive และให้คะแนนงานที่คุณเป็น Creator เองไม่ได้</li>
  <li>ความเห็นเป็นแบบไม่เปิดเผยชื่อ คนอื่นเห็นเฉพาะดาวและข้อความ ส่วนคำตอบ 2 ข้อข้างต้นเห็นได้เฉพาะ admin และ committee เพื่อใช้วัดผลภาพรวมขององค์กรและส่งต่อให้ Creator ปรับปรุงงาน</li>
  <li>กราฟแสดงจำนวนรีวิวจริงในแต่ละดาว ส่วนการ์ดแสดงคะแนนเฉลี่ยคู่กับจำนวนรีวิว เช่น ★ 4.3 · 12 reviews งานที่มีรีวิวน้อย ค่าเฉลี่ยยังไม่สะท้อนภาพรวม ควรดูจำนวนรีวิวประกอบเสมอ</li>
</ul>`,
  },
  {
    id: 'alpha', title: 'ถาม ALPHA',
    html: () => `
<p>ALPHA คือผู้ช่วยแชทที่ตอบจากข้อมูลจริงในคลังเท่านั้น กดปุ่ม <b>Ask ALPHA</b> มุมขวาล่างแล้วถามเป็นภาษาธรรมดา</p>
${fig('alpha_open')}
${fig('alpha_answer')}
<h3>ตัวอย่างคำถาม</h3>
<ul>
  <li>มี agent ช่วยเขียน user story ไหม</li>
  <li>process 2.2 มีตัวไหนพร้อมใช้บ้าง</li>
  <li>ขั้นตอนไหนของ SDLC ยังไม่มี AI ช่วย</li>
  <li>Agent ตัวนี้ควรต่อกับ agent ตัวไหน</li>
</ul>
<h3>ข้อจำกัด</h3>
<ul>
  <li>อ่านได้อย่างเดียว ALPHA แก้หรือสร้างข้อมูลในคลังให้ไม่ได้</li>
  <li>ไม่ตอบคำถามนอกขอบเขต เช่น ข้อมูลส่วนบุคคล คำแนะนำการเงิน กฎหมาย หรือการแพทย์</li>
  <li>ไม่เก็บประวัติแชท ปิดหน้าต่างแล้วหายทั้งหมด</li>
</ul>`,
  },
  {
    id: 'register', title: 'ลงทะเบียน Agent หรือ Skill ใหม่',
    html: () => `
<p>กดปุ่ม <b>New</b> ฟอร์มแบ่งเป็น 3 ขั้น: กรอกข้อมูล, ตอบแบบประเมิน (Assessment), แล้ว AI ตรวจว่าซ้ำกับของเดิมหรือไม่ ก่อนส่งเข้าคิวอนุมัติ</p>
<h3>ขั้นที่ 1: กรอกข้อมูล</h3>
${fig('reg_form_1')}
${fig('reg_form_2')}
${fig('reg_form_3')}
<div class="note"><b>เกณฑ์ที่คนติดบ่อย:</b> Description และ Business Value ต้องยาวอย่างน้อย 100 ตัวอักษร ถ้าสั้นไประบบจะแจ้งพร้อมบอกว่าตอนนี้กี่ตัวอักษร ช่องที่มีดอกจันแดงต้องกรอกทั้งหมด และปุ่ม Next จะรับก็ต่อเมื่อครบ</div>
<p>ช่องข้อความยาว เช่น Description, Input, Output ขึ้นบรรทัดใหม่ได้ ระบบแสดงผลตามที่คุณพิมพ์ทุกหน้า (หน้ารายละเอียด คิวอนุมัติ รายงาน) จึงแยกเป็นหัวข้อหรือข้อย่อยให้อ่านง่ายได้</p>
<h3>ขั้นที่ 2: ตอบแบบประเมิน</h3>
<p>ด้านบนของขั้นนี้ AI จะแนะนำว่างานของคุณควรอยู่ใน <b>SDLC process</b> ไหน (พร้อม % ความมั่นใจและ Use case) หรือบอกว่า<b>ไม่อยู่ใน SDLC</b> พร้อมประเภทงานและเหตุผล กด <b>Use suggestion</b> เพื่อใช้ตามนั้น หรือ <b>Keep mine</b> เพื่อเก็บค่าที่คุณเลือกไว้เอง ถ้า Process ที่คุณเลือกไม่ตรงกับงาน ระบบจะเตือน AI แนะนำเท่านั้น คุณเป็นคนตัดสิน และผู้อนุมัติจะเห็นคำแนะนำนี้ตอนตรวจ</p>
${fig('reg_sdlc')}
${fig('reg_assess_1')}
${fig('reg_assess_2')}
${fig('reg_assess_result')}
<ul>
  <li>ตอบคำถาม C1 ถึง C9 ให้ครบทุกข้อ แต่ละตัวเลือกมีคะแนนความเสี่ยง รวมแล้วเป็นระดับ Low, Medium หรือ High</li>
  <li><b>C7</b> (มีข้อมูลจริงหรือ credential ฝังอยู่ไหม) เป็นข้อเดียวที่ถ้าตอบ "มี" หรือ "ยังไม่ได้ตรวจ" จะไปต่อไม่ได้ ต้องแก้ Skill ก่อน</li>
  <li>ข้อ C6, C8, C9 ที่ตอบไม่ผ่านจะไม่บล็อก แต่จะถูกถามซ้ำตอนขอ Deploy</li>
</ul>
<h3>ขั้นที่ 3: AI ตรวจความซ้ำซ้อน</h3>
${fig('reg_analysis')}
${fig('reg_analysis_2')}
<p>AI เทียบสิ่งที่คุณกรอกกับทุกรายการในคลัง รวมถึงรายการที่เคยถูกเก็บเข้า Archive แล้วให้ผล 4 ระดับ</p>
<div class="tbl"><table>
<tr><th>ผล</th><th>ความหมาย</th><th>ส่งต่อได้ไหม</th></tr>
<tr><td>ซ้ำชัดเจน (clear duplicate)</td><td>มีของเดิมทำงานเดียวกัน</td><td>ถูกบล็อกถ้าความมั่นใจ 70% ขึ้นไป หรือความเสี่ยงโดยรวมสูง</td></tr>
<tr><td>ทับซ้อนบางส่วน (likely overlap)</td><td>หน้าที่ย่อยบางส่วนซ้ำ</td><td>ส่งได้ แต่ถ้าความมั่นใจ 80% ขึ้นไป ต้องเขียนเหตุผลว่าต่างจากของเดิมอย่างไร อย่างน้อย 20 ตัวอักษร</td></tr>
<tr><td>ต่างกันแต่เกี่ยวข้อง</td><td>อาจเชื่อมต่อหรือใช้ร่วมกันได้</td><td>ส่งได้</td></tr>
<tr><td>ไม่เกี่ยวข้อง</td><td>ไม่พบของคล้ายกัน</td><td>ส่งได้</td></tr>
</table></div>
<p>ถ้าตัวที่ทับซ้อนเป็นของ<b>ทีมคุณเอง</b> (ความมั่นใจ 70% ขึ้นไป) ระบบจะให้เลือกก่อนส่งว่ารายการนี้คือ <b>เวอร์ชันใหม่ของรายการเดิม</b> หรือ <b>รายการใหม่</b> ถ้าเป็นเวอร์ชันใหม่ ไม่ต้องลงทะเบียนซ้ำ ระบบพาไปเปิดรายการเดิมเพื่ออัปเดตไฟล์หรือ endpoint ที่ Manage Endpoint File ถ้าเป็นรายการใหม่ ต้องเขียนอธิบายว่าต่างจากของเดิมอย่างไร อย่างน้อย 20 ตัวอักษร ผู้อนุมัติจะเห็นเหตุผลนี้</p>
<div class="tip">ถ้าถูกบล็อก ลองเปิดตัวเดิมที่ AI อ้างถึงก่อน หลายครั้งการต่อยอดหรือใช้ร่วมกันคุ้มกว่าสร้างใหม่ ถ้าคิดว่าไม่ซ้ำจริง ให้เพิ่มรายละเอียดใน Description และ Input/Output ให้เห็นความต่างชัดขึ้น แล้วตรวจใหม่</div>
<p>ถ้าลงทะเบียน Skill ระบบอาจเสนอ Agent ที่ควรผูกด้วย ให้ติ๊ก "Request link to …" ถ้าต้องการ คำขอจะรอ Approver อนุมัติ ระหว่างนั้น Skill ยังเป็นรายการอิสระ</p>
<p>เมื่อส่งแล้ว รายการอยู่ในสถานะรออนุมัติ และจะขึ้นในคลังหลังผู้อนุมัติกดอนุมัติ ถ้า Owner team เป็นทีม Talent ระบบจัดเป็น Area <b>Talent</b> และให้ <b>Tech Coach</b> เป็นผู้อนุมัติ</p>`,
  },
  {
    id: 'track', title: 'ติดตามงานของฉัน',
    html: () => `
${fig('mysubs')}
<ul>
  <li><b>My Submissions</b> รวมทุกรายการที่คุณเป็น Creator แบ่งแท็บตามสิ่งที่ต้องทำ (Needs you, Waiting for review, In progress, Ready, Not passed assessment) ตัวเลขแดงบนปุ่มคือจำนวนที่รอคุณลงมือ รายการที่ถูกปฏิเสธจะเห็นเหตุผลและอยู่ในแท็บ All</li>
  <li><b>Inbox</b> รวมประกาศจากทีมดูแลระบบ และสถานะคำขอของคุณที่ยังรอผล</li>
  <li>ระบบแจ้งเตือนผ่าน Teams และอีเมลเมื่อสถานะเปลี่ยน และสรุปรายการที่เลยกำหนดหรือเสี่ยงล่าช้าให้ Creator ทุกวันจันทร์</li>
</ul>
${fig('inbox')}`,
  },
  {
    id: 'progress', title: 'อัปเดต Progress และขอ Deploy',
    html: () => `
<p>งานของคุณต้องอัปเดต Progress เรื่อย ๆ เพื่อให้คนอื่นรู้ว่าพร้อมใช้หรือยัง รายการที่ไม่มีความเคลื่อนไหวนานจะถูกเตือนทุกวันจันทร์</p>
<h3>อัปเดต Progress</h3>
${fig('progress_form')}
<ul>
  <li>กรอก Dev Progress (0 ถึง 100%) และ Launch Date ที่คาดไว้ แล้วบันทึก</li>
  <li>ถ้า Agent มี Skill ผูกอยู่ จะมีช่อง <b>Share Progress With</b> เลือกได้ว่าจะปรับ Skill ตัวไหนตามด้วย</li>
  <li>Skill ที่ผูกอยู่กับ Agent หรือ Workflow จะปรับตามตัวหลักเอง จึงไม่มีปุ่มอัปเดตแยก</li>
</ul>
<h3>ขอ Deploy เพื่อเป็น Ready to Use</h3>
<p>เมื่อ Progress ถึง 95% จะขึ้นปุ่ม <b>Request deploy</b> การปรับเป็น 100% เองไม่ได้ ต้องผ่านการอนุมัติ เพื่อให้ป้าย Ready to Use เชื่อถือได้</p>
${fig('deploy_step1')}
${fig('deploy_step2')}
<ol>
  <li><b>Package checklist:</b> รายการเอกสารและหลักฐานที่ต้องเตรียมตาม Tier ติ๊กช่องที่ติดป้าย Required ให้ครบ</li>
  <li><b>Assessment:</b> ตอบ C10 และ C11 เพิ่ม รวมถึงข้อที่ยังไม่ผ่านจากตอนลงทะเบียน (ถ้างานนี้ยังไม่เคยตอบแบบประเมินเลย จะต้องตอบ C1 ถึง C9 ก่อน) ถ้าตอบ C10 ไม่ผ่าน หรือ C11 "ต้องแก้" จะส่งคำขอไม่ได้</li>
  <li>ผู้อนุมัติตรวจแล้วอนุมัติ สถานะจึงเปลี่ยนเป็น Ready to Use</li>
</ol>
<p>เงื่อนไขของ 100%: ต้องมี Endpoint หรือไฟล์แนบ ยกเว้นงานที่เป็น Non-reusable และ T4 อยากเปลี่ยนชื่อหลังเผยแพร่แล้ว ใช้ <b>Request Rename</b> ซึ่งต้องรอผู้อนุมัติเช่นกัน</p>`,
  },
  {
    id: 'endpoint-version', title: 'จัดการ Endpoint: อัปโหลดไฟล์ใหม่ หรือเปลี่ยนเป็น URL',
    html: () => `
<p>ถ้าคุณเป็น Creator ของงานที่ Deploy อนุมัติแล้ว และต้องการเปลี่ยนไฟล์หรือลิงก์ที่แจกจ่าย ให้ใช้เมนู ☰ แล้วเลือก <b>Manage Endpoint File</b> เมนูนี้จะขึ้นก็ต่อเมื่อคุณเป็น Creator ของงานที่ Deploy อนุมัติแล้วอย่างน้อยหนึ่งรายการ และเลือกได้เฉพาะงานของคุณเอง (admin และ approver/staff ก็ใช้เมนูนี้ได้กับงานใน Area ที่ตัวเองรับผิดชอบ)</p>
${fig('attach')}
<ul>
  <li>เลือกได้อย่างใดอย่างหนึ่ง: <b>Upload file</b> (อัปโหลดไฟล์ใหม่ทับของเดิม) หรือ <b>Use URL</b> (ใช้ลิงก์ภายนอก http/https แทน) จะเปลี่ยนจากไฟล์เป็น URL หรือจาก URL กลับมาเป็นไฟล์ก็ได้ ทุกครั้งนับเป็นเวอร์ชันใหม่และเห็นในประวัติ (File History) ของงาน ไฟล์เดิมไม่ถูกลบทันทีตอนเปลี่ยนเป็น URL (ยังอยู่ในเวอร์ชันก่อนหน้า)</li>
  <li><b>Skill</b> (และ Workflow skills) รองรับเฉพาะ <code>.zip</code> กับ <code>.md</code> ส่วน <b>Agent</b> รองรับ <code>.zip</code> <code>.md</code> <code>.txt</code> <code>.pdf</code> <code>.csv</code> ขนาดไม่เกิน 5 MB ระบบตรวจเนื้อไฟล์ด้วย การเปลี่ยนนามสกุลไฟล์อื่นมาใช้จะไม่ผ่าน</li>
  <li>สำหรับ Skill แนะนำ <code>.zip</code> ที่มีไฟล์ <code>SKILL.md</code> (ใส่ <code>name</code> และ <code>description</code> ในส่วนหัว) หรือ <code>.md</code> ไฟล์เดียว เพื่อให้ติดตั้งผ่าน AI tool (MCP) ได้</li>
  <li><b>ระบบตั้งชื่อไฟล์ให้อัตโนมัติ</b> ไม่ว่าคุณจะตั้งชื่อไฟล์ว่าอะไร รูปแบบคือ <code>[id 3 ตัวแรก]_[id 5 ตัวท้าย]_[ชื่อ Skill ภาษาอังกฤษ].zip</code> ตัวพิมพ์เล็กทั้งหมด ช่องว่างและอักขระพิเศษกลายเป็น <code>-</code> ภาษาอื่นถูกตัดออก ถ้าชื่อไม่มีภาษาอังกฤษเลยจะเหลือแค่ส่วน id หน้าอัปโหลดแสดงชื่อที่จะได้ก่อนกดอัปโหลด</li>
  <li>ไฟล์ใหม่แทนที่ไฟล์เดิมเป็นเวอร์ชันปัจจุบัน ระบบเก็บตัวไฟล์ไว้ 2 เวอร์ชัน คือเวอร์ชันปัจจุบันกับเวอร์ชันก่อนหน้า 1 เวอร์ชัน (เวอร์ชันที่เก่ากว่านั้นถูกลบ) ส่วนประวัติ (ใคร อัปโหลดเมื่อไร) เก็บครบทุกครั้ง</li>
  <li>อัปโหลดไฟล์เดิมซ้ำ (เนื้อหาเหมือนกัน) ระบบไม่นับเป็นเวอร์ชันใหม่</li>
  <li>เมื่ออัปโหลดสำเร็จ ระบบแจ้ง Creator คนอื่นและผู้อนุมัติของงานนั้นให้อัตโนมัติ</li>
  <li>ผู้ที่ดาวน์โหลดต้อง sign in ก่อนเสมอ</li>
</ul>`,
  },
  {
    id: 'install-mcp', title: 'ติดตั้ง Skill ลงใน AI tool ของคุณผ่าน MCP (Claude Enterprise, Claude Code, Codex)',
    html: () => `
<p>MCP ทำให้เครื่องมือ AI ของคุณคุยกับ Library ได้โดยตรง ค้นหา Skill ดูรายละเอียด ติดตั้ง และเช็คอัปเดตได้จากในแชทของเครื่องมือนั้นเลย ไม่ต้องดาวน์โหลดไฟล์แล้วนำไปวางเอง</p>
<h3>ถ้าองค์กรใช้ Claude Enterprise: ง่ายที่สุด</h3>
<p>แอดมินตั้ง connector ชื่อ <b>Wolfy-ai-library MCP</b> ไว้ให้ทั้งองค์กรแล้ว คุณไม่ต้องใส่ URL หรือสร้าง token เอง</p>
<ol class="steps">
  <li><div>เปิด Claude (เว็บหรือแอป) แล้วไปที่ <b>Settings → Connectors</b></div></li>
  <li><div>หา <b>Wolfy-ai-library MCP</b> (แสดงเป็น connector จากองค์กรของคุณ) แล้วกด <b>Connect</b></div></li>
  <li><div>เบราว์เซอร์เปิดหน้าลงชื่อเข้าใช้ ให้ใช้บัญชี Google ขององค์กร (<code>@arise.tech</code> หรือ <code>@infinitaskt.com</code>) แล้วกด <b>Allow</b></div></li>
  <li><div>เปิดแชทใหม่ แล้วเปิดใช้ connector นี้จากเมนูเครื่องมือในช่องพิมพ์</div></li>
  <li><div>สั่งงานได้เลย เช่น <code>Search ai-lib for skills that help with meeting notes</code></div></li>
</ol>
<p>ชื่อเมนูอาจต่างกันตามเวอร์ชันของ Claude ที่หน้า <b>Connect AI Tools</b> มีแท็บ <b>Claude Enterprise</b> สรุปขั้นตอนเดียวกันนี้ไว้ให้ด้วย</p>
<h3>Claude Code</h3>
<ol class="steps">
  <li><div>เปิดเมนู ☰ แล้วเลือก <b>Connect AI Tools</b> (หรือเปิดลิงก์ตรง <code>/connect</code>) เลือกแท็บ <b>Claude Code</b> แล้วก๊อปคำสั่งที่เห็น หน้านี้ไม่ต้องสร้างหรือก๊อป token</div></li>
  <li><div>รันคำสั่งนั้นหนึ่งครั้งใน Terminal: <code>claude mcp add --transport http ai-lib …/mcp --scope user</code> (<code>--scope user</code> ทำให้ใช้ได้ทุกโปรเจกต์)</div></li>
  <li><div>เปิด Claude Code พิมพ์ <code>/mcp</code> เลือก <b>ai-lib</b> แล้วกด <b>Authenticate</b></div></li>
  <li><div>เบราว์เซอร์เปิดหน้า <b>Allow … to access AI Agent Library?</b> ลงชื่อเข้าใช้ด้วยบัญชีบริษัทแล้วกด <b>Allow</b></div></li>
</ol>
<h3>Claude แบบบัญชีส่วนตัว หรือที่ไม่มี connector ขององค์กร</h3>
<ol class="steps">
  <li><div>ไปที่ <b>Settings → Connectors → Add custom connector</b></div></li>
  <li><div>ใส่ชื่อกับ URL จากหน้า <b>Connect AI Tools</b> แล้วกด <b>Connect</b></div></li>
  <li><div>ลงชื่อเข้าใช้ด้วยบัญชีบริษัทแล้วกด <b>Allow</b></div></li>
</ol>
<h3>Codex และเครื่องมืออื่น</h3>
<ol class="steps">
  <li><div>เปิดหน้า <b>Connect AI Tools</b> เลือกแท็บของเครื่องมือคุณ (Codex หรือ Hermes / other) แล้วทำตามขั้นตอนที่แสดง</div></li>
  <li><div>ลงชื่อเข้าใช้ด้วยบัญชีบริษัทแล้วกด <b>Allow</b> เมื่อเครื่องมือเปิดเบราว์เซอร์ให้</div></li>
</ol>
<div class="tip">เครื่องมือจะจำการเข้าสู่ระบบไว้และต่ออายุเอง ถ้าไม่ได้ใช้เกิน 90 วันจะต้องอนุญาตใหม่ การอนุญาตนี้ให้เครื่องมืออ่านและติดตั้ง Skill ในนามของคุณเท่านั้น ไม่แก้ไขข้อมูลใน Library ดูรายการเครื่องมือที่อนุญาตไว้ และกด <b>Revoke</b> เพื่อยกเลิกได้ที่ <b>Connect AI Tools → Connected apps</b></div>
<h3>สั่งงานผ่านเครื่องมือ</h3>
<div class="tbl"><table>
  <thead><tr><th>ต้องการ</th><th>ตัวอย่างประโยค</th></tr></thead>
  <tbody>
    <tr><td>ค้นหา Skill (ภาษาไทยหรืออังกฤษก็ได้ ค้นตามความหมาย)</td><td><code>Search ai-lib for skills that help with meeting notes</code></td></tr>
    <tr><td>ดูรายละเอียดและเช็คว่าติดตั้งได้ไหม</td><td><code>Show details of the skill "ชื่อ Skill" from ai-lib</code></td></tr>
    <tr><td>ติดตั้ง</td><td><code>Install the skill "ชื่อ Skill" from ai-lib</code></td></tr>
    <tr><td>เช็คว่า Skill ที่ติดตั้งไว้มีเวอร์ชันใหม่ไหม</td><td><code>Check ai-lib for updates to my installed skills</code></td></tr>
  </tbody>
</table></div>
<p>ในหน้ารายละเอียดของ Skill ที่ติดตั้งได้ จะมีกล่อง <b>Install in your AI tool</b> บอกประโยคติดตั้งพร้อมชื่อและ id ของ Skill นั้น กดก๊อปไปวางได้เลย</p>
<h3>ทุกการติดตั้งต้องอนุมัติในเบราว์เซอร์</h3>
<p>เพื่อให้มั่นใจว่า Skill ถูกนำไปใช้โดยพนักงานเท่านั้น การติดตั้งแต่ละครั้งต้องมีเจ้าของบัญชีกดยืนยันเอง ส่วนการค้นหา ดูรายละเอียด และเช็คอัปเดตไม่ต้องอนุมัติ</p>
<ol class="steps">
  <li><div>สั่งให้ AI ติดตั้ง เช่น <code>Install the skill "ชื่อ Skill" from ai-lib</code> AI จะตอบลิงก์ <b>Approve skill install</b></div></li>
  <li><div>เปิดลิงก์นั้นในเบราว์เซอร์ ลงชื่อเข้าใช้ด้วยบัญชีบริษัท (บัญชีเดียวกับที่เชื่อมต่อเครื่องมือไว้) ตรวจชื่อ Skill และชื่อเครื่องมือ แล้วกด <b>Allow install</b> (หรือ <b>Deny</b> ถ้าไม่ได้เป็นคนสั่ง)</div></li>
  <li><div>กลับไปบอก AI ว่าอนุมัติแล้ว AI จะดาวน์โหลดและติดตั้งให้ต่อ</div></li>
</ol>
<ul>
  <li>คำขออยู่ได้ 15 นาทีและใช้ได้กับ Skill ตัวนั้นเท่านั้น ถ้าดาวน์โหลดไม่สำเร็จ AI ขอไฟล์ซ้ำภายในเวลานี้ได้โดยไม่ต้องอนุมัติใหม่ หมดเวลาแล้วต้องขออนุมัติใหม่</li>
  <li>ถ้าลงชื่อเข้าใช้ Google ล่าสุดเกิน 12 ชั่วโมง ระบบจะขอให้ยืนยันกับ Google อีกครั้ง ก่อนกด Allow</li>
  <li>ถ้าเปิดลิงก์ด้วยบัญชีอื่น (ไม่ใช่บัญชีที่เชื่อมต่อเครื่องมือไว้) จะอนุมัติไม่ได้</li>
  <li>การค้นหา ดูรายละเอียด ติดตั้ง และดาวน์โหลดผ่าน MCP ทุกครั้งถูกบันทึก (ใคร ผ่านเครื่องมืออะไร Skill ไหน เมื่อไหร่) เพื่อให้ admin และ committee ตรวจสอบย้อนหลังได้</li>
</ul>
<h3>สิ่งที่เกิดตอนติดตั้ง</h3>
<ul>
  <li>เครื่องมือจะได้ลิงก์ดาวน์โหลดแบบใช้ได้ครั้งเดียว อายุ 10 นาที แล้วเขียนไฟล์ลงโฟลเดอร์ Skill ให้ (Claude Code ใช้ <code>~/.claude/skills/&lt;ชื่อ skill&gt;/</code> ส่วนเครื่องมืออื่นจะถามว่าจะวางไว้ที่ไหน)</li>
  <li><b>ชื่อที่ใช้เรียก Skill คือชื่อใน SKILL.md ของแพ็กเกจ</b> ซึ่งอาจต่างจากชื่อที่เห็นใน Library เล็กน้อย</li>
  <li>ในโฟลเดอร์จะมีไฟล์ <code>.ailib.json</code> เก็บว่าติดตั้งมาจาก Skill ไหน เวอร์ชันอะไร ใช้ตอนเช็คอัปเดต ถ้าโฟลเดอร์ชื่อเดิมมีอยู่แล้วและเป็น Skill ตัวเดียวกัน จะถือเป็นการอัปเดตและเขียนทับ แต่ถ้าเป็นของอื่น เครื่องมือจะถามคุณก่อนเสมอ</li>
  <li>การค้นหา ดูรายละเอียด และเช็คอัปเดตผ่าน MCP ถูกนับรวมในตัวเลขการใช้งานเดียวกับหน้าเว็บ (ต่อคนต่อ Skill ต่อช่วงเวลา เหมือนเว็บ) การติดตั้งครั้งแรกนับเป็น used ส่วนการอัปเดตซ้ำไม่นับเพิ่ม</li>
  <li>เช็คอัปเดตแล้วเครื่องมือจะบอกว่าตัวไหนมีเวอร์ชันใหม่ แต่ยังไม่ติดตั้งให้ จนกว่าคุณจะสั่งติดตั้งซ้ำ</li>
</ul>
<h3>ติดตั้งอะไรได้บ้าง</h3>
<ul>
  <li>เฉพาะ Skill ที่อนุมัติแล้ว ไม่อยู่ใน Archive และแนบไฟล์ <code>.zip</code> หรือ <code>.md</code> ที่เป็นแพ็กเกจ Skill ถูกต้อง คือมีไฟล์ <code>SKILL.md</code> ที่มี <code>name</code> และ <code>description</code> ในส่วนหัว</li>
  <li>ถ้าติดตั้งไม่ได้ ระบบจะบอกเหตุผล เช่น ไม่มี SKILL.md หรือมี SKILL.md หลายตัวในระดับเดียวกัน Creator จะเห็นคำเตือนตอนอัปโหลดไฟล์ และแก้ได้ที่เมนู Manage Endpoint File</li>
  <li><b>Workflow skills</b> ใช้แพ็กเกจเดียวร่วมกันทั้งชุด Creator อัปโหลดไฟล์ที่ตัว Workflow ครั้งเดียว ทุก Skill ในชุดจะชี้ไฟล์และลิงก์เดียวกัน</li>
  <li>Skill ที่เป็นลิงก์ภายนอกยังต้องเปิดลิงก์เอง</li>
</ul>
<h3>ทางเลือกสำหรับเครื่องมือที่ยังไม่รองรับการลงชื่อเข้าใช้: Personal token</h3>
<ul>
  <li>เปิด <b>Advanced: personal token</b> ในหน้า Connect กด <b>Create token</b> แล้วก๊อปเก็บทันที เพราะแสดงให้เห็นครั้งเดียว จากนั้นนำคำสั่งของแท็บเครื่องมือไปรัน โดยแทนที่ <code>&lt;YOUR_TOKEN&gt;</code> ด้วย token</li>
  <li>token เป็นรหัสผ่านส่วนตัว อย่าแชร์หรือวางในที่สาธารณะ อายุ 90 วัน ระบบเตือนก่อนหมดอายุ 7 วันและ 1 วัน กด <b>Renew</b> ต่ออายุได้ หรือ <b>Revoke</b> เพื่อยกเลิก มีใช้พร้อมกันได้สูงสุด 5 อัน</li>
</ul>
<div class="note">ถ้ากด Allow แล้วขึ้นข้อผิดพลาด หรือติดตั้งไม่ผ่าน ให้แจ้งผู้ดูแลระบบพร้อมข้อความที่เห็น</div>`,
  },
  {
    id: 'reassess', title: 'ขอ Re-assessment เมื่อแบบประเมินไม่ผ่าน',
    html: () => `
<p>งานที่ตอบแบบประเมินแล้วไม่ผ่านจะขึ้นในแท็บ <b>Not passed assessment</b> ของ My Submissions ให้ตรวจข้อที่ติดป้าย Required หรือ Suggestion ก่อน แก้ปัญหาในตัวงานจริง แล้วจึงขอประเมินใหม่</p>
${fig('asm_tab')}
<ol>
  <li>กด <b>Request re-assessment</b> สถานะเปลี่ยนเป็น "รอ Approver อนุญาต"</li>
  <li>Admin หรือ Approver ประจำ Area ของงานนั้นกด <b>Allow</b> คุณจะได้รับแจ้ง สถานะเป็น "อนุญาตแล้ว"</li>
  <li>กด <b>Re-assess now</b> ระบบเปิดแบบประเมินพร้อมคำตอบเดิม คุณแก้ได้ทุกข้อ ตัวเลือกที่ทำให้ไม่ผ่านครั้งก่อนจะเป็นสีแดง</li>
  <li>เขียนอธิบายว่าแก้อะไรไป อย่างน้อย 20 ตัวอักษร และแนบหลักฐานได้ (ภาพ png/jpg/gif/webp, txt, pdf รวมไม่เกิน 10 ไฟล์ และ 5 MB)</li>
  <li>กดส่ง ระบบตัดสินผลทันที ผลครั้งก่อนเก็บไว้เป็นประวัติ</li>
</ol>
${fig('reassess_form')}
${fig('reassess_red')}
${fig('reassess_evidence')}
<h3>เงื่อนไขที่ทำให้ไม่ผ่าน</h3>
<ul>
  <li><b>T1 (Skill ใช้ภายใน):</b> ไม่ผ่านเมื่อเลือกตัวเลือกที่ระบบบล็อก (ติดป้าย Required)</li>
  <li><b>T2, T3, T4:</b> ไม่ผ่านเมื่อเลือกตัวเลือกที่ระบบบล็อก หรือคะแนนรวมอยู่ระดับ High (14 ขึ้นไป)</li>
</ul>
<div class="note">ขอใหม่ได้เมื่อสถานะเป็น "ยังไม่ผ่าน" เท่านั้น ถ้ากำลังรอ Approver อยู่ จะขอซ้ำไม่ได้</div>`,
  },
  {
    id: 'faq', title: 'คำถามที่พบบ่อย',
    html: () => `
<details><summary>ลงทะเบียนแล้วทำไมยังไม่เห็นในคลัง</summary><p>รายการต้องผ่านการอนุมัติก่อน ดูสถานะที่ My Submissions ถ้ารออยู่จะเห็นป้าย Waiting for review</p></details>
<details><summary>ทำไมตั้ง Progress เป็น 100% เองไม่ได้</summary><p>ต้องผ่าน Request deploy และการอนุมัติ เพื่อให้มั่นใจว่ารายการที่บอกว่าพร้อมใช้นั้นใช้ได้จริง</p></details>
<details><summary>ถูกบล็อกว่าซ้ำ แต่ผมคิดว่าไม่ซ้ำ</summary><p>เพิ่มรายละเอียดใน Description และ Input/Output ให้เห็นความต่างชัดขึ้นแล้วตรวจใหม่ ถ้ายังติด ให้ติดต่อผู้อนุมัติใน Area นั้น</p></details>
<details><summary>Agent กับ Skill ต่างกันอย่างไร</summary><p>Skill คือความสามารถย่อยหนึ่งอย่าง ใช้เดี่ยวหรือให้ Agent เรียกใช้ ส่วน Agent ทำงานได้ทั้งกระบวนการด้วยตัวเอง ดูหัวข้อ Glossary</p></details>
<details><summary>ทำไมตัวเลขบนแถบด้านบนน้อยกว่าจำนวนการ์ดที่เห็น</summary><p>ตัวเลขไม่นับ Skill จากภายนอก (ป้าย External) ตามค่าเริ่มต้น แต่ตัวการ์ดยังแสดงครบ เปิดสวิตช์ <b>Include External skills</b> ถ้าต้องการนับรวม</p></details>
<details><summary>ใครอนุมัติงานของทีม Talent</summary><p>รายการที่ Owner team เป็นทีม Talent ถูกจัดเป็น Area Talent และอนุมัติโดย Tech Coach เท่านั้น Approver ของ Area อื่นเห็นรายการได้แต่กดอนุมัติไม่ได้</p></details>
<details><summary>ไม่เห็นแท็บ Dashboard หรือเมนู Timeline</summary><p>สองส่วนนี้ขึ้นตามสิทธิ์ ถ้าต้องการสิทธิ์เพิ่ม (เช่น เป็นผู้อนุมัติ หรือดู Dashboard) ติดต่อ admin ของระบบ</p></details>
<details><summary>เชื่อมต่อ AI tool กับ Library ไม่ได้ หรือกด Allow ไม่ผ่าน</summary><p>ต้องลงชื่อเข้าใช้ด้วยบัญชีบริษัทที่ยืนยันอีเมลแล้ว และมีสิทธิ์ใช้งานระบบ ถ้ายังไม่ได้ ให้แจ้งผู้ดูแลระบบพร้อมข้อความที่เห็น ดูวิธีตั้งค่าทั้งหมดในหัวข้อ "ติดตั้ง Skill ลงใน AI tool ของคุณผ่าน MCP"</p></details>
<details><summary>ติดตั้ง Skill ผ่าน MCP ไม่ได้ ทั้งที่เห็นในคลัง</summary><p>ติดตั้งได้เฉพาะ Skill ที่แนบแพ็กเกจ <code>.zip</code> หรือ <code>.md</code> ถูกรูปแบบ (มี SKILL.md พร้อม name และ description) ถ้าไม่ผ่าน หน้ารายละเอียดและเครื่องมือจะบอกเหตุผล ให้ Creator แก้ไฟล์ที่ Manage Endpoint File</p></details>
<details><summary>ไม่เห็นปุ่ม Manage Endpoint File</summary><p>ปุ่มนี้ขึ้นเมื่อคุณเป็น Creator ของงานที่ Deploy อนุมัติแล้วอย่างน้อยหนึ่งรายการ (หรือเป็น admin หรือ approver/staff ที่มีงานใน Area ของตัวเอง)</p></details>`,
  },
  {
    id: 'glossary', title: 'Glossary ศัพท์ที่ใช้ในระบบ',
    html: () => `<dl class="gloss">${loadGlossary().map((g) => `<div><dt>${esc(g.k)}</dt><dd>${esc(g.v)}</dd></div>`).join('')}</dl>`,
  },
];

const toc = SECTIONS.map((s, i) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('');
const body = SECTIONS.map((s, i) => `<section id="${s.id}"><h2><span class="sn">${i + 1}</span>${esc(s.title)}</h2>${s.html()}</section>`).join('\n');

const unused = manifest.filter((s) => !used.has(s.id)).map((s) => s.id);
if (unused.length) throw new Error(`screenshots not used in the guide: ${unused.join(', ')}`);

const css = fs.readFileSync(path.join(GUIDE, 'guide.css'), 'utf8');
const html = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Agent Library User Guide</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai+Looped:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500&display=swap">
<style>
${css}
</style>
</head>
<body>
<div class="wrap">
<nav class="toc" aria-label="สารบัญ"><p>สารบัญ</p><ol>${toc}</ol></nav>
<main>
<header class="hero">
  <div class="eyebrow">คู่มือผู้ใช้ · Powered by Wolfy</div>
  <h1>AI Agent Library</h1>
  <p class="lede">ทะเบียนกลางของ AI Agent และ Skill ในองค์กร ใช้ค้นหาว่ามีเครื่องมือ AI อะไรอยู่แล้ว ตัวไหนพร้อมใช้ และลงทะเบียนของใหม่โดยมี AI ช่วยตรวจว่าซ้ำกับของเดิมหรือไม่ อ่านจบแล้วใช้งานเองได้โดยไม่ต้องมีคนสอน</p>
  <p class="meta">ภาพทุกภาพเป็นหน้าจอจริงของระบบ ใช้ข้อมูลสมมติ หมายเลขในภาพตรงกับรายการใต้ภาพ</p>
</header>
${body}
<footer>AI Agent Library · คู่มือผู้ใช้ ฉบับ ธันวาคม 2026 · ภาพถ่ายจากโค้ดเวอร์ชัน <code>${APP_VERSION}</code> · หน้าจอจริงอาจต่างเล็กน้อยตามสิทธิ์ของแต่ละคน</footer>
</main>
</div>
</body>
</html>
`;
const OUT = path.join(ROOT, 'public', 'guide-static');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(`wrote public/guide-static/index.html (${(html.length / 1024).toFixed(0)} KB, ${used.size} figures)`);
