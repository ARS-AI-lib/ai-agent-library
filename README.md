# AI Agent Library Suite v2

เว็บแอปภายในองค์กร (Krungthai Group / Arise) สำหรับ **ลงทะเบียน · ค้นหา · ติดตาม** AI agents/skills ทั้งคลัง
แทนที่ระบบเดิมที่ใช้ Google Sheets — React + Vite + Firestore (real-time) + Firebase Auth (Google SSO)

> 📄 **อ่านก่อนเริ่มงานทุกครั้ง:** [`docs/SYSTEM-OVERVIEW.md`](docs/SYSTEM-OVERVIEW.md) (ภาพรวมระบบ + สถานะล่าสุด)
> แล้วดู [`CLAUDE.md`](CLAUDE.md) สำหรับกฎปฏิบัติ + ประวัติรายฟีเจอร์ (เรียงตามเวลา §1–§44+)
> ไฟล์นี้ (README) เป็นแค่จุดเริ่มต้นสำหรับ setup เครื่องใหม่ — รายละเอียดจริงอยู่ 2 ไฟล์ข้างบน

## ภาพรวมสั้นๆ

SPA เดียว (ไม่ใช้ router library — เลือก component จาก `pathname` ใน `src/main.jsx`), deploy เป็น Firebase Hosting
2 site (`wolfy-481609`, `wolfy-ai-library`) บน GCP project เดียวกับ Portfolio/VoteCup/Governance (**ห้าม unscoped
functions deploy** — ดู CLAUDE.md §11)

เส้นทางหลัก: `/` (Agent Library + SDLC + Dashboard แบบแท็บ), `/timeline`, `/usage`, `/workshop`, `/f/{agentId}`,
`/assessments` (Assessment Results), `/assess` (ทำแบบประเมิน), `/assessment-backfill` (admin ส่ง campaign)

**AI 3 ส่วนหลักที่ทำให้ไม่ใช่ CRUD ธรรมดา:** ตรวจซ้ำตอนลงทะเบียน (duplicate check) · แชท ALPHA (ถามภาษาคนหา
agent/skill) · semantic search (embeddings) เบื้องหลังทั้งสองอัน

Roles 6 ระดับ: `user` / `workshop` / `staff` / `approver` / `committee` / `admin`

## Setup (เครื่องใหม่)

```bash
npm install
cp .env.example .env.local
# แก้ .env.local ให้เป็นค่าจริงจาก Firebase Console > Project Settings > Web app
npm run dev
```

ค่าที่ต้องกรอกใน `.env.local` (ดู `.env.example`): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_MESSAGING_SENDER_ID`,
`VITE_FIREBASE_APP_ID` — ส่วน `authDomain`/`projectId`/`storageBucket` เป็นของ project `wolfy-481609` อยู่แล้ว

⚠️ **ไม่มี `.env.local` = build แล้ว login ไม่ได้** (Vite ฝังค่าตอน build) — ดูขั้นตอนย้ายเครื่องเต็มที่
[`docs/MOVE-TO-NEW-MACHINE.md`](docs/MOVE-TO-NEW-MACHINE.md)

## Deploy

```bash
npm run build
firebase deploy --only hosting --project wolfy-481609
```

กฎเหล็ก: Firestore rules publish ผ่าน **Firebase Console เท่านั้น** (named DB dropdown `ai-agent-lib`) ·
functions ต้อง scoped deploy เสมอ (รัน `firebase functions:list --project wolfy-481609` ก่อนทุกครั้ง) ·
production deploy ต้องขอ confirm ก่อนเสมอ — รายละเอียดเต็มอยู่ใน [`CLAUDE.md` §11](CLAUDE.md)

มี test site แยก (`wolfy-ai-library-test`, DB `ai-agent-lib-test`) สำหรับซ้อมก่อนขึ้น prod:
`scripts/deploy-test.sh [web|functions|rules|all]`

## โครงสร้างโปรเจกต์ (ย่อ)

```
src/
  lib/            business logic ล้วน (tier.js, agentUtils.js, screening.js, approveAreas.js, ...)
                  ⛔ ห้าม inline logic เหล่านี้ที่ไหนอีก — ดู "Key files" ใน CLAUDE.md แต่ละหัวข้อ
  hooks/          useAuth, useAgents, useScreeningConfig, ...
  components/     หน้า/modal ต่างๆ (PreRegModal, AgentDetailModal, AssessmentResultsPage, ...)
  styles/         theme.css (V7 design tokens) + forms.css + per-feature css
functions/
  index.js        Cloud Functions ทั้งหมด (onCall + trigger + scheduled)
  *.cjs           one-off scripts (backfill/migrate/verify) — verify-*.cjs รันก่อน deploy เสมอ
  CLAUDE.md       รายละเอียดฟีเจอร์ที่เกี่ยวกับ functions โดยเฉพาะ (endpoint versioning, usage report)
firestore.rules   Security rules — publish ผ่าน Console เท่านั้น
```

## เอกสารอื่นที่ควรรู้จัก

| ไฟล์ | เมื่อไหร่ต้องอ่าน |
|---|---|
| [`docs/SYSTEM-OVERVIEW.md`](docs/SYSTEM-OVERVIEW.md) | ก่อนเริ่มงานทุกครั้ง — ภาพรวม + สถานะล่าสุด |
| [`CLAUDE.md`](CLAUDE.md) | กฎปฏิบัติ + ประวัติฟีเจอร์แบบละเอียด (อ้างอิงเลข § ได้) |
| [`functions/CLAUDE.md`](functions/CLAUDE.md) | ฟีเจอร์ฝั่ง functions โดยเฉพาะ |
| [`docs/MOVE-TO-NEW-MACHINE.md`](docs/MOVE-TO-NEW-MACHINE.md) | ย้ายเครื่องทำงาน |
| [`docs/WORKSHOP.md`](docs/WORKSHOP.md) | หน้า `/workshop` |
| [`docs/SETUP-AUTONOMY.md`](docs/SETUP-AUTONOMY.md) | ตั้งค่าโหมดทำงานอัตโนมัติของ Claude ในโปรเจกต์นี้ |
| [`docs/user-guide/RUNBOOK.md`](docs/user-guide/RUNBOOK.md) | คู่มือผู้ใช้ (`/guide`) — วิธีถ่ายภาพหน้าจอใหม่และสร้างหน้าคู่มือ (ดู `CLAUDE.md` §46) |
| `CHANGELOG.md` | บันทึกประวัติ Phase 1–3 (ก.ค. 2026 ลงไป) — เหตุการณ์หลังจากนั้นอยู่ใน `CLAUDE.md` ตามเลข § แทน |
