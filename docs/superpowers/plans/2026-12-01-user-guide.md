# User Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้า Artifact คู่มือผู้ใช้ภาษาไทยสำหรับ role `user` ที่ใช้ screenshot จริงจากแอปที่รันบน local emulator ด้วยข้อมูลสมมติ

**Architecture:** สคริปต์ seed ใส่ข้อมูลสมมติลง emulator (fixtures เป็น pure module ทดสอบได้) → รันแอปจริง (`npm run dev` + `npm run emulators`) → ถ่ายภาพด้วย built-in browser ตาม manifest → หน้า HTML เดียวอ่าน manifest-driven callouts แล้ว publish ทับ artifact เดิม

**Tech Stack:** Node (firebase-admin, emulator), Vite/React app ใน repo (ไม่แก้), Claude built-in browser, plain HTML/CSS

**Spec:** `docs/superpowers/specs/2026-12-01-user-guide-design.md`

## Global Constraints

- ห้าม deploy อะไรทั้งสิ้น ห้ามเขียน production Firestore — ทุกสคริปต์เขียนต้อง throw ถ้า `FIRESTORE_EMULATOR_HOST` ไม่ใช่ `127.0.0.1|localhost:<port>` (ใช้ guard เดียวกับ `functions/seed-emulator.cjs`)
- ⛔ ห้ามใช้ `.emulator-seed/ai-agent-lib.json` หรือ `seed-emulator.cjs export` (ข้อมูล production มี PII)
- แก้ `src/` เฉพาะ Task 5 (`Nav.jsx`, `App.jsx`, `src/lib/guide.js` ใหม่, ลบ `GlossaryModal.jsx`)
- ข้อมูลตัวอย่าง: ชื่อคน/ทีมสมมติทั้งหมด อีเมลสมมติใช้โดเมน `@arise.tech` ขึ้นต้น `emu.` เท่านั้น (เช่น `emu.user@arise.tech`, `emu.approver@arise.tech`)
- config สร้างจากโค้ด: `DEFAULT_CONFIG` (`src/lib/screening.js`), `AREA_ORDER`/`CATEGORY_AREA` (`src/lib/approveAreas.js`), `PROCESS_CATALOG` (`sdlc-migrate.cjs`); field `owner` ของ SDLC = ว่าง
- Vertex จริงบน `wolfy-481609` เรียกได้ (ผู้ใช้อนุญาต 2026-12-01) ด้วยข้อมูลสมมติเท่านั้น
- คู่มือภาษาไทย; ชื่อปุ่ม/label ภาษาอังกฤษตามหน้าจอจริง
- ถ่ายจาก commit ที่ `src/` สะอาด (ตอนเขียนแผน = `3fac1ad`); พิมพ์ hash นั้นในท้ายหน้า
- Artifact: title `AI Agent Library User Guide`, publish ทับ `https://claude.ai/artifact/XZGhZ41wgrMzqCh6dF6u8Q`, รวมไฟล์ ≤ 16 MB
- ภาพ: desktop กว้าง 1440, ธีมสว่าง, ครอปเฉพาะส่วนที่เกี่ยวข้อง
- หน้าจอที่ emulator ส่งจริงไม่ได้ (การ์ด Teams, อีเมล, digest วันจันทร์) อธิบายเป็นข้อความเท่านั้น ไม่วาดจำลอง

## Review Focus

1. PII หลุดในภาพ: ชื่อ/อีเมลใน Nav, Creator, รีวิว, Inbox ต้องเป็นของสมมติ → test ใน Task 1 (fixtures) + Task 4 (manifest/page scan)
2. หมายเลข callout เลื่อนจากจุดเมื่อจอแคบ (มือถือ) → callout วางเป็น % ของภาพภายใน wrapper `position:relative` ที่ย่อขยายตามภาพ; Task 4 ตรวจที่ 390px
3. ภาพธีมสว่างบนหน้าโหมดมืดดูกลืน/แสบตา → ภาพมีกรอบ token `--bd` + พื้นหลังกรอบคงที่; Task 4 ตรวจ dark
4. รัน seed ซ้ำแล้วข้อมูลซ้อน/ซ้ำ → seed ใช้ doc id คงที่ (`guide_*`) และ `set` ทับ; test ใน Task 1
5. ข้อความในคู่มือไม่ตรงโค้ด (ตัวเลข 95%, 5 MB, 20 ตัวอักษร, ≥70/≥80, 10 ไฟล์) → Task 4 verify ดึงค่าจากโค้ดจริงมาเทียบกับข้อความ

