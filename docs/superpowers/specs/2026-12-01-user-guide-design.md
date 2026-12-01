# User Guide (คู่มือผู้ใช้) — Design

Date: 2026-12-01 · Status: approved by user 2026-12-01

## Intent

ผู้ใช้ใหม่ทั่วไป (role `user`) อ่านแล้วใช้งาน AI Agent Library ได้เองโดยไม่ต้องมีคนสอน
คู่มือต้องแสดง **หน้าจอจริงของแอป** ทุก component — ผู้ใช้ปฏิเสธภาพจำลองที่วาดขึ้นใหม่ (2026-12-01)

## Goals

- ครอบคลุมทุกอย่างที่ role `user` ทำได้ เรียงตามลำดับที่คนใหม่จะเจอ
- ทุกขั้นที่ต้องกด/อ่านหน้าจอ มี screenshot จริงพร้อมหมายเลขชี้จุด
- แชร์เป็นลิงก์ได้ อ่านได้ทั้ง desktop และมือถือ

## Non-goals

- ไม่สอนงานของ approver/staff/committee/admin (คิวอนุมัติ, Dashboard, Timeline, Usage, Assessment Results/Settings, Role Group, ประกาศ, Archive, Workshop) — ใส่บรรทัดเดียว "ต้องการสิทธิ์เพิ่ม ติดต่อ admin"
- ไม่ทำ Assessment ย้อนหลัง (`/assess` backfill campaign)
- ไม่ฝังเนื้อหาคู่มือเป็นหน้าในแอป — ตัวคู่มืออยู่นอกแอป (Artifact); แอปมีแค่เมนูลิงก์ไปคู่มือ (ดูหัวข้อ Menu)

## Anti-goals

- ห้ามมีชื่อคนจริง อีเมลจริง หรืองานจริงขององค์กรในภาพ
- ห้ามอธิบายพฤติกรรมที่ไม่ตรงกับโค้ดปัจจุบัน (ทุกเงื่อนไขต้องเช็คกับโค้ด ณ commit ที่ถ่ายภาพ)
- ห้ามแตะ production (Firestore, functions, hosting) ระหว่างทำ

## Content (ตกลงแล้ว)

1. เข้าระบบ — Google SSO, 2 โดเมน (`@arise.tech`, `@infinitaskt.com`), เข้าไม่ได้ทำอย่างไร
2. รู้จักหน้าจอ — แท็บที่ user เห็น, ช่องค้นหา, Sidebar (category 7 กลุ่ม), ☰ เมนู, Inbox, My Submissions
3. ค้นหาและอ่านการ์ด — สถานะ 4 สี (To Do/In Progress/Pilot/Ready to Use + ช่วง %), Tier T1–T4, Agent/Skill/Workflow, VIEW/SORT, ตัวกรอง
4. ดูรายละเอียด + ดาวน์โหลดไปใช้ + รีวิว
   - Open Endpoint: ไฟล์ในระบบ (`/f/{id}` ต้อง login) vs "ลิงก์ภายนอก"
   - File History: ทุกคนโหลดเวอร์ชันล่าสุดได้; เวอร์ชันเก่าเฉพาะ Creator/admin
   - Feedback & Review: ดาว 1–5 + ความเห็น, เฉพาะรายการ approved ไม่ archived, ให้คะแนนงานตัวเองไม่ได้, ไม่แสดงชื่อผู้รีวิว, แสดงเป็นกราฟแท่งไม่ใช่ค่าเฉลี่ย
5. ถาม ALPHA — ตัวอย่างคำถาม, read-only, ไม่ตอบนอกขอบเขต, ไม่เก็บประวัติ, ลากขยายได้
6. ลงทะเบียนของใหม่ — Type, 3 ขั้น (Fill in details → Assessment C1–C9 → Analysis), ช่องบังคับ, Declaration 5 ช่องพร้อม checkbox "none", ผลตรวจซ้ำ 4 ระดับ + เงื่อนไขบล็อก (`dupBlock.js`: high risk หรือ clear_duplicate ≥70 บล็อก; likely_overlap ≥80 ต้องเขียนเหตุผล ≥20 ตัวอักษร), Request link to agent (Skill)
7. ติดตามหลังส่ง — My Submissions (แท็บ/ตัวเลขแดง, rejected อยู่ในแท็บ All), Inbox (Announcements / My requests), แจ้งเตือน Teams/อีเมล, สรุปงานล่าช้าทุกวันจันทร์
8. อัปเดต Progress + ขอ Deploy — Update Progress (Launch Date, Share Progress With), ตั้งเองได้ถึง 95%, Request deploy 2 ขั้น (Package checklist ตาม Tier → Assessment C10–C11 + ถามซ้ำข้อที่ยังไม่ผ่าน), 100% ต้องมี endpoint/ไฟล์ (ยกเว้น Non-reusable และ T4), Skill ลูกปรับตาม Agent หลัก, Request Rename
9. อัปเดตเวอร์ชันไฟล์ Endpoint — ☰ Attach Endpoint File (เห็นเมื่อมีรายการ deploy approved ของตัวเอง), .zip .md .txt .pdf .csv ≤ 5 MB, แทนที่ของเดิม, เก็บไฟล์ 2 เวอร์ชันล่าสุด + ประวัติครบ, แจ้งเตือน Creator อื่น + ผู้อนุมัติอัตโนมัติ
10. ขอ Re-assessment — My Submissions "ยังไม่ผ่าน" → Request re-assessment → รอ Admin/Approver ประจำ Area อนุญาต → Re-assess now (คำตอบเดิมเติมไว้, ข้อที่ติดเป็นสีแดง) → อธิบายสิ่งที่แก้ ≥20 ตัวอักษร + แนบหลักฐาน (png/jpg/gif/webp/txt/pdf, ≤10 ไฟล์, รวม ≤5 MB) → ผลทันที, ผลเดิมเก็บในประวัติ · เงื่อนไขไม่ผ่าน: T1 = เลือกตัวเลือกที่บล็อก; T2–T4 = ตัวเลือกที่บล็อก หรือ level High
11. คำถามที่พบบ่อย + "ต้องการสิทธิ์เพิ่ม ติดต่อ admin"

