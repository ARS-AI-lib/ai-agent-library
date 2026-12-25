# CLAUDE.md — AI Agent Library Suite v2 (Krungthai Group / Arise)

> # 👉 อ่าน `docs/SYSTEM-OVERVIEW.md` ก่อนเริ่มงานทุกครั้ง
> ไฟล์นั้นคือภาพรวมระบบ + สถานะล่าสุด + แผน integrate ที่ **ตรวจกับโค้ดจริงแล้ว**
> ส่วนไฟล์นี้เป็น **กฎปฏิบัติ + ประวัติรายฟีเจอร์** (เรียงตามเวลา ไม่ใช่ภาพรวม)
> ถ้าสองไฟล์ขัดกัน **ให้ยึด SYSTEM-OVERVIEW** แล้วมาแก้ไฟล์นี้ให้ตรง

> ไฟล์นี้สรุปบริบทโปรเจกต์ทั้งหมดจากการคุยงานที่ผ่านมา ใช้เป็นจุดเริ่มต้นสำหรับ Claude Code session ใหม่
> วางไฟล์นี้ไว้ที่ root ของ repo เพื่อให้ Claude Code โหลดเป็น context อัตโนมัติ

---

## 1. ภาพรวมโปรเจกต์ (Project Overview)

**ชื่อระบบ:** AI Agent Library Suite v2
**องค์กร:** Krungthai Group (Arise)
**วัตถุประสงค์:** แทนที่ระบบเดิมที่ใช้ Google Sheets ด้วยเว็บแอป React + Firestore เพื่อ:
- ติดตาม AI Agents และ Skills ที่ map กับ SDLC processes
- จัดการ adoption tracking
- รองรับการ pre-registration ของ agent ใหม่ (พร้อม AI-assisted duplicate detection)

**Stack หลัก:**
- React + Vite
- Firestore Native Mode — **Named Database: `ai-agent-lib`** (ไม่ใช่ `(default)`)
- Firebase Auth (Google SSO) — จำกัด domain: `@arise.tech`, `@infinitaskt.com` (สะกดถูกต้อง ยืนยันจาก `src/lib/firebase.js` — ไม่ใช่ `infitas.com` หรือ `infitaskt.com`) — **มีแค่ 2 domain นี้** (`@krungthai.com` ไม่อยู่ใน allowlist จริง แก้ 2026-10-09) · บังคับ 3 ชั้น: client + rules + functions ดูหัวข้อ "Company-account gate"
- Cloud Functions (สำหรับ pre-registration → เรียก Vertex AI)
- Firebase Hosting — GCP project: `wolfy-481609`
- Vertex AI — ใช้วิเคราะห์ตอน pre-registration
- Deploy ตรงจาก local Mac ด้วย `npx firebase-tools` (เลิกใช้ Cloud Shell แล้ว 2026-07-22 — ดูข้อ 11)

**บุคคลสำคัญ:** K.Ko — ดูแล GCP/Firebase access และสิทธิ์ขององค์กร

---

## 2. สถาปัตยกรรม (Architecture — Locked for v2)

> ⚠️ **ข้อความเดิมตรงนี้ผิด** — เคยเขียนว่า "3 React apps แยกกัน: `/`, `/sdlc/`, `/portfolio/`"
> ตรวจกับ `src/main.jsx` แล้วไม่ตรง · รายละเอียดเต็มอยู่ใน `docs/SYSTEM-OVERVIEW.md` §2

ของจริง: repo นี้คือ **SPA เดียว** (ไม่ใช้ router library — เลือก component จาก `pathname` ใน `main.jsx`)

| Path | Component | หมายเหตุ |
|---|---|---|
| `/` | `App.jsx` | มี 3 **แท็บ**ข้างใน: Agent Library / SDLC AI Adoption / Dashboard |
| `/timeline` | `TimelinePage.jsx` | หน้าแยก access-gated ผ่าน `/config/timeline` |

**Portfolio เป็นคนละแอป คนละ repo คนละ hosting site (`wolfy-portfolio`)** — อยู่แค่ GCP project
เดียวกันเท่านั้น **นี่คือเหตุผลของกฎเหล็กเรื่อง scoped functions deploy ในข้อ 11**

- Roles: `user` / `staff` / `approver` / `committee` / `admin` (5 ระดับ — ดูข้อ 17)
  ⚠️ เอกสารเก่าเคยเขียนว่า `viewer/editor/admin` ซึ่ง **ผิดแล้ว** (โมเดล 2 ชั้นเดิม เลิกใช้ตั้งแต่ 2026-07-01)
- ต้อง login ก่อนถึงจะเข้าหน้าไหนได้เลย (ทุก path ต้อง auth)

---

## 3. Data Schema (Confirmed & Authoritative)

### Agent fields
- `agent.devProgress` → **อาจเป็น string `"90%"` หรือ number `90`** ขึ้นอยู่กับแหล่งที่มา (import CSV = string, UI save = number)
  - **ห้าม normalize เอง** — ใช้ `normalizeProgress(raw)` จาก `src/lib/agentUtils.js` เท่านั้น (single source of truth, อยู่ใน 4 call sites: `useAgents.js`, `timeline.js`, `EditAgentModal.jsx`, `ExportDataModal.jsx`)
- `agent.useCase` → **array** ของชื่อ UC (เดิมเป็น string — ยังมี doc เก่าที่เป็น string อยู่)
  - **ห้ามอ่านตรงๆ** — ใช้ `agentUseCaseNames(agent)` จาก `src/lib/agentUtils.js` ซึ่งรองรับทั้ง 2 แบบ
  - match กับ `sdlcUseCases.name` (case-insensitive) — ⚠️ ชื่อไม่ unique ดูข้อ 20
- `agent.sdlcProcessMapping` → **string** (ไม่ใช่ array) เช่น `"2.2 High-Level User Story Development"`
  - ดึง process ID ด้วย regex: `^(\d+\.\d+[A-Za-z]?)\b`
- `agent.approveArea` → **array** ของ Approve Area — ดูข้อ 20
- `agent.internalTool` → boolean, ติดอัตโนมัติตอน submit ผ่าน `isInternalToolName()` (ดูข้อ 20)
- `AI Agent` (boolean) และ `Skill.md` (boolean) → **required fields** ต้อง validate non-empty ตอน migrate และตอนกรอกฟอร์ม pre-registration

### SDLC collections
- `sdlcProcesses` — **58 รายการ**, มี field `owner` (อาจ sparse)
- `sdlcUseCases` — **82 รายการ** (เดิม 106 — ลบชื่อซ้ำ 24 doc เมื่อ 2026-08-11 ดูข้อ 20),
  fields: `processId`, `processName`, `name`, `owner`
  - ⚠️ **ไม่มี field `stage`** — ต้อง join ผ่าน `processId` ไปที่ `sdlcProcesses` เพื่อเอา stage
  - ⚠️ **ไม่มี field `description`** — ตัว doc มีแค่ชื่อ+process+owner ไม่มีอะไรอธิบายเนื้องาน

### Schema config
- ตัวเลือกของ choice fields (SDLC Stage, SDLC Process Mapping, Development Phase, Core Ability, Reusable) เก็บที่ `/config/schema` ใน Firestore — **ห้าม hardcode ใน React**

### Field ที่ถูกลบแล้ว
- `Workflow` — ลบออกจาก Sheet และ Firestore schema แล้ว ไม่กระทบ Tier หรือ Connections scoring

---

## 4. Business Logic (Client-side — ไม่ได้เก็บใน Firestore)

### Tier Classification
```
isSkill = (aiAgent === false && skillMd === true)
// อย่างอื่นทั้งหมด = Agent

Internal/External priority (เรียงตามลำดับ):
1. customerFacing === TRUE  → External
2. internalUse === TRUE     → Internal
3. ทั้งสอง false/empty + sdlcStage มีค่า → Internal
4. นอกเหนือจากนี้ → External

Tier:
- Skill + Internal = T1
- Agent + Internal = T2
- Skill + External = T3
- Agent + External = T4
```
ใช้ฟังก์ชันสำเร็จรูป: `getType()` จาก `src/lib/tier.js` และ `relationshipLabel()` จาก `src/lib/agentUtils.js` — **ห้าม inline-guess logic เอง**

---

## 5. สถานะปัจจุบัน (Current State — อัปเดต 2026-12-18)

> ตัวเลขวัดจริง 2026-11-26 (Firestore + `functions:list` + live bundle) — รายละเอียดเต็มอยู่ใน `docs/SYSTEM-OVERVIEW.md` §9 (ยังไม่นับรอบ 18 ธ.ค.)

**ทุกอย่างขึ้น production แล้วและใช้งานจริง · โหมดเฝ้าดู + บำรุงรักษา ไม่มีงานสร้างใหญ่ค้าง**
- ข้อมูล: **agents 379 doc · live (approved + ไม่ archive) 361** · archived 10 · rejected 8 · pending 0 ·
  users 552 · `sdlcProcesses` 58 · `sdlcUseCases` 82 · category 26 · team 70
- ฟีเจอร์ล่าสุดบน production (2026-12-18): **SDLC process suggestion (§57)** · **Duplicate check same-team versioning (§56)** ·
  **MCP Audit status + Inbox approval list (§58)** — commit `e174dfc` ที่ **`https://wolfy-ai-library.web.app` เท่านั้น**
  (`wolfy-481609.web.app` เลิกใช้ 2026-12-06 → redirect 301 ดูท้าย §49) · rules publish ผ่าน Console แล้ว (`sdlcNotApplicable` ในบรรทัด SDLC edit)
- Functions: `functions/index.js` export **21 ตัว** · production มี **~76 ตัว** (แชร์กับ Portfolio/VoteCup/Governance + zombie
  `send-approval-email`) → **scoped deploy เสมอ + รัน `functions:list` ก่อน** (ข้อ 11)
- Roles 6 ระดับ (`user`/`workshop`/`staff`/`approver`/`committee`/`admin`) · Approve Area **20 ค่า** · โมเดล `gemini-3.5-flash`
- เส้นทาง SPA: `/` · `/timeline` · `/usage` · `/workshop` · `/f/{agentId}` · `/guide` · `/assessments` · `/assess` · `/assessment-backfill` · `/sdlc-review`

### ไทม์ไลน์ฟีเจอร์ (ดูรายละเอียดตามหมายเลข §)
| ช่วง | ที่ขึ้นแล้ว |
|---|---|
| ก่อน ส.ค. | Migration agent + SDLC catalog · SDLCTab · Dashboard (§14) · Timeline · ALPHA v1 (§15) · Sign-in/Branding (§16) · Feature batch (§17) |
| ส.ค. | Archive · `endpoint` field · import 73 รายการ · semantic search (§18) · Approve Area (§20) · use case dedupe (§21) · `internalTool` (§22) · category (§23) · ไฟล์แนบ + SSO gate (§24) · Ready-to-Use gate + rename (§25) · แจ้งเตือน (§26) · ผูก skill + type derived (§27) · card sort (§28) · fix แชท (§29–31) |
| ก.ย. | Owner edit / Virtual Assistant / merge ทีมนก (§32) · Role Group AI (§33) · Teams/อีเมลผ่าน Flow · link request · gemini-3.5-flash (§7, §15) · หน้า `/workshop` (`docs/WORKSHOP.md`) |
| ต.ค. | company-account gate 3 ชั้น (9 ต.ค.) · delay alerts (จันทร์ 13:00) · redesign V7 · External Source · Attach file สำหรับ creator · endpoint versioning + Usage report (`functions/CLAUDE.md` §32) · Library star ใน Workshop (spec 29–30 ต.ค.) · รอบสรุป `docs/CHANGELOG-2026-10-28.md` |
| พ.ย. | category group sidebar (§34) · Usage page (§35) · Inbox + announcements (§36) · Screening assessment / Workflow skills / Assessment menu + backfill (§37–§41) |
| ธ.ค. | Ever re-assessed filter (§42) · My Submissions creator filter (§43) · re-assessment notify + review fix (§44) · Usage & Feedback (§45) · User Guide `/guide` (§46) · Manage Endpoint File: ไฟล์หรือ URL (§47) · CSV cell cap 32,767 |
| ธ.ค. | User Guide ในแอป `/guide` (§46) · คำอธิบายคำถาม Assessment ⓘ (§50) · Rating survey popup + ผลใน Feedback (§49) · เลิกใช้ URL `wolfy-481609.web.app` (redirect 301) |
| ธ.ค. (18) | SDLC process suggestion + review page (§57) · Duplicate check same-team versioning (§56) · MCP Audit status + Inbox approval list (§58) |

### ค้างอยู่ / ต้องเฝ้าดู
- **ต้อง publish `firestore.rules` ทุกครั้งที่แก้** ผ่าน Console (named DB `ai-agent-lib`) คู่กับ deploy hosting เสมอ
  (บทเรียน 2026-08-11: ลืม publish → ปุ่ม Archive ของ staff โผล่แต่เขียนไม่ผ่าน) · collection ใหม่ที่ต้องมี rules: `/agentVectors`, `/metrics`,
  `/rateLimits`, `/announcements`, `/users/{uid}/inbox`
- **เฝ้าดู `/metrics`** (`answer_notFound` = retrieval · `tool_query_library` ชนะ = tool routing — คนละสาเหตุ ดูข้อ 10) +
  `/mailLog` / `/alertRuns` (แจ้งเตือนส่งผ่านจริงไหม)
- **Inbox:** console เคยแสดง `ERR_CONNECTION_REFUSED`/400 ตอนทดสอบ emulator — ยังไม่ได้ตามหา
- **คุณภาพข้อมูล:** ไฟล์ prompt ภายในถูกลงเป็น agent — กันปลายเหตุด้วย `internalTool` (§22) · ต้นเหตุ (ไม่มีเกณฑ์ตอนอนุมัติ) ยังไม่ตัดสินใจ
- **ช่องที่ยังไม่ปิด:** `/config/timeline` viewer เขียนทับ `viewers[]` ได้ · `/users` doc ของบัญชีนอกโดเมนที่สร้างก่อน fix 9 ต.ค.
- **ไอเดียวัดผลหลังใช้งาน (B+A+C)** ผ่านทิศทางแล้ว 2026-11-11 แต่ยังไม่มี spec/ไม่ build — พักไว้ ไม่ใช่ cut
- **พักไว้ (ไม่ใช่ cut):** GitLab skill integration รอข้อสรุปทีม security (ข้อ 10)
- Connections 129 คู่ / UID backfill / Owner auto-fill — **cut แล้วทั้งหมด** อย่าเสนอซ้ำ (memory `backlog_decisions_20260704`)
- ⚠️ ข้อ 4 (Tier) ใน CLAUDE.md นี้ยังเขียน rule เก่า (ข้อ 3/4 เดาจาก `sdlcStage`) — **โค้ดจริงใน `src/lib/tier.js` แก้เป็น default Internal ตั้งแต่ 2026-08-07** ยึดโค้ด/`docs/SYSTEM-OVERVIEW.md` §3

---

## 6. กฎการเขียนโค้ด/CSS ที่ต้องทำตาม

- **ห้าม append ไฟล์ (`>>`) เด็ดขาด — ให้ overwrite ทั้งไฟล์เสมอ** (เคยเกิด CSS class ชนกันมาแล้ว)
- Scope CSS class เฉพาะของ SDLC ด้วย prefix: `.aproc-`, `.uc-`, `.adopt-`, `.sdlc-`
- **ห้าม redefine class ที่มีอยู่แล้วใน `theme.css`**: `.sb`, `.sh`, `.sbar`, `.sname`, `.ttag`
- ห้ามแก้ไฟล์ที่ไม่อยู่ใน scope ของ task ปัจจุบัน (เคยพลาดแก้ไฟล์ Dashboard มาแล้วโดยไม่ตั้งใจ)
- Verify ด้วย `node --check` และ mock-DOM smoke test ก่อนส่งมอบไฟล์เสมอ
- CSV parsing: ใช้วิธี character-by-character พร้อม quote-state tracking (รองรับ multi-field quoted CSV) และตรวจนับ column ก่อน generate เป็น JS literal
- การแทนที่ HTML block ขนาดใหญ่ที่มีอักขระพิเศษ: ใช้ Python `str.index()` + heredoc แทน `str_replace`
- **⭐ Header/Label ต้องเป็นภาษาอังกฤษเสมอ ทุกจุดในเว็บ (สั่งไว้ 2026-08-20)** — `<label>`, หัวข้อ section,
  ชื่อปุ่ม, placeholder ของช่อง action (เช่น "Usage Channel", "1. Select Agent / Skill", "Upload File")
  ต้องเป็นอังกฤษหมด **ภาษาไทยอนุญาตเฉพาะข้อความอธิบาย/คำเตือน/เนื้อหาที่มาจากข้อมูลจริง**
  (เช่น "ต้องเป็น Creator/Approver ประจำ Area นี้", ชื่อ agent, เหตุผล reject) ไม่ใช่ label ของ field/ปุ่ม

---

## 7. AI Pre-Registration Feature (Locked Design)

> **Model (2026-09-25):** every generative call (analyzeDuplicate, chatLibrary, classifyRoleGroup) uses `GEN_MODEL` from `functions/modelConfig.js` = `gemini-3.5-flash` (the only Gemini 3 model in asia-southeast1; 2.5 Flash stops 31 Mar 2027). Use `thinkingLevel`, not `thinkingBudget` — sending both gives a 400. Never hardcode a model string. Embeddings are separate (`embedText.js`).

> **Library context (2026-09-29):** the prompt lives in `functions/duplicatePrompt.js` (moved out of index.js so the eval runs the real prompt).
> - The server builds a **Team context** from Firestore, using `draft.owner` → `summarizeTeam()` in `functions/libraryContextRules.js`. It is never taken from the client.
> - Candidates also carry `owner`, `approveArea` and `category`.
> - Rules: the team's dominant area/category (≥60%) is the default. The AI may depart from it only when the content clearly differs, and must then fill `approve_area_reason` / `category_reason`. Product tags still need evidence in the content itself. A same-team candidate with overlapping work is flagged as a possible new version.
> - Leave-one-out measurement (`eval-library-context.cjs`, 40 items): Approve Area 68%→90%, Category 63%→70%. The 3 duplicate test cases still come out clear_duplicate at 98.
> - Tests: `verify-library-context.cjs` (offline).

> **Duplicate check tuned (2026-11-26, model unchanged):**
> - 🔴 Bug fixed: `buildPrompt` cut candidates to 15, but rule ranking has no threshold so it always filled 15 → the semantic hits appended after them **never reached the AI** (since 2026-08-04). Cap is now `MAX_CANDIDATES = 27` (15 rule + 12 semantic). Candidates also carry the existing item's `input`/`output`. Thinking `LOW` (`DUP_THINK`, 8192 tokens, timeout 90s).
> - Block rule = `src/lib/dupBlock.js` (single source; ⛔ don't inline in the modal). **Hard block:** `overall_risk = high` or `clear_duplicate >= 70`. **Reason required:** a `likely_overlap >= 80` lets Submit through only with a written reason (>= 20 chars) stored at `analysisResult.overlapJustification` and shown to the approver. Archived candidates never stop Submit.
> - Why not a flat block at 80: AI confidences cluster at 80/85 and swing between runs, and a blocked user has no way out. Eval: `node functions/eval-duplicate.cjs` (12 reworded originals all blocked; latest 30 items vs library: 3 hard + 8 reason-required).

- Cloud Function → เรียก Vertex AI (Gemini 2.5 Flash, `thinkingBudget: 0`)
- 3 features: **A + B + D** (รายละเอียด feature C ถูกตัดออก)
- เป็น batch call, blocking UI, ตอบกลับเป็น structured JSON
- Cloud Function ชื่อจริง `exports.analyzeDuplicate` (ใน `functions/index.js`) — **build และ deploy แล้ว**
  - ตรวจ duplicate/overlap ระหว่าง Draft ใหม่กับ agent เดิม โดยพิจารณา sub-function overlap ก่อนเป็นอันดับแรก (ไม่ใช่แค่ text similarity)
  - พิจารณา `reusable` status ของของเดิมประกอบ (Reusable / Reusable with Conditions / Non-reusable) ในการให้ confidence
  - คืน `integration_suggestions`, `suggested_matching_agent`, `suggested_ability` (จำกัดตาม `/config/schema` เท่านั้น ห้าม LLM คิดคำใหม่), `overall_risk`, `summary`
- Owner field (Phase 2): จะเปลี่ยนจาก free-text เป็น auto-fill จาก credential ของผู้ login — ยังไม่ทำ

---

## 8. Connections Data

- มีทั้งหมด 129 คู่ (C001–C129) สร้างด้วย rule-based scoring แล้ว
- **ยังไม่ได้ migrate เข้า Firestore**

---

## 9. Infrastructure Lessons (สำคัญมาก — เคยเสียเวลาดีบักนาน)

- Eventarc Firestore trigger ที่ใช้ wildcard document pattern ต้องใช้ flag `--trigger-event-filters-path-pattern` (ไม่ใช่ `--trigger-event-filters`) — ถ้าใช้ผิด trigger จะโชว์ ACTIVE แต่ไม่ทำงานจริง
- ต้องเปิด `eventarcpublishing.googleapis.com` แยกจาก `eventarc.googleapis.com`
- Firestore service agent ต้องมี role `roles/eventarc.publisher`
- Compute service account ต้องมี role `roles/datastore.user`
- Firestore Security Rules สำหรับ named database `ai-agent-lib` **ต้อง publish ผ่าน named DB dropdown ใน Firebase Console** — ถ้าไป publish ที่ `(default)` จะไม่มีผลใดๆ
- ⛔ **ใน firestore.rules ห้ามอ่าน field ของ doc เดิมด้วย dot notation ถ้า field นั้นอาจไม่มี**
  — `resource.data.someField` บน doc ที่**ไม่มี key นั้น** จะ **raise error** และ error = **deny**
  ต้องใช้ `resource.data.get('someField', <default>)` เสมอ
  **เคสจริง (2026-08-12):** 71 จาก 245 doc (import จาก CSV เก่า) ไม่มี key `deploymentStatus`
  เลย ทุก branch ที่เขียน `!(resource.data.deploymentStatus in [...])` จึง **deny การแก้ไข
  detail/SDLC/approveArea ของ 71 ตัวนั้นกับทุกคนยกเว้น admin** (admin หลุดที่ `isAdmin()` ก่อน)
  อาการที่ผู้ใช้เห็นคือ **"Missing or insufficient permissions" เปล่าๆ ไม่บอกว่า field ไหน**
  → แก้ rules ให้ใช้ `.get()` แล้ว + backfill ด้วย `functions/backfill-deployment-status.cjs`
- Gmail SMTP AUTH ถูกบล็อกโดย Google Workspace org policy ของ `@arise.tech` → แก้โดยใช้ in-app pending approval badge อ่านตรงจาก Firestore (`status == "pending"`) แทนการส่งอีเมล
- ⛔ **"Deploy complete" ของ `firebase deploy --only functions:...` ไม่ได้แปลว่า function เรียกใช้ได้จริง**
  (เคสจริง 2026-12-17) — v2 onCall/onRequest function ต้องมี **Cloud Run invoker binding** (`allUsers` →
  `roles/run.invoker`) แยกเป็นคนละ step จาก deploy โค้ด ถ้า step นี้ fail (เช่น service account ขาด
  `roles/functions.admin`/`roles/run.admin`) deploy log จะพิมพ์ `Failed to set the IAM Policy on the
  Service …`/`Unable to set the invoker …` ชัดเจน **แต่รัน deploy ซ้ำแล้วขึ้น "Successful update
  operation" ก็ยังไม่ได้แปลว่า invoker ถูกตั้งจริง** (เป็นคนละ step กัน — เคยพลาดคิดว่าแก้แล้วเพราะ retry
  รายงานสำเร็จ) → ผลคือ function **ไม่มีใครเรียกได้เลยแม้แต่ user ที่ login ถูกต้อง** client เห็นแค่
  `internal [0]` (Firebase SDK แปลง network-level rejection เป็น error ทั่วไปเพราะไม่มี HTTP response จริง
  ให้แปลเป็น error code) — อาการนี้ **ไม่เกี่ยวกับ domain/role ของผู้ใช้เลย** เป็น infra ล้วนๆ
  - **วิธีตรวจ:** `gcloud run services get-iam-policy <functionNameLowercase> --project wolfy-481609
    --region asia-southeast1 --format="value(bindings)"` — ถ้าว่างเปล่า = ไม่มีใครเรียกได้
  - **วิธีแก้:** `gcloud run services add-iam-policy-binding <fn> --project=wolfy-481609
    --region=asia-southeast1 --member="allUsers" --role="roles/run.invoker"` (ไม่ต้อง redeploy)
  - **วิธี sanity check หลัง deploy functions ที่สร้างใหม่ทุกครั้ง:** ลอง `curl -X POST
    https://asia-southeast1-wolfy-481609.cloudfunctions.net/<FunctionName> -d '{"data":{}}'` — ถ้าได้
    `{"error":{"message":"Sign-in required.","status":"UNAUTHENTICATED"}}` กลับมา = invoker ตั้งถูกแล้ว
    (เข้าถึงโค้ดจริง); ถ้าได้ 401 เปล่าไม่มี JSON body หรือ log ขึ้น `Empty Authorization header value` =
    invoker ยังไม่ได้ตั้ง · ตัวอย่าง scheduler-only function (เช่น `mcpTokenExpiryAlerts`) **ไม่ควรมี
    `allUsers`** — ของนั้น invoker ที่ถูกต้องคือ compute service account เท่านั้น อย่าไปเปิดสาธารณะ

---

## 10. งานที่ค้างอยู่ (On the Horizon — อัปเดต 2026-08-05)

### เฝ้าดู (ไม่ใช่งานสร้าง)
1. **เฝ้าดู `/metrics/chat-YYYY-MM-DD`** — สัญญาณเตือนล่วงหน้า 2 ตัว **คนละสาเหตุกัน อย่าสับสน**
   - `answer_notFound` พุ่ง → **ปัญหา retrieval** (หาไม่เจอ) หรือไลบรารีขาดของจริงๆ
     ไล่ต่อด้วย `node functions/calibrate.cjs`
   - `tool_query_library` ชนะคำถามความสามารถ → **ปัญหา tool routing** โมเดลเลือก tool ผิด
     ❗ ไม่ใช่ปัญหา embedding — ไปแก้ `capability_search` จะแก้ผิดจุด ต้องไปดูคำอธิบาย tool
     ใน `functions/chatPrompt.js` แล้วรัน `regression.cjs` (มีเคสดักเรื่องนี้อยู่)
2. ~~รัน `flag-internal.cjs` เป็นระยะ~~ — **ไม่จำเป็นแล้ว** ตั้งแต่ 2026-08-11
   ของใหม่ถูกติดธงอัตโนมัติตอน submit (ดูข้อ 22) · สคริปต์เหลือไว้ backfill/ตรวจย้อนหลังเท่านั้น

### ยังไม่ตัดสินใจ
3. **กติกาว่าอะไรควร/ไม่ควรอยู่ในไลบรารี** — ปัญหาคุณภาพข้อมูลที่เจอรอบนี้แก้ปลายเหตุด้วย
   `internalTool` flag ไปแล้ว แต่ต้นเหตุคือไม่มีเกณฑ์ตอนอนุมัติ ควรคุยกันเป็นนโยบาย
3b. **3 ไฟล์ `.md` ที่ยัง `customerFacing=true`** (ดูข้อ 22 ท้ายหัวข้อ) — แก้ได้ด้วยสคริปต์สั้นๆ
   ยังไม่ทำเพราะผู้ใช้ยังไม่ตัดสินใจ
3c. **`agent.useCase` เก็บเป็นชื่อ ไม่ใช่ UC id** (ดูข้อ 21) — ต้นตอของปัญหาชื่อซ้ำ
   ถ้าจะแก้จริงเป็น schema change กระทบ SDLC tab / Dashboard / chat / ฟอร์ม
4. **Rename Firebase web app registration** จาก `test-auth` → `ai-agent-library`
   (เป็นแค่ชื่อเรียก ไม่กระทบ App ID/API key ไม่ต้อง redeploy — ทำเมื่อไหร่ก็ได้)
5. Setup backup admin account (deferred — accepted risk)

### ❌ Cut แล้ว = ตัดสินใจจบแล้วว่า "ไม่ทำ" — อย่าเสนอซ้ำ
> ⚠️ กลุ่มนี้ **ต่างจาก "พักไว้" ด้านล่างคนละเรื่อง** อย่าเอามารวมกัน
> ของในกลุ่มนี้ปิดถาวร · ของใน "พักไว้" **ยังเปิดอยู่และต้องกลับมาคุย**
- Migrate Connections 129 คู่เข้า Firestore
- Firebase Auth UID backfill ที่เหลือ
- เปลี่ยน Owner field เป็น auto-fill จาก credential
- (ทั้ง 3 ข้อดู memory `backlog_decisions_20260704`)

### ⏸️ พักไว้ = ยังไม่จบ ต้องกลับมาคุยต่อ (❗ไม่ใช่ Cut)
- **GitLab skill integration** + ข้อกำหนดจากทีม security ว่า `wolfy-481609` ควรเป็น sandbox
  เท่านั้น — ผู้ใช้สั่งเองว่า **"พักเรื่องนี้ไว้ก่อน จนกว่าจะได้ข้อสรุปเพิ่มเติม"** (2026-07-30)
  → **งานนี้ยังค้างอยู่จริง** ถ้าผู้ใช้ถามว่ามีอะไรค้าง ต้องรวมข้อนี้ด้วย และห้ามรายงานว่าถูก cut

---

## 11. Deploy Workflow (Local direct — เลิกใช้ Cloud Shell แล้ว 2026-07-22)

**เปลี่ยนวิธีแล้ว (2026-07-22):** deploy ตรงจาก local Mac ได้เลย ไม่ต้อง upload เข้า Cloud Shell อีก
- `npx firebase-tools` รันได้บนเครื่องนี้ (ไม่ต้องติดตั้ง global → เลี่ยง admin lock ที่เคยเป็นเหตุผลให้ต้องใช้ Cloud Shell) — firebase CLI login เป็น `tinnapat.p@arise.tech` อยู่แล้ว
- Source เดียวคือ **local + git** (`origin = github.com/ARS-AI-lib/ai-agent-library`, branch `main`) — Cloud Shell เลิกใช้ (local == deployed == origin/main ยืนยันด้วย diff แล้ว 2026-07-22)
- **Deploy hosting:** `npm run build` → `npx firebase-tools deploy --only hosting --project wolfy-481609` (deploy targets `main`=site `wolfy-481609` + `pretty`=site `wolfy-ai-library` ตาม `.firebaserc`)
- แนะนำ deploy preview channel ก่อน promote เมื่ออยากชัวร์: `npx firebase-tools hosting:channel:deploy <name> --project wolfy-481609` (ได้ URL ชั่วคราว ไม่แตะ live) แล้วค่อย deploy จริง
- เปลี่ยนแค่รูป/asset ใน `public/` โดยชื่อไฟล์เดิม ก็ต้อง rebuild + deploy hosting ใหม่เสมอ (CDN cache ตามชื่อไฟล์)