---

### Task 1: Guide fixtures + emulator seed

**Files:**
- Create: `functions/guideFixtures.cjs` (pure: คืนข้อมูลทั้งหมด ไม่แตะ Firestore)
- Create: `functions/seed-guide.cjs` (เขียน fixtures ลง emulator)
- Test: `functions/verify-guide-fixtures.cjs`

**Interfaces:**
- Produces: `buildGuideFixtures({ now: Date }) -> { users: Doc[], agents: Doc[], config: Doc[], sdlcProcesses: Doc[], sdlcUseCases: Doc[], agentStats: Doc[], reviews: Doc[], announcements: Doc[], other: {collection, id, data}[] }` โดย `Doc = { id: string, data: object }`
- Produces: `GUIDE_USER = { email: 'emu.user@arise.tech', name: 'สมชาย ใจดี' }` (ผู้ถ่ายภาพ login เป็นคนนี้)
- Produces: CLI `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-guide.cjs [--uid <uid of emu.user>]`
- Consumes: `loadEsm` pattern จาก `functions/verify-category-groups.cjs:11` เพื่อโหลด `src/lib/screening.js`, `approveAreas.js`, `tier.js`, `status.js`; `PROCESS_CATALOG` จาก `sdlc-migrate.cjs` (แยกออกด้วยการ require ไม่ได้เพราะ init firebase — ให้ copy array ผ่าน regex อ่านไฟล์ หรือ extract เป็นค่าคงที่ใน guideFixtures พร้อมเทสต์เทียบความยาว; builder เลือก)

- [ ] **Step 1: Write failing test `verify-guide-fixtures.cjs`** — assertions:
  - ทุก agent id ขึ้นต้น `guide_`; id ไม่ซ้ำ
  - ทุกอีเมลที่ปรากฏ (deep scan ทุก string ด้วย `/[\w.+-]+@[\w.-]+/`) match `/^emu\.[a-z]+@arise\.tech$/`
  - deep scan ไม่มี string ใดตรงกับชื่อจริงที่รู้จัก: `tinnapat`, `sasakorn`, `navanit`, `tanyarat`, `wimolrat`, `napaporn`, `Krungthai` (case-insensitive)
  - bucket ครบ: `progressBucket(normalizeProgress(devProgress))` ของ agents approved ครอบ `td`, `ip`, `pilot`, `ru`
  - `getTier()` ของ agents approved ครอบ T1, T2, T3, T4
  - มี ≥1: `isWorkflow:true` (+ `childSkillIds` ≥2), Agent ที่มี `childSkillIds`, `approvalStatus:'rejected'` ที่ `creatorEmails` มี `GUIDE_USER.email`, `deploymentStatus:'requested'`, `deploymentStatus:'approved'` + `endpointFile` (ของ GUIDE_USER), `assessment.status` ∈ `fail`, `pending_review`, `reopened` (ของ GUIDE_USER อย่างละตัว), agent ที่มี reviews ≥3 แต่ไม่ใช่ของ GUIDE_USER
  - `config` มี id `schema`, `screening`, `mail` (`provider:'none'`), `alerts` (`enabled:false`); `screening` deep-equals `DEFAULT_CONFIG`
  - `sdlcProcesses.length === PROCESS_CATALOG.length` และทุกตัว `owner === ''`
  - `buildGuideFixtures({now})` เรียกสองครั้งได้ผล deep-equal (deterministic → seed ซ้ำไม่ซ้อน)