## Approaches considered

| | แบบ | ผล |
|---|---|---|
| A | Artifact หน้าเดียว + ภาพจำลองที่วาดด้วย HTML | ผู้ใช้เลือกก่อน แล้วปฏิเสธหลังเห็น mockup — "ยังไม่เหมือนหน้าเว็บจริง" |
| B1 | **Artifact หน้าเดียว + screenshot จากแอปจริงที่รันบน local emulator ด้วยข้อมูลทดสอบ** | **เลือกแล้ว** — หน้าจอจริง 100%, ไม่มี PII, Claude ถ่ายเองได้ |
| B2 | screenshot จาก production โดยผู้ใช้ login | ตัด — มีข้อมูลจริงต้องเบลอ, หาบางสถานะไม่ได้ |
| C | Claude Docs | ตัด — ข้อความล้วน ภาพประกอบน้อย อ่านบนมือถือไม่ดี |
| — | ดึง CSS จริงมาวาด component ใหม่ | ตัด — ยังไม่ใช่หน้าจอจริง |
| — | หน้า Help ในแอป | ตัด — ต้อง deploy production ทุกครั้ง |

## How (decided)

### Screenshot pipeline
- รันแอปจาก repo ปัจจุบัน: `npm run emulators` (auth/firestore/functions) + `npm run dev` ด้วย `VITE_USE_EMULATOR=1` ใน `.env.development.local` (gitignored)
- Seed ข้อมูลตัวอย่างผ่านสคริปต์ seed ที่ชี้ emulator เท่านั้น (guard `FIRESTORE_EMULATOR_HOST`) — ขยาย `functions/seed-emulator.cjs` หรือสร้าง `functions/seed-guide.cjs` แยก (builder's call) ให้มี:
  - `/config/schema`, `/config/screening`, SDLC catalog — สร้างจาก **ค่าคงที่ในโค้ด** เท่านั้น (`DEFAULT_CONFIG`, `AREA_ORDER`, `CATEGORY_AREA`, ชื่อ process จาก catalog ในโค้ด) ส่วน team/owner ใช้ชื่อทีมสมมติ, field `owner` ของ SDLC ปล่อยว่าง · ⛔ **ห้ามใช้ `.emulator-seed/ai-agent-lib.json` หรือโหมด `export` ของ `seed-emulator.cjs`** — มันคือข้อมูล production มีชื่อคนจริง (Claude's call: ตาม anti-goal ห้าม PII + ห้ามแตะ production)
  - agent ตัวอย่างชื่อสมมติครบทุกสถานะที่ต้องถ่าย: To Do / In Progress / Pilot / Ready to Use, T1–T4, Workflow, Agent+Skill, มีไฟล์แนบ + File History 2 เวอร์ชัน, มีรีวิว, rejected, deploy requested, assessment `fail` / `pending_review` / `reopened`
  - user ทดสอบ role `user` ชื่อสมมติ (ผ่านปุ่ม "Local emulator test sign-in")
- ถ่ายภาพด้วย built-in browser ของ Claude (`mcp__Claude_Browser__*`) ที่ desktop 1440 กว้าง, ธีมสว่าง, ครอปเฉพาะส่วนที่เกี่ยวข้อง
- ภาพเก็บเป็นไฟล์ที่ `docs/user-guide/img/*.png` แล้วฝังใน artifact (data URI หรือ `files` ของ Artifact — builder's call; รวมต้อง ≤16 MB)

### หน้าจอที่ต้องพึ่ง AI (Vertex)
- `analyzeDuplicate` (ผล Analysis) และ `chatLibrary` (ALPHA) เรียก Vertex จริงผ่าน ADC
- รันบน functions emulator (ใช้ ADC ของเครื่อง) — **ผู้ใช้อนุญาตให้เรียก Vertex จริงบน `wolfy-481609` แล้ว (2026-12-01)** ด้วยข้อมูลตัวอย่างเท่านั้น ไม่เขียน production DB
- ถ้าใช้ไม่ได้: ภาพ Analysis ให้ seed `analysisResult` ลง draft แทน; ภาพ ALPHA ใช้คำถามที่ตอบจากข้อมูล seed — ถ้ายังไม่ได้อีก ถามผู้ใช้ก่อน (ห้ามถ่ายจาก production เอง)

### หน้าคู่มือ
- Artifact HTML หน้าเดียว, title `AI Agent Library User Guide`, สารบัญด้านข้าง (มือถือเป็นบล็อกด้านบน)
- ฟอนต์/สี token เดียวกับแอป (IBM Plex Sans Thai Looped, `--accent #2f6bff`, สีสถานะจริง), รองรับ light/dark
- แต่ละขั้น: screenshot จริง + หมายเลขวงกลมซ้อนบนภาพ (วาง absolute เป็น % ของภาพ) + คำอธิบายตามหมายเลข
- ภาษาไทยเป็นหลัก; ชื่อปุ่ม/label ใช้ภาษาอังกฤษตามที่ปรากฏบนหน้าจอจริง
- ไฟล์ต้นฉบับ `docs/user-guide/index.html` (แทน `docs/user-guide.html` ร่างเดิม — ลบร่างเดิม) และ publish ทับ artifact เดิม `https://claude.ai/artifact/XZGhZ41wgrMzqCh6dF6u8Q`
- ระบุ commit ที่ถ่ายภาพไว้ท้ายหน้า — ถ่ายจาก HEAD `3fac1ad` (ตรวจแล้ว `src/` ไม่มีไฟล์ค้าง commit); ถ้า HEAD ขยับก่อนถ่าย ใช้ HEAD ใหม่ที่ `src/` สะอาด (Claude's call)
- **หน้าจอที่ถ่ายไม่ได้** (การ์ด Teams, อีเมล, สรุปงานล่าช้าวันจันทร์ — emulator ไม่ส่งข้อความจริง): อธิบายเป็นข้อความเท่านั้น ไม่วาดภาพจำลอง (Claude's call: ผู้ใช้ปฏิเสธภาพจำลองแล้ว)

## Constraints

- ห้ามรัน deploy ใดๆ; ห้ามเขียน production Firestore — ทุกสคริปต์ต้องปฏิเสธถ้าไม่ได้ชี้ emulator
- แก้ `src/` ได้เฉพาะงาน Menu ด้านล่าง (`Nav.jsx`, `App.jsx`, ลบ `GlossaryModal.jsx`) — ผู้ใช้สั่ง 2026-12-01; ถ้า deploy ต้องถามก่อนเสมอ
- เครื่องไม่มี sudo; Java อยู่ที่ `~/.local/jdk-21*`

## Left to the builder

- ขยาย seed เดิม หรือเขียนสคริปต์ใหม่
- รายการ screenshot ที่แน่นอนต่อหัวข้อ และตำแหน่งหมายเลข
- วิธีฝังภาพ (data URI vs Artifact `files`) และการบีบอัดภาพ
- ถ้อยคำในคู่มือ (ต้องเช็คเงื่อนไขกับโค้ด)

## Menu + Glossary merge (added 2026-12-01, user request)

- ☰ menu หมวด Help: แทนที่รายการ "Glossary" ด้วย **User Guide** เปิดลิงก์คู่มือในแท็บใหม่ (`window.open(url,'_blank','noopener,noreferrer')`); ลบ `GlossaryModal.jsx` + state `showGlossary` + prop `onOpenGlossary`
- เก็บ `src/lib/glossary.js` ไว้ (ใช้กับ hover `<Term>` ด้วย) — แต่เนื้อหา 16 คำในนั้นต้องไปอยู่เป็นหัวข้อ **Glossary** ในคู่มือ (ทุก `GLOSSARY[].k` ต้องปรากฏในหน้า — verify script ตรวจ)
- URL คู่มือเป็นค่าคงที่เดียวใน `src/lib/guide.js` (`GUIDE_URL`)
- ⚠️ Artifact เป็น private — ผู้ใช้อื่นเปิดลิงก์ไม่ได้จนกว่าเจ้าของจะตั้ง Share เอง (Claude ตั้งให้ไม่ได้) และ **ห้าม deploy จนกว่าผู้ใช้ตัดสินเรื่องที่โฮสต์คู่มือ** (artifact ที่แชร์ vs. เสิร์ฟเป็นหน้าในแอปหลัง SSO)

## Update 2026-12-01 (after the first publish): hosting moved into the app

The Artifact was private, so other staff could not open the menu link. The user asked for the guide on the main site. It is now served by the app at `/guide` (sign-in gated, `GuidePage.jsx` frames `/guide-static/index.html`); images moved to `public/guide-static/img`; `GUIDE_URL = '/guide'`. The static files themselves are public Hosting files (no auth layer) and hold only fictional data. See CLAUDE.md §46.