**📅 Upcoming platform dates (Google notices; no action needed yet):**
- **2027-03-28 — Cloud Build release channels:** the default for worker VMs becomes `regular` (Docker/Debian on the build host update faster).
  - We have no cloudbuild.yaml or Dockerfile. Cloud Build is used only behind the scenes by `firebase deploy --only functions:…` (Google's standard buildpacks), and Firebase Functions has no setting to choose a channel.
  - **After that date, watch the first functions deploy.** If you get `Build failed`, investigate. The old function keeps running until the new deploy succeeds, so users see no outage. Hosting is unaffected (Vite builds locally).
- **2027-03-31 — gemini-2.5-flash shuts down (asia-southeast1):** we already moved to `gemini-3.5-flash` on 2026-09-25 (see §7), so nothing is pending.

**⚠️ กฎเหล็ก — โปรเจกต์ `wolfy-481609` แชร์กับแอป Portfolio:** ทั้ง 2 แอปอยู่ GCP project เดียวกัน
- **ห้ามรัน `firebase deploy` เปล่าๆ หรือ `--only functions` เปล่าๆ เด็ดขาด**
  **ตัวเลขจริง (ยืนยันด้วย `npx firebase-tools functions:list` เมื่อ 2026-08-20 (นับใหม่รอบบ่าย)):**
  deploy อยู่จริง **15 ตัว** · `functions/index.js` ใน local มี **11 ตัว**
  (ตัวเลข 14 ที่เคยเขียนไว้ **ผิดตั้งแต่ตอนเขียน** — นับซ้ำอีกครั้ง 2026-08-20 ได้ 15)
  | | ชื่อ |
  |---|---|
  | AI Lib — มีใน local | `analyzeDuplicate`, `chatLibrary`, `embedQuery`, `reindexAgentVectors`, `recordAgentEvent`, `submitRating`, `attachEndpointFile`, `getEndpointFile`, `markAgentReady`, `decideRenameRequest`, `notifyEvent` |
  | AI Lib — **ไม่มีใน local** | `send-approval-email` (legacy zombie — ดูข้อ 26) |
  | **Portfolio (คนละ repo!)** | `files`, `logProjectActivity`, `logTaskActivity` |
  ⚠️ **ตารางนี้เพี้ยนมาแล้ว 3 รอบใน 2 สัปดาห์** (แก้ 2026-08-18 แล้วเพี้ยนอีก 2 ครั้งจากการเพิ่ม
  function ใหม่) → **ห้ามเชื่อตัวเลขในตารางนี้ ให้รัน `functions:list` ทุกครั้งก่อนแตะ functions**
  → unscoped deploy จะเสนอ **ลบ 4 ตัวที่ไม่มีใน local รวมของ Portfolio ทั้งหมด**
  **เวลาแก้ functions ให้ scope เฉพาะตัวที่แก้จริงเสมอ** เช่น
  `--only functions:analyzeDuplicate` · เพิ่ม function ใหม่ก็ scope เฉพาะตัวใหม่
  ⚠️ เอกสารเดิมเขียนว่า "6 ตัว / local 2 ตัว" ซึ่ง**ผิดทั้งคู่** — แก้แล้ว 2026-08-18
  ทุกครั้งที่จะแตะ functions **ให้รัน `functions:list` เช็คก่อน** อย่าเชื่อตัวเลขในเอกสาร
  (2026-10-09: `functions/index.js` มี onCall **17 ตัว** + trigger/schedule/task 4 ตัว — ตารางข้างบนเก่าแล้ว)
- Hosting ปลอดภัยโดยธรรมชาติ (target-isolated ต่อ repo `.firebaserc` — ไม่แตะ site `wolfy-portfolio`)
- **Firestore rules ยัง publish ผ่าน Console** (named DB dropdown `ai-agent-lib`) เหมือนเดิม — `firebase.json` ไม่มี firestore block (ตั้งใจ)
- Deploy เป็น production เสมอ → ขอ confirm ก่อนทุกครั้ง; Firebase เก็บ release เดิมให้ rollback ได้ (Console → Hosting → release history)
  - 🔒 **กฎถาวร (ผู้ใช้ล็อก 2026-10-29):** Claude ต้อง **หยุดถามก่อน deploy production ทุกครั้ง** แม้รันอยู่ในโหมด `bypassPermissions` (โหมดนั้นไม่มีกล่องอนุมัติ และ `ask[]` อาจถูกข้าม → เป็นวินัยของ Claude ไม่ใช่กลไกบังคับ) · ดู `docs/SETUP-AUTONOMY.md` §6 ข้อ 5
  - 🔧 **ใน session ของ Claude ให้ใช้ binary `firebase` (global `~/.local/bin/firebase`) แทน `npx firebase-tools`** — `npx` ต้องยิง `registry.npmjs.org` ก่อนแล้วโดน sandbox deny (วัด 2026-10-29)
  - 🔧 push/deploy ยังต้องรันจาก Terminal ของผู้ใช้ (sandbox เป็น managed policy) — Claude เตรียมคำสั่งให้ได้ แต่รันเองไม่ได้

---

## 12. แนวทางการทำงานร่วมกัน (Working Preferences)

- สื่อสารหลักเป็นภาษาไทย
- ก่อน implement งานสำคัญ ให้คุย design decision ก่อน โดยเสนอเป็นตัวเลือกแบบ multiple-choice
- ผู้ใช้จับ logic bug ได้แม่นมาก ต้องอธิบายเหตุผลประกอบโค้ดเสมอ ไม่ใช่ส่งโค้ดเฉยๆ
- ถ้า component พังทั้งระบบ ชอบให้ rewrite ใหม่ทั้งไฟล์มากกว่า patch ทีละจุด
- หากแก้ปัญหาเดิมซ้ำหลายครั้งจะหงุดหงิด — ถ้าไฟล์/ขอบเขตงานใดอยู่นอก scope ให้บอกตรงๆ ทันที

---

## 13. Key Files Reference

| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/tier.js` | `getType()` — logic จัดกลุ่ม Tier |
| `src/lib/agentUtils.js` | `relationshipLabel()`, `extractProcessId`, `agentProcessIds`, `pairedSubSkills()`, `isPairedSubSkill()`, `sameSubmitter()` |
| `src/lib/status.js` | `ST_DEF`, `ST_ORDER`, `progressBucket()` — status bucket definitions (td/ip/pilot/ru — ไม่มี ns แล้ว) |
| `src/lib/timeline.js` | `TL_ST`, `timelineStatus()` — forecast colors/labels สำหรับ Timeline page |
| `src/components/SDLCTab.jsx` | หน้า SDLC Tracker — implement ครบแล้ว |
| `src/components/DashboardTab.jsx` / `DashboardTab.css` | Dashboard tab v1 (2026-07-07) — ดูข้อ 14 |
| `src/components/TimelinePage.jsx` | SDLC Timeline Gantt (Canvas-based) — access-gated ผ่าน `/config/timeline` |
| `src/components/TagMultiSelect.jsx` | Combobox tag-input ที่ free-add ได้ + persist ไป `/config/schema.relatedRole` |
| `src/components/ComboInput.jsx` | Text input + suggestion dropdown รองรับ `readOnly` prop (ใช้กับ Reusable) |
| `SDLCTab.css` / `theme.css` | สไตล์ — ระวัง class ชนกัน (ดูข้อ 6) |
| `functions/index.js` | Cloud Functions: `analyzeDuplicate` (pre-reg + `tech_stack_hint`) + `chatLibrary` (ALPHA chat) |
| `src/lib/skills.js` | Client-side skill registry ที่ ALPHA chat เรียกใช้ |
| `src/lib/chatGuardrails.js` | Client-side blocklist ก่อนถึง Vertex |
| `src/components/ChatAssistant.jsx` / `ChatAssistant.css` | Floating chat UI ของ ALPHA (drag-resize ได้) |
| `src/hooks/useConfigSchema.js` | `addRelatedRoles()` — grow-only write ไป `/config/schema` |
| `src/App.jsx` | รวม `LoginScreen`, mount `ChatAssistant`, cascade `isPairedSubSkill` ไปยัง `EditAgentModal` |
| `firestore.rules` | Security rules — ต้อง publish ผ่าน Firebase Console (named DB dropdown) เท่านั้น |
| `backfill-owner-creator-v2.cjs` | สคริปต์ backfill owner/creator |
| `sdlc-migrate.cjs` | สคริปต์ migrate SDLC catalog เข้า Firestore |
| **— เพิ่ม ส.ค. 2026 (ดูข้อ 18) —** | |
| `functions/embedText.js` | **single source of truth ของ embedding** — model/มิติ/ความละเอียด/รูปแบบข้อความ · แก้ตรงนี้แล้ว index ถูก rebuild อัตโนมัติผ่าน `contentHash` |
| `functions/chatPrompt.js` | `CHAT_SYSTEM_PROMPT` + `TOOL_DECLARATIONS` — แยกออกมาเพื่อให้ `regression.cjs` เทสของจริง ไม่ใช่สำเนา |
| `functions/regression.cjs` | **รันก่อน deploy แชททุกครั้ง** — 12 เคส ครอบโหมด B ด้วย |
| `functions/bootstrap-vectors.cjs` | สร้าง/อัปเดต index ทั้งชุด (dry-run ถ้าไม่ใส่ `--apply`) |
| `functions/flag-internal.cjs` | ติด `internalTool` ให้ไฟล์ `*.md` + tool ของ ALPHA เอง เพื่อกดอันดับ |
| `functions/calibrate.cjs` / `verify-dup.cjs` | เทียบ embeddings vs lexical บนข้อมูลจริง |
| `src/lib/reindex.js` | `reindexAgent()` fire-and-forget หลัง save + `rebuildAllVectors()` สำหรับปุ่ม admin |
| `docs/memory/` | **ต้นฉบับถาวรของ memory** — แก้แล้วต้อง copy กลับมา commit (ดูข้อ 19) |
| **— Approve Area / data quality (ดูข้อ 20-22) —** | |
| `src/lib/approveAreas.js` | ⭐ **single source of truth ของ Approve Area** — `AREA_ORDER` (16), `agentApproveAreas()` fallback chain 7 ชั้น · **ห้าม inline logic ที่อื่น** |
| `src/lib/internalTool.js` | ⭐ **กฎ `internalTool` ที่เดียว** — `isInternalToolName()` ใช้ร่วมกันระหว่าง client กับ `flag-internal.cjs` |
| `functions/backfill-approve-area.cjs` | backfill `approveArea` ครั้งแรก · มี `loadEsm()` เป็น pattern ต้นแบบให้สคริปต์อื่นโหลดโมดูล client จริง |
| `functions/seed-approve-area-schema.cjs` | เขียน `/config/schema.approveArea` จาก `AREA_ORDER` (รันซ้ำได้เมื่อ area เปลี่ยน) |
| `functions/dedupe-usecases.cjs` | ลบ use case ชื่อซ้ำ (ทำไปแล้ว 106→82 ดูข้อ 21) |
| `functions/repair-orphan-usecases.cjs` | ซ่อม 3 agent ที่ useCase หลุด process หลัง dedupe |
| `functions/fix-scope-misclass.cjs` | แก้ agent ที่ติด `customerFacing` ผิด (ดูข้อ 20 ท้ายหัวข้อ) |
| `functions/split-*.cjs` / `realign-categories.cjs` / `clear-stale-approve-areas.cjs` | migration รายรอบของ taxonomy — เก็บไว้อ้างอิงประวัติ |

---

## 14. Dashboard Tab (v1 — ตัดสินใจครบ + implement แล้ว 2026-07-07)

grilling session เคาะทุกข้อที่เคยค้าง:
- **ตำแหน่ง:** แท็บใหม่ "Dashboard" ใน Agent Library (`activeTab === 'dash'`) — ไม่ใช่ Portfolio app
- **ผู้ชม:** ผู้บริหาร (primary) + ทีม operation; **สิทธิ์:** role `staff/approver/committee/admin` เห็นอัตโนมัติ + allowlist `/config/dashboard.viewers[]` (pattern เดียวกับ Timeline; rules ครอบด้วย `/config/{id}` เดิมอยู่แล้ว ไม่ต้องแก้ rules)
- **ข้อมูล:** real-time (`useApprovedAgents` onSnapshot) — v1 ใช้เฉพาะข้อมูลที่มีจริง; **Adoption rate / Satisfaction rate ตัดออก** รอ marketplace integration ในอนาคต
- **Widgets:** KPI row (Total/RU/In Dev/Avg progress/Launch 90 วัน) · Delay/At-risk board (reuse `timelineStatus()` + axis เดียวกับ Timeline เพื่อให้ตัวเลขตรงกัน, คลิกเปิด AgentDetailModal) · SDLC Coverage gap map (`agentProcessIds()` join `sdlcProcesses`, process count 0 = gap สีแดง) · Status/Tier/Reusable distribution bars · Owner workload
- **Charts:** pure CSS/SVG — ไม่เพิ่ม chart dependency; สีดึงจาก `ST_DEF`/`TIER_DEF`/`TL_ST`
- ไฟล์: `src/components/DashboardTab.jsx` + `src/styles/DashboardTab.css` (prefix `.dash-`)

---

## 15. Chat Assistant "ALPHA" (v1 — Shipped 2026-07-02)

> **Thought signatures (Gemini 3, 2026-09-25):** `chatLibrary` returns `modelParts` (the functionCall parts + `thoughtSignature`), and `ChatAssistant.jsx` must put them back into `toolResults` unchanged. If they're missing, `buildChatContents()` inserts `skip_thought_signature_validator`. A functionCall without a signature gets a 400 (tested). Chat thinking = LOW (regression 17/17 and 16/17, compared with 2.5 dynamic 14/17 and 17/17). A/B: `REG_MODEL=… REG_THINK=… node functions/regression.cjs`

**Persona:** ชื่อ ALPHA, บุคลิกผู้ชาย พูดไทย ลงท้าย "ครับ" เท่านั้น, **ห้ามเอ่ยชื่อองค์กร/บริษัทในเครือเด็ดขาด** (แก้จากที่เคย mention Krungthai Group ไปแล้ว)

**Architecture:** Client-mediated function-calling — Cloud Function `chatLibrary` (`functions/index.js`) ตัดสินใจแค่ว่าจะเรียก tool ไหนหรือตอบข้อความสุดท้าย ตัว client (`src/components/ChatAssistant.jsx`) เป็นคนรัน tool จริงจาก `src/lib/skills.js` แล้วส่งผลกลับไป วนได้สูงสุด 3 รอบต่อ 1 คำถาม (`MAX_LOOP`)

**Tools:** `query_library`, `query_sdlc` (มี `withAgentCounts`/`onlyGaps` สำหรับวิเคราะห์ coverage gap), `capability_search` (semantic, ต้องส่งกลับให้ LLM เรียบเรียงเอง), `get_agent_detail`, `connection_suggest` — ผลลัพธ์บาง tool (`TEMPLATE_TOOLS`) ตอบด้วย template ภาษาไทย local โดยไม่ยิง Vertex ซ้ำ (ประหยัด cost)

**Guardrails:**
- Client-side blocklist ก่อนถึง Vertex เลย: `src/lib/chatGuardrails.js` (jailbreak, fake-admin, คำหยาบ)
- System prompt ฝั่ง server ปฏิเสธคำถามนอกขอบเขต/PII/คำแนะนำการเงิน-กฎหมาย-การแพทย์/action ที่เกิน read-only
- Read-only เสมอ — ไม่มี write ใดๆ จาก chat แม้ผู้ใช้จะอ้างว่าเป็น admin
- Session-only, ไม่เก็บ transcript ลง Firestore (ปิดหน้าต่าง = ล้างประวัติทันที)

**บั๊กที่เจอและแก้แล้วรอบแรก (2026-07-02) — เฝ้าดูซ้ำอีกครั้งหลัง deploy:**
1. AI ตอบ "ขอตรวจสอบข้อมูลให้สักครู่" แล้วหยุดโดยไม่เรียก tool จริง → เพิ่มกฎห้ามเด็ดขาดใน system prompt ว่าต้องเรียก tool ทันทีถ้าจะพูดว่ากำลังตรวจสอบ
2. `capability_search` เอา agent ที่ไม่เกี่ยวข้องกับคำถามจริงๆ (เช่น project-management skill) มาอ้างว่าตอบโจทย์ธุรกิจสินเชื่อ → เพิ่มกฎห้าม force-fit ผลลัพธ์ที่ไม่ตรงโดเมนจริง ต้องตอบตรงๆ ว่าไม่พบแทน

---

## 16. Sign-in Screen & Branding UI (Shipped 2026-07-02)

- **Logo:** "Wolfy" (หมาป่า outline สีฟ้า, PNG RGBA โปร่งใส) — เก็บที่ `agent-library/public/wolfy-logo.png` (ใช้กับ sign-in footer/Nav) และ `agent-library/public/wolfy-chat.png` (ใช้กับปุ่ม chat โดยเฉพาะ ขนาดต้นฉบับ 250×250)
- **Sign-in screen** (`LoginScreen` ใน `App.jsx`): พื้นหลังลาย network/circuit จางๆ (SVG data-URI inline ใน `theme.css`, opacity .05), ปุ่ม Google sign-in มี G-logo 4 สีมาตรฐาน, footer fixed ล่างสุด **เฉพาะหน้า sign-in** (Copyright ซ้าย, "Powered by Wolfy" + โลโก้ขวา)
- **Nav bar:** subtitle = "Powered by Wolfy" (`Nav.jsx`); Timeline ใน menu เปิดใน **same tab** (ไม่ใช่ new tab)
- **Chat button (Ask ALPHA):** 38px height, logo 35px, font 11.5px, pill shape, `var(--accent)` — ยุบเป็น circle ✕ ตอน panel เปิด; panel เริ่มที่ `bottom: 68px` (ชิดปุ่ม)
- **Domain spelling:** ยืนยันแล้วว่า `@infinitaskt.com` คือสะกดที่ถูกต้องจริง

---

## 17. Feature Batch (2026-07-06 — Shipped)

### Status Legend Overhaul
- **ลบ "Not Start" ออกทั้งหมด** — `ST_ORDER = ['td', 'ip', 'pilot', 'ru']`
- **To Do** รับสี Not Start เดิม (grey: `#6b7280`/`#9ca3af`)
- **Pilot** รับสีน้ำเงิน To Do เดิม (`#3d5a8e`/`#4a6fa5`) — สีมะกอกเดิม retired
- 0% agent → bucket = `'td'` (ไม่ใช่ `'ns'` แล้ว)
- `developmentPhase` default ใน PreRegModal เปลี่ยนจาก `'Not Start'` → `'To Do'`
- มีผลกับทุกส่วน: Library cards, SDLC tab, Adoption, Timeline, StatusLegend

### SDLC Timeline Page
- Canvas-based Gantt, access-gated ผ่าน Firestore `/config/timeline.viewers[]`
- Admin bypass: admin เห็น timeline เสมอโดยไม่ต้องอยู่ใน viewers list
- Nav bar เหมือน Library (IBM Plex Sans Thai Looped, accent colors)
- "← Back to Library" ใช้ `window.location.href = '/'` (same tab, ไม่ปิด window)
- Multi-agent dot → **list popup ก่อน** (Tier badge, scope icon, progress) → กดรายการ → detail modal
- **On track = olive green** (`#8ea82a`/`#f4f6e5`/`#5a6b1c`); Pilot = blue — แยกสองสีชัดเจน

### Chat: Resize + Expansion
- **Drag resize:** handle ที่ขอบซ้าย panel, width only, min 340px max 640px, persist `localStorage`
- **Integration/tech-stack Q&A:** ALPHA ตอบเรื่อง "ต่อกับ agent ไหน" (grounded กับ connection data) + best-practice tech stack (REST/webhook/MQ เท่านั้น — ห้ามกุ endpoint)
- `tech_stack_hint` ใน `analyzeDuplicate`: แสดงใต้ integration_suggestions ใน PreRegModal; ซ่อนถ้าไม่มี integration_suggestions

### Staff Role
- `ROLES = ['user', 'staff', 'approver', 'committee', 'admin']`
- Staff export All Data ได้ (Approved + Pending + Rejected) เหมือน admin/committee
- ไม่มีสิทธิ์ approve/user-mgmt
- Firestore rules: `isKnownUser()` รวม `'staff'` แล้ว
- ⚠️ **อัปเดต 2026-08-11 — staff ได้สิทธิ์เพิ่ม 2 อย่าง** (บรรทัด "ไม่มีสิทธิ์ edit" เดิมจึงคลาดเคลื่อน):
  - **แก้ field `approveArea` ได้** (admin + staff เท่านั้น) — `canEditApproveArea()` ดูข้อ 20
  - **Archive/Unarchive ได้เฉพาะ agent ที่อยู่ใน Approve Area ของตัวเอง** — `staffAreaMatch`

### TagMultiSelect (Custom Related Role)
- `src/components/TagMultiSelect.jsx` — combobox tag-input แทน MultiSelect สำหรับ Related Role
- Free-add role ใหม่ได้, split `,`/`/`, dedup case-insensitive, backspace ลบ tag สุดท้าย
- Persist ทันทีไป `/config/schema.relatedRole` ผ่าน `useConfigSchema.addRelatedRoles()`
- Firestore rules: grow-only rule สำหรับ `/config/schema` — known user เพิ่ม relatedRole ได้ (superset, ลบไม่ได้)

### Paired Sub-Skill Lock & Cascade
- **Pairing signal:** `sameSubmitter(a, b)` — `createdBy` ตรง **หรือ** `creator` (display name) ตรง (OR, ไม่ใช่ AND exclusive) เพราะสอง doc อาจถูกสร้างคนละ session → createdBy ต่างกันได้
- Sub-skill ที่ lock: ซ่อนปุ่ม update-progress + deploy-request (AgentDetailModal), ซ่อน progress/launch inputs (EditAgentModal), แสดงข้อความ "Status และ Progress ของ Skill นี้จะปรับตาม Agent หลัก"
- **Cascade จาก parent:** progress + launchDate + developmentPhase → `pairedSubSkills()` ทุกครั้งที่ handleSave
- **Deploy request cascade:** handleRequestDeploy → sub-skills ถูกตั้งเป็น `requested`/`devProgress=95` ด้วย
- **Deploy decision cascade:** `decideDeploy()` ใน PendingApprovalModal → cascade ไป sub-skills ที่อยู่ใน state `requested`
- **Queue de-dup:** `isPairedSubSkill` filter ออกจาก deploy queue + pending badge count
- **ไม่ต้องแก้ firestore.rules** — cascade write ผ่าน rule เดิมเพราะ sub-skill มี `createdBy` เดียวกับ parent (หรือผ่าน creator fallback ฝั่ง client เท่านั้น — Firestore rule ยังเช็ค `createdBy` ปกติ)

### Form UI Fixes (2026-07-06)
- `<select>` สำหรับ **Reusable** และ **Use Case** ถูกแทนด้วย `ComboInput` (design ตรงกับ Owner field)
  - Reusable: `readOnly={true}` (กดเลือกเท่านั้น, ไม่พิมพ์เอง)
  - Use Case: พิมพ์กรองได้
- Placeholder color: สีเทา (`var(--mu2)`) สม่ำเสมอทุก field ใน `.fg` (input/textarea/tms-input/ms-btn)
- `.fg .combo-wrap input { width: 100%; height: 36px }` — ป้องกัน input หดเมื่อ parent เป็น `display:block`
- `.fg .ms-btn { height: 36px; display:flex; align-items:center }` — สูงเท่า tms-box
- `.fg .tms-box { padding: 3px 8px }` + `.fg .tms-input { height:28px }` — ป้องกัน browser UA stylesheet ทำ input สูงกว่า ms-btn

### Pending Approval Modal
- Deploy Request: ชื่อ agent เป็น underline dotted กดเปิด AgentDetailModal ได้
- Deploy Request: แสดง "Launch: DD Mon YY" ถ้า `launchDate` มีค่า
- "รายการ" → "items" ในทุก modal


---

## 18. Semantic Search & Chat Re-architecture (Shipped 2026-08-04)

### ทำไมต้องรื้อ
`capability_search` เดิม **ไม่เคยเป็น semantic search** — มันคือการจับ substring ระดับตัวอักษร
(character trigram) ผลคือคำถามไทยหา field ภาษาอังกฤษไม่เจอ วัดจากไลบรารีจริง 244 รายการ:

| query | เดิม | หลังแก้ |
|---|---|---|
| `เทสเคส` | **0 รายการ** | TC Writer, TCM Masker, Test Designer |
| `เขียนเทสเคส` | ผ่านเกณฑ์ 37 ตัว · อันดับ 1 = `query_library` | ของถูกอยู่อันดับ 1-5 |
| `design system` | ผ่านเกณฑ์ 71 ตัว | Figma Apply Design System, Design System Builder |
| `debug bug` | Design Audit (UAT) ❌ | **RCA Fix Assistant** (คำอธิบายไม่มีคำว่า debug/bug เลย) |

**บทเรียน:** ที่ผ่านมาไล่แก้ *precision* (ของเกินเข้ามา) ทีละเคสด้วย stopwords/cutoff/prompt rules
ขณะที่ *recall* (ของถูกหายไป) พังเงียบอยู่ตลอด — **recall ที่พังกู้คืนด้วย prompt ไม่ได้**

### สถาปัตยกรรม
- **Model: `text-multilingual-embedding-002` @ 256 มิติ** — ไม่ใช่ `gemini-embedding-001`
  (ตัวหลัง native 3072 มิติ ย่อเหลือ 256 แล้วคะแนนกระจุก แยกของดีจากของมั่วไม่ออก)
- **Vector อยู่ที่ `/agentVectors/{agentId}`** โหลดตอนเปิดแชท (pattern เดียวกับ SDLC catalog)
  → cosine คำนวณใน `skills.js` ทำให้ business logic (tier/readiness/archive) **อยู่ที่เดียว**
  ไม่ต้องก๊อปไป server (กัน drift แบบเดียวกับกฎ `normalizeProgress`)
- **ปัดทศนิยม 4 ตำแหน่ง** (`EMBED_PRECISION`) → payload 1.26MB → **0.45MB** โดยอันดับไม่เปลี่ยนเลย
  (3 ตำแหน่งเริ่มเพี้ยน) ค่านี้ถูกใส่ใน `contentHash` ด้วย → เปลี่ยนเมื่อไหร่ index ถูก rebuild อัตโนมัติ
- **Hybrid เสมอ ไม่ใช่แทนที่** — union กับการค้นแบบเดิม ทำให้ recall **แย่ลงไม่ได้ในเชิงคณิตศาสตร์**
- ⛔ **ห้ามตั้ง score floor เพื่อบอกว่า "ไม่พบ"** — วัดแล้วคำถามหลอกได้ 0.687 ขณะที่คำถามจริงได้ 0.621
  cosine แยกไม่ออก การตัดสินว่าไม่พบเป็นหน้าที่ของ LLM เท่านั้น
- ⛔ **ห้ามใช้ Eventarc trigger** สำหรับ index (ดู §9) — ใช้ callable + hash check + ปุ่ม admin

### กฎการแสดงผล (สำคัญ)
**layout ไม่อยู่ใน prompt** — LLM ส่งมาแค่ `@@ ชื่อ | เหตุผล` (agent) กับ `## หัวข้อ | รายละเอียด` (SDLC)
แล้ว **client วาดเอง**จากข้อมูลจริง (status pill, ไอคอนลิงก์, การจัดกลุ่ม)
เหตุผล: โมเดลจัดรูปแบบไม่เหมือนเดิมทุกครั้งโดยธรรมชาติ — เคยเกิดหัวข้อ "Ready to Use:"
แต่ข้างในติดดาว (pilot) ขัดกันเอง การวาดจาก data ทำให้บั๊กประเภทนี้**เกิดไม่ได้เชิงโครงสร้าง**

### กฎอื่นที่ต้องรู้
- `intent: "usable_now" | "all"` **บังคับใน code ไม่ใช่ prompt** (prompt เคยห้ามแล้วโมเดลยัง list ของ in_dev มา 7 ตัว)
- **`type` filter ของ query_library ต้องระวัง** — คำว่า "Agent" ในภาษาพูดแปลว่า "เครื่องมือ AI" ไม่ใช่หมวด
  เคยทำให้ `"process 1.2 มี Agent 2 ตัวอะไรบ้าง"` ตอบ "ไม่พบ" ทั้งที่มีจริง (ของจริงเป็น Skill ทั้งคู่)
- **query ต้องขยายความ ไม่ใช่ keyword สั้น** — วัดแล้ว query ยาวดัน `fe-dev` จาก #72 → #11
- **`internalTool: true`** ใช้กดอันดับไฟล์ภายใน (`*.md`) + tool ของ ALPHA เอง ที่เคยชนะ agent จริง
  รันซ้ำได้ด้วย `node functions/flag-internal.cjs` (⚠️ `owner === 'Wolfy'` ใช้เป็นกฎไม่ได้ — โดน agent จริงด้วย)

### ต้องรันก่อน deploy แชททุกครั้ง
```bash
node functions/regression.cjs     # 12 เคส รวมโหมด B (Agile/SDLC/ขอไอเดีย)
```
ใช้ prompt จริงจาก `functions/chatPrompt.js` (ไม่ใช่สำเนา) → prompt เปลี่ยนแล้วพังจะรู้ทันที

---

## 19. ย้ายเครื่องทำงาน (Machine Migration)

> 👉 **คู่มือทีละขั้นฉบับเต็ม (อัปเดต 2026-10-06): [`docs/MOVE-TO-NEW-MACHINE.md`](docs/MOVE-TO-NEW-MACHINE.md)** — ใช้ไฟล์นั้นเป็นหลัก ส่วนนี้เป็นสรุปเดิม

### สิ่งที่ git พาไปให้ **ไม่ได้** — ต้องจัดการมือทุกครั้ง
| ของ | วิธี |
|---|---|
| `.env.local` | ⚠️ **Vite ฝังค่าตอน build** — ไม่มีไฟล์นี้ build แล้ว **login ไม่ได้** และถ้าเผลอ deploy จะทำ production พัง · สร้างใหม่จาก Firebase Console → Project settings → Web app config |
| firebase login | `npx firebase-tools login` |
| gcloud ADC | `gcloud auth application-default login` |
| ประวัติแชท | **ต่อข้ามเครื่องไม่ได้** — ความรู้ส่งต่อผ่านไฟล์นี้ + `docs/memory/` เท่านั้น |

### Memory restore (จำเป็น — memory ไม่โหลดเองจาก repo)
Claude Code อ่าน memory จาก `~/.claude/projects/<key>/memory/` โดย `<key>` = path ของ cwd
แทน `/` ด้วย `-` เช่น `/Users/xxx/work/ai-agent-library` → `-Users-xxx-work-ai-agent-library`
→ **เครื่องใหม่ key จะเปลี่ยนเสมอ** เพราะ username/path ต่างกัน

```bash
cp docs/memory/*.md ~/.claude/projects/<key ใหม่>/memory/
```
`docs/memory/` ใน repo คือ **ต้นฉบับถาวร** — แก้ memory แล้วอย่าลืม copy กลับมา commit

### เครื่องที่ติด admin lock
- ✅ `npm install`, `npx firebase-tools` (deploy ทั้งหมด) — **ไม่ต้องใช้ admin** เขียนลง `~/.npm` + project dir
- ⚠️ `gcloud` — ติดตั้งลง home directory ได้ (ดาวน์โหลด tarball แล้ว `./install.sh` ชี้ install dir ที่ `$HOME`)
  ถ้าองค์กรบล็อก ให้ใช้ Cloud Shell เฉพาะสคริปต์ที่ต้องใช้ ADC
- **สคริปต์ที่ต้องมี ADC:** `bootstrap-vectors.cjs`, `calibrate.cjs`, `regression.cjs`,
  `flag-internal.cjs`, `verify-dup.cjs` — **งาน deploy ปกติไม่ต้องใช้**

### Verification หลังย้าย (ทำให้ครบก่อนล้างเครื่องเก่า)
```bash
git log -1                                    # เห็น commit ล่าสุดจริง
npm run build                                 # พิสูจน์ว่า .env.local + deps ครบ
git rev-list --left-right --count origin/main...HEAD   # ต้องได้ 0 0 ก่อน deploy ใดๆ
node functions/regression.cjs                 # ผ่าน 12/12 (ต้องมี ADC)
node functions/bootstrap-vectors.cjs          # dry run → ทุกตัวต้อง up to date (ตัวเลขเปลี่ยนตามจำนวน agent จริง)
npx firebase-tools hosting:channel:deploy test-migration   # preview ไม่แตะ live
```

---

## 20. Approve Area — ระบบจัด routing ผู้อนุมัติ (Shipped 2026-08-10/11)

> ⚠️ **นี่คือฟีเจอร์ใหญ่สุดของรอบ ส.ค. ที่เอกสารเคยไม่มีเลย** — เพิ่งเขียนเพิ่ม 2026-08-11

### แนวคิด
เดิม approver ถูก scope ด้วย **SDLC stage** (7 ค่า + `'Business'`) ซึ่งกว้างเกินไป —
"Build approver" คนเดียวต้องอนุมัติทั้งงานเขียน copy และ penetration test **และ 79 agent (33%)
มองไม่เห็นโดย approver คนไหนเลย** เพราะไม่มี `sdlcStage`

เปลี่ยนเป็น **Approve Area = สายงาน (discipline)** 16 ค่า

### Single source of truth: `src/lib/approveAreas.js`
- `AREA_ORDER` — 16 area: Business & Product · Governance, Risk & Procurement · Delivery Management ·
  Business Analysis · UX Research · UI & Visual Design · Content & UX Writing · Architecture ·
  Development · SIT · QA · Security · Platform, DevOps & Operations · SRE & Reliability ·
  Incident & Problem Management · Data & Analytics
- `agentApproveAreas(agent, categoryAreaOverrides)` — **fallback chain 7 ชั้น ตามลำดับ:**
  1. `agent.approveArea` ที่เก็บไว้ (**ชนะเสมอ**)
  2. `agent.internalTool === true` → `['Platform, DevOps & Operations']`
  3. `sdlcProcessMapping` → `PROCESS_AREA`
  4. `relatedRole` → `ROLE_FIRST_AREA` (Security / Data & Analytics)
  5. `category` → `categoryAreaMap` (live override) / `CATEGORY_AREA`
  6. `relatedRole` → `ROLE_AREA`
  7. External + ไม่เหลืออะไร → `['Business & Product']`

> ⛔ **ห้าม inline logic นี้ที่ call site เด็ดขาด** — กฎเดียวกับ `normalizeProgress`/`getType`
> สคริปต์ฝั่ง Node ต้องโหลดไฟล์นี้จริงผ่าน `loadEsm()` (ดู `backfill-approve-area.cjs`) **ห้ามก๊อปตาราง**

### สิทธิ์
- **แก้ field `approveArea` ได้เฉพาะ admin + staff** — `canEditApproveArea()` ใน `agentUtils.js`
  (แคบกว่า `canEditSDLC` ที่ approver/createdBy ก็แก้ได้) เพราะ field นี้ตัดสินว่า
  **ใครได้อนุมัติ agent ตัวนี้** ถ้า approver ตั้งเองได้ = self-assign เข้าคิวตัวเอง
  → `firestore.rules` แยกเป็น branch ของตัวเอง (`hasOnly(['approveArea','updatedAt'])`)
  และ `EditAgentModal` เขียนเป็น updateDoc แยก (Write 2b) เพื่อให้ affectedKeys ตรง branch
- **Staff archive ได้เฉพาะ area ตัวเอง** (2026-08-11) — `staffAreaMatch` ใน `AgentDetailModal`
  ⚠️ scoping เป็น **UI-side** เหมือน approve/reject/deploy-decision (rules เช็คแค่ role)

### AI ช่วยเลือกตอน submit
`analyzeDuplicate` คืน `suggested_approve_area` (จำกัดตาม `/config/schema.approveArea`)
→ `PreRegModal` เขียนลง `approveArea` ตอน submit เลย

### 🔴 Bug 2026-08-10 → 2026-09-28: the form never saved approveArea
`PreRegModal` computed `inheritedFromAgent.approveArea` but **did not include it in either `addDoc`**, so every submission had no stored area. It went unnoticed for a month because the web UI's resolver fills the gap, but everything server-side (notifications, upload/mark-ready permissions, Usage Report scoping) reads **stored values only**. It was found when Teams cards showed "Approve Area ไม่ระบุ".
- Fixed: the field is written for both the parent agent and sub-skills.
- Backfill with `functions/backfill-missing-approve-area.cjs`: 67 docs (54 from the AI suggestion in `analysisRuns`, 13 from the resolver). Afterwards, 0 docs lack an area.
- ⛔ Do not rerun `backfill-approve-area.cjs`. It still asserts the old 12-area list.

### Scope (Internal/External) ≠ SDLC — แยกกันเด็ดขาด (แก้ 2026-08-11)
เคยมีบั๊ก: `EditAgentModal`/`PreRegModal` เขียน `sdlcStage/sdlcProcessMapping/useCase` เป็น `[]`
เมื่อ scope = External **และซ่อน field ทิ้ง** → agent External ที่มีข้อมูล SDLC จะ**โดนลบข้อมูลเงียบๆ
แค่กด Save** (เจอของจริง 2 ตัว) แก้แล้วโดย:
- ไม่ blank ตาม scope อีกต่อไป · ไม่ซ่อนกลุ่ม SDLC ตาม scope อีกต่อไป
- cascade drop-stale (ตัด process ที่ไม่อยู่ใน stage) ต้องรอ **ผู้ใช้แตะ field จริง** ก่อน
  (`stageTouched`/`processTouched` useRef) — เดิมยิงตอน mount แล้วลบข้อมูลของ agent
  ที่ stage กับ process ไม่ตรงกันเอง

**นิยาม "customer facing" ที่ใช้จริง:** ลูกค้าโต้ตอบกับ agent เองตอน runtime โดยไม่มีคนในองค์กร
รีวิวก่อน — **ไม่ใช่** "ผลลัพธ์ไปถึงลูกค้า" (ถ้าใช้นิยามหลัง agent เขียนโค้ด/ออกแบบ/เขียนเทส
กลายเป็น External หมด แกนนี้จะไร้ความหมาย) · agent ที่มี `sdlcProcessMapping` จริง = ทำงานใน
กระบวนการภายในตามนิยาม

---

## 21. Use Case Catalog — ชื่อซ้ำและวิธี join (2026-08-11)

### ปัญหาที่เจอ
`sdlcUseCases` มีชื่อซ้ำ 21 ชื่อ กิน 52 doc — ทีมต่างๆ จองชื่อเดียวกันคนละ process
และ `SDLCTab.agentsForUC()` เดิม join ด้วย **ชื่อล้วนๆ** → agent 1 ตัวถูกนับเข้าไปใน
**ทุก process ที่จองชื่อนั้น** (วัดได้ 24 การนับผี)

### แก้แล้ว 2 ชั้น
1. **ข้อมูล** — `functions/dedupe-usecases.cjs` ลบ 24 doc (106 → 82) เฉพาะกลุ่มที่ชื่อบอกชัดว่า
   ควรอยู่ process เดียว · **เหลือ 7 ชื่อที่ยังซ้ำโดยตั้งใจ** = คู่ SIT (12.x) / UAT (13.x)
   ซึ่งเป็นคนละทีม คนละ environment จริง **ห้ามยุบ**
2. **โค้ด** — `agentsForUC()` ต้อง match ชื่อ **และ** `sdlcProcessMapping` ของ agent เองต้องมี
   process นั้น · fallback เป็น name-only เฉพาะ agent ที่ไม่มี process mapping เลย (มี 4 ตัว)

⚠️ **ต้นตอที่ยังอยู่:** `agent.useCase` เก็บเป็น **ชื่อ** ไม่ใช่ UC id — ถ้ามีคนตั้งชื่อซ้ำอีก
อาการจะกลับมา · การเปลี่ยนไปเก็บ id เป็นงาน schema change ที่ยังไม่ได้ทำ

**ผลข้างเคียงที่ยอมรับแล้ว:** 4 process ไม่มี use case เหลือเลย (1.5, 7.2, 10.2, 14.3B)
เพราะของที่มีเป็นชื่อซ้ำที่เป็นของ process อื่น — ถูกต้องแล้ว ไม่ใช่บั๊ก

---

## 22. internalTool — กันไฟล์ prompt ภายในหลุดเข้าไลบรารี

- **กฎอยู่ที่เดียว: `src/lib/internalTool.js`** → `isInternalToolName(name)`
  = ชื่อลงท้าย `.md` **หรือ** อยู่ใน `SELF_REFERENTIAL_NAMES` (tool ของ ALPHA เอง 9 ชื่อ)
- **ติดอัตโนมัติตอน submit** ใน `PreRegModal` (ทั้ง agent หลักและ paired sub-skill) — 2026-08-11
- `functions/flag-internal.cjs` **โหลดกฎจากไฟล์เดียวกัน**ผ่าน `loadEsm()` ไม่ประกาศเอง
  → ใช้ backfill ของเก่า/ของที่ถูก rename เข้าเงื่อนไขทีหลัง
- ⚠️ `owner === 'Wolfy'` ใช้เป็นกฎไม่ได้ — โดน agent จริงด้วย
- **flag นี้ทำแค่ 3 อย่าง:** กดอันดับใน chat search (`INTERNAL_RANK_PENALTY` 0.85),
  route ไป area `Platform, DevOps & Operations` (ชั้น 2), และ filter "Platform Tools" ใน Sidebar
  — **ไม่ซ่อน และไม่แตะ scope/tier**
- ⚠️ **ค้างอยู่:** มี 3 ไฟล์ (`6.answer-writer.md`, `6.commodity-price-inquiry.md`,
  `7.no-citation-fallback.md`) ที่ `internalTool=true` แต่ `customerFacing=true` (T3) ขัดกันเอง
  — ยังไม่แก้ (อีก 10 ไฟล์ `.md` เป็น T1 ถูกต้องแล้ว)

---

## 23. Category — สายงาน + ผลิตภัณฑ์ (แก้ 2026-08-17)

### `category` มี 2 ชนิดปนกันในลิสต์เดียว (ตั้งใจ)
`/config/schema.category` มี 21 ค่า แบ่งเป็น
- **discipline** (15) — "งานนี้เกี่ยวกับเรื่องอะไร" เช่น `Writing & Content`, `Software Development`
- **product / business vertical** (6) — "ทำให้ผลิตภัณฑ์ตัวไหน" = `Investment`, `Lending & Credit`,
  `NEXT`, `เป๋าตัง, เป๋าตุง, ถุงเงิน`, `CLICX`, `Core bank`

**single source of truth ของฝั่ง product = `VERTICAL_CATEGORIES` ใน `src/lib/approveAreas.js`**
→ `CATEGORY_AREA` spread จากลิสต์นี้ (ทุกตัว route ไป `Business & Product`)
→ `seed-approve-area-schema.cjs` เขียนลง `/config/schema.productCategory` ให้ Cloud Function อ่าน
**ห้าม hardcode ลิสต์ product ที่อื่น** — `realign-categories.cjs` มีสำเนาเก่าที่ freeze ไว้แล้ว

`agent.category` เป็น **array** ถือได้ทั้ง discipline + product พร้อมกัน
เช่น `["Writing & Content", "NEXT"]`

### ทำไม product category ว่างเปล่าอยู่ 1 สัปดาห์ (บทเรียน)
เพิ่ม 4 product เข้าลิสต์ตั้งแต่ 2026-08-10 แต่ **0 agent** จนถึง 2026-08-17 เพราะ
**ไม่มี code path ไหนเขียนได้เลย** ซ้อนกัน 3 ชั้น:
1. `suggested_category` เป็น **string ตัวเดียว** + `PreRegModal` ห่อเป็น array 1 ช่อง
   → agent มี category ได้ตัวเดียว
2. prompt นิยาม category ว่า *"โดเมนงาน/สายงาน"* พร้อมตัวอย่าง discipline ล้วน
   **ไม่เคยบอกโมเดลว่าในลิสต์มี product ปนอยู่** → คำตอบ discipline ชนะทุกครั้ง
3. **ไม่มีช่องแก้ category ที่ไหนเลย** — AI เขียนครั้งเดียวตอนสร้าง แก้ทีหลังไม่ได้

→ แก้ครบทั้ง 3 ชั้นแล้ว: prompt แยกลิสต์ discipline/product ชัดเจน · `suggested_category`
เป็น **array (1 discipline + product ไม่บังคับ)** validate ฝั่ง server ตัดเหลือ discipline 1 +
product 1 · เพิ่มช่องแก้ใน Edit form

### สิทธิ์แก้ category = **admin เท่านั้น**
- `canEditCategory(userRole, isAdmin)` ใน `agentUtils.js` — **แคบกว่า `canEditApproveArea`
  (admin+staff)** เพราะ category ป้อนเข้า layer 5 ของ `agentApproveAreas()` ด้วย
  ถ้าใครก็แก้ได้ = re-route คิว approve ตัวเองได้
- ใช้ **`MultiSelect` (เลือกจากลิสต์)** ไม่ใช่ `TagMultiSelect` (พิมพ์เพิ่มเอง) โดยตั้งใจ —
  **admin ย้ายหมวดได้ แต่สร้างหมวดใหม่เองไม่ได้**
  หมวดใหม่มาทางเดียวคือ AI เสนอ → `categoryProposals` → `CategoryApprovalPanel`
- `firestore.rules`: **ถอด `category` ออกจาก Tier A และ Tier B แล้ว** (2026-08-17)
  เหลือเขียนผ่าน `isAdmin()` branch เท่านั้น · `EditAgentModal` เขียนเป็น Write 2c แยก updateDoc

### ⚠️ ห้ามรัน `backfill-categories.cjs` ซ้ำ
มันเขียน `category: [ตัวเดียว]` = **replace** → product tag หายหมด (ใส่คำเตือนไว้ในไฟล์แล้ว)

### product tag จริงในระบบ (นับจากข้อมูลจริง 2026-10-30 · `functions/count-categories.cjs`)
| | live (approved + ไม่ archive) | ทั้ง collection |
|---|---|---|
| doc ทั้งหมด | **342** | 358 |
| doc ที่มี product ≥1 ตัว | **56** | 58 |
| product tag ทั้งหมด | **61** | 63 |

| product | live | all |
|---|---|---|
| `Investment` | 21 | 21 |
| `Lending & Credit` | 22 | 24 |
| `NEXT` | 2 | 2 |
| `เป๋าตัง, เป๋าตุง, ถุงเงิน` | 4 | 4 |
| **`CLICX`** | **8** | 8 |
| **`Core bank`** | **4** | 4 |

- ❌ **แก้ข้อความเดิม "ทั้งไลบรารี 239 ตัว มีแค่ 5 ตัวที่ผูกกับ product จริงๆ" — ผิด** (ตัวเลข
  239 เองก็เก่า · ที่ถูกคือ **56 จาก 342 = 16%** และผิดมาก่อน 2026-10-30 ด้วย) ·
  การที่มี product tag น้อย **ไม่ได้แปลว่าไม่มีเลย** — ส่วนใหญ่เป็นเครื่องมือข้าม product
  ซึ่งเป็นเรื่องปกติ ไม่ใช่ความผิดพลาดของข้อมูล
- `/config/schema.category` มี **26 ค่า** — มีแค่ `Procurement` ที่ยัง 0 doc · **ไม่มี** doc ที่
  category ว่างเปล่า และ **ไม่มี** legacy string เหลือแล้ว
- **5 doc ถือ 2 product** — 4 ตัวคือ `CLICX` + `Core bank` (ทีม PromptFin · โดยเจตนา ดูข้างล่าง)
  และ **1 ตัวที่มีมาก่อนรอบนี้**: `agent_0005` UX Writer AI Agent `[NEXT + เป๋าตัง, เป๋าตุง, ถุงเงิน]`
- **drift ที่เจอ + ซ่อมแล้ว (2026-10-30):** `DevOps & Performance` = ชื่อ category ที่ retire
  ไปแล้ว (เหลือชื่อใหม่ `DevOps & Platform` · ดูข้อ 27) เคยมี doc ค้างอยู่ **1 ตัว** —
  `ZSG95BVdaIIKmWCX4BoL` `FeatureXray` (`approvalStatus: 'rejected'`, stored `approveArea:
  ['Development']` → resolver ไม่ขยับ) ซ่อมด้วย `functions/fix-devops-category.cjs`
  → **เขียน 1 doc · approve-area shifts = 0** (rename อย่างเดียว ไม่แตะ product tag ·
  assert routing ก่อนเขียน — ⛔ ห้ามใช้ `realign-categories.cjs` ซ่อม ดูข้อ 27)
- **`CLICX` = 8 ตัว** (ติดครบแล้ว 2026-10-30) — `CLICX` คือชื่อของ Virtual Bank ·
  **"VB" = CLICX** ยืนยันจากผู้ใช้ 2026-08-17 · เปลี่ยนชื่อจาก `CLIX` → `CLICX` 2026-08-20
  ตอนนั้นยังไม่มี agent ติดแท็กนี้ จึงเป็นแค่การ retire ชื่อเก่าใน `/config/schema` · **ไม่ใช่
  vertical ใหม่** (ข้อ "ห้าม backfill เอง" เดิม — ผู้ใช้สั่งให้ทำแล้วรอบนี้)
  → ทั้ง 8 ตัวคือ agent ทีม **PromptFin** ชุด conversational banking (top-up · transfer ·
  bill payment · settings · account · escalation · q&a · orchestrator)
  · ติดด้วย `functions/tag-clicx.cjs` — **append ไม่ replace** · เขียน 7 doc (อีก 1 ติดอยู่แล้ว)
  · assert `agentApproveAreas()` ไม่ขยับก่อนเขียน (0 shift — ทั้ง 8 มี stored area ครบ)
- **`Core bank` = 4 ตัว** — top-up / transfer / bill payment / settings (ทีม PromptFin ชุดเดียวกัน)
  → 4 ตัวนี้จึงถือ **2 product** (`Core bank` + `CLICX`) **โดยเจตนา** ผู้ใช้เลือกเก็บ `Core bank`
  ไว้ ไม่ลบของเดิม (หลักเดียวกับ "ห้าม strip product tag เดิม")
- ❌ **ข้อความเดิม "`CLICX` / `Core bank` ยังเป็น 0 — ถูกต้อง ณ ตอนนี้" ถูกลบ** — ผิดมาตั้งแต่
  ก่อน 2026-10-30 แล้ว (`Core bank` มี 4 ตัวมาตลอด · ยืนยันจาก dry run ก่อนเขียน) ·
  การที่ไลบรารีมี product tag น้อย **ไม่ได้แปลว่าไม่มีเลย** ที่เหลือเป็นเครื่องมือข้าม product
  ซึ่งเป็นเรื่องปกติ ไม่ใช่ความผิดพลาดของข้อมูล

---

## 24. Endpoint File Upload + SSO-gated download (2026-08-18)

### ปัญหาที่แก้ — ไฟล์ skill เคยเปิด public 100%
```
curl https://wolfy-ai-library.web.app/skills/duplicate-check.zip
→ HTTP 200 · 4,879 bytes · ไม่มี cookie ไม่มี token ไม่ต่อ VPN
```
**Firebase Hosting เป็น static CDN ไม่มีชั้น auth เลย** — จะบังคับ login บน path ของ Hosting
ไม่ได้เด็ดขาด ทั้ง 25 endpoint ที่ชี้มาที่ตัวเองจึงเปิดให้ทั้งอินเทอร์เน็ตโหลดมาตลอด

### สถาปัตยกรรม — client ไม่แตะ Cloud Storage เลย
ทุกอย่างผ่าน 2 callable (posture เดียวกับ `/metrics` + `/agentStats` = ตัด write path ฝั่ง client ทิ้ง)
**ผลพลอยได้ที่สำคัญ: ไม่ต้องทำ setup พวกนี้เลย**
- ❌ ไม่ต้องเปิด Firebase Storage เป็น product (ใช้ GCS bucket `wolfy-481609.appspot.com` ที่มีอยู่แล้ว)
- ❌ **ไม่มี `storage.rules` และไม่มี `storage` block ใน `firebase.json`** → ไม่มีอะไรให้ publish
  และไม่มีทางเผลอ overwrite ของ Portfolio ที่แชร์ GCP project เดียวกัน
- ❌ ไม่ต้องตั้ง CORS · ❌ ไม่ต้องขอสิทธิ์ IAM สำหรับ signed URL
- bucket ปิดสนิท: ไม่มี public ACL ไม่มี download token

ไฟล์เดินทางเป็น base64 ผ่าน callable ได้เพราะของจริงเล็กมาก (โฟลเดอร์ใหญ่สุด 728 KB, zip เดิม ~5 KB)
**เพดาน 5 MB** (callable จำกัด request 10 MB, base64 บวม 33%) · ถ้าอนาคตไฟล์ใหญ่ขึ้นให้เปลี่ยนเป็น
V4 signed URL จาก function เดิม **ไม่ต้องแก้ client**

### 🔑 `/f/{agentId}` คือกลไก SSO ทั้งหมด
`endpoint` ของไฟล์ที่อัปโหลด = `https://wolfy-ai-library.web.app/f/{agentId}`
Hosting rewrite `**` → `index.html` → **URL นี้โหลด SPA ไม่ใช่ไฟล์** → SPA บังคับ Google SSO ก่อน
render → แล้วค่อยเรียก `getEndpointFile`

**นี่คือเหตุผลที่ต้องทำแบบนี้:** ลิงก์นี้**ทนต่อการถูกก๊อปไปแปะในแชท** ใครเปิดก็ต้อง login
ต่างจาก Storage download token ที่เป็น bearer credential — ส่งต่อ URL = ส่งต่อสิทธิ์ ซึ่งคือรูเดิมเป๊ะๆ

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/endpointFiles.js` | ⭐ **`isLibraryFileUrl()` = single source of truth ว่า endpoint ไหน "เป็นของเรา"** · **ห้ามเช็ค host เองที่ call site** |
| `functions/endpointFileRules.js` | ⭐ **กฎ authz + validate ไฟล์** — แยกออกมาเพื่อให้เทสของจริง (pattern เดียวกับ `embedText.js`/`chatPrompt.js`) |
| `functions/verify-endpoint-files.cjs` | **รันก่อน deploy ทุกครั้ง** — 34 เคส ยิงกับ user/agent จริง (read-only) |
| `functions/migrate-skill-files.cjs` | ย้าย `public/skills/*` เข้า Storage (dry-run default) |
| `src/components/FileDownloadPage.jsx` | หน้า `/f/{agentId}` — มีปุ่ม sign-in จริง (ต่างจาก TimelinePage ที่แค่บอกให้ไป login) |
| `src/components/UploadEndpointFileModal.jsx` | popup แนบไฟล์ (เมนู ☰ → Manage Endpoint File) |

### สิทธิ์
- **อัปโหลด:** `admin` (ทุกตัว) · `staff`/`approver` (เฉพาะที่ area ตัวเองตรงกับ agent)
  — `committee` **ไม่มีสิทธิ์** (ไม่อยู่ใน `UPLOAD_ROLES`)
- **agent ต้อง `deploymentStatus === 'approved'`** เท่านั้น
  ⚠️ โจทย์เดิมขอ 3 เงื่อนไข (ขอ request + approve + 100%) แต่**ข้อมูลจริงบอกว่ายุบเหลือข้อเดียว**:
  ทั้ง 26 ตัวที่ deploy approved อยู่ที่ 100% อยู่แล้วทุกตัว และ approve ก็แปลว่าเคย request
  → เงื่อนไขที่ไม่กรองอะไรเลย = ที่ให้ drift เปล่าๆ
- **area เช็คจาก `agent.approveArea` ที่เก็บไว้ ไม่ได้เรียก `agentApproveAreas()`**
  เพราะ `src/lib/approveAreas.js` **ไม่ได้ถูก deploy ไปกับ functions** และการก๊อปตารางไปไว้ที่นั่น
  ผิดกฎข้อ 20 · stored คือ layer 1 ที่ชนะทุก layer อยู่แล้ว และทั้ง 26 ตัวมีครบ → ผลตรงกัน
  ถ้า agent ไหนไม่มี stored area จะ**เหลือ admin เท่านั้น** (fail ไปทางปลอดภัย)
- ⚠️ **staff ทั้ง 7 คนยัง `approveAreas` ว่าง → upload ไม่ได้สักตัว** (วัดแล้ว) เป็นเรื่องข้อมูล
  ไม่ใช่บั๊ก · ผู้ใช้เลือกเขียนกฎไว้ก่อนแล้วค่อย assign · modal บอกเหตุผลตรงๆ ไม่ใช่ซ่อนเมนู
- ปัจจุบัน approver ที่ upload ได้จริงมี **3 คน**: navanit_akra.s (23 ตัว), wimolrat.c + napaporn.k (2 ตัว)

### Validate ไฟล์
- นามสกุล: `zip` `md` `txt` `pdf` `csv` เท่านั้น
- **เช็ค magic bytes ด้วย** (`PK` / `%PDF`) → เปลี่ยนชื่อ `.exe` เป็น `.zip` ไม่ผ่าน ·
  ไฟล์ text ต้องไม่มี NUL byte
- `safeName()` ตัดเหลือ basename → `../../etc/passwd` → `passwd` (กันหลุดออกนอกโฟลเดอร์ของ agent)
- download callable เช็คโดเมนองค์กรซ้ำอีกชั้น (`isOrgEmail`) เพราะตัวมันเองคือด่าน SSO

### สิ่งที่ **ไม่** แตะ
- 38 endpoint ที่ `gitdev.devops.krungthai.com` + 2 ตัวที่ Cloud Run → เป็นระบบคนอื่น VPN คือด่านของเขา
- 2 agent ที่ endpoint ชี้ที่ `/` (Chat Assistant, Copilot) → เป็นลิงก์ "ไปใช้แอป" ไม่มีไฟล์ และแอป login อยู่แล้ว
- `firestore.rules` — **ไม่ต้องแก้** เพราะ `endpointFile`/`endpoint` เขียนโดย Function (admin SDK ข้าม rules)

### Migration
`migrate-skill-files.cjs` → **23 agent · 19 ไฟล์** (7 ตัวชี้ zip ร่วมกัน 3 ไฟล์ + 16 Figma)
- **Figma 16 ตัวถูก zip ทั้งโฟลเดอร์** เพราะ endpoint เดิมชี้ที่ `SKILL.md` ไฟล์เดียวทั้งที่ข้างใน
  มี `references/` + `scripts/` (figma-generate-library 16 ไฟล์, figma-use 21 ไฟล์)
  → **ของเดิมพังอยู่แล้วเงียบๆ** คนโหลดไปได้ SKILL.md ที่อ้างถึงไฟล์ที่ไม่มี · zip แก้ให้ด้วยในตัว
- ⚠️ **ต้อง deploy hosting ก่อนแล้วค่อยรัน migrate** — `/f/` ใช้ได้ต่อเมื่อ SPA ที่ deploy แล้วรู้จัก route นี้
- ⚠️ **ยังไม่ลบ `public/skills/*`** — ตรวจของจริงให้ผ่านก่อน แล้วลบใน commit แยก (ครึ่งนี้ย้อนไม่ได้)

### ⚠️ ข้อควรรู้ที่ยังค้าง
ข้อ 10 ระบุว่าทีม security ขอให้ `wolfy-481609` เป็น **sandbox เท่านั้น** (เหตุผลที่ GitLab integration
โดนพัก) · งานนี้เริ่มเก็บ artifact ของงานจริงไว้ในโปรเจกต์นั้นตอน runtime และ**ต่างจากไฟล์เดิมที่อยู่ใน
git** (มี version, diff, คนรีวิวตอน deploy) — ไฟล์ที่อัปโหลด**ไม่มีสามอย่างนั้นเลย**
ผู้ใช้ตัดสินใจเดินหน้าแล้ว แต่ควรแจ้งทีม security ให้รู้

---

## 25. Ready-to-Use gate + Rename approval (2026-08-19)

### กฎใหม่: จะปรับเป็น 100% ต้องมี endpoint หรือไฟล์แนบก่อน
`markAgentReady` (callable) เป็นทางเดียวที่ทำให้ `devProgress = 100` ได้
- **ต้อง `deploymentStatus === 'approved'` ก่อน** (เดิม rules ก็บังคับ >95 อยู่แล้ว)
- **ต้องมีอย่างใดอย่างหนึ่ง:** `endpoint` เดิม, `endpointFile` ที่อัปไว้, หรือ URL ที่ส่งมาใน call นี้
- ตั้ง `launchDate` ให้อัตโนมัติถ้ายังไม่มี = เวลาที่กดปรับเป็น 100% (เป็นเวลาจริง ไม่ใช่ค่าประมาณ)
- **ไม่ย้อนหลัง** — ทำงานเฉพาะตอน *เปลี่ยนเป็น* 100% ของเดิม 15 ตัวที่ 100% แล้วแต่ไม่มี endpoint
  ถูก grandfather ไว้ และไปโผล่ใน Data Quality Watchlist แทน

### ⚠️ ข้อยกเว้น: Non-reusable ไม่ต้องมี endpoint/ไฟล์ (2026-09-16)
> **อัปเดต 2026-09-24: T4 (Agent + External) ได้รับยกเว้นด้วย** — ทั้ง `AgentDetailModal` (`linkExempt`) และ
> `checkMarkReady()` (server คำนวณ T4 เองให้ตรง `getTier()`) · การ์ด Data Quality บน Dashboard ไม่นับ 2 กลุ่มนี้
Agent/Skill ที่ `reusable === 'Non-reusable'` = เครื่องมือเฉพาะทาง สร้างมาให้ใช้เองคนเดียว
ไม่มีใครอื่นจะ "นำไปใช้ต่อ" ดังนั้นเหตุผลทั้งหมดที่ gate นี้มีอยู่ (ให้คนถัดไปมีทางเข้าถึง) ไม่ใช้กับกรณีนี้
เช็คทั้ง 2 ฝั่ง — ต้องคู่กันเสมอ เพราะ callable เรียกตรงได้โดยไม่ผ่าน UI:
- **client** — `AgentDetailModal.jsx`: `isNonReusable` ซ่อน field Endpoint/Upload ทิ้งไปเลย
  (ไม่ใช่แค่ทำ optional) และข้าม validation ก่อน submit
- **server** — `agentReadyRules.js` `checkMarkReady()`: ข้าม `!endpoint && !hasFile` check
  เมื่อ `agent.reusable === 'Non-reusable'` เท่านั้น (ค่าอื่น เช่น "Reusable with Conditions"
  ยังบังคับเหมือนเดิม)

**วัดจริงตอนแก้:** live agent Non-reusable มี 6 ตัว, 4 ตัวไม่มี endpoint/file แต่**ไม่มีตัวไหน
ค้างที่ 100% อยู่แล้ว** (deploymentStatus approved = 0) → เป็นการปลดล็อกไปข้างหน้าล้วนๆ
ไม่ต้อง backfill/watchlist เพิ่ม

### สิทธิ์ — `functions/agentReadyRules.js` เป็น single source of truth
`checkAgentActor()` = **Creator · Approver/Staff ประจำ Area · Admin**
ใช้ร่วมกันทั้ง `markAgentReady` และ `attachEndpointFile` (ตามโจทย์ที่ว่าแก้ endpoint/ไฟล์
ต้องใช้สิทธิ์ชุดเดียวกับการปรับ 100%)

⚠️ **`createdBy` ใช้ระบุ creator ไม่ได้** — 157/239 ตัวมีค่าที่ไม่ตรงกับ user จริง
เห็นชัดจากค่า `…Z11kTt2`, `…Z11kTt3`, `…Z11kTt162` (uid จริงตัวเดียวต่อเลขจาก CSV import)
→ **ต้องใช้ `creatorEmails` เป็นหลัก** วัดจริงแล้ว: creator grant มาจาก email **548** ครั้ง
จาก uid แค่ **2** ครั้ง · `createdBy` เก็บไว้เป็น fallback ของ doc ที่สร้างผ่านฟอร์มจริง

⚠️ **rules เช็ค area ไม่ได้** — `agentApproveAreas()` เป็น resolver 7 ชั้นใน `src/lib`
เลยต้องใช้ Cloud Function (เหตุผลเดียวกับ `attachEndpointFile`) · ฝั่ง server อ่าน
**stored `approveArea` เท่านั้น** (layer 1 ที่ชนะทุกชั้นอยู่แล้ว) ส่วน client resolve เต็ม —
ถ้าต่างกัน client จะหลวมกว่า ซึ่งปลอดภัย เพราะ server ยังปฏิเสธอยู่ดี

### 🔴 Rename หลังเผยแพร่ — และกับดักที่ต้องรู้
Creator ขอเปลี่ยนชื่อได้หลัง deploy approved โดยเขียนลง `/renameRequests` แล้ว
**Approver ประจำ Area หรือ Admin** ตัดสินผ่าน `decideRenameRequest` (staff ตัดสินไม่ได้,
creator อนุมัติของตัวเองไม่ได้)

**ทำไมต้องเป็น Cloud Function ไม่ใช่ rules** — 3 เหตุผลพร้อมกัน:
1. เช็ค area ไม่ได้ (ข้างบน)
2. `agentName` ถูก **freeze ทุก tier** เมื่อ deploymentStatus เป็น requested/approved
   (เดิมมีแต่ admin ที่ rename ได้ — นี่คือข้อจำกัดที่กำลังปลด)
3. ⚠️ **ต้องแก้ `matchingAgent` ของ sub-skill ลูกใน batch เดียวกัน**

**กับดัก:** `pairedSubSkills()` จับคู่ด้วย **ชื่อ** และ sub-skill เก็บชื่อ parent ไว้ใน
`matchingAgent` · วัดจริง: **20 agent มีลูก, 51 agent เป็นลูก** (VA Agent 7, Guardrail Agent 6)
เปลี่ยนชื่อเฉยๆ โดยไม่แก้ลูก → **ลูกหลุดทั้งหมดทันที** พัง cascade ของ progress/launch,
deploy request, deploy decision, queue de-dup และ lock ของ sub-skill
พิสูจน์แล้วด้วย `functions/verify-rename-cascade.cjs`: มี fix = 51 pairing อยู่ครบ,
ไม่มี fix = **20/20 parent เสียลูกหมด**

### ตัดช่อง endpoint ออกจากฟอร์มแล้ว
ไม่มีใน PreRegModal (ทั้ง agent และ sub-skill) และ EditAgentModal อีกต่อไป
`endpoint` ถูกถอดออกจาก **Tier A / Tier B / RTU branch** ใน `firestore.rules` ด้วย —
เขียนได้ทางเดียวคือผ่าน callable (admin SDK ข้าม rules)

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `functions/agentReadyRules.js` | ⭐ **สิทธิ์ + กฎ 100% ที่เดียว** — `checkAgentActor`, `checkMarkReady`, `checkRenameDecider` |
| `functions/verify-agent-ready.cjs` | **รันก่อน deploy** — 29 เคสกับ user/agent จริง (read-only) |
| `functions/verify-rename-cascade.cjs` | **รันก่อน deploy** — พิสูจน์ parity + ว่าลูกไม่หลุด |
| `functions/backfill-launch-date.cjs` | เติม launchDate 17 ตัวจาก `createdAt` (one-off, ทำไปแล้ว) |

### ⚠️ launchDate 17 ตัวเป็นค่าประมาณ ไม่ใช่วันเปิดใช้จริง
ตั้งใจจะใช้ `deployDecidedAt` แต่ **0/17 มีค่านั้น** (เป็น Figma skill ที่ `deploymentStatus: 'none'`
ไม่เคยขอ deploy) ผู้ใช้เลือกใช้ `createdAt` แทนหลังจากได้รับคำเตือนแล้ว
→ ทุกแถวติดธง **`launchDateEstimated: true`** และขึ้น Watchlist เพื่อไม่ให้ค่าประมาณ
ถูกอ่านเป็นข้อเท็จจริง (SYSTEM-OVERVIEW:353) · **ของใหม่ที่ผ่าน `markAgentReady` ไม่ติดธงนี้**
เพราะเป็นเวลาจริง


---

## 26. Email Notifications (2026-08-20)

### 🔴 ก่อนอื่น: มี zombie function ยิงทุก write อยู่
`send-approval-email` **ยัง deploy อยู่และทำงานอยู่ตอนนี้** — เป็น Eventarc Firestore trigger
บน `/agents/{id}` ยิง **2 instance ทุกครั้งที่มีการเขียน** log บอกว่า:
```
Status is not pending, skipping. status=undefined
```
มันเช็ค field `.status` ซึ่งเป็น**ข้อมูลตายแล้ว** (`"active"` 224 doc, ไม่มี 22 doc, `"pending"` **0 doc**)
ระบบจริงใช้ `approvalStatus` → **ไม่เคยส่งอีเมลได้เลย และไปไม่ถึง SMTP ด้วยซ้ำ**

**source ไม่มีอยู่ที่ไหนเลย** — `git log --all -S"nodemailer"` / `-S"sendApprovalEmail"` เจอแต่
commit เอกสาร ไม่เคยมีโค้ดใน repo นี้ (hand-deploy จาก Cloud Shell ยุคก่อน baseline)
→ **เหตุผลใน §9 ที่ว่า "SMTP AUTH ถูก org policy บล็อก" ยืนยันจากสถานะปัจจุบันไม่ได้**
ผู้ใช้เลือกเก็บไว้ก่อน · ระบบใหม่ไม่เกี่ยวข้องกับมันเลย

### สถาปัตยกรรม: callable ไม่ใช่ Firestore trigger
ข้อมูลจริง 2 ตัวเป็นคนตัดสิน:
- **78 agent ใหม่ใน 30 วัน แต่มาจาก UI แค่ 7** (อีก 71 เป็น script/bulk import)
  → callable ถูกเรียกจาก UI เท่านั้น **bulk import ไม่ส่งอีเมลเลยโดยธรรมชาติ** · trigger จะยิงครบ 78
- **cascade**: deploy request บน parent ที่มีลูก 7 = เขียน 8 doc → trigger ส่ง 8 ฉบับต่อ 1 การตัดสินใจ

**ความปลอดภัย 3 ชั้น** (ดู `functions/notifyRules.js`):
1. client ส่งแค่ `{type, agentId}` — **ไม่ได้ระบุผู้รับ** server เป็นคนหา
2. **ทุก event ถูก verify กับ doc จริงก่อนส่ง** — event ปลอมอธิบายสถานะที่ไม่จริง จึงได้ผู้รับ 0 คนแล้วตายไป
3. **1 การกระทำ = 1 อีเมล** — doc ที่มี `matchingAgent` (sub-skill) ถูกข้ามทิ้งเสมอ

### Transport สลับได้ที่ `/config/mail`
`{ enabled, provider, from, replyTo, allowRecipients[] }` — เปลี่ยน provider = แก้ Firestore ไม่ต้อง deploy
- `none` — **ค่าเริ่มต้น** render + log ลง `/mailLog` แต่ไม่ส่งจริง → ตรวจได้ครบก่อนส่งจริงสักฉบับ
- `gmail-oauth` — Gmail API + refresh token ของ `tinnapat.p@arise.tech` (อนาคตเปลี่ยนเป็นกล่องกลาง)
- `smtp-relay` / `resend` — stub ไว้

⚠️ **refresh token อยู่ใน Secret Manager ไม่ใช่ Firestore** — `/config/mail` เก็บแค่สวิตช์ที่ไม่ลับ
env: `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`

⚠️ **`allowRecipients` คือเบรกมือตอน rollout** — ถ้าไม่ว่าง จะส่งเฉพาะรายชื่อในนั้นเท่านั้น
ไม่ว่าการ routing จะคำนวณได้ใครก็ตาม · ส่งจริงครั้งแรกให้ใส่แค่อีเมลตัวเอง

### ทำไมใช้บัญชีตัวเองส่งได้โดยไม่ต้องขอ IT
OAuth2 refresh token ของบัญชีตัวเอง = ให้สิทธิ์ตัวเอง ไม่ต้องมี Workspace admin
**หลักฐานว่า consent screen เป็น Internal:** แอปขอ scope `directory.readonly` (sensitive) อยู่แล้ว
และใช้งานได้จริง — `/config/directory` มี **1,936 คน** sync ล่าสุด 2026-08-19 · ถ้าเป็น External+Testing
จะติดเพดาน 100 test user แต่ระบบมี user 195 คนที่ login ได้ปกติ
⚠️ `gmail.send` เป็น **restricted** (เข้มกว่า sensitive) — ควรยืนยัน consent screen ใน Console อีกครั้ง

### 8 จุดเตือน (11 event type)
`agent.pending` · `agent.approved` · `agent.rejected` · `deploy.requested` · `deploy.approved` ·
`deploy.rejected` · `agent.archived` · `agent.ready` · `rename.requested` · `rename.decided` ·
`user.roleChanged`

**ไม่รวม rating** — กันไม่ให้หลุดว่าใครรีวิว (ระบบตั้งใจให้ anonymous)
**`user.roleChanged` ไม่บอกว่าใครเปลี่ยน** — `UserManagementModal` ไม่มี audit field และผู้ใช้เลือกไม่เพิ่ม

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `functions/notifyRules.js` | ⭐ **catalog + verify + routing + render ที่เดียว** — pure ทดสอบ offline ได้ |
| `functions/mailer.js` | transport adapter + `allowRecipients` guard |
| `functions/verify-notify.cjs` | **รันก่อน deploy** — 14 เคสกับข้อมูลจริง · `--preview` ดูเนื้อหาอีเมลทุกฉบับ |
| `src/lib/notify.js` | client wrapper fire-and-forget (แบบเดียวกับ `agentEvents.js`) |
| `/mailLog` | audit ทุกครั้งที่พยายามส่ง (sent / dry-run / held / error) — rules: read admin, write false |

⚠️ **เรียก `notifyEvent` ครั้งเดียวต่อ 1 การกระทำ นอก loop cascade เสมอ**

---

## 27. Type = Agent+Skill แก้ได้ + ผูก Skill เดิมจากไลบรารี (2026-08-20)

### "Agent+Skill" เคยแปลได้ 2 อย่างพร้อมกัน — เคาะแล้วว่าอันไหน
| โมเดล | เก็บยังไง | จำนวนจริง |
|---|---|---|
| A — ธงคู่ `aiAgent=true, skillMd=true` ใน doc เดียว | 1 doc | **22** (มาจาก CSV import) |
| B — parent + child skill คนละ doc | หลาย doc | **20** |

**ไม่ทับกันเลยสักตัว** และ `typeToFlags()` ในฟอร์มสร้างได้แต่โมเดล B เท่านั้น (parent ถูกเขียน
`skillMd: false`) → **โมเดล A สร้างจากฟอร์มไม่ได้มาตั้งแต่แรก** ซ้ำร้าย `getType()` อ่านโมเดล A
เป็น `'agent'` ทำให้ 22 ตัวนั้นขึ้นการ์ดว่า **AGENT** แต่ในคิวอนุมัติเขียนว่า **"Agent + Skill"**
(เพราะอ่านธงดิบ) — **ป้ายชื่อขัดกันเองอยู่ก่อนแล้ว**

**เคาะ: Agent+Skill = Agent ที่เรียก skill ทำงาน (parent→child) โดย skill บางตัวใช้เดี่ยวก็ได้**
= โมเดล B → **Type เป็นค่า derived จากการมีลูก ไม่เก็บลง Firestore** · **ไม่แตะ `aiAgent`/`skillMd` เลย**
→ ไม่ต้องแก้ rules เรื่องธง (ทั้งสอง field ไม่อยู่ใน `hasOnly()` ไหนเลย) และ **tier ไม่ขยับ**
`agentTypeLabel(agent, allAgents)` ใน `agentUtils.js` เป็นที่เดียวที่ตอบว่า "นี่ type อะไร"

### 🔴 ผูก skill ของทีมอื่นเคยล้มเหลวเงียบ ~98%
`pairedSubSkills()` บังคับ `sameSubmitter()` (`createdBy` ตรง **หรือ** ชื่อ `creator` ตรง) วัดจริง:
`Writing & Language Craft` จับคู่ได้ 1 จาก 53 agent · `DailySync.md` ได้ **0**
ผูกข้ามทีมแล้ว **หน้าตาเหมือนผูกติด** (`relationshipLabel`/`skillsOfAgent` ไม่เช็ค submitter)
แต่ cascade ทุกตัวไม่ทำงาน — progress/launch, deploy request, deploy decision, queue de-dup, lock

**แก้ด้วย link ตรงด้วย doc ID: `parent.childSkillIds: string[]`**
- `pairedSubSkills()`/`isPairedSubSkill()` เป็น **union** ของ link ใหม่ **หรือ** heuristic เดิม
  ⛔ **ต้องเป็น union ห้ามแทนที่** — 51 pairing ที่มีอยู่ไม่มี `childSkillIds` สักตัว
- **link อยู่บน parent ไม่ใช่ child** เพราะ Tier B ต้องการ `isOwnerCreatorOrApprover(resource.data)`
  ของ **doc ที่กำลังเขียน** → ทีม A เขียนลง skill ของทีม B ไม่ได้ และ child ที่ deploy approved
  ถูก freeze ไปแล้ว · ผลพลอยได้: **multi-parent ได้ฟรี** (มี 4 skill ที่มี 2 parent อยู่แล้ว)
- **ทนการเปลี่ยนชื่อ** ต่างจาก `matchingAgent` ที่เก็บ *ชื่อ* (ดูข้อ 25)

### `cascadeTargets(parent, all)` — กันลากของที่เสร็จแล้วถอยหลัง
เดิมพันจริงในกลุ่ม skill เดี่ยว 129 ตัวที่ผูกได้: **18 ตัวอยู่ที่ 100%**, **55 ตัวมี endpoint ของตัวเอง**
ถ้าผูกเข้ากับ parent ที่เพิ่งเริ่ม (0%) แล้ว cascade ตรงๆ = **ลบงานที่เสร็จแล้วทิ้ง**
กฎ: ข้าม child ที่ progress สูงกว่า parent และข้าม child ที่ deploy approved แล้วแต่ parent ยังไม่
**ใช้แทน `pairedSubSkills` ที่จุด cascade ทุกจุด** (progress save, deploy request, markAgentReady loop)
— จุดแสดงผล/รายการ archive ยังใช้ `pairedSubSkills` ตามเดิมเพราะต้องเห็นลูกครบ

### สลับกลับเป็น Agent = **แค่ยกเลิกการผูก**
`childSkillIds: []` · **doc ของ skill ไม่ถูกแตะเลย** ยังอยู่ในไลบรารีตามปกติ
(เป็น entry อิสระที่ agent ตัวอื่นอาจพึ่งอยู่ด้วย)

### Skill Name field ผูกของเดิมได้ (ทั้ง New และ Edit form)
`src/components/SkillNameInput.jsx` — pattern เดียวกับช่อง Team/Owner แต่**คืนค่าว่าเลือกทางไหน**
`{mode:'existing', id}` vs `{mode:'new', name}` เพราะสองทางนี้แยกกันคนละเรื่องหลังจากนั้น
- ผูกด้วย **doc ID เท่านั้น ห้ามผูกด้วยชื่อ**
- เลือกได้เฉพาะ skill ที่ `approved` + ไม่ archived + ยังไม่ถูกผูกในแถวอื่น
- พิมพ์ทับเมื่อไหร่ = กลับเป็น `mode:'new'` ทันที (กันไม่ให้โชว์ชื่อหนึ่งแต่ถือ id อีกอันข้างใต้)
- **เลือกของเดิม → ข้อมูลทั้งหมด read-only** ดึงจาก `allAgents` ที่โหลดอยู่แล้ว ไม่ยิง query เพิ่ม

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `src/components/SkillRow.jsx` | ⭐ **แถว sub-skill ที่ New form กับ Edit form ใช้ร่วมกัน** + `emptySkillRow()` + `validateSkillRows()` — ห้ามเขียนแยกสองที่ |
| `src/components/SkillNameInput.jsx` | combobox ผูก existing / สร้างใหม่ |
| `functions/verify-child-links.cjs` | **รันก่อน deploy** — 15 เคส พิสูจน์ว่าเป็น superset (53 agent resolve เหมือนเดิมเป๊ะ, 51 pairing ครบ) + cascade guard + multi-parent + ป้าย type |

### firestore.rules
`childSkillIds` เป็น **branch ของตัวเอง** (`hasOnly(['childSkillIds','updatedAt'])`, Tier B identity,
freeze เมื่อ deploy requested/approved) เพราะ EditAgentModal เขียนเป็น **Write 4** แยก updateDoc
— เหตุผลเดียวกับ Write 2b/2c ⚠️ **ต้อง publish ผ่าน Console (named DB `ai-agent-lib`)**

⚠️ **Skill ที่สร้างจาก Edit form เข้าคิวอนุมัติเสมอ** — rules `allow create` ไม่มีข้อยกเว้นให้ admin
และบังคับ `approvalStatus == 'pending'`

### วิธีเปลี่ยนชื่อ category (ทำจริงแล้ว 2026-08-20: `CLIX` → `CLICX`)
1. แก้ชื่อใน `VERTICAL_CATEGORIES` (`src/lib/approveAreas.js`) — **ที่เดียว** `CATEGORY_AREA` spread ตาม
2. แก้ `FALLBACK_CATEGORY` + fallback product list ใน `functions/index.js` ให้ตรง
3. **เช็คก่อนเสมอว่ามี agent ตัวไหนติดชื่อเก่าอยู่ไหม** — ถ้ามีต้อง migrate ก่อน ไม่งั้นเหลือ label ค้าง
4. `node functions/seed-approve-area-schema.cjs` (dry run) → ต้องเห็น `+ ชื่อใหม่` กับ `- ชื่อเก่า (RETIRED)`
   อย่างละ 1 บรรทัด **ไม่มีบรรทัดอื่นขยับ** แล้วค่อย `--apply`
   (สคริปต์นี้คือทางเดียวที่ retire category ได้ เพราะ rules บังคับ grow-only)
5. ⚠️ `realign-categories.cjs` / `backfill-product-category.cjs` มีสำเนาชื่อเก่าแบบ **freeze**
   ไว้เป็นประวัติ — **ห้ามแก้และห้ามรันซ้ำ**

---

## 28. Card Sort control (2026-08-20, grilling session)

### เคาะแล้ว 4 ข้อ
| คำถาม | คำตอบ |
|---|---|
| Sort กับ VIEW (group) ทำงานร่วมกันยังไง | **Sort ภายในแต่ละกลุ่ม** — VIEW ยังจัดกลุ่มเหมือนเดิม |
| Agent ไม่มี Launch Date (56/241 = 23%) | **ไว้ท้ายสุดเสมอ** ไม่ว่าทิศทางไหน |
| ทิศทาง Create/Launch Date | **ใหม่สุดก่อน** (ไม่มีปุ่ม asc/desc แยก) |
| จำค่าที่เลือกไว้ข้ามการเปิดเว็บใหม่ไหม | **ไม่จำ** เหมือน VIEW dropdown ที่มีอยู่แล้ว |

### ทำไม launchDate ต้องมี parser กลาง
`launchDate` มี **3 รูปแบบจริงพร้อมกัน**: Firestore Timestamp (134), null/missing (56),
**legacy string `"M/D/YYYY"`** (51 — มาจากยุคก่อน `markAgentReady`) `toJsDate()` ใน
`src/lib/agentUtils.js` เป็นที่เดียวที่แปลงทั้ง 3 แบบ — `fmtDate()` ก็รีแฟกเตอร์ให้ใช้ตัวเดียวกัน
⚠️ **ไม่ได้ import จาก `timeline.js`** แม้จะมี `toDate()` เหมือนกันอยู่แล้ว เพราะ `timeline.js`
import **จาก** `agentUtils.js` อยู่แล้ว (circular) — เป็น debt ที่รู้ตัว มี date-parser ซ้ำอยู่
อย่างน้อย 6 จุดในโค้ด (`toDateInputValue` ×2, `toDateInput`, `toDateStr`, `timeline.toDate`,
`agentUtils.toJsDate`) ยังไม่ได้รวมให้เป็นที่เดียวในรอบนี้ — ถ้าจะแก้ทีหลังต้องยกเครื่องพร้อมกันหมด

### Popularity view ปิด Sort dropdown (ตัดสินใจเองระหว่าง implement ไม่ได้ถาม)
`by-popularity` เป็น flat list ที่จัดอันดับด้วย `demandScore()` อยู่แล้ว ไม่มี "กลุ่ม" ให้ sort ข้างใน
ให้ Sort control แสดงแต่กด `disabled` แทนการซ่อน (เห็นว่ามีอยู่ แต่ใช้ไม่ได้ตอนนี้ เข้าใจง่ายกว่าเมนู
หาย) — เพิ่ม `disabled` prop จริงให้ `Dropdown.jsx` (เดิมไม่มี)

### Key files


### อัปเดต 2026-08-20 (รอบที่สอง) — Default View/Sort + Category grouping
- **VIEW default เปลี่ยนจาก By Owner → By Category** และเพิ่ม **By Category** เป็นตัวเลือกใหม่
  (เดิมมีแค่ Owner/Role/Ability/Popularity) — `groupAgents(agents, 'category')` ใช้
  `agentCategories(agent)` ตัวเดิม (multi-value เหมือน role/ability, §23) ไม่ต้องเขียน logic ใหม่
- **SORT default เปลี่ยนจาก Name → Create Date**
- **ตัดคำว่า "(Default)" ออกจาก label ทุกจุด** — ทั้ง VIEW และ SORT dropdown ไม่มีวงเล็บบอก default
  อีกต่อไป (ค่า default บอกด้วยพฤติกรรม ไม่ใช่ข้อความในตัวเลือก)
- **"ยอดนิยม" → "Popularity"** (ภาษาอังกฤษ ตามกฎข้อ 6 ล่าสุด)
- Category ที่ live agent 0 ตัวไม่มี ณ ตอนนี้ (243/243 มี category ครบ) แต่ยังเผื่อ `(unassigned)`
  bucket ไว้เหมือน Owner — ป้องกันข้อมูลหลุดหายจาก grid เงียบๆ ถ้า category ว่างในอนาคต

| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/agentUtils.js` | `toJsDate()`, `SORT_OPTIONS`, `sortAgents()`, `groupAgents()` (+ key `'category'`) |
| `src/components/CardGrid.jsx` | เรียก `sortAgents()` ต่อกลุ่ม (`byGroup`) และ unassigned bucket (owner + category) |
| `src/components/ControlBar.jsx` | VIEW/SORT dropdown, `disabled` เมื่อ view = by-popularity |
| `src/components/Dropdown.jsx` | เพิ่ม `disabled` prop จริง (คลิก/keyboard ถูกปิด + opacity ใน theme.css) |
| `functions/rename-team-amp-cin.cjs` | one-off: เปลี่ยนชื่อทีม "AMP&CIN" → "Project Committee" (ทำไปแล้ว 2026-08-20) |

---

## 29. Batch 2026-08-20 (รอบเย็น) — queue badge, chat gap-matching, cascade picker

### 🔴 Rename queue ที่สาม แต่ badge นับแค่ 2 คิว
`pendingBadgeCount()` นับแค่ `pending + deployRequests` ส่วน rename request **ถูก fetch อยู่ใน
`PendingApprovalModal` เอง** ทำให้ badge มองไม่เห็นเลย → มีคำขอค้างอยู่โดยไม่มีตัวเลขชี้ไปหา
**นี่คือบั๊กชนิดเดียวกับที่ `pendingQueue.js` ถูกสร้างขึ้นมาแก้ (2026-08-12) แต่เกิดซ้ำกับคิวที่ 3**
→ ย้าย filter มาเป็น `visibleRenameRequests()` ใน `pendingQueue.js` · App.jsx subscribe
`/renameRequests` แล้วส่งเป็น prop ลงมา (listener เดียว ป้อนทั้ง badge และ modal)

⚠️ **rename ใช้เกณฑ์แคบกว่าอีก 2 คิว** — `canDecideRename` = admin **หรือ** approver ประจำ area
เท่านั้น (committee และ staff ตัดสินไม่ได้) ตรงกับ `RENAME_DECIDER_ROLES` ฝั่ง server เป๊ะ
เพราะฉะนั้น `queueViewer()` ต้องพก `role` + `isAdmin` + `areaList` ดิบมาด้วย จะยุบเป็น
`fullAccess` (admin||committee) อย่างเดียวไม่ได้ · request ที่หา agent ไม่เจอถูกตัดทิ้งทั้ง 2 ที่
(ไม่งั้น badge จะสัญญาแถวที่ modal วาดไม่ได้)

### Layout ของ Rename row ที่เพี้ยน
ใช้ `.btn-row` ขณะที่อีก 2 คิวใช้ `.queue-actions` — `.btn-row` ตั้ง `.btn-sm { flex: 1 }`
(ปุ่มยืดเต็มความกว้าง สำหรับ footer ของ modal) และ **ไม่มี `flex-shrink: 0`** พอไปอยู่ใน
`.queue-row` ที่เป็น flex เลยโดนบีบ → เปลี่ยนเป็น `.queue-actions` + ทำให้ section
แสดง empty-state เหมือนอีก 2 คิว (เดิมซ่อนทั้ง section ตอนว่าง)

### 🔴 Chat ตอบ "ของที่มีอยู่เอาไปปิด gap ไหนได้" ไม่ได้ เพราะ tool ไม่มีแกนนั้น
ผู้ใช้ถาม "Agent/Skill ที่ไม่ได้ผูก SDLC process มีตัวไหนช่วยปิด gaps ได้บ้าง" → ALPHA ตอบว่า
"ไม่มีฟังก์ชันสำหรับกรอง" **ซึ่งถูกต้องตามความจริงตอนนั้น** — `query_library` กรองได้แค่
"ผูกกับ process ไหน" ไม่มีทางถาม "ยังไม่ผูกกับอะไรเลย"
**วัดจริง: 116 จาก 243 ตัว (48%) ไม่มี process mapping · 29 จาก 58 process ไม่มี agent เลย**
→ เพิ่ม `sdlcMapped: 'mapped' | 'unmapped'` ใน `query_library` (ทั้ง `skills.js` และ
tool declaration ใน `chatPrompt.js`) + เขียน workflow 4 ขั้นลง system prompt:
gap list → unmapped list → `capability_search` ต่อ gap → **จับคู่และให้ความเห็นเอง**
กฎที่คุมไว้: ชื่อ agent/process ทุกตัวต้องมาจากผลลัพธ์ tool จริง · ห้ามพูดว่า agent
"ถูกผูกกับ" process ที่ยังไม่ผูก (ให้พูดว่า "น่าจะเอาไปใช้กับ...ได้") · กฎห้าม force-fit ใช้ที่นี่ด้วย

⚠️ **`regression.cjs` แกว่ง 16/17 เป็นปกติ** — รัน baseline (ยังไม่แก้ prompt) 2 ครั้งได้ 16/17
ทั้งคู่แต่ **ตกคนละเคสกัน** เป็น non-determinism ของโมเดล ไม่ใช่ regression
เวลาเช็คว่าการแก้ prompt ทำอะไรพัง **ต้องรัน baseline เทียบด้วยเสมอ อย่าดูรอบเดียวแล้วสรุป**

### Cascade progress: จากเงียบและบังคับ → เห็นและเลือกได้
เดิม save progress ที่ parent = เขียนทับลูกทุกตัวเงียบๆ · ตอนนี้มี checkbox list
"Share Progress With" ในฟอร์ม update progress **ติ๊กครบทุกตัวเป็นค่าเริ่มต้น**
(พฤติกรรมเดิมไม่เปลี่ยนถ้าผู้ใช้ไม่แตะ) แล้ว filter ด้วย `cascadePick` ที่ **ทั้ง 2 จุด**
(branch 100% ที่เรียก `markAgentReady` และ branch updateDoc ปกติ)
⚠️ list มาจาก `cascadeTargets()` ไม่ใช่ `pairedSubSkills()` — ลูกที่ล้ำหน้า parent อยู่แล้ว
ถูกกันออกตั้งแต่ต้นทาง ถ้าเอามาโชว์แล้วให้ติ๊กจะเป็นการสัญญา write ที่ guard จะปฏิเสธอยู่ดี

### View ตามฟิลเตอร์
เลือก filter Owner / Role หรือกด Category ใน sidebar → สลับ VIEW เป็น **By Owner** ทันที
(เหตุผล: กรอง category เดียวแล้วจัดกลุ่มตาม category = ได้ header เดียวไร้ประโยชน์ ·
กรอง owner แล้ว owner ที่เลือกไม่โผล่ใน heading เลย) ทำที่ **setter** ไม่ใช่ `useEffect`
เพื่อให้ยิงเฉพาะตอนผู้ใช้กดจริง และไม่ไปสู้กับการเปลี่ยน VIEW ด้วยมือทีหลัง
— pattern เดียวกับ group-exclusivity ของ sidebar ที่มีอยู่แล้ว

### ตัดป้าย "ไฟล์ในระบบ · <ชื่อไฟล์>" ออก
เหลือป้าย **"ลิงก์ภายนอก"** อย่างเดียว · ข้อกำหนด §24/§25 ที่ว่า "ต้องบอกว่าเป็น URL หรือไฟล์"
ยังอยู่ แต่ตอนนี้สื่อด้วย **การมี/ไม่มีป้าย** แทน — และครึ่งที่ต้องใช้คำเตือนจริงๆ คือฝั่ง
"กำลังจะออกไปนอกระบบ" ไม่ใช่ฝั่งไฟล์ของเราเอง


---

## 30. ⚠️ TEMPLATE_TOOLS = กับดักที่ทำให้ workflow หลายขั้นทำงานไม่ได้ (2026-08-20)

### อาการที่ผู้ใช้เจอ
ถามให้ ALPHA จับคู่ Agent/Skill กับ SDLC gap → ตอบว่า "กำลังตรวจสอบ… โปรดรอสักครู่" แล้วหยุด ·
ถามซ้ำ → ได้ **card list 116 รายการดิบๆ + ปุ่มโหลด CSV** ไม่มีการวิเคราะห์ · ถามซ้ำอีก → เริ่มใหม่
เหมือนลืมคำถาม **สามอาการนี้มาจากสาเหตุเชิงโครงสร้าง 3 อย่าง ไม่ใช่ prompt เขียนไม่ดี**

### 🔴 สาเหตุที่ 1 — `TEMPLATE_TOOLS` ตัดจบเทิร์นทันที
`ChatAssistant.jsx` มี `TEMPLATE_TOOLS = { query_library, query_sdlc, get_agent_detail,
connection_suggest }` — ผลของ tool กลุ่มนี้ถูก **render เป็นการ์ดที่ client แล้ว `break` ออกจาก loop
ทันที ไม่ส่งกลับให้โมเดล** (ออกแบบไว้เพื่อประหยัด cost)

**แต่ workflow จับคู่ gap ขั้นที่ 2 คือ `query_library({sdlcMapped:'unmapped'})` พอดี**
→ โมเดลขอรายชื่อมาเพื่อวิเคราะห์ แต่ client พิมพ์เป็นการ์ด 8 ใบแล้วจบเทิร์น
**โมเดลไม่เคยเห็นผลลัพธ์เลย จับคู่ไม่ได้ตั้งแต่แรกโดยโครงสร้าง**

→ แก้ด้วย `isAnalysisCall(name, args)` — **เกณฑ์อยู่ที่ ARGUMENT ไม่ใช่ชื่อ tool**
`query_library({owner})` = browse (render การ์ด) · `query_library({sdlcMapped})` = analysis
(ส่งกลับให้โมเดล) · เป็นการ generalize ข้อยกเว้น `query_sdlc({withAgentCounts})` ที่มีอยู่เดิม
⛔ **เพิ่ม argument วิเคราะห์ใหม่ให้ tool ที่อยู่ใน TEMPLATE_TOOLS เมื่อไหร่ ต้องเพิ่มใน
`isAnalysisCall()` ด้วยเสมอ ไม่งั้นจะเจอบั๊กเดิมซ้ำ**

### 🔴 สาเหตุที่ 2 — `MAX_LOOP = 3` ไม่พอ
workflow ต้องใช้ query_sdlc → query_library → capability_search → **compose** = 4-5 รอบ
พอเกิน loop จะตกไปที่ `finalText === null` → ตอบ "ขอโทษครับ ลองถามใหม่อีกครั้งนะครับ"
→ **ขึ้นเป็น 6** · ถ้าจะเพิ่ม workflow หลายขั้นอีกในอนาคต ต้องเช็คเพดานนี้ก่อนเสมอ

### 🔴 สาเหตุที่ 3 — โมเดลตอบว่า "กำลังตรวจสอบ" แล้วจบเทิร์น
**นี่คือบั๊กเดียวกับที่ §15 บันทึกไว้ว่าแก้แล้วด้วยกฎใน prompt — และมันกลับมาอีก 2 ครั้ง**
บทเรียน: **กฎใน prompt บังคับพฤติกรรมนี้ไม่ได้จริง ต้องดักที่ client**
→ `isStallAnswer(text)` ใน `ChatAssistant.jsx`: ถ้าคำตอบเข้า `STALL_RE`
(กำลังตรวจสอบ/โปรดรอ/เดี๋ยวผม/จะดำเนินการ…) **และ** ไม่มี `@@` **และ** ยาว < 500 ตัวอักษร
→ ไม่รับเป็นคำตอบสุดท้าย วน loop ต่อพร้อม nudge (สูงสุด 2 ครั้ง)

⚠️ **สาเหตุที่ 3 คือคำอธิบายของอาการ "เหมือนมันลืมคำถาม" ด้วย** — `toolResults` เป็น per-turn
พอ stall แล้วจบเทิร์น ผลลัพธ์ tool ที่หามาได้ทั้งหมด**หายทิ้งหมด** เทิร์นถัดไปเริ่มจากศูนย์

### บทเรียนรวม
เพิ่ม "ความสามารถ" ให้แชทด้วยการแก้ prompt + เพิ่ม tool parameter อย่างเดียว **ไม่พอ**
ต้องไล่ดู control flow ของ `ChatAssistant.jsx` ด้วยว่า workflow ที่เขียนไว้ใน prompt
**รันจนจบได้จริงไหม** (template short-circuit / เพดาน loop / เงื่อนไขจบเทิร์น)


---

## 31. 🔴 แชทกุชื่อ Agent ขึ้นมาเอง — และวิธีที่แก้ (2026-08-20)

### สิ่งที่เกิดขึ้นจริง
หลังเปิดให้ ALPHA "จับคู่ Agent/Skill กับ SDLC gap เอง" มันเสนอชื่อพวกนี้ให้ผู้ใช้:
`Vendor Proposal Compliance Validator` · `Contract Validator Assistant` ·
`Contract Monitoring Assistant` · `Vendor Screening & Qualification Assistant` ·
`Self-service test data creation` · `Test Data`
**ตรวจกับ Firestore แล้ว: ไม่มีสักตัวเดียวจาก 251 doc — กุขึ้นมาทั้งหมด 6/6**
ผู้ใช้อ่านแล้วเชื่อว่าองค์กรมีเครื่องมือพวกนี้อยู่จริง — นี่คือความเสียหายที่ร้ายแรงที่สุดของ
เครื่องมือประเภท catalog

### ทำไมถึงกุ (ไม่ใช่เพราะ prompt เขียนไม่แรงพอ)
prompt เขียนห้ามไว้ชัดเจนแล้วว่า "ชื่อทุกตัวต้องมาจากผลลัพธ์ tool" **แต่มันกุอยู่ดี**
เพราะถูกสั่งให้ทำงานที่ทำไม่ได้: `query_library({sdlcMapped:'unmapped'})` คืน
**ชื่อ + owner + tier เท่านั้น ไม่มี description** → จับคู่กับ process จากชื่อล้วนๆ ไม่ได้
พอทำงานที่สั่งไม่ได้ โมเดลก็เติมช่องว่างด้วยชื่อที่ "ฟังดูน่าจะใช่"

> **บทเรียน: ถ้าให้โมเดลทำงานที่ข้อมูลในมือทำไม่ได้ มันจะกุ ไม่ใช่ยอมแพ้
> การเพิ่มคำสั่ง "ห้ามกุ" ในprompt แก้ไม่ได้ ต้องแก้ที่ว่ามันมีข้อมูลพอไหม**

### วิธีแก้: ย้ายการจับคู่ออกจากโมเดล ไปคำนวณใน `skills.js`
tool ใหม่ **`sdlc_gap_match`** — ระบบจับคู่ให้เสร็จแล้วส่งให้โมเดล **โมเดลมีหน้าที่แค่
"อธิบาย + จัดลำดับ"** ชื่อที่มันไม่ได้รับมา จะพิมพ์ออกมาไม่ได้เชิงโครงสร้าง
(หลักการเดียวกับ @@ card protocol ข้อ 18 — ไม่ให้โมเดลผลิตข้อเท็จจริงที่ต้องอาศัยความจำ)

### ⚠️ เกือบพลาดซ้ำรอยข้อ 18: อย่าจัดอันดับด้วย trigram
เวอร์ชันแรกของ tool นี้จัดอันดับด้วย `scoreText()` (keyword/trigram) — **วัดผลจริงแล้วได้ขยะ**:
`Proposal and TOR` → "AI Agent Library Chat Assistant" (score 60) ·
`Legal & Compliance` → "TDG – Test-Driven Generation"
คือการสร้าง lexical matcher ที่ข้อ 18 อุตส่าห์รื้อทิ้งไปแล้วขึ้นมาใหม่ · shortlist ที่เต็มไปด้วย
ขยะไม่ได้ดีกว่าการกุชื่อเท่าไหร่ — มันแค่ย้ายความสับสน

**สัญญาณที่ใช้จริง = Approve Area (ข้อ 20)** ซึ่งเป็น mapping ที่คนคัดไว้แล้ว:
- `PROCESS_AREA[processId]` ครอบคลุม **29/29 gap process**
- candidate = unmapped agent ที่ `agentApproveAreas()` มี area เดียวกัน
- ผลจริง: จาก 116 ตัว เหลือ pool ละ 0-16 ตัวที่สมเหตุสมผลตามสายงาน
- `scoreText` เหลือหน้าที่แค่ **จัดลำดับภายใน pool** ไม่ได้ตัดสินว่าใครเข้า/ไม่เข้า

**ผลลัพธ์จริง: matched 17 · noCandidate 12 · candidate 41 ตัว มีจริงทุกตัว 100%**
⭐ **`noCandidate` คือฟีเจอร์ ไม่ใช่ข้อบกพร่อง** — process กลุ่ม SIT ได้ pool=0 เพราะไลบรารี
ไม่มีอะไรรองรับจริงๆ **การตอบว่า "ไม่มี ต้องสร้างใหม่" คือคำตอบที่ถูก** เวอร์ชัน trigram
เคยยัดเยียด candidate ให้ทุก gap จนไม่เหลือคำว่า "ไม่มี" เลย

### กฎถาวร
⛔ **ห้ามให้โมเดลเป็นคนผลิตชื่อ entity จากไลบรารีเด็ดขาด** ไม่ว่าจะเป็น agent/skill/process
ชื่อต้องมาจาก tool result เสมอ · ถ้าจะเพิ่มความสามารถ "วิเคราะห์/จับคู่/แนะนำ" อะไรก็ตาม
ให้ถามก่อนว่า **"ข้อมูลที่ส่งให้โมเดลพอให้ทำงานนี้จริงไหม"** ถ้าไม่พอ → เขียนเป็น tool ที่คำนวณ
ให้เสร็จ อย่าสั่งให้โมเดลเดา


---

## 32. Batch 2026-09-23 — Owner edit / Virtual Assistant / ลบ Process Owner filter / merge ทีมนก

> 📄 **รายละเอียดเต็มอยู่ที่ [`docs/CHANGELOG-2026-09-23.md`](docs/CHANGELOG-2026-09-23.md)**
> (เหตุผลเบื้องหลังทุกข้อ + ตัวเลขที่ตรวจกับ Firestore จริง + verification ที่รัน)

สรุปสั้น — **ขึ้น production ครบแล้ว** commit `5ce006c` + `a786a31`:

1. **Tech Innovation 15 ตัว → `reusable: 'Non-reusable'`** (`functions/backfill-ti-reusable.cjs`)
   ต้องใช้ Admin SDK เพราะทั้ง 15 อยู่ 100%/approved → `isReadyToUseLocked` ซ่อน field
2. **Admin แก้ Owner ได้ในฟอร์ม Edit** เมื่อ `normalizeProgress(devProgress) < 100`
   — `canEditOwner()` ใน `agentUtils.js` · `ComboInput` (owner เป็น free text ไม่ใช่ enum)
   · **Write 2d = updateDoc แยก** (เหตุผลเดียวกับ Write 2b/2c/4 §27)
   · **ไม่ต้องแก้ rules** เพราะ branch `isAdmin()` อนุญาตทุก field อยู่แล้ว
3. **Category `Virtual Assistant`** — คีย์**แรกสุด**ของ `CATEGORY_AREA` = กลไกปักบนสุด sidebar
   (⛔ ย้ายบรรทัดนั้น = ย้ายตำแหน่ง) · แท็ก **28 doc แบบ append** (`tag-virtual-assistant.cjs`)
   · ⚠️ map ไป `Platform, DevOps & Operations` เพราะ **"Conversational AI / NLP" ไม่มีใน
   `AREA_ORDER` 16 ค่า** — มีผลกับของใหม่เท่านั้น (28 doc มี stored area = layer 1 ชนะ)
4. **ลบ filter Process Owner** ออกจาก `SDLCTab.jsx` — ⛔ **เก็บข้อความ display-only ไว้**
5. **merge `นกต่อ`/`นกรู้`/`นกคุ้ม` → `นกลงทุน`** (13 doc, แก้ทั้ง `owner` และ `team`) +
   retire 3 ชื่อจาก `/config/schema.team` (65→62, ต้องใช้ Admin SDK เพราะ rules เป็น grow-only)
   · ⛔ **ไม่แตะ `agentName`** — §25: ลูกเก็บชื่อ parent ใน `matchingAgent` rename เงียบๆ = ลูกหลุด
   · ⏸️ ยังค้าง: 11 ชื่อที่มี prefix นก รอเคาะรูปแบบ (`agent_0132/0133` ใช้ `Nok -` อังกฤษ)

**ไม่ได้ deploy functions และไม่ได้ publish rules ในรอบนี้** · ไม่ต้อง rebuild vector เพราะ
`buildEmbedText()` ไม่ได้ embed `reusable`/`owner`/`team` · **ไม่แตะไฟล์ Workshop เลย**

---

## 33. Role Group = Primary ที่ AI จำแนก + เก็บใน DB · Blueprint สี Human/AI (2026-09-24)

### ที่มา
การ์ด Role Coverage เดิมนับ **ทุก role** (1 รายการนับได้หลายการ์ด ยอดรวม ~326) · ผู้ใช้ต้องการ
**1 รายการ = 1 กลุ่ม (Primary)** · pilot Gemini read-only 5 รอบ เทียบกับ sheet ที่คนจัดเอง:
v5 = **Name → Description (TBC → name+role) → Related Role (ยืนยัน) → Output (ยืนยัน)** ตรงกับคน
**88% (166/189)** ดีที่สุด · ใส่ relatedRole ก่อน description = ถอยกลับไปจัดตาม "คนสร้าง" (เช่น
banking chatbot ติด AI Engineer → Software Engineer)

### Field บน `agents` (เขียนด้วย Admin SDK)
`roleGroup` (1 ใน 15 key ของ `ROLE_GROUP_ORDER`) · `roleGroupSecondary` (≤2) · `roleGroupReason` ·
`roleGroupSource` (`'ai'` | `'admin'`) · `roleGroupAt`
- **ไม่ต้องแก้ rules**: ไม่อยู่ใน `hasOnly()` ไหน → user ทั่วไปเขียนไม่ได้ · admin แก้ผ่าน branch `isAdmin()` (Write 2e)
- ไม่ embed → ไม่ต้อง rebuild vector

### ⛔ กฎเหล็ก: AI ไม่เขียนทับ
`needsRoleGroup()` = approved + ไม่ archived + **ยังไม่มี `roleGroup`** เท่านั้น · ตัวเลขที่เคยวิเคราะห์แล้ว
ต้องไม่ขยับเอง (ผู้ใช้สั่ง) · แก้ได้ทางเดียวคือ admin เลือกใน Edit form (`roleGroupSource:'admin'`)
· รายการที่จัดแล้วถูกส่งให้ AI ดูเป็นตัวอย่าง (`pickExamples`: role/category ทับกัน ≤20) ให้ของใหม่สอดคล้อง

### เส้นทาง
- **approve** → `PendingApprovalModal.handleApprove` เรียก `classifyRoleGroups([parent, ...siblings])`
  **ครั้งเดียวนอก loop** fire-and-forget (`src/lib/roleGroupClassify.js`) → callable `classifyRoleGroup`
- **เก็บตก** → แถบ "Classify Missing Items" ในหน้า Role Group Management (โผล่เฉพาะเมื่อมีรายการยังไม่จำแนก, admin เท่านั้น, `missingOnly`)
- **ยังไม่ถูกจำแนก** → การ์ดใช้ alias ตัวแรก (`roleGroupsOf()[0]`) + header บอก "N awaiting classification"
- ⚠️ bulk import/สคริปต์ไม่ผ่านปุ่ม approve → ต้องกดเก็บตกหรือรัน `backfill-role-group.cjs`

### Blueprint (เฉพาะกล่องนี้ — ส่วนอื่นของ Dashboard ยังใช้ ST_DEF)
`hitlLevel(progress, hml)` ใน `status.js`: To Do → **Human** `#004E85` · In Progress/Pilot/Ready+`hml` →
**Gen AI + Human** `#FF761E` · Ready + `!hml` → **Gen AI** `#0EB678` (สีวัดจาก pixel รูปที่ผู้ใช้ให้)
· tile = level ที่ **มีมากที่สุด** ใน process (เสมอ → เอียงไปทาง AI) · ผลจริงวันแรก: Gen AI 0 tile
เพราะใน process ส่วนใหญ่ ของที่ Ready+ไม่มี HML ยังเป็นเสียงข้างน้อย — ถูกต้องตามกฎ ไม่ใช่บั๊ก

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `functions/roleGroupRules.js` | ⭐ prompt v5 + schema enum + `needsRoleGroup` + `pickExamples` + `classifyWithAi` ที่เดียว |
| `functions/verify-role-group.cjs` | **รันก่อน deploy** — 14 เคส offline รวม key ตรงกับ `src/lib/roleGroups.js` |
| `functions/backfill-role-group.cjs` | เติมครั้งแรก (dry-run default) · เขียนเฉพาะที่ยังไม่มี |
| `src/components/DashboardRoleView.jsx` | การ์ด Primary + Blueprint 3 สี |
| deploy | `npx firebase-tools deploy --only functions:classifyRoleGroup,manageRoleGroups` (scoped เสมอ §11) |

### Role Group Management (2026-09-24, รอบ 2)
- ⭐ **`/config/roleGroups` = source of truth ของกลุ่ม** `{groups:[{key,label,roles,definition}], history[]}`
  ลำดับ array = ลำดับการ์ด · **`key` ห้ามเปลี่ยน** (เป็นค่าใน `agent.roleGroup`) แก้ได้แค่ `label`
  · ⛔ **ห้าม hardcode กลุ่มในโค้ดอีก** — `ROLE_GROUP_ORDER`/`RAW` ใน `roleGroups.js` และ
  `DEFAULT_ROLE_GROUPS` ใน `functions/roleGroupAdminRules.js` เหลือเป็น fallback + seed เท่านั้น
- เมนู ☰ **Role Group Management** (admin + committee) → `RoleGroupManagerModal.jsx`
  → callable **`manageRoleGroups`** (ไม่แก้ rules; `/config/{id}` client เขียนได้แค่ admin อยู่แล้ว)
  action: `upsertGroup` · `reorder` · `deleteGroup {key, moveTo}` (บังคับเลือกปลายทาง) ·
  `moveItem` (แก้รายตัว → `roleGroupSource:'admin'`) · `reclassifyGroup` (AI จัดใหม่ **เฉพาะ AI-set**)
- แก้ role/definition ของกลุ่ม = มีผลกับการจำแนก **ของใหม่** (prompt สร้างจาก config) · ของเดิมไม่ขยับ
- ช่อง Role Group ใน Edit form **ถูกเอาออกแล้ว** — แก้รายตัวผ่านหน้า Management เท่านั้น
- `useRoleGroups()` (`src/hooks`) อ่าน config สด · `seed-role-groups.cjs` สร้าง doc ครั้งแรก (ไม่ทับของเดิม)

---

## Portfolio task links = Adoption (2026-09-25)

- Portfolio task `agents[]`/`skills[]` (these hold **names**, not ids) are counted as adoption: **1 task + 1 agent = 1**, added into `agentStats.endpointClicks`. Removing the link or deleting the task subtracts it. **`task.contribute` does not count.**
- Trigger `syncPortfolioAdoption` (Library `functions/index.js`) watches the `portfolio` DB and reads only. Markers are stored in `agentEvents/{agentId}__task__{projectId}__{taskId}` (`kind:'task'`). The counter moves only when a marker is created or deleted, inside the same transaction.
- Rules: `functions/portfolioAdoptionRules.js` (checked by `verify-portfolio-adoption.cjs`). Reconcile: `portfolioAdoption.js`. Backfill: `backfill-portfolio-adoption.cjs` (dry-run by default, `--apply`).
- Name matching: only approved agents, case/space folded. A name shared by 2 or more agents is skipped. Renames approved after 2026-09-25 store `previousName` so the old name still matches; older renames have no alias.
- Usage Report shows these rows with Source = Portfolio, Adopter = the task PIC, and the project/task name.

---

## Microsoft Teams notifications (2026-09-28)

- Provider `teams-flow` (`functions/mailer.js`) **replaces email**. It is switched in `/config/mail.provider`, so no redeploy is needed. Rollback: set `provider: 'none'`.
- Path: `notifyEvent` → `buildNotification` (same routing as email) → one POST per recipient to a Teams Workflow ("When a Teams webhook request is received" → "Post card in a chat or channel", Flow bot, Chat with Flow bot, Recipient = `triggerBody()?['recipient']`, Card = `triggerBody()?['card']`).
- The webhook URL is stored **only** in Secret Manager `TEAMS_FLOW_URL`. Never put it in Firestore, git or chat.
- `/config/mail.teamsDomains`: only these domains are sent to (the Flow bot can DM only people in the flow owner's tenant). Everyone else is logged in mailLog as `skippedDomain`. `allowRecipients` is the rollout guard.
- ⛔ **Approver notifications go only to `tinnapat.p@arise.tech` — user order 2026-09-28. Keep it this way until the user says to change it.**
  - This is set in `/config/mail.approverOverride: ['tinnapat.p@arise.tech']`. It replaces the approver side of every event: `agent.pending`, `deploy.requested`, `rename.requested`, and the approver half of `agent.ready`.
  - Creator/requester notifications go to the **real** people.
  - `teamsDomains` = `arise.tech`, `infinitaskt.com` (krungthai.com not tested yet, so it is not included). `allowRecipients` is empty.
  - Do not remove `approverOverride` or change `teamsDomains` yourself.
- **Email via the same Flow (2026-09-28):** `/config/mail.emailEnabled: true`. Every recipient (any domain, including krungthai.com) gets an email; Teams is sent only within `teamsDomains`. The payload carries `teams`/`email`/`html` for each recipient.
  - The flow checks each flag with `string(triggerBody()?['email'])` compared to the text `true`. Comparing against a boolean ends up false.
  - Email is sent with "Send an email (V2)", From (Send as) = `ai.agent.library.group@infinitaskt.com`. This is a **Microsoft 365 Group, not a shared mailbox**: "Send from a shared mailbox" fails with `ErrorGroupIsUsedInNonGroupURI`.
  - The Teams branch has run-after set to success/failed/skipped, so if email fails Teams still sends.
  - To stop only email: `emailEnabled: false`.
- The card gets a deep link: approver events → `/?view=pending`, other events → `/?agent=<id>`. `App.jsx` opens it after login, then strips the params. Ready to Use with an http endpoint also gets an "Open Endpoint" button. Test: `node functions/verify-teams.cjs`.

---

## Skill → Agent link requests (2026-09-30)

- **Cause of wrong links:** `PreRegModal` used to write the AI's `suggested_matching_agent` straight into `matchingAgent` at submit, and **nobody confirmed it** (e.g. Deck Builder → JO Deck Generator, another team's agent).
- **Now:**
  - Only a Skill whose submitter ticks "Request link to …" gets `linkSuggestion: {agentId, agentName, status:'pending', source:'ai'}`. `matchingAgent` stays empty.
  - The request waits in the Pending queue, section **Link Request**.
  - Accept = callable `decideLinkSuggestion` → adds the skill to `target.childSkillIds` (a doc-ID link, §27).
  - While it waits, the skill stays an independent item.
- **Who may decide:** admin · staff · approver of the **target agent's** area (stored `approveArea`) · creator of **either side**. Committee is not included.
  - Server: `functions/linkRules.js` (`verify-link-rules.cjs` 10/10). Client mirror: `canDecideLink()` in `pendingQueue.js`. Counts toward the badge.
- **Notifications:** `link.requested` → creators of the target agent + approvers (approverOverride applies). `link.decided` → creators of the skill.
- **Display:** the "Agent" row on a skill = `agentsOfSkill(skill, allAgents)` = union of `matchingAgent` (only names that still exist) + parents that link by `childSkillIds`.
- **Data cleaned 2026-09-30:**
  - 7 parent names that no longer existed: `CA: Fraud Detection` → `Fraud Detection`, `Nok - Compliance` → `นกลงทุน - Compliance`, `CA: Income reconcile` → cleared.
  - 3 Tech Innovation `.md` files: Guardrail Agent → `VA Agent (Orchestrator Agent)`.

---

## Users reset to role "user" by themselves (incident 2026-10-01)

- **Symptom:** tanyarat.r@infinitaskt.com went from Committee to user and lost all 16 Approve Areas. An admin restored her at 08:39.
- **Cause (two bugs together):**
  1. `useAuth.js` provisioned whenever the `/users/{uid}` snapshot said the doc was missing. A **cache-only** snapshot during a network blip says exactly that.
  2. `claimPendingRoleGrant` then ran `userRef.set({role:'user'...})` **without merge**. The Admin SDK bypasses rules, so it overwrote the real doc.
  - Evidence: Auth account since 2026-07-01, but users `createdAt` = 2026-10-01 06:39, which matches a claim call at 06:39 in Cloud Logging.
- **Others affected:** these docs were recreated by the same bug: jaruwat.w (09-28), titiphong.t (09-29), supitchaya.w (09-22). They were already `user`, so the user confirmed nothing needs changing. Detection = users `createdAt` much later than the Auth `creationTime`. PITR is off (retention 1h), so previous roles cannot be read back.
- **Fix:**
  - The server is create-only: `functions/userProvision.js` `createUserDocOnce()` uses `.create()` and does nothing if the doc exists.
  - The client ignores a `fromCache` missing doc (`includeMetadataChanges`).
  - New trigger `auditUserRole` writes every role/approveAreas change to `/userRoleAudit`. `source` is admin-ui / provision / delete / other. UserManagementModal stamps `updatedBy`.
  - No alert and no PITR (user decision).
- Test: `node functions/verify-user-provision.cjs` (9 cases).

---

## Approve Area / Category update (2026-10-01)

- **Approve Area is now 20:**
  - "Governance, Risk & Procurement" was split into **Governance & Compliance** + **Procurement**. Process 1.3 → Procurement; 1.4/1.6, the category Compliance & Governance, and the roles Compliance Officer/CIO → Governance & Compliance. The 10 people who held the old area got both new ones.
  - Added **People**, **Resource Management** and **Financial**. Nobody holds them yet; the user will assign them.
- **New categories:**

  | Category | Area |
  |---|---|
  | People Development | People |
  | Resource Planning | Resource Management + Delivery Management |
  | Financial | Financial |
  | Procurement | Procurement |

  - Resource Planning is the first category that maps to **2 areas**. A `CATEGORY_AREA` value may now be an array, and layer 5 plus `seed-approve-area-schema.cjs` support it.
- **Sidebar order** = the key order of `CATEGORY_AREA`, grouped Management / Design / Engineering / Quality / Operations / Products. Virtual Assistant stays first.
- **Retagged (append):**
  - Resource Planning: Skill Matching and Resource Allocation, tshirt-sizing, demand-request-generator, Timeline Estimation
  - People Development: Security People Intelligence Agent, fast-onboard
  - Financial: AI Governance, AI Governance Cost Estimation, AI Governance Proposal Deck Builder
  - Procurement: nothing yet
- **Rename:** "AI Governance Cost Planner" → **AI Governance** (`previousName` kept). Similarity Check moved from Copilot to AI Governance.
- **Recheck results:**
  - The resolver has 0 orphans; every item resolves to an area.
  - Live AI check: 4 test drafts each got the matching new category/area, and a draft with no fitting category got `proposed_new_category`.
- **Consistency fixes (same day, after the recheck):**
  - `categoryAreas()` / `isMultiAreaCategory()` in `approveAreas.js` are the only places to read a category's area(s).
  - Submit (PreRegModal) adds every area of a multi-area category to the AI's area.
  - Edit form: an admin adding a category pre-adds its area(s), which they can remove. Removing a category never strips an area.
  - Category Proposals panel:
    - Approve now also adds the chosen area to the agent.
    - Reject requires an "Assign Category" (default = fallback), which replaces the fallback and adds its area(s). It is stored as `resolvedCategory`.
  - 🔴 **The seed script was overwriting categories approved through the UI**. This is why "Orchestration & Automation" disappeared. Now `mergeCategories()` keeps any category still in the schema that has a `categoryAreaMap` entry, placed after the code order (`--self-test`). To retire one, delete its `categoryAreaMap` entry first.
  - The "Orchestration & Automation" proposal now has `status:'retired'` and was not restored.
  - `verify-notify.cjs` covers all 13 events; `verify-agent-ready.cjs` computes from live data. Every suite passes.

---

## Delay / at-risk alerts to Creators (2026-10-05)

- **What:** Every Monday 13:00 (Asia/Bangkok; changed from Mon 09:30 + Thu 13:00 on 2026-10-08) each Creator gets ONE digest (Teams card + email via the existing `teams-flow` transport) of their items to update. Business days = Mon–Fri only, no holiday calendar.
- **Categories (one per item, in this priority) — v2 2026-10-05:** Delayed (launchDate passed) → due within 5 business days → At risk within 10 business days (`timelineStatus()==='risk'`) → then CALENDAR days: To Do > 30 from `createdAt` · In Progress with no progress save > 30 (`progressUpdatedAt`) · In Progress > 60 without launchDate · Pilot > 30 without launchDate · Pilot > 60 with launchDate (all from `phaseSince`). Missing clocks fall back to `createdAt`.
- **`progressUpdatedAt`** = last progress save of ANY size (same bucket counts). Stamped by progress save + cascade, deploy request + cascade, create. In the 3 progress `hasOnly` lists of `firestore.rules`.
- ⚠️ Existing items' clocks (`phaseSince`, `progressUpdatedAt`) were reset to `createdAt` by `backfill-alert-clocks.cjs` (user decision) — first rounds flag nearly every In Progress item older than 30 days until its creator saves progress.
- **Excluded:** not approved, archived, 100%, linked sub-skills (`isPairedSubSkill`). Recipients = `creatorEmails` only (no approvers).
- **Rules:** `functions/delayAlertRules.js` (pure). It PORTS `timelineStatus`/`autoFitRange`/`getType`/`normalizeProgress`/`isPairedSubSkill` — `verify-delay-alerts.cjs --live` loads the real `src/lib` files and fails on any drift. Edit both sides together.
- **`phaseSince`** (new agent field) = when the item entered its current status bucket. Stamped only when the bucket changes (`phaseChanged()` in `src/lib/status.js`): progress save + its cascade, deploy request + cascade, create (PreRegModal, EditAgentModal new skill). `markAgentReady` (→100%) does not stamp it (alerts ignore Ready to Use). Existing docs backfilled from `updatedAt` (approximate) by `backfill-phase-since.cjs`. Added to the 3 progress `hasOnly` lists in `firestore.rules`.
- **Delivery = queue:** scheduler `delayAlertsMon` (the Thu one was removed) only build `/alertRuns/{runId}` + `/items/{sha1(email)}` and enqueue one Cloud Task per digest, 10 s apart, to `sendDelayDigest` (retries 5×, concurrency 1). runId = Bangkok wall clock → a retried scheduler reuses the same run + task ids; a digest already `sent` is a no-op.
- **Switch `/config/alerts`** `{ enabled, dryRun, reviewers[] }`. Missing doc = off. `dryRun` (default true): only digests addressed to `reviewers` are really sent; the rest are logged as `dry-run` in `/mailLog` (`type: delay.digest`).
- Deploy scoped: `--only functions:delayAlertsMon,sendDelayDigest (delete the old one with `functions:delete delayAlertsThu`)` (needs Cloud Scheduler + Cloud Tasks APIs).
- ⚠️ **IAM (granted by the user 2026-10-05):** the compute SA `526359843242-compute@developer.gserviceaccount.com` needs `roles/cloudtasks.enqueuer` + `roles/iam.serviceAccountUser` (no condition). Without them the scheduler fails with "lacks IAM permission cloudtasks.tasks.create" and nothing is queued. `gcloud add-iam-policy-binding` asks for a condition because of the Wiz binding — answer **None**.
- Run status: `queued` → `done` when every item is final (`finishRunIfComplete`). runId = Bangkok minute, so a manual re-trigger makes a NEW run (only a retry within the same minute is deduped).
- **Live since 2026-10-05:** test run `2026-10-05-1626` sent 1 real + 45 dry-run, 9.0–10.3 s apart. Then `/config/alerts.dryRun = false` → first real round is the next schedule (Thu 13:00).

---

## Manage Endpoint File for creators + `file.updated` (2026-10-07)

- **Menu:** ☰ Manage Endpoint File now shows for role `user` **only when they created ≥1 deploy-approved item**, and the picker lists only their own items. This reverses the 2026-10-01 V7 hide for creators. Other roles are unchanged.
- **One predicate:** `canAttachFileTo()` in `src/lib/endpointFiles.js` drives both the menu (`App.jsx`) and the picker (`UploadEndpointFileModal.jsx`). It mirrors `checkUploadPermission()`/`checkAgentActor()` on the server; edit both together.
- **New event `file.updated`** (`functions/notifyRules.js`):
  - Recipients: creators + area approvers (`approverOverride` applies). The uploader is excluded, using the email from the auth token, never the client.
  - Sub-skills are notified (`allowSubSkill`); fresh uploads only (within 10 min).
  - Fired only from the menu upload. Not for identical re-uploads (`unchanged`), and not in the 100% flow, which already sends `agent.ready`.
  - `excludeActor` / `allowSubSkill` are per-event flags; other events behave exactly as before.
- **Client whitelist bug fixed the same day:** `TYPES` in `src/lib/notify.js` lacked `link.requested`/`link.decided`, so those calls were dropped before reaching the server (0 rows in `/mailLog`). ⛔ Keep `TYPES` equal to `EVENT_TYPES` in `functions/notifyRules.js`.
- Tests: `verify-notify.cjs` (21/21, 7 new `file.updated` cases). `verify-endpoint-files.cjs` now asserts approver reach over **all** their areas (it assumed one area and drifted 26 vs 44).

## Company-account gate (security fix 2026-10-09)

**ปัญหาเดิม:** `isSignedIn()` ใน rules เป็นแค่ `request.auth != null` → domain check มีแค่ใน React. ใครก็ได้ที่มี Google account (เช่น Gmail ส่วนตัว) sign in ผ่าน SDK ด้วย apiKey สาธารณะ → self-create `/users/{uid}` role `user` (หรือเรียก `claimPendingRoleGrant` ซึ่งใช้ admin SDK) → ผ่าน `isKnownUser()` อ่านข้อมูล agent ได้

**มาตรฐานใหม่ (เหมือน VoteCup):** request นับว่า signed-in ก็ต่อเมื่อ `email_verified == true` **และ** domain อยู่ใน allowlist (`arise.tech`, `infinitaskt.com`) — บังคับ 3 ชั้น:
| ชั้น | ที่ไหน |
|---|---|
| Rules | `isSignedIn()` ใน `firestore.rules` (role helper ทุกตัวผ่านตัวนี้) + `agents` update ครอบด้วย `isSignedIn() && (...)` เพราะบาง branch เช็คแค่ `createdBy` |
| Functions | `requireCompanyUser(request)` ใน `functions/index.js` — **ทุก onCall ต้องเรียก** (callable ใหม่ต้องใส่ด้วย) |
| Client | `isAllowedUser(user)` ใน `src/lib/firebase.js` (domain + `emailVerified`) ใช้ใน `useAuth.js` |

- **เพิ่ม/ลบ domain ต้องแก้ 3 ที่พร้อมกัน:** `ALLOWED_EMAIL_DOMAINS` (client), `ALLOWED_EMAIL_DOMAINS` (functions), regex ใน `isSignedIn()` (rules)
- ทดสอบใน Firestore emulator แล้ว: verified @arise.tech / @INFINITASKT.com ผ่าน; unverified, @gmail.com (แม้มี `/users` doc), @krungthai.com, `@arise.tech.evil.com` → 403
- Deploy แล้ว: rules publish ผ่าน Console (`ai-agent-lib`), functions scoped 17 callable, hosting — commit `c394357`
- **ยังค้าง:** (1) ตรวจ `/users` หา doc ของบัญชีนอก domain ที่สร้างไว้ก่อน fix (ตอนนี้เข้าอะไรไม่ได้แล้ว แต่ doc ยังอยู่) (2) `/config/timeline` — viewer ใน `viewers[]` ยังเขียนทับได้ทั้ง doc รวมถึงรายชื่อ `viewers` เอง

## 34. Category grouping — named collapsible groups (2026-11-06)

Sidebar จัดกลุ่ม 26 category (จาก `/config/schema.category`) เป็น **7 กลุ่มมีชื่อ** กดหัวกลุ่มเพื่อยุบ/ขยายได้
(session-only, ไม่ persist — ทุกกลุ่มกางเป็นค่าเริ่มต้น เหมือน VIEW/SORT dropdown)

| ลำดับ | กลุ่ม | หมายเหตุ |
|---|---|---|
| 1 | Business & Product | **derive จาก `VERTICAL_CATEGORIES`** (spread) — เพิ่ม product vertical ใหม่แล้วติดกลุ่มนี้อัตโนมัติ |
| 2 | Support Functions | Requirements & Product · Project & Delivery · Compliance & Governance · Resource Planning · People Development · Financial · Procurement |
| 3 | Design & Content | UX Research · Design & UI · Writing & Content |
| 4 | Engineering | Architecture · Software Development · Data & Analytics |
| 5 | Quality | SIT · QA · Security |
| 6 | Operations | DevOps & Platform · SRE & Reliability · Incident Management |
| 7 | Assistants | Virtual Assistant |

### Single source of truth — `src/lib/approveAreas.js`
- `CATEGORY_GROUPS` (array, เรียงตามลำดับที่แสดง) → derive `CATEGORY_ORDER` (ชื่อกลุ่มเรียง), `CATEGORY_GROUP` (reverse map), `CATEGORY_FALLBACK_GROUP = 'Unassigned'`, `categoryGroupName()`
- **`groupCategories(categories) -> [{ group, items }]`** — bucket ตาม `CATEGORY_GROUP`; กลุ่มว่างถูกตัดออก; **รักษา input order ภายใน bucket**; ชื่อที่ไม่รู้จักไปกองท้าย `Unassigned` (schema เป็น grow-only → ของใหม่ไม่หาย); `[]` → `[]` (empty-state เดิมไม่พัง)
- ⛔ **ห้าม inline logic นี้ที่ call site** — กฎเดียวกับ `normalizeProgress`/`getType`/`agentApproveAreas`

### ลำดับภายในกลุ่ม = input order ไม่ใช่ `.items` order (Ruling 2026-11-06)
`items` ใน `CATEGORY_GROUPS` ตัดสิน **สมาชิก** ของกลุ่มเท่านั้น ลำดับที่ render จริงคือลำดับของ `categoryOptions`
(= `Object.keys(CATEGORY_AREA)` ที่ `seed-approve-area-schema.cjs` เขียนลง schema) — **ไม่ใช่** ลำดับใน `items`
(เช่น Compliance & Governance ไปอยู่ท้าย Support Functions ไม่ใช่ที่ 3) · ตรงกับ contract ของ `groupCategories`
+ test case 6 + โน้ต key-order เหนือ `CATEGORY_AREA` · ถ้าจะยึดลำดับตารางต้องแก้ทั้งฟังก์ชันและเทสต์ (ยังไม่ทำ)

### UI
- `src/components/Sidebar.jsx` — `collapsed` เป็น `Set` (session-only) + `v7-sb-group` header `<button aria-expanded>` มี chevron หมุน; ซ่อน items ด้วย `!isCollapsed && items.map` **ไม่แตะ filter state** → badge count / "Show N results" / Clear-all ยังถูกต้องขณะซ่อน
- **Mobile Category sheet ได้มาฟรี** — `App.jsx` ส่ง `categoryPanel={isMobile ? sidebarEl : null}`; sheet เรนเดอร์ `<Sidebar>` ตัวเดียวกับ desktop → มี implementation เดียว
- CSS: `body.v7 .v7-sb-group` ใน `src/styles/v7.css` (ลบ `.v7-sb-sep` เดิมแล้ว)

### Verification
- `node functions/verify-category-groups.cjs` → **10/10** (โหลด `approveAreas.js` ตัวจริงผ่าน `loadEsm`): group order, Business derive จาก VERTICAL, ไม่มี orphan (ทุก key ของ `CATEGORY_AREA` มีกลุ่ม), unknown → `Unassigned`, `[]`→`[]`, คง input order, ไม่มีชื่อหลุด/ซ้ำ
- `npm run build` ✓ · ตรวจตา desktop 1440×900 + mobile 375×812 (7 หัวกลุ่ม, collapse ได้, footer sheet ไม่พัง)

### Scope
- **จุด 1–2 เท่านั้น** (Sidebar groups + mobile category filter ที่ได้ฟรี) · **ไม่ทำ** จุด 3–5: CardGrid view-by-category headers / Dashboard category bars / Edit-form category picker grouping
- **ไม่แตะ `firestore.rules` และไม่แตะ functions** → deploy เป็น **hosting-only**

### ไฟล์/commit
- Design: `docs/superpowers/specs/2026-11-06-category-grouping-design.md` · Plan: `docs/superpowers/plans/2026-11-06-category-grouping.md`
- `debecff` (ตาราง + `groupCategories` + test) · `51860ef` (Sidebar + CSS) · `794ce7e` (แก้ docstring ให้ตรงพฤติกรรม)

### Minors ที่ยังค้าง (ยังไม่แก้ — รอตัดสิน)
1. `toggleGroup` ใน Sidebar เขียนซ้ำกับ helper `toggle()` ระดับโมดูล (DRY nit)
2. หัวกลุ่มมี `aria-expanded` แต่ยังไม่มี `aria-controls`/`id` ชี้ไปยัง list
3. `CATEGORY_GROUP` ไม่กันกรณี category เดียวอยู่ 2 กลุ่ม (ตอนนี้ตรวจแล้ว 26↔26 ไม่มีซ้ำ; test กันแค่ key หาย ยังไม่กันซ้ำข้ามกลุ่ม)

---

## 35. Usage page adjustments (2026-11-10, hosting-only)

หน้า `/usage` ([`UsageReportPage.jsx`](src/components/UsageReportPage.jsx)) ปรับ 3 ข้อตามคำขอผู้ใช้:

1. **ตัดคอลัมน์ Source ออก** — หายทั้งหน้าจอ **และ** CSV · ⚠️ ข้อมูล `source` **ยังอยู่ใน payload** ของ callable `usageReport` (เก็บเหมือนเดิม แค่ไม่ render) — ไม่ได้แตะ `functions/index.js`
2. **Header "Agent Name" → "Agent/Skill Name"** — ทั้งหน้าจอและ CSV
3. **"Project · Task" แยกเป็นคอลัมน์ของตัวเอง** ("Project / Task") — เดิมมันเป็น sub-line อยู่ใต้ค่า Source ใน cell เดียวกัน ถ้าตัด Source ทิ้งเฉยๆ ข้อมูล adoption จาก Portfolio จะหายไปด้วย → แยกออกมา (CSV เดิมมีคอลัมน์นี้แยกอยู่แล้ว หน้าจอจึงตรง CSV) · แถวที่ไม่มีข้อมูลขึ้น `—`
4. **ปุ่ม "Group by Agent/Skill"** — toggle พี่น้องกับ "Group by Owner" (หัวชื่อ agent + badge จำนวน + รายชื่อคนครบทุกคอลัมน์) · **กดตัวหนึ่งอีกตัวปิด** (state เดียว `groupBy: null | 'owner' | 'agent'`)

### 🔴 Group by Agent/Skill ต้อง group ด้วย `agentId` ไม่ใช่ชื่อ
ชื่อ agent **ไม่ unique** ในไลบรารีนี้ (เหตุผลเดียวกับที่ portfolio-adoption ข้ามชื่อที่ซ้ำ ≥2 agent) → ถ้า group ด้วย `agentName` จะ merge agent คนละตัวที่ชื่อซ้ำใต้หัวเดียว badge รวมผิด · `groupUsageRows` จึง bucket ด้วย `agentId` แล้วใช้ `agentName` เป็น label · nameless agent แต่ละตัวก็แยก bucket ของตัวเอง (ไม่ยุบรวม)
> Reviewer จับได้ตอน whole-branch review — plan สั่ง `groupUsageRows(rows,'agentName')` ซึ่งขัดกับ spec ("agent ตัวเดียวกัน") แก้เป็น `'agent'` → group by id

### Update 2026-12-12 — "Project / Task" → "Installation Type"
Management wanted to see HOW each person got an item. The column is now **Installation Type** (pill, one colour per
channel) derived from the server's `source` (`installationType()` in `src/lib/usageReport.js`): `Library` → **Web
download / link** (blue) · `Portfolio` → **Portfolio task** (amber, the project · task stays as a small line under the
pill) · `MCP install` → **MCP install** (green, "N installs" under the pill when > 1; those rows only exist once the MCP
branch ships). New **Installation type** filter in the filter bar. CSV: `Installation Type` + `Detail` replace
`Project / Task` (`withInstallationFields()`). No functions change. Test: `verify-usage-page.cjs` (18).

### Single source
`src/lib/usageReport.js` — `CSV_COLUMNS` / `CSV_HEADERS` (ไม่มี `source`) + `groupUsageRows(rows, by)` (คืน `{ key, label, rows }`, เรียงกลุ่มใหญ่→เล็ก, คง input order ในกลุ่ม, `[]`→`[]`) · **ห้าม inline column list/grouping logic ที่ component**

### Key files / verification
- `functions/verify-usage-page.cjs` — **รันก่อน deploy** — 13 เคส ผ่าน `loadEsm` (CSV columns, header, grouping by id, duplicate-name agents แยกกัน, nameless แยกกัน, owner fallback, empty input)
- `npm run build` ✓ (component เป็น JSX → `node --check` ใช้ไม่ได้, build คือ gate จริง) · browser smoke: หน้าโหลด 0 console error (role-gate "Access restricted" เมื่อไม่มี SSO session)
- **ไม่แตะ functions / firestore.rules** → deploy **hosting-only** (`a31f080`)

### Minors ที่ยังค้าง
1. React key `agentId__` ชนกันเมื่อ adopter 2 คนของ agent เดียวไม่มี email (Library row `adopterEmail === ''`) — **มีมาก่อนแล้ว** ไม่ได้เกิดจากงานนี้
2. Review Focus บางข้อ (`project || '—'`, `colSpan={7}`, CSV ไม่ export แบบ grouped) คุมด้วย grep ใน plan ชั่วคราว ไม่ได้ commit เป็น executable gate — verify script ครอบเฉพาะ pure module

---

## 36. Inbox + announcements (2026-11-17, rules + hosting)

ปุ่ม Inbox ใน Nav เปิด modal (`InboxModal.jsx`) 3 ส่วน: **Announcements**, **My requests**, **To approve** · Design: `docs/superpowers/specs/2026-11-17-inbox-announcements-design.md`

### Audience (ใครเห็นประกาศไหน / ใครโพสต์ได้)
| `audience` | label | เห็นโดย role |
|---|---|---|
| `all` | Everyone | user, workshop, staff, approver, committee, admin |
| `approvers` | Approvers and above | staff, approver, committee, admin |
| `leads` | Admin & Committee | committee, admin |

โพสต์/แก้/ลบได้เฉพาะ `committee` และ `admin` (`canPostAnnouncements`) · **ปุ่ม `New announcement` อยู่ใน ☰ menu (`Nav.jsx` หมวด Admin) ไม่ใช่ใน Inbox** (ย้าย 2026-11-17 ตามที่ผู้ใช้ขอ) — Inbox มีแค่ `Edit` ต่อแถวประกาศ
- 🔴 **`allowedAudiences(role)` ใน `src/lib/inbox.js` ⇔ `audienceOk(a)` ใน `firestore.rules` ต้องแก้พร้อมกันเสมอ** — rules เป็นตัวจริง ฝั่ง JS แค่ตัดสินว่า UI เสนอ/แสดงอะไร · เพิ่ม role/audience ใหม่ที่ฝั่งเดียว = UI กับ rules ไม่ตรงกัน

### Firestore rules + list-query form (Task 2)
- `/announcements/{id}` — read ต่อ doc ตาม `audienceOk(resource.data.audience)`; write เฉพาะ committee/admin + `validAnnouncement()` (key whitelist, title 1–120, body 1–5000, `audience` ∈ 3 ค่า, `pinned` bool, `expiresAt` null|timestamp); update ห้ามเปลี่ยน `createdBy`/`createdAt`/`createdByName`; composer ปฏิเสธวันหมดอายุที่เป็นอดีต
- `/users/{uid}/inbox/{docId}` — เจ้าของเท่านั้น, field `readIds` (list ≤ 300) + `updatedAt`
- **Query form ที่ใช้ = query เดียว `where('audience','in', allowedAudiences(role))`** (`useAnnouncements.js`) · ❌ list แบบไม่ filter **ถูก deny** — Firestore ต้องพิสูจน์ได้ตอน query ว่าทุก doc ที่คืนมาอ่านได้ ถ้าไม่มี filter audience มันพิสูจน์ไม่ได้ → ทั้ง query ล้ม (ไม่ใช่แค่ซ่อน doc ที่ไม่มีสิทธิ์) · ห้ามเปลี่ยนเป็น fetch-all แล้ว filter ฝั่ง client
- ⚠️ **ต้อง publish `firestore.rules` เองใน Console** (named DB `ai-agent-lib`) — `firebase.json` ไม่มี firestore block (ตามข้อ 11)

### My requests
`myRequestItems()` = งานของตัวเอง (`isMyAgent`) ที่ `nextStep().tone` เป็น **wait** (กำลังรอ) หรือ **bad** (rejected/withdrawn) โดย rejected/withdrawn แสดงเฉพาะ **≤ 14 วัน** (`REJECTED_WINDOW_DAYS`, ดู `rejectedAt` ไม่มีก็ `updatedAt`) · skip paired sub-skill
- **ไม่รวมรายการ "action-needed" ตั้งใจ** (เช่น ต้องกด Request Deploy) — เป็นงานที่ผู้ใช้ต้องลงมือ ไม่ใช่ "สถานะคำขอ" และมีที่แสดงอยู่แล้วใน My Submissions → อย่าเพิ่มกลับมาในรอบหน้าโดยไม่ถามผู้ใช้
- rejected ดึงด้วย `useMyRejected.js` (query เฉพาะของตัวเอง)

### Badge
**Inbox badge = unread announcements + approval-queue count** (เฉพาะ viewer ที่ได้แท็บ To approve: `showToApprove(v, queueCount)` = `fullAccess` หรือ queue > 0) รวมด้วย `inboxBadgeCount()`
- queue count ใช้ **`inboxQueueCount()`** — เลียนแบบการนับของ approver แต่ **ไม่ใช้ fallback "own submissions" ของ base user** ใน `visiblePending` (ไม่งั้น user ธรรมดาเห็น badge จากงานตัวเอง) · เพราะแยกเป็นฟังก์ชันใน `inbox.js` **`pendingQueue.js` จึงไม่ถูกแตะ**
- **Creator link requests นับรวมด้วยโดยตั้งใจ** (`visibleLinkRequests`)
- read state: `readIds` ใน `/users/{uid}/inbox/state` ผ่าน `useInboxState.js`; `pruneReadIds` ตัดตาม id ที่ยังมีอยู่ + cap 300

### Key files
- `src/lib/inbox.js` — pure logic (audience, active/unread, validate, `splitLinks`, `myRequestItems`, `inboxQueueCount`, badge) · `src/lib/announcements.js` — create/update/delete (Firestore)
- `src/components/InboxModal.jsx`, `src/components/AnnouncementComposer.jsx` (edit, pin, expiry, delete) · hooks `useAnnouncements` / `useInboxState` / `useMyRejected` · wiring ใน `App.jsx`
- `firestore.rules` (บล็อก announcements + `audienceOk`) · `firebase.rules-test.json` (emulator config)
- Seed สำหรับ emulator (เช็คใน browser): ต้องรัน emulators อยู่ก่อน แล้วสร้าง 3 account ด้วยปุ่ม **"Local emulator test sign-in"** ที่หน้า login (เฉพาะ dev/emulator) จากนั้น promote role แล้วค่อย seed — ทุกคำสั่งต้องมี `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` (ไม่งั้น guard ใน script ปฏิเสธ):
  ```
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-emulator.cjs promote <email> <role>
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node functions/seed-emulator.cjs inbox
  ```
  `inbox` ต้องการ `emu.user@arise.tech` ที่ sign in ผ่านปุ่มนั้นมาแล้วอย่างน้อยหนึ่งครั้ง (ไม่งั้น throw)

### Verification (รันก่อน release ทุกครั้ง)
- `node functions/verify-inbox.cjs` — pure logic (ไม่ต้องใช้ emulator)
- `functions/verify-inbox-rules.cjs` — rules จริงบน emulator, **ต้องมี Java**:
  ```
  export JAVA_HOME=$(ls -d ~/.local/jdk-21*)/Contents/Home; export PATH="$JAVA_HOME/bin:$PATH"
  npx firebase-tools emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-inbox-rules.cjs"
  ```
- `npm run build` (JSX → build คือ gate)

### Known limitations (v1)
1. ไม่มี targeting ราย team / ราย person — มีแค่ 3 audience ตาม role
2. Plain text เท่านั้น (ลิงก์ http(s) แปลงเป็น anchor ด้วย `splitLinks`; ไม่มี markdown/HTML)
3. ประกาศที่หมดอายุ (`expiresAt`) **ถูกซ่อนจากผู้เขียนด้วย** — แก้/ลบย้อนหลังไม่ได้จาก UI
4. ไม่มี email / Teams push — เห็นเฉพาะในแอป (Gmail SMTP ถูกบล็อกตามข้อ 9)

### Release order (rules + hosting)
1. **ผู้ใช้ publish `firestore.rules`** ใน Console (named DB `ai-agent-lib`) — ต้องทำก่อน hosting ไม่งั้นหน้า Inbox อ่าน/เขียนไม่ได้
2. backup hosting channel (`prod-backup-inbox`, ทั้ง 2 site) → 3. `npm run build` + `deploy --only hosting` → 4. verify live bundle hash + เปิด Inbox → 5. `git push origin main`
- ไม่แตะ functions → ไม่มีความเสี่ยงต่อ Portfolio

### สถานะ production (อัปเดต 2026-11-17)
- ✅ **LIVE แล้ว** ทั้ง 2 โดเมน (`wolfy-ai-library.web.app`, `wolfy-481609.web.app`) — rules publish โดยผู้ใช้ผ่าน Console แล้ว · ผู้ใช้ทดสอบโพสต์ประกาศบนเว็บจริงแล้วผ่าน
- bundle ปัจจุบัน `index-CWWlaZK5.js` (หลังย้ายปุ่ม) · เวอร์ชันก่อนหน้า `index-3kaaIMcm.js` (ก่อนย้ายปุ่ม) · เวอร์ชันก่อน Inbox ทั้งหมด `index-dE03SDnF.js`
- **Rollback (hosting) ~1 นาที:** `npx firebase-tools hosting:clone <site>:prod-backup-inbox2 <site>:live --project wolfy-481609` (กลับไปก่อนย้ายปุ่ม) หรือ `…:prod-backup-inbox …` (กลับไปก่อนมี Inbox) ทำทั้ง 2 site (`wolfy-ai-library`, `wolfy-481609`) · rules rollback = publish ไฟล์เดิมจาก Console · channel backup หมดอายุในประมาณ 7 วัน ใช้ Console → Hosting → Release history แทนถ้าเลยกำหนด
- **ปุ่ม `New announcement` ย้ายไปอยู่ใน ☰ menu หมวด Admin** (`Nav.jsx`, admin/committee เท่านั้น — `canPostAnnouncement`) ตามที่ผู้ใช้ขอ 2026-11-17 · แท็บ Announcements ใน Inbox มีแค่ `Edit` ต่อแถว · `composer` ใน `App.jsx` เปิดได้โดยไม่ต้องเปิด Inbox
- composer ปฏิเสธวันหมดอายุที่ผ่านไปแล้ว · rules ล็อก `createdBy`/`createdAt`/`createdByName` ตอน update (`25aafe9`)
- ⚠️ ที่ยังไม่ได้ตามหา: console แสดง `ERR_CONNECTION_REFUSED`/400 ตอนทดสอบใน emulator (คาดว่า functions emulator ไม่ได้รัน) — ให้ดู console ตอนใช้งานเว็บจริง
- ⚠️ **git push บนเครื่องนี้:** Keychain หยิบบัญชี `tinnapatptm-ship-it` (ไม่มีสิทธิ์) — ใช้ `git -c credential.helper= -c credential.helper="!gh auth git-credential" push origin main` กับ gh account `ARS-AI-lib` (`gh auth switch -u ARS-AI-lib`) หรือลบ credential เก่าของ github.com ใน Keychain Access

### Commits
`9b486c0` (logic + verify) · `a7afe23` (rules + rules test) · `bdcec71` (Inbox modal + hooks + wiring + seed) · `d79b938` (composer) · `e01d264`/`c84df20` (docs) · `25aafe9` (fix wave: past expiry, ✕ guard, aria-label, createdByName freeze) · `5f95f64` (ย้าย New announcement ไป ☰ menu)

---

## 37. Screening assessment + deploy package checklist (2026-11-26)

Spec `docs/superpowers/specs/2026-11-26-screening-assessment-design.md` · plan `docs/superpowers/plans/2026-11-26-screening-assessment.md`. From the bank's screening questionnaire (`Skill_Library_Screening`).

- **Registration:** Fill in details → **Assessment** (C1–C9) → Analysis (duplicate check). The duplicate check only starts from the Assessment step. **Only C7 blocks** (embedded real data / not checked). C6/C8/C9 that are not "ผ่าน" are saved and asked again at deploy.
- **D1–D6 are form fields, not assessment questions** (`src/lib/declaration.js`): D1 purpose = `description`, D4 = `tool` ("Permitted Tools"), D6 = `llm` ("Models Tested") — existing fields; **new top-level fields** `permittedDomains`, `prohibitedUses`, `requiredSkills`. **Required: Permitted Tools and Required Skills only** — Permitted Domains, Prohibited Uses, Models Tested are optional (user 2026-11-26) and sit before Business Value (Domains/Prohibited) / with Tool. Sub-skills inherit them from the parent.
- **Request deploy** (AgentDetailModal) is 2 steps: **(1) Package checklist** per Tier (`src/lib/deployChecklist.js`; items marked required must be ticked) → **(2) Assessment**: C10–C11 + re-ask C6/C8/C9 that failed. **Blocks** when C10 is not "ผ่าน" or C11 is "ต้องแก้" (C4 reads documents/web and C11 not passed). Items with no stored `screening` (all that predate this) answer C1–C11 here, and fill any empty declaration field.
- **Stored:** `agent.screening = { v, answers{C1..C11 index}, level, total, must[], should[], preAt, deployAt }`, `agent.deployChecklist = { tier, checked[], at }`. Both cascade to paired sub-skills with the parent's values. Approvers see level + must/should + ticked package items in the Pending queue; the detail modal shows the declaration fields.
- **Level:** sum of option scores, Low 0–6 · Medium 7–13 · High ≥14 (from the HTML tool). ⛔ questions/scores/gates live only in `src/lib/screening.js` — don't copy.
- **Client-side gates**, same trust model as the duplicate block and the deploy request. `firestore.rules`: the creator deploy-request `hasOnly` now also allows `deployChecklist`, `screening`, `permittedDomains`, `prohibitedUses`, `requiredSkills`, `tool`, `llm` → **publish rules via Console (named DB `ai-agent-lib`) before the hosting deploy.**
- Verify: `node functions/verify-screening.cjs` (31, replays xlsx sheet 3) · `node functions/verify-deploy-checklist.cjs` (15) · rules: `firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-screening-rules.cjs"`.
- Not done: Questionnaire 2 (user confirmation at adoption); editing the 3 new declaration fields from the Edit form (existing items fill them at deploy request); server-side enforcement.

---

## 38. Workflow skills (2026-11-26)

Spec `docs/superpowers/specs/2026-11-26-workflow-skills-design.md` · plan `docs/superpowers/plans/2026-11-26-workflow-skills.md`. Third registration Type next to Agent / Skill / Agent+Skill.

- **Model:** a workflow is a **Skill** (`aiAgent:false, skillMd:true`) with `isWorkflow: true` and ordered `childSkillIds` (index 0 = Starter skill). **The main registration form IS the Starter skill** (a plain Skill, `matchingAgent` = workflow name); the form adds one field, **Workflow Name**, and the submit creates the Starter, the additional member skills, then the wrapping workflow doc (`buildWorkflowDoc` in `src/lib/registrationType.js`, inherits the form's shared fields, copies the dup-check result for the queue). `getType()`/`getTier()` unchanged → Tier is T1/T3 by scope. Members are normal Skill docs (new ones also get `matchingAgent = <workflow name>` so approval and rename paths still work).
- **One place for the logic:** `src/lib/agentUtils.js` — `isWorkflow`, `workflowMembers` (step order), `workflowOf`, `typeBadgeName`; `pairedSubSkills`/`isPairedSubSkill`/`agentTypeLabel`/`agentsOfSkill`/`buildAgentFilter` know workflows. ⛔ Membership is by **id only** (no name/submitter heuristic) and a workflow is never a member. Port in `functions/delayAlertRules.js` (`verify-delay-alerts.cjs --live` fails on drift → **scoped functions deploy `delayAlertsMon,sendDelayDigest` at release**).
- **Form:** Type "Workflow skills" → main form = Starter skill (label "Starter Skill Name") + **Workflow Name**; the bottom panel "Additional Skills" needs ≥1 row (1 seeded, cannot remove below 1); existing approved skills can be picked unless already in a workflow / paired under an Agent. **Required Skills** (screening D5) is read-only and derived: Starter + additional skill names. Workflow Name must be unique in the library and differ from the Starter name. Pending queue/notification use the workflow doc; approving it approves the Starter + members (matchingAgent cascade).
- **Display:** card `T1/T3 Workflow skills` + "N skills"; workflow detail "Skills: 1. X (Starter) → 2. Y"; member detail "Workflow: …" with locked progress ("ปรับตาม Workflow"); TYPE filter has "Workflow skills" and "Skill" excludes workflows; export type = `typeBadgeName`.
- **Progress / deploy:** exactly the Agent+Skill cascade (`cascadeTargets` guard included). Pending/deploy queues show only the workflow (members de-duplicated by `isPairedSubSkill`).
- **Not done:** editing members/order from the Edit form, drag-to-reorder, converting existing items, nested workflows. KPI/Dashboard count workflows as Skills (via `getType`).
- Verify: `node functions/verify-workflow.cjs` (19). No `firestore.rules` change.

### Shared endpoint file (2026-12-17 — LIVE, test + prod)
Progress/deploy cascade (above) already covered progress; the endpoint file did not — uploading to a
member created its own copy, not shared with the workflow or its siblings. Fixed (user decision
2026-12-17): **one package, one link, for the whole workflow.**
- `functions/index.js` `resolveWorkflowOwner(agentId, agent)` — if `agent` is a workflow MEMBER,
  returns the owning workflow's `{ref, data}` (query: `childSkillIds array-contains agentId`, filtered
  to `isWorkflow===true`); returns `null` for the workflow itself (it owns itself) and for anything
  not linked to a workflow. ⛔ Single source — don't re-derive this query at a call site.
- `attachEndpointFile` / `setEndpointUrl`: the write is redirected to the **owner** doc when the
  requested `agentId` is a member — storage path, version-history subcollection, and the permission
  check (`checkUploadPermission`) all run against the workflow, not the member. After a real change,
  `mirrorWorkflowEndpointToMembers(ownerRef)` copies `endpoint` / `endpointFile` /
  `endpointFileVersion` / `endpointUrlSetAt` onto every id in `childSkillIds` (best-effort, like
  `pruneEndpointVersions`). **The bytes live once**, in Storage under the workflow's own
  `storagePath` — members hold a copy of the pointer, never a copy of the file.
- `getEndpointFile` (version-specific branch) and `listEndpointVersions`: redirect the
  `endpointVersions` subcollection read to the owner too, so a member's File History shows the real
  shared log (not an empty one) — the no-version download path needs no redirect, since the member's
  own `endpointFile` is already the mirrored copy.
- Client: `canAttachFileTo()` (`src/lib/endpointFiles.js`) now takes `allAgents` and returns `false`
  for a workflow member — hides it from both the ☰ menu check (`App.jsx`) and the Manage Endpoint
  File picker (`UploadEndpointFileModal.jsx`); only the workflow itself is offered, so nobody uploads
  "to one skill" and silently replaces the whole shared package.
- No `firestore.rules` change — every write here goes through the Admin SDK (same reasoning as the
  original §24 endpoint-file design).
- Verified: `node --check` + `verify-endpoint-files/verify-endpoint-url/verify-agent-ready/
  verify-workflow/verify-skills-mcp` (all pass; `verify-child-links` has one pre-existing, unrelated
  count-drift failure on live data — not caused by this change) · a direct smoke test against the
  `ai-agent-lib-test` Firestore DB confirmed the `array-contains` query and the mirror/clear logic for
  both the file and URL-switch cases.
- Deployed: scoped functions `attachEndpointFile,setEndpointUrl,getEndpointFile,listEndpointVersions`
  + hosting, **both test and prod** · prod hosting backed up to channel `prod-backup-workflow-endpoint`
  first.

---

## 39. Assessment menu — settings, results, archive (2026-11-26)

Spec `docs/superpowers/specs/2026-11-26-assessment-menu-design.md` · plan `docs/superpowers/plans/2026-11-26-assessment-menu.md`. ☰ **Assessment** (admin/committee/approver) → **Assessment Results** (everyone allowed) and **Assessment Settings** (admin/committee).

- **Questionnaire = config, not code.** `src/lib/screening.js` is an engine over a config object; `DEFAULT_CONFIG` (the bank's questionnaire) is the seed and the fallback. Live config = Firestore `/config/screening` (`useScreeningConfig()`); edit it in Assessment Settings → callable `manageScreeningConfig` (admin/committee, validated by `functions/screeningConfigRules.js`). Clients cannot write `/config` directly.
- **Answers are `{questionId: optionId}`** (stable ids, never reused); v1 records stored option *indexes* — `normalizeAnswers()` converts. A deleted option shows "(removed option)" and scores 0.
- **Gates are per option:** `blocksPre` (blocks registration) / `blocksDeploy` (blocks the deploy request), `fix` = none/should/must. Seed: C7 b/c block both; C10 b/c/d and C11 b/c block deploy. ⚠ The old "C11 only blocks when C4 reads documents/web" rule is gone.
- **Records:** one immutable `/assessments` doc per registration (`pre`) and per deploy request (`deploy`) — answers + a snapshot of the declaration fields + `approveArea` + `year` (Asia/Bangkok). Rules: the record must be for an agent the writer owns (admin: any), `year` ∈ {current UTC year, +1}, ≤ 60 answers. A stored result shows its level even if the questionnaire gained a question later (`partial` evaluation); the deploy dialog asks any pre question not answered yet (`questionsToAsk`) so a new question never locks old agents. CSV cells starting with `= + - @` are quote-prefixed. Results are re-evaluated from the **live** config, so editing the questionnaire changes every non-archived result (never re-blocks/un-approves an item). `agent.screening` (v2) stays as the latest answers for the gates and the approval queue.
- **Results page `/assessments`** (same classes as `/usage`): **one row per Agent/Skill** (`combineByAgent()` merges the latest pre + deploy record; deploy answers win) with columns Level · Pre-assessment score · Deploy request score · Total; the detail shows Declaration (D) on top and the answers (C) per stage with `answer (points)` / `(… · ยังไม่ผ่าน)` / `(ยังไม่ตอบ)` (`answerDetail()`/`answerLabel()`); CSV = `agentCsv()`. Grouped by owner, newest first, filters Year / Period (start–end date, inclusive, Bangkok day) / Owner / Area, expandable row = D + C answers, CSV. Approver is limited to own Approve Areas **UI-side** (rules let approver-or-above read all — Firestore cannot prove an `array-contains-any` query satisfies a `hasAny` rule).
- **Archive (admin, Archived tab):** past years only (`checkArchiveYear`); callable `archiveAssessmentYear` moves the year into `/assessmentArchive/{year}/items` with the config of that moment (stored once); `listArchivedAssessments` reads it back (clients cannot read the archive). Archived rows disappear from Results; the Archived tab evaluates them with the frozen config and exports CSV.
- **Release order:** user publishes `firestore.rules` (Console, named DB `ai-agent-lib`) → scoped functions deploy `manageScreeningConfig,archiveAssessmentYear,listArchivedAssessments` → `node functions/seed-screening-config.cjs --apply` (writes `/config/screening` only if missing; archive refuses until it exists) → hosting.
- Verify: `verify-screening.cjs` · `verify-screening-config.cjs` · `verify-assessments.cjs` · `verify-assessment-archive.cjs` · emulator: `verify-assessment-rules.cjs`, `verify-assessment-archive-run.cjs`.
- Not done: edit-history UI for the questionnaire; the three callables and the Archived-tab buttons were not clicked end-to-end before release (no functions emulator) — check after deploy.

---

## 40. Forms & Assessment redesign (2026-11-26, not deployed yet)

Plan `docs/superpowers/plans/2026-11-26-forms-redesign.md` · mockup `mockup-redesign.html` (repo root, 4 screens). Same V7 look (pill buttons, tint-blue selection, 36px/8px fields) — only structure changed; no behaviour, data or rules change.

- **Primitives** `src/styles/forms.css` (loaded after `v7.css`): `.fsec`/`.fsec-h` (section title + muted note + hairline), `.fgrid` (+`.full`), `.fhelp` (visible help under a field), `.fopt` (Optional pill — defined but NOT used: a field without the red * is optional), `.fcount`, `.ftype`/`.ftype-card` (type cards), `.fcheck`/`.fcheck-item`/`.freq` (checklist cards, Required pill), `.fsticky` (sticky bottom action bar: `.fmeta` left, `.fbtns` right; full-bleed inside a 22px/26px-padded `.mbox` or `.tab-panel`). Required stars stay visible; optional fields simply have no star (no Optional pill — user 2026-11-27). The 100-char counter on Description is intentionally NOT shown (earlier decision: validate at submit only).
- **Registration form** (`PreRegModal`): sections *What are you registering? / What it does / Scope of use / Ownership & reuse / Tools & dependencies*, type cards, help text instead of ⓘ, "Required fields n of N" (`requiredFieldStatus()` in `src/lib/registrationType.js`) in the sticky bar.
- **Assessment questions** (`ScreeningQuestions.jsx` + `Screening.css` `.as-*`): option tiles (2 columns, points at the right, red + advice when the option blocks — `blockKey` = `blocksPre`/`blocksDeploy`), live `ScreeningSide` (score, level on a Low|Medium|High bar via `meterPosition()`, progress, Blocks / Must / Should list). Used by the registration Assessment step and the deploy dialog step 2.
- **Request deploy dialog:** checklist cards with a Required pill and "n of m required ticked"; sticky footer; step 2 widens to 880px.
- **Assessment Settings:** question list (search, Pre / Deploy groups, "blocks" tail) + editor for the selected question (thresholds band, option cards: stepper, Needs fixing pills, block switches) + save bar counting unsaved changes (`countChanges()`, `nextSelected()` in `src/lib/screeningConfigEdit.js`).
- **Adopting in another form:** wrap blocks in `.fsec` headings, use `.fgrid`/`.fg`, leave optional labels without a star, replace the bottom `btn-row` with `.fsticky`.
- Not done: the other modals (announcement composer, user management, …) only inherit the global V7 styles; drag-to-reorder in Settings; the pre-registration Assessment tab and the Settings *Save* callable were not clicked end-to-end.

---

## 41. Assessment backfill (2026-11-27)

Spec `docs/superpowers/specs/2026-11-27-assessment-backfill-design.md`. ของที่ live เป็น Pilot/Ready to Use เกิดก่อนมี assessment (วัดจริง 2026-11-27: **in-scope = 171 รายการ** — ตัวเลข ~235 เดิมนับ paired children ซึ่ง parent ครอบอยู่แล้ว · มี `screening` เก็บไว้เพียง 1 agent, v1 เก่า 0) → ทำ backfill ครั้งเดียวให้ Creator ทำ Assessment ย้อนหลัง · ของที่ต่ำกว่า Pilot ผ่าน deploy dialog (§37) อยู่แล้ว จึงไม่ต้องทำ

- **Scope** = `inBackfillScope()` (`functions/assessmentBackfillRules.js`): approved + ไม่ archived + `devProgress >= 90` + ไม่ใช่ paired sub-skill
- **Verdict** (`backfillVerdict`, อ่าน `/config/screening` สด): **T1 ไม่ผ่านเมื่อมี option ที่ blocksPre/blocksDeploy เท่านั้น** · T2–T4 ไม่ผ่านเมื่อมี blocking option **หรือ level = High**
- **`agent.assessment.status`** = `pass | fail | pending_review | not_done` (ไม่มี field = derive จาก `screening.deployAt` + answers เดิม, ไม่มีเลย = `not_done`) · วันที่ `firstAssessedAt` / `lastAssessedAt` · ⛔ client ไม่เขียน `agent.assessment` เด็ดขาด (callable เท่านั้น)
- **`/assess`** (Creator; `?agent=<id>` เปิดรายการนั้น, `?review=1` โหมดขอ re-assessment ของรายการที่ไม่ผ่าน) — ทำ questionnaire + กรอก Declaration ที่ยังว่าง · **`/assessment-backfill`** (admin + committee) — ตารางสถานะ/filter/CSV, ตั้ง due date, Send
- **Send flow:** 1 digest ต่อ 1 creator, ต้องมี due date, เลือกช่อง Teams/Email, Preview, "Send test to me" · ส่งซ้ำ → เฉพาะ creator ที่ยังมีรายการ `not_done` · ส่ง inbox message ด้วย · บันทึก `/assessmentCampaigns/current`
- **ยืนยัน re-assessment ของตัวเอง (ตัดสินใจ 2026-11-27):** ผู้ขอที่เป็น **admin** ยืนยันคำขอของตัวเองได้ (ทีมที่มี admin คนเดียวจะไม่ค้าง) ส่วน approver/อื่นๆ ยืนยันของตัวเองไม่ได้ — server (`applyDecision(…, deciderIsAdmin)`) + `visibleAssessmentReviews` ใช้กติกาเดียวกัน
- **Callables** (ทุกตัวผ่าน `bfPrep` = company gate): `backfillList` (admin/committee — rows + campaign) · `backfillSend` (admin/committee) · `backfillMyItems` (ทุก role — เฉพาะรายการที่ตัวเองเป็น creator) · `backfillSubmit` (creator ของรายการนั้น; mode `backfill` ตัดสิน pass/fail ทันที, mode `review` → `pending_review` + เขียน `/assessmentReviews`) · `decideReassessment` (admin หรือ approver ประจำ Area; accept → คำนวณ verdict ใหม่จาก answers ที่ขอ, reject → คงเดิม) · เขียน `/assessments` record ผ่าน transaction
- **แจ้งเตือนเมื่อไม่ผ่าน** (`notPassRecipients`): admin + committee + ฝั่ง approver + creators · ฝั่ง approver ส่งไป **`/config/mail.assessmentApproverOverride` เท่านั้น** ถ้ามีค่า (ตั้งเป็น `['tinnapat.p@arise.tech']` ตามคำสั่งผู้ใช้ 2026-11-27 → **ลบค่านี้เมื่อผู้ใช้สั่งให้ส่งหา approver จริง, ไม่ต้อง redeploy**) · inbox message `/inboxMessages` (`toEmail` lower-case, link เฉพาะ http(s) ที่ปลอดภัย)
- **Re-assessment:** Creator กด review → `pending_review` + `/assessmentReviews` → โผล่คิวที่ 5 **"Assessment"** ใน Pending (admin + approver ประจำ Area ตัดสินได้; นับใน badge) · **Library:** Ready to Use ที่ไม่ผ่านจะเห็น endpoint link สีแดง + tooltip เตือน (`assessmentWarning`)
- **Declaration ทั้ง 5 ช่องบังคับกรอก** (`DECL_FIELDS` ใน `src/lib/declaration.js`) + checkbox "none" ต่อช่อง (Permitted Domains = "ไม่จำกัด domain", Prohibited Uses = "ไม่มีข้อห้าม", Permitted Tools = "ไม่ใช้ tool", Required Skills = "ไม่ต้อง", Models Tested = "ยังไม่ได้ทดสอบ") ใช้ใน New / Edit / deploy dialog · `firestore.rules` Tier A/Tier B ขยาย list ให้เขียน field เหล่านี้ได้ · **Results page:** Pre score คำนวณจาก answers, description ตัดที่ 250 ตัวอักษรใน detail (CSV เต็ม)
- **Collections:** `/assessmentCampaigns/current` (read committee+, write false) · `/assessmentReviews` (read approver+ หรือ `requestedByUid` ของตัวเอง, write false) · `/inboxMessages` (read เฉพาะ `toEmail == email.lower()`, write false)
- **Verify:** `node functions/verify-assessment-backfill.cjs` · `verify-declaration.cjs` · `verify-assessments.cjs` · `verify-inbox.cjs` · `verify-notify.cjs` · `verify-screening.cjs` · `verify-workflow.cjs` · rules บน emulator: `firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-backfill-rules.cjs"` · `npm run build`
- **Release order (ถามผู้ใช้ก่อน deploy production ทุกครั้ง):**
  1. `/config/screening` ต้องมีอยู่ (`node functions/seed-screening-config.cjs --apply` — seed แล้ว 2026-11-27, ตรวจซ้ำก่อน release)
  2. ตั้ง `/config/mail.assessmentApproverOverride = ['tinnapat.p@arise.tech']` **ก่อน** callables live (ไม่ใช่หลัง) ไม่งั้น approver จริงจะได้อีเมล
  3. ผู้ใช้ publish `firestore.rules` ผ่าน Console (named DB `ai-agent-lib`) — ต้องก่อน hosting
  4. `firebase functions:list` แล้ว scoped deploy เท่านี้: `firebase deploy --only functions:backfillList,functions:backfillSend,functions:backfillMyItems,functions:backfillSubmit,functions:decideReassessment --project wolfy-481609` (แชร์ project กับ Portfolio — ห้าม unscoped) · `notifyEvent`/delay functions **ไม่ต้อง redeploy** (mailer/delayAlertRules เปลี่ยนแบบ additive)
  5. callable 3 ตัวที่ส่งข้อความ (`backfillSend`, `backfillSubmit`, `decideReassessment`) bind `secrets:[TEAMS_FLOW_URL]` แล้ว (เดิมขาด → Teams/email ไม่ออกจริงบน production) · **ก่อนส่งจริงต้องทดสอบ `testOnly` ถึง admin บน production** โดยตั้ง `/config/mail.allowRecipients` = admin คนเดียวก่อน
  6. hosting · ซ้อมก่อนที่ test site `wolfy-ai-library-test` ด้วย `scripts/deploy-test.sh` (`seed-test-db.cjs` ล้าง `assessmentApproverOverride`, ไม่ copy `assessmentCampaigns`/`assessmentReviews`/`inboxMessages`)
- **Send behaviour:** Teams กับ Email เป็นสวิตช์เดียวกันที่ระดับ provider (`teams-flow`) · "Send to N creators" ซ้ำ = เตือนซ้ำทุกคนที่ยังมี `not_done` (ตั้งใจ — ไม่มี marker กันส่งซ้ำ จึงมีความเสี่ยงส่งซ้ำเมื่อ retry หลัง timeout) · ส่งห่างกัน **10 วินาที/คน** (คำสั่งผู้ใช้ — 145 คน ≈ 24–25 นาที, **ต้องเปิดหน้า `/assessment-backfill` ค้างไว้จนเสร็จ**; client timeout 3600 s), callable `timeoutSeconds: 3600`, จำกัด 400 คน/ครั้ง และ **หยุดเริ่มส่งใหม่เมื่อครบ 3300 วินาที** (เหลือ ~5 นาทีสำหรับส่งที่ค้าง + เขียน campaign) แล้วตอบ `truncated:true` + `remaining`, campaign `sends[].status='partial'` → admin กด Send อีกครั้ง (ส่งเฉพาะคนที่ยังมี not_done) · fetch ของ mailer มี timeout 30 วินาทีต่อครั้ง · เขียน campaign (`currentSend` status `started`) ก่อนลูป แล้วบันทึก `sends` พร้อมจำนวน `inbox` หลังจบ · ผลตอบกลับมี `summary` (Inbox ที่ส่งจริง + Teams/Email sent/held/skipped/failed) และ `failedRecipients`
- **ความปลอดภัย submit:** `backfillSubmit` ตรวจ scope ในรายการเอง (mode backfill), review ต้องตอบครบ, answers/decl ถูกจำกัด key/ชนิด/ความยาว (≤2000) · requester ยืนยัน re-assessment ของตัวเองไม่ได้ (server + ซ่อนจากคิว/badge) · `dueDate` ต้องเป็นวันที่จริงและไม่ก่อนวันนี้ (Bangkok)
- **ข้อความแก้ได้ + เลือกแถว (2026-11-27):** `backfillSend` รับ `message:{subject,intro,outro}` (validate ≤200/2000, ตัด control char, ว่าง = default; คำขึ้นต้น/รายการ+ลิงก์/ประโยค due date เติมอัตโนมัติเสมอ) และ `agentIds[]` (≤1000; server คำนวณ scope+not_done ใหม่เสมอ แล้วจำกัดตามรายการ; ว่างทั้งหมด = invalid-argument) · preview คืน `defaults` ให้หน้า pre-fill · หน้า `/assessment-backfill` มี checkbox ต่อแถว not_done (default เลือกทั้งหมด), header select-all (เฉพาะแถวที่ filter อยู่ — ที่เลือกไว้แต่ถูก filter ออกยังคงอยู่), ปุ่ม `Send to N creators (M items)`, filter Phase (All/Pilot/Ready to Use) ร่วมกับ Search/Status · CSV ยัง export ทุกแถว
- **ข้อความ/ลิงก์ (2026-11-27):** `renderBackfillMessage` ใส่ intro เป็น cardLine แรกและ closing เป็นบรรทัดท้าย → Teams แสดงข้อความที่แก้เหมือนอีเมล · ลิงก์รายการซ่อนหลังคำว่า `Assessment` (html `<a>`, Teams card/inbox ใช้ `[Assessment](url)`; inbox render ผ่าน `splitLinks` ที่รองรับ `[label](http(s)://…)` เท่านั้น) · text part ของอีเมลยังมี URL ดิบ · subject ยุบ newline/tab เป็นช่องว่าง
- **Preview/Edit + บล็อก (2026-11-27):** preview อยู่ใน panel Send setup อ่านอย่างเดียว (auto refresh แบบ debounce 700 ms เมื่อ due date/channels/selection เปลี่ยน และเมื่อกด Done — ไม่ยิงทุกการพิมพ์) กด `Edit` ถึงจะแก้ Subject/Intro/Closing ได้ · **ตัดประโยค "ใช้เวลาประมาณ 5 นาที… ภายใน {date}" ออกแล้ว → วันครบกำหนดอยู่ที่ subject เท่านั้น** · ข้อความแยกบล็อก (greeting/intro/รายการ/closing) เว้นบรรทัดว่าง · Teams ใช้ cardLine แบบ `{text, spacing:'Large'}` ก่อนรายการแรกและ closing (เฉพาะ backfill) · preview เมื่อไม่มีรายการเลือกคืน `preview:null` + `defaults`
- **Re-assessment v2 (2026-11-30, แทนแบบเดิม):** Creator กด Request re-assessment (`backfillSubmit` mode `request`, status `fail` → `pending_review`) → Admin/Approver ประจำ Area กด **Allow re-assessment** (`decideReassessment` accept → `reopened`, reject → `fail`) → Creator ทำใหม่ที่ `/assess?review=1` (เติมคำตอบเดิม D+C แก้ได้ทุกข้อ ตัวเลือกที่ติด Suggestion/Required ครั้งก่อนเป็นสีแดง) + บังคับอธิบายสิ่งที่แก้ (≥20 ตัวอักษร) + แนบไฟล์ได้ (png/jpg/gif/webp/txt/pdf รวม ≤5MB ≤10 ไฟล์ ตรวจ magic bytes) → `backfillSubmit` mode `reassess` **ตัดสินผลทันที** · ผลเดิมที่ไม่ผ่านเก็บใน **`/assessmentHistory`** (server-only, rules deny ทั้งหมด) ไฟล์อยู่ bucket `assessmentEvidence/{agentId}/{historyId}/` (test ใช้ prefix `test/`) · `firstAssessedAt` คงเดิม `lastAssessedAt` = วันทำใหม่ · ดูประวัติ+ดาวน์โหลดไฟล์ในรายละเอียดหน้า Assessment Results ผ่าน `listAssessmentHistory`/`getAssessmentEvidence` (admin, committee, approver ประจำ Area, creator) · mode `review` เดิมถูกยกเลิก
  - **หน้า `/assess` ไม่มีปุ่ม Request re-assessment** (2026-11-30) — รายการ `fail` แสดงข้อความให้ตรวจ Blocks/Suggestions และแก้ไขก่อน แล้วค่อยขอจากเมนู My submissions / Results · รายการ `reopened` ยังมีปุ่ม Re-assess now
- **F8 (พักไว้):** รายการที่เคยประเมินผ่าน deploy dialog จะ derive สถานะจาก answers เดิม (≤1 รายการวันนี้) · derived "Not pass" ไม่ส่งแจ้งเตือนและไม่ขึ้นลิงก์แดง — เฉพาะ `assessment.status` ที่เก็บไว้เท่านั้น
- **Minor ที่ยังค้าง (deferred):** `backfillList/Send` อ่านทั้ง agents+users · test บาง case บางเบา (role gating, mixed-case token email, ACTORS.unverified ไม่ใช้) · "Mark all read" ในแท็บ Announcements ครอบ messages ด้วย + `useInboxMessages` error ตั้ง loaded แล้วอาจ prune id · `{domainError}` render ไม่ออก · goToField เลือกตัวแรก · Retry button ใช้ class `abf-actions` · preview โชว์แค่ subject+text · `clipText` fallback ไม่มีเทส · final campaign write ล้มหลังส่งแล้วยัง fail ทั้ง call · UI ตรวจ area ของ Pending ใช้ snapshot ของ review (server ใช้ stored approveArea ของ agent)

---

## 42. Assessment Results — "Ever re-assessed" filter + CSV (2026-11-30)

เพิ่มทางดูว่ารายการไหน**เคย**ไม่ผ่าน assessment มาก่อนแล้วขอใหม่จนผ่าน (ต่างจาก "Not passed only" ที่ดูแค่สถานะ**ปัจจุบัน**)

- Callable ใหม่ **`listReassessedAgentIds`** (admin/committee/approver ประจำ Area — scope เดียวกับ `canViewHistory`) อ่าน `/assessmentHistory` ทั้งหมดครั้งเดียว สรุปต่อ agent เป็น `{count, reasons[], lastAt}` (union ของ `previous.reasons` ทุกครั้งที่เคยขอใหม่) — ไม่ต้องยิงทีละ agent
- หน้า **Assessment Results**: filter "Result" เพิ่มตัวเลือก **"Ever re-assessed"** · แถวที่มีประวัติขึ้น chip **"↺ Re-assessed"** ข้างชื่อ (hover ดูสรุปเร็วๆ) — คลิกแถวเพื่อขยายดู **"Re-assessment history"** (มีอยู่แล้วตั้งแต่ §41: before/after, คำอธิบาย, **ไฟล์หลักฐานกดดาวน์โหลดได้**) เหมือนเดิม ไม่ได้สร้างใหม่ แค่ทำให้หาแถวที่มีประวัติง่ายขึ้น
- CSV export (`agentCsv` ใน `src/lib/assessments.js`) เพิ่ม 3 คอลัมน์ท้าย "Suggested fixes": **Ever re-assessed** (Yes/No) · **Previous fail point(s)** (reason code เช่น `C7, High`) · **Last re-assessed** — รับ `reassessed` map เป็น param ที่ 3 (default `{}` ไม่พังของเดิม)
- ไม่แตะ `firestore.rules` (`/assessmentHistory` ยัง deny ทั้งหมด อ่านผ่าน callable เท่านั้น) → deploy แค่ scoped functions (`listReassessedAgentIds`) + hosting
- Verify: `node functions/verify-assessments.cjs` (เพิ่ม 2 เคสของ `agentCsv` 3 คอลัมน์ใหม่)

---

## 43. My Submissions = creator filter + FeatureXray data fix (2026-11-30)

### อาการ: รายการที่ "ฉันแค่ reject" โผล่ใน My Submissions
"FeatureXray" (rejected) ยังขึ้นใน My Submissions ทั้งที่ผู้ใช้แค่กด reject ไม่ได้เป็น creator
**My submissions หมายถึง "งานที่ฉันเป็น creator"** ไม่ใช่ "งานที่ `createdBy == ฉัน`"

**ต้นเหตุ:** `useMyRejected.js` query `where('createdBy','==',uid)` (query เดียวกับ `PendingApprovalModal`)
แต่ **`createdBy` เชื่อไม่ได้** — uid สังเคราะห์จาก bulk import / ชี้ไปที่คน reject หรือ admin ก็ได้
→ รายการที่ถูก reject จึงหลุดเข้ามาในลิสต์

**แก้ 2 ชั้น:**
- `MySubmissionsModal.jsx` กรอง rejected ด้วย `isMyAgent(a, user)` (เทียบ `creatorEmails` แบบ case-insensitive)
  แทนการเชื่อผล query · comment หัวไฟล์อธิบายว่า **ทำไม `createdBy` ใช้ไม่ได้**
- `bucket()` คืน `'rejected'` เมื่อ `step.tone === 'bad'` → ไม่ตรง tab ไหนเลย จึงเห็น **เฉพาะใน "All"**
  (ตัดออกจาก 'needs' เฉยๆ จะทำให้ตกไปกอง "In progress" — ต้องมี bucket ที่ไม่ตรง tab)
- commits: `94f6545` (rejected → All เท่านั้น) · `22347a6` (กรองด้วย creator ไม่ใช่ createdBy)

### FeatureXray = ข้อมูลผิด แก้ที่ data layer (ไม่แตะโค้ด)
หลังกรองแล้วยังเห็น เพราะ `tinnapat.p@arise.tech` อยู่ใน `creatorEmails` คู่กับ creator จริง
(`sasakorn.l@infinitaskt.com`) และ "Tinnapat Pongtongmuang" อยู่ใน `creator` display → `isMyAgent()` = TRUE
ผู้ใช้ไม่ใช่ creator ของรายการนี้ → **ข้อมูลผิด** แก้โดยลบทั้ง 2 ค่าออกจาก doc `ZSG95BVdaIIKmWCX4BoL`
(named DB `ai-agent-lib`):
- `functions/fix-featurexray-creator.cjs` — dry-run by default, `--apply` เขียน · แตะแค่ `creator` + `creatorEmails`
  (createdBy/rejectedBy/updatedAt ไม่ขยับ) · **ปฏิเสธ write ถ้าจะทำให้ `creatorEmails` ว่าง** (จะ orphan creator จริง) ·
  idempotent · ปริ้นต์ read-only scan ของ doc อื่นที่ถือ email นี้ · **รัน `--apply` แล้ว — แก้ 1 doc**
- `functions/diag-featurexray.cjs` — diagnostic read-only ปริ้นต์ field ดิบ + verdict (data pollution vs stale bundle)
- **ทำไมแก้ที่ data ไม่ใช่เพิ่ม filter:** `rejectedBy`/`rejectionReason` **ไม่มี** ใน doc นี้ → จะใช้ `rejectedBy===uid`
  เป็นเกณฑ์ตัดออกไม่ได้ (มันถูกประทับตอน creator ถอนเองด้วย) · ลบ email ทำให้ `isMyAgent()` = false → รายการหลุดเองโดยไม่ต้องแก้โค้ด

### Key files
| ไฟล์ | หน้าที่ |
|---|---|
| `src/hooks/useMyRejected.js` | listener `createdBy==uid` (My Submissions + Inbox ใช้ร่วมกัน) — **caller ต้องกรอง `isMyAgent` ซ้ำเอง** |
| `src/components/MySubmissionsModal.jsx` | กรอง creator จริง + bucket rejected→'rejected' |
| `functions/fix-featurexray-creator.cjs` | one-off data fix (dry-run default, ต้องมี ADC, รันจาก Terminal ผู้ใช้) — ทำแล้ว |
| `functions/diag-featurexray.cjs` | one-off diagnostic (read-only) |
| `functions/fix-sdlc-mapping.cjs` | one-off แก้ `sdlcProcessMapping` 9 ตัว + rewrite description tm-* 9 ตัว (dry-run default, การ์ดชื่อก่อนเขียน) |

---

## 44. Re-assessment notification link + review page blocking other items (2026-12-01)

Two bugs found while a creator actually went through an approved re-assessment:

1. **Notification CTA button went to the wrong page.** `decideReassessment`'s accept notification built
   `link = /assess?agent=...&review=1` but only embedded it as a markdown line inside the message text —
   `bfNotify()` always rebuilt the CTA button URL itself as `${BF_APP_URL}/?agent=...` (the Library detail
   page), ignoring that link entirely. Fixed: `bfNotify(agent, subject, to, lines, linkOverride)` now takes
   an optional 5th param; `decideReassessment` passes the `/assess?...&review=1` link on accept so the
   Teams/email **button** goes straight to the assessment, not just the text line.
2. **`/assess?review=1` blocked the creator's other not_done items.** `isAssessable(item, mode)` required
   `status === 'reopened'` when `mode === 'review'`, so any other item the same creator owns that simply
   hasn't been assessed yet (`not_done`) showed "รายการนี้ยังไม่ได้ประเมิน — ขอประเมินใหม่ได้เฉพาะรายการที่ไม่ผ่าน"
   instead of letting them fill it in. The review link only ever ADDS the reopened item to the creator's
   list — it was never meant to remove their ability to do everything else. Fixed in
   `src/lib/assessmentBackfill.js`: `isAssessable = status === 'not_done' || (mode === 'review' && status === 'reopened')`.
   `AssessBackfillPage.jsx`'s `reassessing` flag now keys off `cur.status === 'reopened'` directly (not
   `isAssessable`), so a not_done item opened via the review link still gets the plain first-time flow
   (fresh form, no evidence required) rather than the reassess flow. The now-impossible "allDone but items
   still pending on review" banner + its "go to normal /assess" button were removed as dead code.
- No rules/functions-schema change — pure logic + one notify callable. Verify: `node functions/verify-assessment-backfill.cjs` (updated 2 cases for the new `isAssessable`).

---

## 45. Usage & Feedback — who rated / commented (2026-12-01)

- ☰ "Agent/Skill Usage" → **"Usage & Feedback"** · popup (`UsageFeedbackPanel.jsx`) has 2 tabs: **Usage** (unchanged `UsageReportPage`) and **Feedback** (`FeedbackReport.jsx`, **admin + committee only**; staff/approver see Usage only).
- Feedback = 1 row per Agent/Skill (by `agentId`, names aren't unique): ratings count + per-star counts (**no average** — same rule as `/agentStats`), comment count, last feedback date · click a row → each rater's name, email, stars, comment, date · filters Owner / Area / From–To (Bangkok day, on the rating's last change) · Group by Owner.
- Data: callable **`feedbackReport`** reads `/agentRatings` (uid) + `/users` (name/email) + `/agents`, role re-checked server-side. **Rest of the app stays anonymous** (user decision 2026-12-01: "ผู้บริหารอยากเห็นว่าใคร feedback · หน้าเว็บปกติยังคง anonymous") — the "shown anonymously" comment box stays true for peers. A rating keeps only its latest value (no edit history).
- **CSV:** ↓ Download CSV (Feedback tab) = one line per rating (agent, owner, area, rater, email, stars, comment, Bangkok date) of whatever the filters show; formula-looking cells are quote-prefixed.
- Pure logic: `src/lib/feedbackReport.js` · verify `node functions/verify-feedback-report.cjs` (16) · no rules change → deploy = scoped `functions:feedbackReport` + hosting.

---

## 46. User Guide — คู่มือผู้ใช้ในแอป `/guide` (2026-12-01, LIVE hosting-only)

Spec `docs/superpowers/specs/2026-12-01-user-guide-design.md` · plan `docs/superpowers/plans/2026-12-01-user-guide.md` · วิธีถ่ายภาพใหม่ `docs/user-guide/RUNBOOK.md`

- **คืออะไร:** คู่มือภาษาไทยสำหรับ role `user` (เข้าระบบ → ค้นหา → รีวิว/ดาวน์โหลด → ALPHA → ลงทะเบียน → Progress/Deploy → อัปเดตไฟล์ endpoint → ขอ Re-assessment → FAQ → Glossary) ใช้ **ภาพหน้าจอจริง 29 ภาพ** พร้อมหมายเลขชี้จุด · ผู้ใช้ปฏิเสธภาพ mockup ที่วาดด้วย HTML ("ต้องเป็นหน้าเว็บจริง")
- **ที่อยู่:** เมนู ☰ → **User Guide** (แทน Glossary เดิม — `GlossaryModal.jsx` ถูกลบ, `src/lib/glossary.js` ยังอยู่เพราะ hover `<Term>` ใช้) เปิด `GUIDE_URL = '/guide'` (`src/lib/guide.js`) ในแท็บใหม่ → `GuidePage.jsx` บังคับ sign-in (pattern เดียวกับ `/f/{id}`) แล้ว frame `/guide-static/index.html`
  - ❌ เคยเผยแพร่เป็น Artifact บน claude.ai ก่อน (private → ผู้ใช้อื่นเปิดไม่ได้) ผู้ใช้สั่งย้ายมาเว็บหลัก · Artifact เก่าไม่ได้ใช้แล้ว
  - ⚠️ **ข้อจำกัด:** `/guide` บังคับ login แต่ไฟล์ static `public/guide-static/*` เป็นไฟล์ของ Hosting เปิดตรงๆ ได้โดยไม่ login (Hosting ไม่มีชั้น auth — เหตุผลเดียวกับ §24) · เนื้อหาเป็นคู่มือ + ภาพข้อมูลสมมติล้วน ไม่มีข้อมูลจริง ถ้าต้องการให้ตัวไฟล์ต้อง login ด้วย ต้องส่งผ่าน callable แบบ `getEndpointFile`
- **Pipeline (ทำซ้ำได้):**
  1. `functions/guideFixtures.cjs` + `functions/seed-guide.cjs` — ข้อมูลสมมติทั้งหมด (agent 21 ตัวครอบทุกสถานะ/Tier/Workflow/assessment fail-pending-reopened, config จากค่าคงที่ในโค้ด) · **seed refuse ถ้าไม่ใช่ emulator บน localhost** · ⛔ ห้ามใช้ `.emulator-seed/` หรือ `seed-emulator.cjs export` (ข้อมูล production มีชื่อคนจริง)
  2. `scripts/guide-shoot.cjs` + `scripts/guide-shots.cjs` — headless Chrome (CDP, ไม่ติดตั้ง dependency) ถ่ายหน้าแอปบน emulator ที่ 1440×2x เป็น `public/guide-static/img/*.webp` และวัดตำแหน่งหมายเลขจาก element จริง → `docs/user-guide/shots.json` · ขั้น AI ตรวจซ้ำกับ ALPHA เรียก Vertex จริงผ่าน functions emulator (ผู้ใช้อนุญาตแล้ว)
  3. `scripts/build-user-guide.cjs` + `docs/user-guide/guide.css` → `public/guide-static/index.html` (เนื้อหาคู่มืออยู่ในสคริปต์นี้ · hash โค้ดท้ายหน้า = `photographed:` ใน RUNBOOK)
- **Verify:** `node scripts/verify-user-guide.cjs --manifest --page --menu` (18 เคส: ภาพ/callout, ตัวเลขในข้อความตรงโค้ดจริง — 5 MB, ≥100 ตัวอักษร, เกณฑ์ซ้ำ 70/80, ลิมิตหลักฐาน, retention ไฟล์ = ปัจจุบัน+ก่อนหน้า 1, ไม่มี PII, เมนู + route) · `node functions/verify-guide-fixtures.cjs` (15)
- **แก้คู่มือ:** แก้ข้อความใน `scripts/build-user-guide.cjs` (หรือถ่ายภาพใหม่ตาม RUNBOOK) → `node scripts/build-user-guide.cjs` → verify → `npm run build` → deploy hosting · ⛔ ถ้าแก้โค้ดที่คู่มืออ้างตัวเลข (เช่น `MIN_DETAIL_LEN`, `dupBlock.js`, `ALLOWED_EXT`) verify จะแดงจนกว่าข้อความจะตรง
- **Login ใน emulator:** หน้า login มีปุ่มทดสอบที่แสดง email จริง 1 ปุ่ม → ภาพ login ครอปเหนือกล่องนั้นเสมอ
- Deploy: hosting-only (test `scripts/deploy-test.sh web` → prod `firebase deploy --only hosting`) · สำรอง live ก่อน deploy ด้วย `firebase hosting:clone "${site}:live" "${site}:prod-backup-X"` (⚠️ ใน zsh ต้องใส่ปีกกา `${site}` ไม่งั้น `:l` ถูกตีความเป็น modifier แล้วคำสั่งพัง — เคยพลาดจนไม่มี backup)
- **ยังค้าง:** ไม่มีเทสต์ว่าลิงก์/ไฟล์ static ใช้ได้บน production (ตรวจมือ: `/guide`, `/guide-static/index.html`, `/guide-static/img/home.webp` = 200) · เมนู item key ยังเป็น `help` (ของ Glossary เดิม ไม่กระทบ)

---

## 47. Manage Endpoint File — upload a file OR switch to a URL (2026-12-02)

- ☰ **"Attach Endpoint File" → "Manage Endpoint File"** everywhere (menu, popup, notifications, User Guide text + `menu.webp`/`attach.webp` retaken on the local emulator).
- Popup (`UploadEndpointFileModal.jsx`): pick the agent, then **Upload file | Use URL** (one or the other, same idea as the 100% flow). Upload = unchanged path (`attachEndpointFile`). Use URL = new callable **`setEndpointUrl`** (same permission as attaching a file: `checkUploadPermission` → Creator / Approver-Staff of the Area / Admin, deploy-approved item).
- **A URL is a version** in the same `endpointVersions` history (`kind:'url'`, `url`, `storagePath:null`). Switching file → URL: `endpoint = url`, **`endpointFile` is deleted** (so `hasFile`, `isLibraryFileUrl`, `/f/` all agree), `endpointFileVersion` bumped, `endpointUrlSetAt` stamped; the previous file's bytes stay (it becomes "previous": downloadable by admin/creator) until the normal "latest + previous" sweep evicts it. URL → file or URL → URL are new versions too. A pre-versioning plain-URL endpoint is recorded as v1 first (`planUrlSwitch`), like legacy files.
- Rules (`functions/endpointFileRules.js`, pure, `verify-endpoint-url.cjs` 14 cases): http/https only, ≤ 2000 chars, a link to our own `/f/…` is refused (that means "the uploaded file"), same URL as now = no-op.
- File History (`AgentDetailModal`) shows URL rows as a link; it now loads when `endpointFileVersion > 0` (not only when a file is attached). `listEndpointVersions` returns `kind`/`url`; URL rows are never downloadable and never "file deleted".
- Notification: `file.updated` also fires for a URL switch (`endpointUrlSetAt` fresh) with "Endpoint changed" wording.
- Verified end to end on the emulator (file v2 → URL v3: history shows v3 current URL, v2 with Download). Deploy: scoped `functions:setEndpointUrl,listEndpointVersions,notifyEvent` + hosting; no rules change.

---

## 48. Announcement image + link hint (2026-12-02)

- Composer (☰ New announcement / Edit): **one optional image** per announcement + a hint that links work (`https://…` or `[text](https://…)` — `splitLinks` already supported both). **No email** (user dropped it).
- Stored **inline** as field `image` = data URL (user picked this over a private-bucket upload). `src/lib/imageResize.js` shrinks in the browser: longest side ≤ 1280 px, WebP (JPEG fallback), quality steps down until ≤ `IMAGE_MAX_CHARS` (700,000 chars ≈ 512 KB; Firestore doc ≤ 1 MiB). GIF → first frame. Remove = `image: null`.
- `isValidAnnouncementImage()` in `src/lib/inbox.js` ⇔ `validAnnouncement()` in `firestore.rules` (key `image` added to `hasOnly`; png/jpeg/webp base64 only, **SVG refused**, ≤ 700,000 chars) — edit both together. Inbox re-validates before putting it in `<img src>`; click → lightbox.
- ⚠️ **Publish `firestore.rules` via Console (named DB `ai-agent-lib`) BEFORE the hosting deploy** — otherwise posting with an image is denied.
- Verify: `node functions/verify-inbox.cjs` (+10) · emulator `verify-inbox-rules.cjs` (+8, all pass) · checked in the browser on the emulator (post → Inbox shows image aligned with text, links clickable, lightbox).
- Note: Inbox "All" lists unread items only; read announcements are under the "Announcements" tab.

---

## 49. Rating survey popup + survey results in Usage & Feedback (2026-12-05)

Spec `docs/superpowers/specs/2026-12-05-rating-survey-design.md`. Clicking a star now opens a popup (`RatingSurveyModal.jsx`) instead of the inline comment box:
- **Q1** (required) usability: ใช้ได้ทันที · ใช้ได้ แต่ต้องปรับเพิ่ม · ใช้ไม่ได้ → `usability` = `immediate | needs_work | unusable`.
- **Q2** (required unless Q1 = unusable, then hidden and not sent) four rows scored 1–5 (accuracy, fit, speed, quality) → `outcomes`.
- Comment optional — **except when Q1 = unusable: then the comment is required** (client `surveyComplete(…, comment)` + server `checkSurvey(…, comment)`). The word "skill"/"Agent" follows the item's type (`surveyNoun()`).
- **Stored** on `/agentRatings/{agentId}__{uid}` by `submitRating` (server validates with `functions/ratingSurveyRules.js` `checkSurvey`; `unusable` deletes any earlier `outcomes`). **Never** copied to `/agentStats/{id}/reviews`, so peers and creators still see only stars + comment (user decision: creators do NOT see survey answers). No rules change.
- Single source: labels/keys in `src/lib/ratingSurvey.js`; server key list in `ratingSurveyRules.js` — `functions/verify-rating-survey.cjs` fails if they drift. Ratings given before the survey have no answers; changing such a rating requires completing the survey.
- **Usage & Feedback → Feedback tab (admin/committee):** a KPI strip over the filtered ratings (% of each usability answer + the four averages, "n answered of m ratings"), per-rater answers in the expanded row, and 5 extra CSV columns. (The per-agent "Usable for my work?" column and the per-agent split/averages line were removed 2026-12-06 — user: redundant with the rater list.) Hint text in the comment box when Q1 = unusable: "กรุณาให้เหตุผลที่ Agent/Skill นี้ใช้งานไม่ได้". Pure logic `surveySummary()` in `src/lib/feedbackReport.js` (`verify-feedback-report.cjs`). The `feedbackReport` callable now returns `usability`/`outcomes`.
- User Guide: rating section text + `detail_rate.webp` retaken (guide-shots section 4).
- ⚠️ Local emulator: `npm run emulators` (firebase.json has no Firestore rules → open). If an emulator started from `firebase.rules-test.json` is still running, the emulator sign-in token is denied and the app says "ยังไม่มี role"; restart it with `npm run emulators`.
- Deploy: scoped `functions:submitRating,feedbackReport` + hosting.

### Retired URL `wolfy-481609.web.app` (2026-12-06)
Only **`https://wolfy-ai-library.web.app`** serves the app now. The `main` hosting target (`wolfy-481609.web.app`, the project's default site, which cannot be deleted) was found serving a different bundle from `pretty`, so it now only holds a **301 redirect** (`^/(.*)$` → `https://wolfy-ai-library.web.app/:1`, path and query kept) in `firebase.json`. Old shared links and old `/f/{id}` endpoints keep working. Code still recognises that host as "ours" (`endpointFiles.js`, `functions/index.js` origins, `migrate-skill-files.cjs`) on purpose. `firebase deploy --only hosting` still updates both sites, so they can no longer drift. Rollback: restore the `rewrites`/`headers` block of the `main` entry from git history.

---

## 50. Assessment question description — ⓘ tooltip (2026-12-02)

Spec `docs/superpowers/specs/2026-12-02-question-description-design.md`. Each question in `/config/screening` has an optional `description` (≤ 1000 chars, one language). Admin/committee edit it in Assessment Settings (field "Description" under Question (EN)); `functions/screeningConfigRules.js` validates it and `cleanScreeningConfig` in `functions/index.js` keeps it. When set, `ScreeningQuestions.jsx` shows the existing `Hint` (ⓘ, hover) after the question title — registration Assessment step, deploy dialog step 2 and `/assess`. **Not** shown on Assessment Results. Existing questions have none until an admin writes one. Deploy was scoped `functions:manageScreeningConfig` + hosting; no rules change. Test: `node functions/verify-screening-config.cjs` (25).

---

## 51. ✅ Library MCP server + OAuth — LIVE in production (2026-12-17)

> Merged `feat/mcp-skills-server` into `main` and shipped end to end on 2026-12-17: prod data backfilled
> (`backfill-skill-package.cjs --apply`, 77 installable), scoped functions deployed (`skillsMcp`, `createMcpToken`,
> `listMcpTokens`, `renewMcpToken`, `revokeMcpToken`, `mcpTokenExpiryAlerts`, `oauthApprove`, `oauthClientInfo`,
> `listMcpGrants`, `revokeMcpGrant`), hosting deployed. No `firestore.rules` change was needed — `/mcpTokens`,
> `/mcpOAuth*`, `/mcpDownloads` have no match block in the rules file, so they were already default-deny.
> Verified on prod: `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`,
> `POST /mcp` with no token → 401 + `WWW-Authenticate`, `/connect` loads. Pushed to `origin/main` (`66a2d7a`).

- **Where the work lives:** merged from branch `feat/mcp-skills-server` into `main` via merge commit, then pushed.
  The branch is stale now (fully contained in `main`) — safe to delete.
- **Spec:** `docs/superpowers/specs/2026-12-09-skills-mcp-server-design.md` (server/tools/auth design) +
  `docs/superpowers/specs/2026-12-09-connect-capabilities-design.md` ("What you can do" section on `/connect`).
- **What it is:** a remote MCP server (`skillsMcp`, Streamable HTTP) so an employee's AI tool (Claude Code, Codex, …)
  can `search_skills` / `get_skill` / `install_skill` straight from the Library, authenticated with a personal
  access token (`/mcpTokens`, 90-day expiry, `createMcpToken`/`listMcpTokens`/`renewMcpToken`/`revokeMcpToken`).
  New page `/connect` (☰ Connect AI Tools) creates the token and shows per-tool setup commands (Claude Code,
  Claude Desktop, Codex, Hermes/other) plus a "What you can do" explainer with copy-ready prompts.
- **Verified working (test site, 2026-12-09):** token create/renew/revoke, `claude mcp add --transport http … --scope user`
  against `https://wolfy-ai-library-test.web.app/mcp`, `search_skills`/`get_skill`/`install_skill` all called successfully
  from a real Claude Code session, including an actual skill install.
- ⚠️ **Not verified:** the "Claude Desktop" tab's `claude_desktop_config.json` method — tried on the one machine available
  and that file turned out to be reused by this same app (Claude Code Desktop) for its own internal preferences, not an
  MCP config at all, so nothing there reads an `mcpServers` key. The tab stays with an explicit unverified disclaimer.
  Untested on an actual separate classic Claude Desktop chat app.
- **Lesson learned the hard way:** a raw token was pasted into chat twice during testing (once as a literal placeholder,
  once as a real value) — both times the advice was to revoke and reissue. `claude mcp add` also defaults to **local
  scope** (tied to the exact folder a session was opened in); use **`--scope user`** so it works from any directory.
- **Package + naming rules (2026-12-09, `functions/skillsMcp/installRules.js` `inspectSkillPackage`):**
  a package is a `.md` or a `.zip` with a `SKILL.md` (any depth, `skill.md` ok); the **shallowest** one is the skill
  and files are re-rooted at its folder (files outside it are dropped; deeper SKILL.md stay plain files); two at the
  same level = not ok. Frontmatter needs `name` + `description`. **Installed folder = invoke name = frontmatter
  `name`** (lowercased `[a-z0-9-]`), NOT the Library name — user decision. `install_skill` adds `.ailib.json`
  `{agentId, version}`: same agentId in an existing folder = update, otherwise the AI must ask before overwriting.
- **Upload check is warn-only** (user decision): `attachEndpointFile` stores `endpointFile.skillPackage
  {ok,name|reason}`; the Install box and the MCP server only offer `ok` packages. Prod scan: 77 ok / 15 not
  (9 no SKILL.md — mostly ALPHA's own tool files —, Sprint Planner has two, 3 `.md` without frontmatter, size caps).
  Existing files need `node functions/backfill-skill-package.cjs --db ai-agent-lib --apply` when this ships.
- **Usage:** own marker `agentEvents/{agentId}__{uid}__mcp` kind `mcp-install` (`installCount`, `lastVersion`).
  First install = +1 `agentStats.endpointClicks`; reinstall (update) does not count again. Shown on the Usage page in
  the Project / Task cell ("MCP install · ×N") — no Source column (removed on purpose, §35).
- **Test data:** `node functions/copy-prod-files-to-test.cjs [--apply]` copies production files of the test-DB sample
  into `test-endpointFiles/` (run after every `seed-test-db.cjs`). 2026-12-09: 14 files, 7 installable.
- **Delivery = one-time download link (2026-12-09):** Claude Code caps an MCP tool result (~25k tokens) — Figma Use
  Slide (29 KB zip → 72 KB text) overflowed, and 33 of 77 prod packages are > 50 KB. So `install_skill` now issues a
  single-use, 10-minute link `<site>/mcp/download/<ticket>` (ticket hash in server-only `/mcpDownloads`) serving the
  re-rooted zip + `.ailib.json`; the AI runs `curl … && unzip -o …` into the skill folder. Packages ≤ 40k chars also
  carry `files` inline (for tools without a shell); larger ones are link-only. Needs the `/mcp/**` hosting rewrite
  (in `firebase.json` + `firebase.test.json`). Verified on test: Figma Use Slide installed (8 files), 2nd use → 410.
- **Token = 90 days + expiry reminders (2026-12-10):** `TOKEN_DAYS` 90 (Renew resets to a full 90; existing 30-day tokens
  keep their date until renewed). Reminders at 7 days and 1 day before: daily 09:00 Bangkok scheduler
  `mcpTokenExpiryAlerts` (`skillsMcp/expiryRun.js` + `tokenExpiry.js`) → inbox message + Teams/email through
  `sendMail` (`/config/mail` rules apply; test env never runs the scheduler), stamped on the token as
  `expiryNotices.d7/d1` (cleared by Renew). `/connect` also shows an amber banner + highlight when ≤ 7 days.
  Deploy the new scheduler scoped: `functions:mcpTokenExpiryAlerts` (needs Cloud Scheduler, same as delayAlertsMon).
- **Download link re-check:** the ticket stores the token hash; when the link is used the token must still be active
  and its owner must still hold a role on an `@arise.tech` / `@infinitaskt.com` account (else 403). A `curl` carries no
  credentials of its own, so who is downloading cannot be proven — single use + 10 min + 256-bit ticket + this re-check.
- **Install prompt** on the skill detail now includes the Library id (names are not unique) and shows the invoke name.
- **Usability batch (2026-12-10):** (B) tool `check_updates` — the AI reads each `.ailib.json` it wrote and passes
  `{agentId, version}`; the server answers up-to-date / update-available / unavailable / not-found and tells the AI to
  ask before calling `install_skill` again (`installRules.updateStatus`). (C) `search_skills` is hybrid like ALPHA's
  `capability_search` (§18): keyword arm + embedding arm over `/agentVectors` (5-min cache), fused by reciprocal rank
  (`skillsMcp/searchRules.js`); if Vertex/the index fails it falls back to keywords. Verified on test with a Thai-only
  query that finds English skills. Rows now carry `version`. (D) `functions/notify-uninstallable-skills.cjs` — Inbox
  notice per creator listing their skills that fail the package check, with the reason and fix in Thai
  (`skillsMcp/packageNotice.js`); dry-run default; skips archived / unapproved / `internalTool`. Prod dry-run: 8 skills,
  17 people (`epic-story-summarizer`/`story-generator` alone have 10 creators). ⛔ Do not `--apply` on prod before MCP
  is live there. Next (designed, not built): login with Google (OAuth) instead of tokens.
- **Still open after shipping:**
  1. Claude Desktop tab's `claude_desktop_config.json` method is still unverified (see above) — decide whether to keep it.
  2. `notify-uninstallable-skills.cjs` has not been run `--apply` on prod yet (8 skills, 17 creators, dry-run numbers from
     2026-12-10 — re-check before applying since the backfill may have changed the count).
  3. Branch `feat/mcp-skills-server` is now fully merged into `main`; delete it once nobody needs to diff against it.

---
### OAuth "Sign in with Google" — LIVE in production (2026-12-17, shipped with the above)
- Spec `docs/superpowers/specs/2026-12-10-mcp-oauth-design.md` · plan `docs/superpowers/plans/2026-12-10-mcp-oauth.md` (Tasks 1–5 done; Task 6 = real-tool check, below).
- Own authorization server inside `skillsMcp` (path routing): `functions/skillsMcp/oauthRules.js` (pure: redirect allowlist, PKCE S256, metadata), `oauthStore.js` (clients, 60 s single-use codes, grants, rotating refresh), handler routes `/.well-known/oauth-*`, `/oauth/register|authorize|token`, 401 with `WWW-Authenticate … resource_metadata`.
- Consent = SPA page `/oauth/consent` (`OAuthConsentPage.jsx`) + callables `oauthClientInfo`, `oauthApprove`, `listMcpGrants`, `revokeMcpGrant`. Connect page now shows URL-only setup, **Connected apps** (Revoke) and personal tokens under "Advanced".
- Access token 1 h (`ailibo_`, in `/mcpTokens` `kind:'oauth'`), refresh rotates and a replay revokes the grant, grant dies after 90 idle days, every refresh re-checks role + company email. Download tickets carry `grantId` so they survive access-token expiry. Personal tokens (`ailib_`) unchanged.
- Tests: `node functions/verify-mcp-oauth.cjs` (60) · `verify-skills-mcp.cjs` · `verify-connect-capabilities.cjs` (32).
- ✅ Checked with a real tool before shipping: Claude Code `/mcp` → Authenticate against the test site worked end to end (token create/renew/revoke, search/get/install). Claude Desktop "Add custom connector" is still unverified (see §51 above).
- 🔴 **Fixed 2026-12-17 (prod incident):** a Claude Enterprise user's consent-page Allow click failed with
  `internal [0]`. Root cause was the Cloud Run invoker binding (§9), not the OAuth code or the user's
  domain — `oauthApprove`, `createMcpToken`, `revokeMcpGrant`, `listMcpGrants` had **no invoker at all**
  (the original scoped deploy's IAM-set step failed and a later "successful" redeploy never re-applied
  it). Fixed with `gcloud run services add-iam-policy-binding … --member=allUsers --role=roles/run.invoker`
  on all four; confirmed via `curl` that each now returns a real `{"error":{"message":"Sign-in
  required."...}}` from inside the function instead of a bare Cloud Run rejection. No code change, no
  redeploy. User confirmed working after the fix.


## 52. Rating survey — comment required for "ใช้ได้ แต่ต้องปรับเพิ่ม" too (2026-12-09)

Extends the §49 rule (comment required only when Q1 = "ใช้ไม่ได้") to also require a comment when Q1 =
**"ใช้ได้ แต่ต้องปรับเพิ่ม" (`needs_work`)** — unlike `unusable`, Q2 (the 4-row outcomes grid) is still shown and
still required for `needs_work`; only the comment gate changed.
- `src/lib/ratingSurvey.js` `surveyComplete()`: comment required when `usability` is `unusable` **or** `needs_work`;
  outcomes still only skipped for `unusable`.
- `functions/ratingSurveyRules.js` `checkSurvey()`: same gate, server-side (one reason message per case).
- `RatingSurveyModal.jsx`: `needComment` now covers both answers; placeholder text differs per case
  ("บอกเหตุผลที่ใช้งานไม่ได้" vs "บอกว่าต้องปรับส่วนไหนเพิ่ม").
- No `firestore.rules`/schema change. Deploy: scoped `functions:submitRating` + hosting (only `submitRating` calls
  `checkSurvey`; `feedbackReport` is unaffected). Test: `node functions/verify-rating-survey.cjs`.

---

## 53. Share link · MCP usage stats · announcement popup (2026-12-17)

Spec `docs/superpowers/specs/2026-12-17-share-mcp-stats-announcement-popup-design.md` · plan `docs/superpowers/plans/2026-12-17-share-mcp-stats-announcement-popup.md`.

- **Share:** a **Share** button in the Agent/Skill detail header copies `https://wolfy-ai-library.web.app/?agent=<id>` (`src/lib/deepLink.js` `shareUrl`/`canShare`; only approved, non-archived items). The recipient signs in, then `App.jsx` opens the detail via the existing deep-link effect. `deepLinkOutcome()` decides what an URL param does: `open` / `queue` / `notfound` / `none`. **Behaviour change:** an id the viewer cannot see used to open the approval queue for everyone; now only approver/staff/committee/admin get the queue, a base user sees the toast "ไม่พบรายการนี้ หรือยังไม่เผยแพร่" (`view=pending` for a base user = nothing). Test `functions/verify-deep-link.cjs`.
- **MCP usage stats:** `functions/agentEvents.js` `makeEventRecorder` is the ONE place that dedupes and increments usage counters; the `recordAgentEvent` callable and the MCP data source (`recordEvents`, wired in `functions/index.js` as `record: recordUsageEvent`) both use it. Mapping — `search_skills` → `search` (top 10 returned ids, per person/agent/Bangkok **day**); `get_skill` and `check_updates` → `detail` (per person/agent/Bangkok **week**); `install_skill` unchanged (first install per person per skill = +1 `endpointClicks` via the `mcp-install` marker; **no** weekly `endpoint` marker, user decision A, otherwise one person would be listed twice on the Usage page). Counting is awaited but a failure never fails the tool call. Tests `verify-agent-events.cjs`, `verify-skills-mcp.cjs`.
- **Announcement popup:** announcement field `popup` (bool, optional; composer checkbox "Show as a popup when people open the site"). `popupQueue()` in `src/lib/inbox.js` picks `popup===true`, not expired, not dismissed, newest first; `App.jsx` shows ONE at a time, only when no other modal is open (`AnnouncementPopup.jsx`; the text/image renderers moved to `AnnouncementBody.jsx`, shared with the Inbox). **Close** = hidden for this page load only; **Don't show again** = `useInboxState().dismissPopup()` writes `dismissedPopupIds` + `readIds` to `/users/{uid}/inbox/state` (cap 300, pruned to active announcements). ⚠️ **`firestore.rules` changed** (`validAnnouncement()` allows `popup`; inbox-state rule allows `dismissedPopupIds`) — publish via Console (named DB `ai-agent-lib`) BEFORE hosting. Tests `verify-inbox.cjs`, emulator `verify-inbox-rules.cjs`.
- Release: rules (Console) → scoped functions `recordAgentEvent,skillsMcp` (then check Cloud Run invoker bindings, §9) → hosting.
- **Claude Enterprise connector (2026-12-17):** the Claude Enterprise admin registered a custom connector named **Wolfy-ai-library MCP** (Browser sign-in on, org-wide, points at `https://wolfy-ai-library.web.app/mcp`). `/connect` now opens on a **Claude Enterprise** tab (`OAUTH_TOOLS` in `src/lib/mcpConnect.js`, name in `ENTERPRISE_CONNECTOR_NAME`) that tells members to Settings → Connectors → Connect → Allow; the User Guide MCP section has the same steps. ⚠️ The member-side menu names were written from the admin screen and are **not verified** on a member account. The guide's detail shots (Share icon after More, average rating beside the rating box) were retaken the same day.
- **Sort → Rating (2026-12-17):** `SORT_OPTIONS` has a 4th entry `rating` (Create Date / Name / Launch Date / Rating). `sortAgents(agents, key, statsById)` takes the stats map for it; order = unrounded mean desc → more reviews → name, never-rated last (`compareByRating()` in `src/lib/agentStats.js`, test `functions/verify-sort-rating.cjs`). Still disabled while VIEW = By Popularity. The guide's MCP section now uses numbered step cards (`ol.steps` in `docs/user-guide/guide.css`).

---

## 54. MCP install step-up + audit (2026-12-17)

Spec `docs/superpowers/specs/2026-12-17-mcp-install-stepup-audit-design.md` · plan `docs/superpowers/plans/2026-12-17-mcp-install-stepup-audit.md`.
Why: management wants Skills used by **employees only**, also on machines that connected MCP once from a terminal while people switch between a Claude Enterprise and a personal Claude account. The MCP server cannot see which Claude account a client runs under, and the user chose **not** to restrict how people connect (no IT/device policy, no Enterprise-only connector) — so the control is a per-install human approval + an audit trail.

- **Flow:** `install_skill` only opens `/mcpInstallRequests/{requestId}` (15 min) and returns `approveUrl` (`/install/approve?r=…`). The employee opens it (`InstallApprovePage.jsx`), signs in with the company Google account and presses **Allow install** → callable `decideInstall`. Then the AI calls the new tool **`get_install_files(requestId, tool)`**, which is the only place a download ticket / inline files are issued. A pending request for the same user + skill is reused. Personal tokens follow the same flow (no exemption). Adoption (`recordInstall`) is counted at approval, not at request.
- **Checks (`functions/skillsMcp/stepUpRules.js`, all pure):** `checkDecision` — caller uid must equal the request uid (`wrong-account`), Firebase `auth_time` within **12 h** else `needs-recent-signin` (the page runs `reauthenticateWithPopup` and retries once), request pending + unexpired. `installGate` — pending/denied/expired/missing never yield files.
- **Audit:** server-only `/mcpAudit` (no rules change = default deny). 9 actions: `search, get, check_updates, install_request, install_approved, install_denied, install_files` (every file hand-over / ticket issue), `download`, `download_refused` (also for reused/expired/unknown links); search text ≤ 200 chars; writes never fail a tool call. Callable `mcpAuditReport` (admin + committee, ≤ 92 days, ≤ 5,000 rows) feeds the **MCP Audit** tab in Usage & Feedback (+ CSV). No retention job yet.
- **Stated limit (tell management):** this makes every install human-approved and attributable; it does **not** stop a verified employee using skill content in a personal Claude account (the web download can do the same).
- The client name shown on the approve page is self-declared by the tool (OAuth dynamic registration) — a label, not proof.
- Tests: `node functions/verify-mcp-stepup.cjs` (rules + CSV + page wiring), `verify-skills-mcp.cjs` (full handler flow). Deploy scoped: `functions:decideInstall,installRequestInfo,mcpAuditReport,skillsMcp` + hosting; check the Cloud Run invoker of the three new callables (§9).

---

## 55. Endpoint file naming standard (2026-12-18)

Spec `docs/superpowers/specs/2026-12-18-endpoint-file-naming-design.md` · plan `docs/superpowers/plans/2026-12-18-endpoint-file-naming.md`.
Why: uploaded files kept whatever the uploader named them (Thai, `[ ] ( ) &`, collisions: 130 of 401 items had a problem, `skill-file-names.xlsx`). **Doc ids are NOT changed** (user decision — it would break shared `?agent=`/`/f/{id}` links, `.ailib.json` on users' machines and every id-keyed collection).

- **Rule (`functions/endpointFileName.js` = authority, `src/lib/endpointFileName.js` = UI mirror, drift test in `verify-endpoint-file-name.cjs`):** `<id first 3>_<id last 5>_<slug>.<ext>`, lowercase; id = lowercased with non `[a-z0-9]` removed (`agent_0102` → `age_t0102`); slug = Library name minus a trailing `.md`/`.zip`, everything outside `a-z0-9` removed, runs → `-`, ≤ 80 chars; no English at all → `<id part>.<ext>`. The id part makes names unique. A workflow member's file is named from the **workflow's** id + name (§38).
- **Upload:** `attachEndpointFile` always saves under the standard name (the uploaded name is ignored). **Skill / Workflow skills accept only `.zip` + `.md`** (`allowedExtFor`, enforced server-side via `checkUploadFile({allowedExt})`); Agent keeps `zip md txt pdf csv`. Skill = `aiAgent === false && skillMd === true` or `isWorkflow`.
- **UI:** `UploadEndpointFileModal` and the 100% flow in `AgentDetailModal` show a hint (accepted types for that item, recommend `.zip` with `SKILL.md` or one `.md`, "the system names the file"), restrict the picker `accept` per type, and the modal shows "Will be saved as: …" after a file is picked. ⚠️ Vite does not flag a missing import — run `node_modules/.bin/oxlint -D no-undef <files>` on touched JSX.
- **Existing files:** `functions/rename-endpoint-files.cjs` (dry-run default on the TEST db; `--db ai-agent-lib` dry-run on prod; `--apply` writes). It sets `endpointFile.name` and the `endpointVersions` row of the current file (found by `storagePath`), mirrors a workflow's name to its members, and never touches `storagePath`. Prod dry-run 2026-12-18: **94 renames** (78 zip, 16 md), no duplicate targets.
- Deploy: scoped `functions:attachEndpointFile` + hosting; no rules change.
- **Rename approval carries the file name (2026-12-18):** `decideRenameRequest` now also renames `endpointFile.name`, the history row of the current file (matched by `storagePath`) and a workflow's member copies in the same batch (`planRenameForNewName`); a workflow MEMBER's own rename leaves the file alone (its name belongs to the workflow). The request doc records `fileRenamedTo`. Pre-existing: `verify-rename-cascade.cjs` fails on live data (it froze "no workflows / childSkillIds yet", same drift as `verify-child-links`) — fails identically without this change.
- Upload modal clears a picked file when the selected item changes. Scoped deploy now: `functions:attachEndpointFile,decideRenameRequest` + hosting.


---

## 56. Duplicate check: same-team versioning + approver overlap view (2026-12-18 — ✅ LIVE in production)

Spec `docs/superpowers/specs/2026-12-18-duplicate-same-team-design.md` · plan `docs/superpowers/plans/2026-12-18-duplicate-same-team.md`. Shipped the same day as §57 (SDLC suggestion) — merged to `main` (`fc5ae65` → prod `85d218c`/`e174dfc`) and deployed hosting-only, user-tested on production.

- **Why:** in Dec 2026 BA Power up, api-doc-generator and qa-ba-review passed the duplicate check at 75-85% against items of the **same team**. Those are usually new versions of an existing item, but the old rule only asked for a written reason at >= 80 and gave no way to say "this is a version".
- **Decision table** (single source `src/lib/dupBlock.js`, `duplicateBlock(..., {sameTeam})`):

  | Case | Result |
  |---|---|
  | `clear_duplicate >= 70` or `overall_risk` high | **Hard block** (unchanged) |
  | same-team `likely_overlap >= 70` (`SAME_TEAM_OVERLAP`) | Submitter must choose: **new version** (opens the existing item, no new registration) or **new item** (written reason >= 20 chars, stored at `analysisResult.sameTeamOverlap`) |
  | different-team `likely_overlap >= 80` | Written reason as before (`analysisResult.overlapJustification`) |
  | below the thresholds | No prompt |

- **"Same team"** (`isSameTeamCandidate`): the existing item's `owner` equals the draft owner (trimmed, case-insensitive) **or** the submitter's email is in the existing item's `creatorEmails`; the existing item must be approved and not archived. A candidate not found in `allAgents`, or not visible to the submitter, is treated as different team (no crash).
- **Approver view** (`PendingApprovalModal`): up to 3 overlaps >= 70 (`topOverlaps`) on the row, a "Same team" pill, and **Use existing instead**, which pre-fills the reject reason with the existing item's `?agent=` link (`mergeUseExisting`) and never overwrites text already typed. The link lives in the reason text; no new field. A row with no `analysisRuns` doc shows nothing.
- **Files:** `src/lib/dupBlock.js` · `src/components/PreRegModal.jsx` (choice UI; `onOpenAgent` wired from `App.jsx` / `WorkshopPage`) · `src/components/PendingApprovalModal.jsx` · `src/styles/DupSameTeam.css` (prefix `.dsm-`) · `functions/verify-dup-same-team.cjs`.
- **Verify:** `node functions/verify-dup-same-team.cjs`, then `npm run build`.
- **Release:** hosting only, no `firestore.rules` and no functions change — **deployed to production 2026-12-18**.
- **Not done / deferred:** an existing item the AI did not list as a candidate is not offered; duplicate item names can resolve to the wrong agent; the two thresholds (70 / 80) are not tuned with the eval.

## 57. SDLC process suggestion + review page (2026-12-18 — ✅ LIVE in production)

Spec `docs/superpowers/specs/2026-12-18-sdlc-suggest-design.md` · plan `docs/superpowers/plans/2026-12-18-sdlc-suggest.md`.
Why: half the library had no SDLC process mapping (§29) and submitters guess wrong. An AI step now suggests the process (+ use case) **before the duplicate check** (Assessment step of `PreRegModal`), and a review page lets a person confirm suggestions for existing items.

- **3 verdicts** (`validateSuggestion`): `sdlc` (process ids + optional use case), `not_sdlc` (work type = Category groups *Business & Product* + *Support Functions* + `Other`, with reason), `unsure`. The AI may answer only with ids/use-case names/work types it was given; anything else is dropped and the verdict falls back to `unsure` (§31). Gemini failure/timeout never blocks registration (no panel; review row shows "Analysis failed, retry").
- ⛔ **AI never writes to an agent.** Every change is a person's click through callable `applySdlcMapping` (Admin SDK).
- **Mapping format:** `sdlcProcessMapping` = **array of strings**; entry from `mappingEntry()` = `"<id> <name>"` for numbered processes (`"2.2 High-Level User Story Development"`) and just `"<name>"` for the 18 processes whose Firestore id is their name (`"Incident Management"`). `useCase` = array of names; `sdlcStage` = array recomputed from the chosen processes (union, never appended). Never touches `approveArea`.
- **Accept = replace** (no merge). Not-in-SDLC clears `sdlcStage`/`sdlcProcessMapping`/`useCase` and sets `sdlcNotApplicable: {workType, reason, by, at}`; setting a process later clears it. `agent.sdlcSuggestion` stores the suggestion that was shown. `isSdlcNotApplicable(agent)` (`agentUtils.js`) is the reader: SDLCTab, `skills.js`, EditAgentModal use it; an item already Not-SDLC is not listed as "No process" again. Rules: `sdlcNotApplicable` allowed in the SDLC edit branch of `firestore.rules`.
- **Who may confirm — `canReviewSdlc`** (server `sdlcSuggestRules.js` ⇔ client mirror): admin/committee any item; approver/staff when stored `approveArea` overlaps theirs; creator by `creatorEmails` (case-insensitive) or `createdBy` uid. Server refuses even if the UI shows it. Edit both together.
- **Cache:** `/sdlcSuggestions/{agentId}` is **server-only** (no rules match = default deny), keyed by content hash (`contentHash`) of the inputs, so editing the form never reuses a stale suggestion.
- **Knowledge** = a card per process, `functions/sdlcProcessCards.json` (+ `sdlcProcessIds.json`); ids/names/stage still come from Firestore `sdlcProcesses` (58) / `sdlcUseCases` (82) at runtime, a card id not in Firestore is ignored. Model `GEN_MODEL`, `thinkingLevel: 'LOW'`, timeout 60 s. Callables call `requireCompanyUser` + `enforceRateLimit`.
- **Review page** `/sdlc-review` (`SdlcReviewPage.jsx`, `src/lib/sdlcReview.js`; callable `listSdlcReview`): partial-analysis banner counts only returned results.

| File | Role |
|---|---|
| `functions/sdlcSuggestRules.js` | ⭐ pure rules: validate AI output, `canReviewSdlc`, `buildMappingWrite`, `mappingEntry`, `contentHash` |
| `functions/sdlcSuggestPrompt.js`, `sdlcWorkTypes.js` | prompt + work types |
| `functions/sdlcSuggestRun.js`, `sdlcReviewRun.js` | run logic for `suggestSdlc` / `listSdlcReview` (callables in `functions/index.js`, plus `applySdlcMapping`) |
| `functions/sdlcProcessCards.json`, `sdlcProcessIds.json` | process cards |
| `functions/eval-sdlc-suggest.cjs`, `eval-sdlc-nonsdlc-cases.json` | leave-one-out eval (needs ADC) |
| `src/lib/sdlcSuggest.js`, `src/components/SdlcSuggestPanel.jsx` | registration panel (`PreRegModal`) |
| `src/lib/sdlcReview.js`, `src/components/SdlcReviewPage.jsx` | review page |

**Eval (60 leave-one-out items):** top-1 **65%**, top-2 **68%**; non-SDLC 11/12; software 6/6; Initiation weakest (36%). Many disagreements are weak *stored* mappings, not AI errors (see `.superpowers/sdd/2026-12-18-sdlc-suggest/task-4-report.md`).

**Verify (run before deploy):** `node functions/verify-sdlc-cards.cjs` · `verify-sdlc-suggest.cjs` · `verify-sdlc-review.cjs` · `verify-sdlc-suggest-client.cjs` · `verify-sdlc-review-client.cjs` · `verify-skills-mcp.cjs` · rules (needs Java): `firebase emulators:exec --config firebase.rules-test.json --only auth,firestore --project wolfy-481609 "node functions/verify-sdlc-rules.cjs"` · `npm run build`.

**Release — done 2026-12-18:** user reviewed the process cards and tested on the test site; rules published via Console (named DB `ai-agent-lib`); scoped `firebase deploy --only functions:suggestSdlc,applySdlcMapping,listSdlcReview` (Cloud Run invoker checked, §9); hosting deployed to both sites (`main` branch `e174dfc`).

**Confidence scale (2026-12-21):** on production the model answered on a 0-10 scale for ~half of the items (34 of 64: `9` meaning 90%), which the review page showed as "9%". Fixed in two layers: the prompt/schema now say "percent 0-100, never 0-10", and `validateSuggestion` multiplies an item's confidences by 10 when **all** kept values are 1-10 (mixed values like 85 next to 9 are left alone). After the fix a live run had 0 values ≤ 10. Needs scoped `functions:suggestSdlc` deploy.

**Bulk proposal script:** `functions/propose-sdlc-missing.cjs [--db ai-agent-lib] [--out file]` — READ-ONLY: lists live items with no process and asks the same AI for a suggestion, saving a local JSON for a person to review (first prod scan 2026-12-21: 132 items → 64 sdlc / 67 not_sdlc / 1 unsure). It never writes to Firestore.

**Bulk apply to the existing library (2026-12-21, user-approved option "ก"):** `functions/apply-sdlc-proposals.cjs` (dry-run by default; `--apply --by <company email>`) wrote **54** of the 132 live items that had no process. Only `sdlc` verdicts with top confidence ≥ 80, passing a cross-check against Category/Approve Area and a hand list of doubtful items (humanizer, Starwolf, นกต่อ copy tools, manager-decision-coach, AIPhbt Low Quality Detection, Doc Keeper, Workshop Design & Preparation, Team-Mood-Check, Security Chatbot, Data Source Generator) were written; each doc was re-read first (must still be approved, not archived, no process). Same write as `applySdlcMapping` (replace, stage recomputed), plus `sdlcSuggestion {source:'bulk-2026-12-21', accepted:true}` and `sdlcReviewedBy: 'ai-bulk:<email>'`. Old values of every touched field were saved to `.superpowers/sdlc-apply-backup-<time>.json` (local, gitignored) before the first write. **78 items remain** (69 AI "not in SDLC" + 9 held) for a person on `/sdlc-review`. `approveArea` was not touched.

**Not done / deferred:** no Inbox link for creators to the review page · Dashboard has no Not-SDLC figure · the two thresholds (70/80 on the duplicate side, §56) are not tuned with this eval.

---

## 58. MCP Audit status column + Inbox approval list (2026-12-18 — ✅ LIVE in production)

Spec `docs/superpowers/specs/2026-12-18-audit-status-inbox-queue-design.md`. Prompted by two things found live: `usageReport` had not been redeployed since 2026-10-09, so MCP-install rows never showed on `/usage` even though the code to produce them already existed (§51); and MCP Audit only showed a raw `result` string with no success/fail signal.

- **Inbox approval list:** the Inbox used to show just a card ("N item(s) waiting… [Open approval queue]") with no list. Pure `inboxQueueItems(pending, deployRequests, renameReqs, agents, v, reviews)` in `src/lib/inbox.js` builds `[{key, kind, title, by, at}]` from the exact same visible lists and the same `hasAreaMatch` gate as `inboxQueueCount` — `inboxQueueItems(...).length === inboxQueueCount(...)` always holds (tested). `InboxModal`: the `To approve` tab lists the rows (title, a **Needs approval** pill, a kind pill New/Deploy/Rename/Link/Assessment, submitter, date); clicking a row opens the queue. The `All` tab shows the 5 newest plus "ดูทั้งหมด (N)". The standalone "Open approval queue" card is gone — the pill on each row carries that meaning now.
- **MCP Audit status:** every `/mcpAudit` write now carries `outcome ∈ {ok, pending, fail}` (`AUDIT_FIELDS`/`auditRow` in `functions/skillsMcp/stepUpRules.js`). New failure rows were added for `install_skill` / `get_install_files` (every gate state) / `get_skill` not found / `search` with 0 results / `serveDownload`'s two 410s — an audit-write failure never changes a tool's actual response (best-effort, same as before). `download_refused` reasons from `tokenRules.checkToken` are mapped to short Thai; an unknown reason passes through raw.
  - ⚠️ **"รอผู้ใช้กดยืนยัน" (pending) means the EMPLOYEE has not yet opened the approve link and pressed "Allow install" in their browser — it is not an approver queue.** `install_request` starts `pending`; client-side `resolveAuditStatuses`/`filterAuditRows` (`src/lib/mcpAudit.js`) resolves it against later rows with the same `requestId`: `install_approved`/ok `install_files` → ok; `install_denied` → fail; no follow-up and older than `REQUEST_TTL_MS` (15 min, mirrors `stepUpRules.js`) → fail "คำขอหมดอายุ"; otherwise stays pending.
  - 🔴 **Resolve before filtering, not after.** `mcpAuditReport` still accepts a server-side `action` filter, but `McpAuditReport.jsx` no longer sends it — `filterAuditRows` resolves every loaded row's status first, *then* applies the Action/Status/Skill filters client-side. Filtering before resolving (the first cut of this feature) made an approved request look expired whenever its `install_approved` row didn't match the Action filter too.
  - Old rows (written before `outcome` existed) are derived from their `result` text (`"N found"`→ok, `"0 found"`/`"not found"`→fail, etc.) — same `auditStatus` function handles both.
- **`usageReport` redeploy:** no code change — the MCP-install rows (§51) were already there, just not live. Lesson: a function with no `functions/CLAUDE.md` entry for its own last-deploy date is easy to miss when scoping later deploys; ⚠️ always check `functions:list`/Cloud Run `updateTime`, not just `functions/index.js`, when a feature "exists in code" but isn't showing in production.
- **Files:** `src/lib/inbox.js`, `src/components/InboxModal.jsx` · `functions/skillsMcp/stepUpRules.js`, `handler.js`, `functions/index.js` (`decideInstall`, `serveDownload`, `mcpAuditReport`) · `src/lib/mcpAudit.js`, `src/components/McpAuditReport.jsx`.
- **Verify:** `node functions/verify-inbox.cjs` · `verify-mcp-stepup.cjs` · `verify-skills-mcp.cjs` · `verify-mcp-oauth.cjs` · `npm run build`.
- **Release — done 2026-12-18:** no `firestore.rules` change (`/mcpAudit` stays server-only/default-deny). Scoped `firebase deploy --only functions:usageReport,functions:skillsMcp,functions:mcpAuditReport,functions:decideInstall` (Cloud Run invoker checked, §9) + hosting, both sites. Prod hosting backed up first to channel `prod-backup-audit`.
- **Not done / deferred:** Link/Assessment row dates in the Inbox fall back through a chain of best-guess fields (no dedicated date field exists for those two request kinds) · noisy repeat `fail` rows while an AI tool polls `get_install_files` before the employee has approved (matches the design, just verbose for an admin reading the log).

---

## 59. A skill linked to a Ready-to-Use parent updates its own progress (2026-12-21)

- **Bug seen live:** the system suggested linking `sdlc-process-classifier` to *AI Agent Library Copilot* (100%, deploy approved), the creator accepted, and the skill (0%) lost its progress/deploy controls because every linked sub-skill is locked to "follow the parent" — but a Ready-to-Use parent never moves, so there was nothing to follow. (Unlinked by hand the same day: removed from the parent's `childSkillIds`, deleted the skill's accepted `linkSuggestion`; backup `.superpowers/unlink-backup-*.json`.)
- **Rule (`isPairedSubSkill`, `src/lib/agentUtils.js`, derived on every call, nothing stored):** a skill is locked/paired only if it has a parent (explicit `childSkillIds`, workflow membership, or the older name + same-submitter pairing) AND (the skill is already at 100% OR some parent is still below 100%). **Every parent Ready to Use + the skill below 100% = independent**: it sets its own progress, requests its own deploy through the normal queue, gets its own delay alerts. A skill at 100% under a Ready parent stays "paired" so it is not counted twice (assessment scope etc. unchanged). Same rule for workflow members.
- **Cascade guard:** `cascadeTargets()` skips independent children, so a Ready parent never drags a skill the user manages themselves to 100%. A child that still follows another, developing parent is still a target.
- **Server port:** `functions/delayAlertRules.js` `isPairedSubSkill` mirrors it (also used by `assessmentBackfillRules`); `verify-delay-alerts.cjs --live` loads the real client file and fails on drift. ⚠️ Edit both together. Release = hosting + scoped functions `delayAlertsMon,sendDelayDigest,backfillList,backfillSend,backfillMyItems,backfillSubmit,decideReassessment` (all bundle `delayAlertRules.js`).
- **Verify:** `node functions/verify-sub-skill-independence.cjs` (12 cases, client and server must agree on each) · `verify-delay-alerts.cjs` (+`--live`) · `verify-workflow.cjs` · `verify-assessment-backfill.cjs`. `verify-child-links.cjs` still has its one pre-existing live-data count failure (identical on `main`).
- Live check before the change: 0 skills were stuck below 100% under a Ready parent (this was the only one), so no data migration was needed.

---

## 60. External skills: shown, marked, not counted by default (2026-12-21)

Spec `docs/superpowers/specs/2026-12-21-external-skills-counting-design.md` · plan `docs/superpowers/plans/2026-12-21-external-skills-counting.md`.

- **What / why:** items with `externalSource === true` (skills registered from outside the organisation) used to inflate every KPI, chart and report. Now every number, chart and report excludes them by default; a shared switch **Include External skills** counts them again. **Lists are never filtered** — External items stay visible and carry an External marker.
- **Rule (two modules, drift-tested):** `isExternal(agent) = agent?.externalSource === true`, **per document, no inheritance** (a workflow or parent is judged by its own flag; past usage events use the item's *current* flag). Client `src/lib/external.js` (`isExternal`, `countable`, `splitCount`, `formatGroupCount`, `sourceLabel`, `filterRowsByAgent`, `exportRows`, `csvWithSource`) ⇔ server `functions/externalRules.js`. `node functions/verify-external.cjs` fails on drift — edit both together. ⛔ No count/display site reads `externalSource` directly (exempt: registration/Edit forms, `SkillRow`, Sidebar "External Skills" chip filter, `buildAgentFilter`'s `externalSkills` option).
- **Switch:** `IncludeExternalToggle` + `useIncludeExternal()` (provider mounted in `src/main.jsx`, one value for every page). Default OFF, persisted in `localStorage` key `ailib.includeExternal` (try/catch). Turning the External chip filter on forces the switch on and remembers the previous value; turning it off restores it (`chipToggle`).
- **Group headers:** `internal + external` (e.g. `18 + 16`), external part muted; only the internal number when external = 0.
- **Reports/CSV:** OFF = internal rows only, no `Source` column; ON = every row plus `Source` (Internal/External). Server reports (`usageReport`, `feedbackReport`, `backfillList`, `listSdlcReview`) take `includeExternal` and filter with the server rule (an agent that no longer exists = internal). Export Data modal (badges + all three CSVs, its own pending/rejected pool) and the chat CSV / "show all" follow the same rule. ALPHA chat: the list-mode headline counts the cards shown and adds an "ไม่รวม External" note; `total`/group counts/gap-match counts follow the switch; "show all" lists everything (External pill kept) and only the CSV follows the switch; the system prompt has one sentence about it (`chatLibrary`).
- **NOT changed:** Pending/Inbox/My Submissions counts, delay-alert and backfill-reminder digests, MCP server, MCP Audit, work queues, the static User Guide, `firestore.rules`, and stored data.
- **Release order:** hosting + scoped functions `usageReport,feedbackReport,backfillList,listSdlcReview` **and `chatLibrary`** (prompt sentence). Run `firebase functions:list` first (shared project, §11), check the Cloud Run invoker bindings afterwards (§9). Test site first (`scripts/deploy-test.sh functions` then `web`); production only after the user confirms.
- **Verify:** `node functions/verify-external.cjs` · `verify-external-counts.cjs` · `verify-external-switch.cjs` · `verify-external-reports.cjs` · `verify-external-chat.cjs` · `verify-skills-mcp.cjs` · chat prompt changes: run `functions/regression.cjs` twice plus a baseline (§29, it is flaky) · `node_modules/.bin/oxlint -D no-undef <touched jsx>` · `npm run build`.
- **Deferred / known:**
  1. The toggle shows no external count on server-fed report pages.
  2. Live before/after number comparison was not done.
  3. `verify-usage-report.cjs` has 1 pre-existing live-data count failure (2122 vs 2120).
  4. Dashboard click-through lists show the counted subset.
  5. SDLC coverage counts internal only.
  6. The "restore value" ref is lost on page reload.
  7. Timeline popup counts are all-items by design.
  8. Workshop team scores untouched.
  9. MCP, MCP Audit, work queues and the static guide unchanged.

---

## 61. Talent area + Tech Coach role (2026-12-22)

Spec `docs/superpowers/specs/2026-12-22-talent-tech-coach-design.md`. Talent = development staff groomed by Tech Coaches.

- **Teams:** 24 names in `TALENT_TEAMS` (`src/lib/talent.js` ⇔ `functions/talentRules.js`, drift test `verify-talent.cjs`), all in `/config/schema.team`. `Talent-Capybara` was renamed `Talent - Capybara` (schema + `owner`; `agentName` untouched, §25). An item is a Talent item when its `owner` or `team` is one of them.
- **Area `Talent`** (21st Approve Area; last in `AREA_ORDER`, but an item's `approveArea` lists it FIRST via `withTalentArea`, and `agentApproveAreas()` always sorts it first). Set at submit (PreRegModal, owner is a Talent team) and backfilled on the 44 existing items (`functions/seed-talent.cjs`, dry-run default, backup in `.superpowers/talent-backup-*.json`). The AI never suggests Talent (`getApproveAreaOptions` filters it out).
- **Role `techCoach`** ("Tech Coach"): approver rights, `approveAreas` fixed to `['Talent']` (User Management forces it). `isApproverRole(role)` = approver | techCoach — use it, never `role === 'approver'`.
- **Decision rule:** an item whose areas include Talent can be decided (approve/reject new, deploy decision, rename, link, re-assessment, area-based upload/mark-100%) only by `techCoach`, `committee`, `admin` (`talentBlocksDecision(areas, role)`). Approvers/staff of the item's other areas still SEE new + deploy rows (buttons replaced by "รายการของทีม Talent — Tech Coach เป็นผู้อนุมัติ") but get no badge/Inbox count; rename/link/re-assessment rows are hidden from them. Enforced client (`pendingQueue.canDecideItem`, `canDecideRename`, `canDecideLink`, `canMarkAgentReady`, `canAttachFileTo`), functions (`checkAgentActor`, `checkRenameDecider`, `checkLinkDecider`, `canDecideReview`) and `firestore.rules` (`talentBlocked()` on the approve + deploy-decision branches). Creators and admin are unaffected.
- **Notifications:** approver-side mail for a Talent item goes to `/config/mail.talentApproverOverride` (now `bhuridech.s@arise.tech` + `tinnapat.p@arise.tech`); empty falls back to `approverOverride`, then to Tech Coaches. Non-Talent items unchanged. `areaApprovers()` never mails a non-Tech-Coach approver for a Talent item.
- **Tech Coaches:** pallat.a@infinitaskt.com, surasuk.o@infinitaskt.com, anuchit.p@arise.tech, bhuridech.s@arise.tech (were `staff`; they lose staff-only rights).
- ⚠️ **Release order matters:** publish `firestore.rules` (Console, named DB `ai-agent-lib`) BEFORE moving any user to `techCoach` — without the new `isKnownUser()` list that user is locked out of every read.
- Verify: `verify-talent.cjs` (10) · emulator `verify-talent-rules.cjs` · `verify-inbox.cjs` (loads talent.js).
- Not done: removing Talent automatically when an owner moves out of a Talent team (admin/staff edit the area by hand); no UI to edit the team list (code constant).

---

## 62. Admin edits a pending item from the Pending queue (2026-12-22)

- Pending queue → item name → detail → **Edit Details** (admin only, `approvalStatus === 'pending'`) opens `EditAgentModal` with `pendingLimited`: only **Team** (owner), **External Source** (skills), **SDLC Stage / Process / Use Case**, **HML + Human Job**. Name shown read-only; nothing else is rendered.
- Saved in ONE `updateDoc` (`savePendingLimited`) through the blanket `isAdmin()` rules branch — no rules change. A process clears `sdlcNotApplicable`. Moving the item INTO a Talent team prepends the `Talent` area (`withTalentArea`); moving it out leaves the area (admin edits it by hand).
- `AgentDetailModal` now shows Edit Details only when the caller passes `onEditAgent` (it used to show a no-op button in the Pending queue, Timeline, etc.).

---

## 63. Security fixes F1 + F5 (2026-12-23)

- **F1, workflow package sharing:** being listed in `childSkillIds` proves nothing (its creator types it). A member shares the workflow's file/endpoint only when `createdBy` is the same on both docs AND the uploader may act on the member: `sharesPackage()` / `mirrorPackage()` in `functions/workflowPackageRules.js` (client mirror `sharesWorkflowPackage()` in `endpointFiles.js`). Upload, URL switch, member redirect, version history and rename all go through it. ⛔ Never use `creatorEmails`, `creator` or `users.email` as proof of ownership here: they are user-typed. A listed skill registered by someone else stays a member for display/progress but keeps its own file.
- **F5, field types:** `firestore.rules` checks types on create (`validAgentShape`) and per update branch; create also requires `deploymentStatus` = `none`. Second layer `cleanAgent()` / `agentFromDoc()` (`src/lib/agentShape.js` ⇔ `functions/agentShape.js`) cleans docs wherever they are loaded for display or a whole-library loop. A new text/list field goes in the rules and both copies.
- ⚠️ **Firestore stops a request at 1000 evaluated expressions = deny.** Keep checks after `hasOnly()` and run the emulator test after ANY `/agents` rules change.
- Verify: `verify-workflow-package.cjs` · `verify-agent-shape.cjs` · emulator `verify-agent-shape-rules.cjs` · read-only `audit-agent-shapes.cjs` (real field types on production; run before tightening a rule).
- **Round 1 (2026-12-24), forged registration data:** `/agents` create accepts only the fields listed in `validNewAgent()` — ⚠️ **a new field on the New Entry / Edit-form skill row must be added there or submit is denied**. Stored file paths are data: `fileBelongsTo()` before any download (`getEndpointFile`, MCP). Download name/type = `downloadMeta()`. Mail/Teams only to company domains (`companyOnly()` in `mailer.js`). Plan of all 5 rounds: `docs/superpowers/plans/2026-12-24-security-rounds.md`. Test: `verify-security-round1.cjs`.
- **Round 2 (2026-12-24), crashes + chat:** `team`/`relatedRole` appends are checked by `grownList()` and cleaned on read (`src/lib/configClean.js`); Timeline viewers may change `milestones` only; `/users` self-create has a fixed shape; `chatLibrary` rebuilds its input (`functions/chatInput.js`, no file parts) and, with `analyzeDuplicate` / `reindexAgentVectors`, is rate limited; MCP refuses JSON-RPC batches. Test: `verify-security-round2.cjs` · emulator `verify-round2-rules.cjs`.
- **Round 3 (2026-12-24), approval:** rules `mayDecide()` — admin any; committee anything but own; approver/Tech Coach own stored Approve Area only and never own; decisions are stamped with the caller's uid. Queue mirrors it (`canDecideItem`, `deployCascade` = same `createdBy` only, cascaded names shown on the row). `/assessments` create only for the matching step; rename request only by someone on the item. Test: `verify-security-round3.cjs` · emulator `verify-round3-rules.cjs`.
- **Round 4 (2026-12-24), leavers:** User Management → **Deactivate** / Reactivate (callable `setUserAccess`, admin only; `functions/userAccess.js`): role becomes `disabled` (old one kept in `roleBeforeDisable`), Auth user disabled + signed out, MCP tokens and connected apps revoked. ⚠️ Every callable must `await requireCompanyUser(request)`; role scripts must not overwrite a `disabled` role. Nothing is automatic: an admin has to press it when someone leaves. Test: `verify-security-round4.cjs` · emulator `verify-round4-rules.cjs`.
- **Round 5a (2026-12-24), remaining mediums:** CSV formula guard in `csvCell`; unsafe zip names refused; duplicate-check text capped; `agent.ready` mail only for a fresh server stamp; unknown download links write no audit row; OAuth registration capped; `getEndpointFile` needs a role; install page shows owner/uploader/same-name; category proposals only for own item; workshop teams admin-create only; new-item text sizes capped. Test: `verify-security-round5.cjs` · emulator `verify-round5-rules.cjs`. Open: F24 (skill creator may accept own link into another item — user rule of 2026-09-30), F54/F122 (every known user can read all items), low-severity rest.
- **Round 6 (2026-12-24):** an MCP install is bound to the file it was asked for (`fileKey`/`sameFile`, checked at approval, file hand-over and download); odd item ids are refused; install command uses `mktemp -d`; hosting sends `frame-ancestors 'self'` (the `/guide` iframe needs self); only `markAgentReady` may write 100%; the queue recomputes a deploy request (`src/lib/deployReady.js`) and blocks Approve when answers or required checklist items are missing. Test: `verify-security-round6.cjs`.

---

## 64. Product teams always carry their product category (2026-12-24)

`src/lib/productTeam.js`: owner `NEXT` → `NEXT`; `Paotang`/`Paotung`/`TungNgern`/`Tung Gnern`/`เป๋าตัง`/`เป๋าตุง`/`ถุงเงิน` → `เป๋าตัง, เป๋าตุง, ถุงเงิน`; `CLICX` → `CLICX` (whole name, case/space ignored). Appended at registration, on a new skill from the Edit form and when an admin changes the owner; never removed automatically; Approve Area is not changed. Add a new spelling in that file only. Backfill: `functions/backfill-team-product.cjs` (dry run default). Test: `verify-team-product.cjs`.

---

## 65. MCP Audit readability (2026-12-24)

Search rows show as `ค้นหา: "…"` (the text the AI tool sent, not a skill) with the number of items returned; one person's searches less than 10 min apart (3 or more) fold into one expandable row; name/search text is blue when we have it (live item name or skill package name, `functions/skillsMcp/auditLibrary.js`), brown when we do not. CSV gains a last column `In Library`. Test: `verify-audit-view.cjs`.

---

## 66. Linked skills with their own endpoint + combined ratings (2026-12-25, LIVE test + prod)

Spec `docs/superpowers/specs/2026-12-25-child-endpoint-rating-design.md`. **Replaces the "one package for the whole workflow" rule of §38** for marked skills.
- `ownEndpoint: true` on a linked skill (Agent+Skill or workflow member) = it publishes its own file/URL. Written only by functions (upload, URL switch, `markAgentReady` with an address that is not the parent's). Upload/URL now write to the skill itself; a workflow upload skips marked members; **Use shared endpoint** (callable `useSharedEndpoint`) goes back. Server rules: `functions/childEndpointRules.js`.
- Version counter of a skill never goes below its own history; a parent's copied pointers are never treated as the skill's own file.
- Rating shown (`src/lib/childEndpoint.js`, computed, never stored): parent = sum of its own + linked skills' reviews (every review same weight); workflow Starter = the workflow's; marked skill = its own; other unmarked skill = none, rate on the parent. **Pooled only when same owner** (`createdBy` or a shared `creatorEmails`). Usage, Feedback report, CSV and Dashboard stay per item.
- The mark is shown only to the item's creator and Staff or above.
- Backfill `functions/backfill-own-endpoint.cjs` (applied: 9 on prod, 7 on test). Verify `verify-child-endpoint.cjs`.