- [ ] **Step 2:** `node functions/verify-guide-fixtures.cjs` → FAIL (module not found)
- [ ] **Step 3:** เขียน `guideFixtures.cjs` (ชื่อ agent เป็นงานสมมติที่ดูสมจริง เช่น "User Story Writer", "Test Case Generator"; คำอธิบายภาษาไทย; ทีมสมมติ เช่น "ทีมเหยี่ยว", "ทีมกระทิง")
- [ ] **Step 4:** run verify → PASS ทุกข้อ
- [ ] **Step 5:** เขียน `seed-guide.cjs`: guard emulator host (throw `Refusing: FIRESTORE_EMULATOR_HOST must be localhost`), `getFirestore('ai-agent-lib')`, `set` ทุก doc ด้วย id คงที่, ถ้าส่ง `--uid` ให้เขียน `/users/{uid}` role `user` ชื่อ/อีเมล `GUIDE_USER` และตั้ง `createdBy` ของ agent ของ GUIDE_USER = uid นั้น
- [ ] **Step 6:** `node functions/seed-guide.cjs` (ไม่ตั้ง env) → exit ≠ 0 พร้อมข้อความ Refusing
- [ ] **Step 7:** Commit `feat(guide): emulator fixtures + seed for user guide screenshots`

### Task 2: รันแอปบน emulator + ยืนยันทุกหน้าจอขึ้นจริง

**Files:**
- Create (gitignored, ห้าม commit): `.env.development.local` เพิ่ม `VITE_USE_EMULATOR=1` (ถ้ามีไฟล์อยู่แล้ว ให้แก้ทั้งไฟล์ ไม่ append)
- Create: `.claude/launch.json` entries `guide-emulators` (`npm run emulators`) และ `guide-app` (`npm run dev`, port จาก `vite.config.js`)
- Create: `docs/user-guide/RUNBOOK.md` — คำสั่งทีละบรรทัดสำหรับถ่ายภาพใหม่ในอนาคต

**Interfaces:**
- Consumes: Task 1 CLI
- Produces: แอปที่ `http://localhost:<port>` login เป็น `emu.user@arise.tech` ด้วยปุ่ม "Local emulator test sign-in", เห็นข้อมูล fixtures

- [ ] **Step 1:** `git status --short src/` → ว่าง; จด `git rev-parse --short HEAD` ลง RUNBOOK
- [ ] **Step 2:** start `guide-emulators` (preview_start) → log มี `All emulators ready`
- [ ] **Step 3:** start `guide-app`, เปิดหน้าแรก, กด "Local emulator test sign-in" ด้วย `emu.user@arise.tech`; เอา uid จาก Auth emulator (`http://127.0.0.1:9099/emulator/v1/projects/wolfy-481609/accounts` หรือ UI) แล้วรัน `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-guide.cjs --uid <uid>`
- [ ] **Step 4: Smoke** — reload แล้วตรวจด้วย `get_page_text`/`read_page`: (a) การ์ด agent ขึ้น ≥ จำนวน approved ใน fixtures, (b) My Submissions เปิดได้และมีรายการ rejected/fail/pending_review/reopened, (c) เปิด detail ของ agent ที่มีไฟล์ → เห็น File History + Feedback & Review, (d) ☰ มี Attach Endpoint File, (e) console ไม่มี error สีแดงที่เกี่ยวกับ permission
- [ ] **Step 5: Vertex** — เปิด Register, กรอกฟอร์มสมมติ, ผ่าน Assessment, ไป Analysis → ต้องได้ผลจาก `analyzeDuplicate`; ถาม ALPHA "มี agent ช่วยเขียน user story ไหม" → ได้คำตอบที่อ้างชื่อจาก fixtures. ถ้า functions emulator เรียก Vertex ไม่ได้ (ADC): หยุดและแจ้งผู้ใช้พร้อม error (ห้ามถ่ายจาก production)
- [ ] **Step 6:** Commit `chore(guide): launch config + screenshot runbook` (เฉพาะ launch.json + RUNBOOK.md)

### Task 3: ถ่าย screenshot ตาม manifest

**Files:**
- Create: `docs/user-guide/shots.json`
- Create: `docs/user-guide/img/*.png` (หรือ .webp ถ้าเล็กกว่า)
- Test: `scripts/verify-user-guide.cjs` (ส่วน manifest)

**Interfaces:**
- Produces: `shots.json` = `[{ id: string, section: 1..11, file: 'img/<id>.png', alt: string, callouts: [{ n: number, x: number, y: number, text: string }] }]` — `x`,`y` เป็น % (0–100) ของความกว้าง/สูงภาพ ณ จุดศูนย์กลางวงกลม; `n` เริ่ม 1 ต่อภาพ เรียงต่อเนื่อง
- Coverage ขั้นต่ำต่อ section: 1 login · 2 หน้าหลักทั้งจอ (Nav, ช่องค้นหา, Sidebar, ☰ เปิด) · 3 การ์ด + VIEW/SORT + filter · 4 detail (Open Endpoint, File History, Feedback & Review) · 5 ALPHA ถาม-ตอบ · 6 Type, form, Assessment, Analysis · 7 My Submissions, Inbox · 8 Update Progress, Request deploy step 1 + 2 · 9 Attach Endpoint File · 10 Request re-assessment, Re-assess now form · 11 ไม่ต้องมีภาพ

- [ ] **Step 1: Write failing test** `scripts/verify-user-guide.cjs --manifest`: ทุก entry มีไฟล์จริง; `x,y ∈ [0,100]`; `n` ต่อภาพ = 1..k ต่อเนื่อง; ทุก section 1–10 มี ≥1 shot; ขนาดรวมไฟล์ใน `img/` < 12 MB; ไม่มีไฟล์ใน `img/` ที่ไม่อยู่ใน manifest
- [ ] **Step 2:** run → FAIL
- [ ] **Step 3:** จัดหน้าจอด้วย built-in browser (`resize_window` 1440×900, colorScheme light) แล้วได้ไฟล์ PNG ลงดิสก์ — screenshot ของเครื่องมือ browser ไม่ได้เขียนไฟล์ จึงลองตามลำดับ ใช้วิธีแรกที่ได้ PNG ที่อ่านด้วย Read แล้วถูกต้อง และบันทึกวิธีลง RUNBOOK: (a) `javascript_tool` โหลด `html2canvas` UMD จาก cdnjs (pinned version) เข้าหน้า localhost แล้ว render element ที่ต้องการ → POST dataURL ไปยัง receiver ชั่วคราว `scripts/shot-receiver.cjs` (node http บน `127.0.0.1`, เขียนลง `docs/user-guide/img/`, ไม่ commit) · (b) macOS `screencapture -R` ตามพิกัดหน้าต่าง · ห้ามติดตั้ง dependency ใหม่ใน `package.json` · ถ้า (a) ให้ภาพเพี้ยนจากจอจริง (ฟอนต์/ไอคอน) ให้ถือว่าไม่ผ่าน
- [ ] **Step 4:** ก่อนบันทึกแต่ละภาพ อ่านภาพที่ได้ด้วย Read แล้วยืนยันว่าไม่มีชื่อ/อีเมลจริง และ callout ตำแหน่งตรงองค์ประกอบ
- [ ] **Step 5:** run verify → PASS
- [ ] **Step 6:** Commit `docs(guide): screenshots + manifest`

### Task 4: หน้าคู่มือ + publish

**Files:**
- Create: `docs/user-guide/index.html`
- Delete: `docs/user-guide.html` (ร่างเดิม)
- Modify: `scripts/verify-user-guide.cjs` (เพิ่มโหมด `--page`)

**Interfaces:**
- Consumes: `shots.json` (Task 3) — หน้าอ้างภาพด้วย path สัมพัทธ์ `img/<id>.png` และ callouts ฝังเป็น markup ตอนเขียน (ไม่ fetch manifest ตอน runtime)
- Produces: Artifact ที่ URL เดิม

- [ ] **Step 1: Write failing test** `verify-user-guide.cjs --page`:
  - มี `<title>AI Agent Library User Guide</title>`; มี section id `start`, `screen`, `find`, `detail`, `alpha`, `register`, `track`, `progress`, `endpoint-version`, `reassess`, `faq`
  - ทุก `img src` อยู่ใน manifest และทุก shot ใน manifest ถูกใช้
  - ไม่มีชื่อจริงตามรายการ Task 1 และไม่มีอีเมลนอก `emu.*@arise.tech` / ไม่มีอีเมลเลยยกเว้นโดเมนตัวอย่าง `@arise.tech`, `@infinitaskt.com` ในส่วน login
  - ค่าที่ต้องตรงโค้ด: ดึงจากไฟล์จริงแล้วต้องพบในหน้า — `MAX_UPLOAD_BYTES` (`src/lib/endpointFiles.js`) แสดงเป็น "5 MB"; นามสกุลจาก `ALLOWED_EXT`; ขั้นต่ำคำอธิบาย re-assessment `20`; ไฟล์หลักฐาน ≤10 / 5 MB; dup thresholds จาก `src/lib/dupBlock.js` (`70`, `80`); 95% deploy gate
  - มี commit hash 7 ตัวท้ายหน้าและตรงกับ RUNBOOK
- [ ] **Step 2:** run → FAIL
- [ ] **Step 3:** เขียน `index.html` ตาม spec "หน้าคู่มือ" — token แบบเดียวกับร่างเดิม (`docs/user-guide.html`: ฟอนต์ IBM Plex Sans Thai Looped, `--accent #2f6bff`, สีสถานะ, light/dark 3 บล็อก), callout: `<figure class="shot"><div class="frame"><img …><span class="co" style="left:x%;top:y%">n</span></div><ol class="co-list">…</ol></figure>`; บนจอ < 820px สารบัญเป็นบล็อกบน
- [ ] **Step 4:** run verify → PASS
- [ ] **Step 5:** ตรวจด้วยตาครั้งเดียว: `preview_start` url file ของ index.html ที่ 1440 (light), 390 (mobile), dark → callout ตรงจุดทั้งสองความกว้าง แก้หนึ่งรอบถ้าจำเป็น
- [ ] **Step 6:** Publish: `Artifact` publish `file_path=docs/user-guide/index.html`, `url=https://claude.ai/artifact/XZGhZ41wgrMzqCh6dF6u8Q`, `files` = map `img/<id>.png` ทุกตัว (read artifact ก่อนตามกติกา); ยืนยัน result ไม่มี error
- [ ] **Step 7:** Commit `docs(guide): user guide page` (index.html, verify script, ลบร่างเดิม)

### Task 5: เมนู User Guide แทน Glossary

**Files:**
- Create: `src/lib/guide.js` (`export const GUIDE_URL = 'https://claude.ai/artifact/XZGhZ41wgrMzqCh6dF6u8Q'`)
- Modify: `src/components/Nav.jsx` (บรรทัด ~51 prop `onOpenGlossary`, ~232-236 หมวด Help), `src/App.jsx` (import + `showGlossary` state + prop + render, บรรทัด ~33/214/563/695)
- Delete: `src/components/GlossaryModal.jsx`
- Modify: `docs/user-guide/index.html` (เพิ่มหัวข้อ `glossary` จาก `GLOSSARY` ใน `src/lib/glossary.js`), `scripts/verify-user-guide.cjs`
- Test: `scripts/verify-user-guide.cjs --menu` + `npm run build`

**Interfaces:**
- Consumes: `GLOSSARY: {k,v}[]` จาก `src/lib/glossary.js`; Artifact URL จาก Task 4
- Produces: `GUIDE_URL: string`; Nav prop ใหม่ `onOpenGuide?: () => void` แทน `onOpenGlossary`

- [ ] **Step 1: Write failing test** `--menu`: (a) `src/lib/guide.js` export `GUIDE_URL` ที่ขึ้นต้น `https://claude.ai/artifact/`; (b) `Nav.jsx` มี label `User Guide` และไม่มี `Glossary`; (c) `src/` ไม่มี `GlossaryModal` เหลือเลย; (d) ทุก `GLOSSARY[].k` (โหลดผ่าน `loadEsm`) ปรากฏในข้อความของ section `#glossary` ใน `index.html`
- [ ] **Step 2:** run → FAIL
- [ ] **Step 3:** แก้ Nav/App ตามไฟล์ข้างบน (เมนูเปิด `GUIDE_URL` แท็บใหม่) + เพิ่ม section Glossary ในคู่มือ
- [ ] **Step 4:** run `--menu` → PASS และ `npm run build` ผ่าน
- [ ] **Step 5:** ตรวจในแอป dev ว่า ☰ → Help → User Guide เปิดแท็บใหม่ และไม่มี Glossary
- [ ] **Step 6:** Commit `feat(guide): User Guide menu replaces Glossary` — **ไม่ deploy** (ถามผู้ใช้ก่อน)
