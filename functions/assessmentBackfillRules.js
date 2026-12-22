'use strict';
// Assessment backfill rules (pure, offline-testable). Config answers are { questionId: optionId }.
const {
  normalizeProgress, isPairedSubSkill, getTier,
} = require('./delayAlertRules');
const { frameHtml, esc, salutation } = require('./messageFrame');
const { isAgentCreator } = require('./agentReadyRules');
const { isApproverRole, talentBlocksDecision } = require('./talentRules');

const DECL_KEYS = ['description', 'permittedDomains', 'prohibitedUses', 'tool', 'requiredSkills', 'llm'];
const lc = (e) => String(e || '').trim().toLowerCase();
const filled = (v) => String(v ?? '').trim() !== '';

const optionOf = (q, id) => q.options.find((o) => o.id === id) || null;

// Port of screening.fixOf (2026-11-30): Required = the option blocks; otherwise any fix = Suggestion.
function fixOf(q, o) {
  if (!o) return 'none';
  if (o.blocksDeploy || (q.stage === 'pre' && o.blocksPre)) return 'must';
  return o.fix && o.fix !== 'none' ? 'should' : 'none';
}

/** Port of screening.evaluate + per-option blocksPre||blocksDeploy. Unknown option id = unanswered. */
function evaluateAnswers(config, answers) {
  let total = 0; let complete = true; const blocking = [];
  (config.questions || []).forEach((q) => {
    const o = optionOf(q, answers?.[q.id]);
    if (!o) { complete = false; return; }
    total += o.score || 0;
    if (o.blocksPre || o.blocksDeploy) blocking.push(q.code);
  });
  const t = config.thresholds;
  const level = complete ? (total >= t.hi ? 'High' : total >= t.md ? 'Medium' : 'Low') : null;
  return { complete, total, level, blocking };
}

function backfillVerdict({ config, answers, tier }) {
  const { level, total, blocking } = evaluateAnswers(config, answers);
  const high = tier !== 'T1' && level === 'High';
  const reasons = [...blocking, ...(high ? ['High'] : [])];
  return { pass: blocking.length === 0 && !high, level, total, reasons };
}

function backfillStatus(agent, config) {
  if (agent?.assessment?.status) return agent.assessment.status;
  if (agent?.screening?.deployAt) {
    return backfillVerdict({ config, answers: agent.screening.answers || {}, tier: getTier(agent) }).pass ? 'pass' : 'fail';
  }
  return 'not_done';
}

function inBackfillScope(agent, all) {
  return agent?.approvalStatus === 'approved' && agent.archived !== true
    && normalizeProgress(agent.devProgress) >= 90 && !isPairedSubSkill(agent, all || []);
}

function creatorDigests(rows) {
  const by = new Map(); const noEmail = [];
  (rows || []).forEach(({ agent, status }) => {
    if (status !== 'not_done') return;
    const emails = [...new Set((Array.isArray(agent.creatorEmails) ? agent.creatorEmails : []).map(lc).filter(Boolean))];
    if (!emails.length) { noEmail.push(agent.id); return; }
    const item = { id: agent.id, name: agent.agentName || '', phase: normalizeProgress(agent.devProgress) >= 100 ? 'Ready to Use' : 'Pilot' };
    emails.forEach((e) => { if (!by.has(e)) by.set(e, []); by.get(e).push(item); });
  });
  return { digests: [...by].map(([email, items]) => ({ email, items })), noEmail };
}

const isCreator = (agent, user) => isAgentCreator(agent, { userEmail: user?.email, userUid: user?.uid });
const canSubmit = (agent, user) => (isCreator(agent, user) ? null : 'เฉพาะ Creator ของรายการนี้เท่านั้นที่ทำ Assessment ได้');
function canDecideReview(agent, user) {
  if (user?.role === 'admin') return null;
  const areas = Array.isArray(agent?.approveArea) ? agent.approveArea : [];
  if (isApproverRole(user?.role) && !talentBlocksDecision(areas, user.role) && (user.approveAreas || []).some((a) => areas.includes(a))) return null;
  return 'เฉพาะ Admin หรือ Approver ประจำ Area นี้เท่านั้น';
}

function notPassRecipients(agent, users, cfg) {
  const o = (Array.isArray(cfg?.assessmentApproverOverride) ? cfg.assessmentApproverOverride : []).filter(Boolean);
  const areas = Array.isArray(agent?.approveArea) ? agent.approveArea : [];
  const fixed = users.filter((u) => u.role === 'admin' || u.role === 'committee').map((u) => u.email);
  const appr = o.length ? o : users.filter((u) => isApproverRole(u.role) && !talentBlocksDecision(areas, u.role) && (u.approveAreas || []).some((a) => areas.includes(a))).map((u) => u.email);
  const creators = Array.isArray(agent?.creatorEmails) ? agent.creatorEmails : [];
  return [...new Set([...fixed, ...appr, ...creators].map(lc).filter(Boolean))];
}

const formatDueDate = (d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(d);

// "[Due date]" in the intro/closing is replaced with the formatted due date at render time, so the
// date always follows the Due date field even when the admin edited the text.
const DUE_TOKEN = '[Due date]';
const DEFAULT_INTRO = 'AI Agent Library เพิ่มแบบประเมินความเสี่ยง (Assessment) สำหรับ Agent/Skill\nซึ่ง Agent/Skill ของท่านบน Library ยังไม่ผ่านการประเมินดังกล่าว\nโดยรายการที่ท่านจำเป็นจะต้องทำแบบประเมินให้แล้วเสร็จมีดังนี้:';
const DEFAULT_OUTRO = `ขอความกรุณาตอบแบบประเมินให้แล้วเสร็จภายในวันที่ ${DUE_TOKEN}\nหากรายการใดไม่ได้อยู่ภายใต้ความดูแลของท่าน สามารถตอบกลับอีเมลนี้เพื่อแจ้งรายละเอียด\n\nขอบพระคุณยิ่ง\nทีม AI Agent Library`;
const subjectFor = () => 'ขอความร่วมมือตอบ Assessment สำหรับ Agent/Skill ของท่าน';
const withDue = (t, dueDate) => String(t).split(DUE_TOKEN).join(dueDate);

/** Editable parts with their default copy (page pre-fills from this). */
const defaultMessageParts = () => ({ subject: subjectFor(), intro: DEFAULT_INTRO, outro: DEFAULT_OUTRO });

// eslint-disable-next-line no-control-regex
const stripCtl = (t) => String(t).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
/** Validate + clean the admin's message overrides. Empty string = use default. Throws invalid-argument. */
function validateMessage(m) {
  if (m == null) return {};
  if (typeof m !== 'object' || Array.isArray(m)) throw err('invalid-argument', 'message ไม่ถูกต้อง');
  const limits = { subject: 200, intro: 2000, outro: 2000 };
  const out = {};
  Object.entries(limits).forEach(([k, max]) => {
    if (m[k] == null) return;
    if (typeof m[k] !== 'string') throw err('invalid-argument', `message.${k} ไม่ถูกต้อง`);
    if (m[k].length > max) throw err('invalid-argument', `message.${k} ยาวเกิน ${max} ตัวอักษร`);
    out[k] = k === 'subject' ? stripCtl(m[k].replace(/[\r\n\t]+/g, ' ')).replace(/ {2,}/g, ' ') : stripCtl(m[k]);
  });
  return out;
}

/** Optional list of agent ids chosen on the admin page (never trusted for scope/status). */
function validateAgentIds(ids) {
  if (ids == null) return null;
  if (!Array.isArray(ids) || ids.length > 1000 || ids.some((x) => typeof x !== 'string' || !x || x.length > 128)) throw err('invalid-argument', 'agentIds ไม่ถูกต้อง');
  return ids;
}
const selectRows = (rows, ids) => (ids ? rows.filter((r) => ids.includes(r.agent.id)) : rows);

const paras = (t) => String(t).split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br/>')}</p>`).join('');

// Teams: first item line and first closing line get a larger gap above (object form is used only here).
const cardBlocks = (intro, items, outro) => [
  ...intro,
  ...items.map((t, i) => (i === 0 ? { text: t, spacing: 'Large' } : t)),
  ...outro.map((t, i) => (i === 0 ? { text: t, spacing: 'Large' } : t)),
];

function renderBackfillMessage({ displayName, items, dueDate, appUrl, overrides }) {
  const o = overrides || {};
  const pick = (k, d) => (typeof o[k] === 'string' && stripCtl(o[k]) ? stripCtl(o[k]) : d);
  const subject = pick('subject', subjectFor());
  const intro = withDue(pick('intro', DEFAULT_INTRO), dueDate);
  const outro = withDue(pick('outro', DEFAULT_OUTRO), dueDate);
  const url = (i) => `${appUrl}/assess?agent=${i.id}`;
  const lines = items.map((i, n) => `${n + 1}. ${i.name} · ${i.phase} → ${url(i)}`);
  // Hidden-link forms: Teams card text and the inbox body support [label](url); email html uses <a>.
  const mdLines = items.map((i, n) => `${n + 1}. ${i.name} · ${i.phase} → [Assessment](${url(i)})`);
  const first = String(displayName || '').trim();
  const text = [`เรียน ${salutation(first)}`, intro, lines.join('\n'), outro].join('\n\n');
  const inboxText = [`เรียน ${salutation(first)}`, intro, mdLines.join('\n'), outro].join('\n\n');
  const list = items.map((i, n) => `<li>${esc(i.name)} · ${esc(i.phase)} → <a href="${esc(url(i))}">Assessment</a></li>`).join('');
  const html = frameHtml(`${paras(intro)}<ol style="margin:0 0 16px;padding-left:22px">${list}</ol>${paras(outro)}`).replace('{{name}}', esc(salutation(first)));
  const para = (t) => String(t).split(/\n{2,}/).flatMap((p) => p.split('\n')).map((x) => x.trim()).filter(Boolean);
  // Teams card shows only cardLines, so it carries the same (edited) intro/closing as the email.
  return { subject, text, inboxText, html, cardLines: cardBlocks(para(intro), mdLines, para(outro)), link: `${appUrl}/assess?agent=${items[0]?.id || ''}` };
}

const bkkYear = (d) => new Date(d.getTime() + 7 * 3600 * 1000).getUTCFullYear();
const err = (code, message) => ({ code, message });

function applySubmit(agent, input, now) {
  const { answers, decl, mode, config, user } = input;
  const tier = getTier(agent);
  const denied = canSubmit(agent, user);
  if (denied) throw err('permission-denied', denied);
  // F7a: backfill must be for an in-scope item (input.all = every agent, this one included).
  if (mode === 'backfill' && input.all && !inBackfillScope(agent, input.all)) {
    throw err('failed-precondition', 'รายการนี้ไม่อยู่ในขอบเขตการประเมินย้อนหลัง');
  }
  const status0 = backfillStatus(agent, config);
  const ts = now;
  // Re-assessment (2026-11-30): the creator asked, an approver allowed it ('reopened'), and now the creator
  // answers D + C again with evidence. The verdict is decided right away; the old failing result goes to
  // /assessmentHistory (built by the caller from `history`).
  const reassess = mode === 'reassess';
  if (reassess) {
    if (status0 !== 'reopened') throw err('failed-precondition', 'ยังไม่ได้รับอนุญาตให้ประเมินใหม่');
    const missing = DECL_KEYS.find((k) => !filled(decl?.[k]) && !filled(agent[k]));
    if (missing) throw err('failed-precondition', `กรุณากรอก ${missing}`);
  } else if (status0 !== 'not_done') throw err('already-exists', 'รายการนี้ประเมินแล้ว');
  const ev = evaluateAnswers(config, answers);
  if (!ev.complete) throw err('failed-precondition', 'กรุณาตอบให้ครบทุกข้อ');
  const v = backfillVerdict({ config, answers, tier });
  const status = v.pass ? 'pass' : 'fail';
  const qs = config.questions;
  const screening = {
    v: 2, answers: Object.fromEntries(qs.map((q) => [q.id, answers[q.id]])), level: v.level || '', total: v.total,
    must: qs.filter((q) => fixOf(q, optionOf(q, answers[q.id])) === 'must').map((q) => q.id),
    should: qs.filter((q) => fixOf(q, optionOf(q, answers[q.id])) === 'should').map((q) => q.id),
    preAt: agent.screening?.preAt || ts, deployAt: ts,
  };
  const patch = {
    screening,
    assessment: { status, firstAssessedAt: agent.assessment?.firstAssessedAt || ts, lastAssessedAt: ts, lastBy: user.email, reasons: v.reasons },
  };
  // First assessment fills only empty declaration fields; a re-assessment may change every field.
  DECL_KEYS.forEach((k) => {
    if (!filled(decl?.[k])) return;
    if (reassess ? String(decl[k]).trim() !== String(agent[k] ?? '').trim() : !filled(agent[k])) patch[k] = String(decl[k]).trim();
  });
  const merged = { ...agent, ...patch };
  const snap = Object.fromEntries(DECL_KEYS.map((k) => [k, String(merged[k] ?? '').trim()]));
  const rec = (stage, a) => ({
    agentId: agent.id || '', agentName: agent.agentName || '', owner: agent.owner || '',
    approveArea: Array.isArray(agent.approveArea) ? [...agent.approveArea] : [],
    stage, answers: a, decl: snap, createdBy: user.uid || '', createdAt: null, year: bkkYear(now),
  });
  const preIds = new Set(qs.filter((q) => q.stage === 'pre').map((q) => q.id));
  const pre = Object.fromEntries(Object.entries(screening.answers).filter(([k]) => preIds.has(k)));
  const out = { status, patch, records: [rec('pre', pre), rec('deploy', { ...screening.answers })] };
  if (reassess) {
    const oldSnap = Object.fromEntries(DECL_KEYS.map((k) => [k, String(agent[k] ?? '').trim()]));
    out.history = {
      agentId: agent.id || '', agentName: agent.agentName || '', owner: agent.owner || '',
      approveArea: Array.isArray(agent.approveArea) ? [...agent.approveArea] : [],
      previous: {
        answers: { ...(agent.screening?.answers || {}) }, decl: oldSnap, status: 'fail',
        reasons: agent.assessment?.reasons || [], level: agent.screening?.level || '', total: agent.screening?.total ?? null,
        assessedAt: agent.assessment?.lastAssessedAt || null,
      },
      next: { answers: { ...screening.answers }, decl: snap, status, reasons: v.reasons, level: v.level || '', total: v.total },
      explanation: String(input.explanation || '').trim(), by: user.email || '', byUid: user.uid || '',
    };
  }
  return out;
}

/** Creator asks to re-take a failed assessment (2026-11-30). An approver must allow it first. */
function applyRequest(agent, user, config) {
  const denied = canSubmit(agent, user);
  if (denied) throw err('permission-denied', denied);
  const st = backfillStatus(agent, config);
  if (st === 'pending_review') throw err('already-exists', 'ส่งคำขอไปแล้ว รอ Approver อนุญาต');
  if (st !== 'fail') throw err('failed-precondition', 'ขอประเมินใหม่ได้เฉพาะรายการที่ไม่ผ่าน');
  return {
    patch: { assessment: { ...(agent.assessment || {}), status: 'pending_review' } },
    review: {
      kind: 'request', agentId: agent.id || '', agentName: agent.agentName || '',
      approveArea: Array.isArray(agent.approveArea) ? [...agent.approveArea] : [],
      previous: { status: 'fail', reasons: agent.assessment?.reasons || [] },
      requestedBy: user.email || '', requestedByUid: user.uid || '', status: 'pending',
    },
  };
}

/** Re-assessment request decision (pure, 2026-11-30): accept = allow the creator to re-take ('reopened'),
 * reject = stays 'fail'. The verdict is decided later, when the creator submits the new answers. */
// Self-confirmation: a requester may not decide their own request — EXCEPT an admin (user ruling 2026-11-27:
// small teams with a single admin would otherwise be stuck). An approver who requested stays blocked.
function applyDecision(agent, review, { decision, reason, deciderUid, deciderIsAdmin = false }) {
  if (!deciderIsAdmin && deciderUid && review?.requestedByUid && review.requestedByUid === deciderUid) {
    throw err('permission-denied', 'ผู้ขอไม่สามารถยืนยันคำขอของตัวเองได้ ต้องให้ผู้อื่นยืนยัน');
  }
  if (agent?.assessment?.status !== 'pending_review') throw err('failed-precondition', 'รายการนี้ไม่ได้รอการยืนยัน');
  if (decision === 'reject') {
    if (String(reason || '').trim().length < 5) throw err('invalid-argument', 'กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร');
    return { status: 'fail', records: [], patch: { assessment: { ...agent.assessment, status: 'fail' } } };
  }
  if (decision !== 'accept') throw err('invalid-argument', 'decision ไม่ถูกต้อง');
  return { status: 'reopened', records: [], patch: { assessment: { ...agent.assessment, status: 'reopened' } } };
}

// Evidence for a re-assessment: explanation (required) + optional files, images / txt / pdf, 5 MB in total.
const EVIDENCE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain' };
const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;
const EVIDENCE_MAX_FILES = 10;
function magicOk(ext, buf) {
  const head = (n) => buf.subarray(0, n);
  if (ext === 'png') return buf.length > 8 && head(4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (ext === 'jpg' || ext === 'jpeg') return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === 'gif') return buf.length > 6 && head(4).toString('latin1') === 'GIF8';
  if (ext === 'webp') return buf.length > 12 && head(4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  if (ext === 'pdf') return buf.length > 4 && head(4).toString('latin1') === '%PDF';
  if (ext === 'txt') return !buf.includes(0);
  return false;
}
const safeFileName = (n) => String(n || '').split(/[\\/]/).pop().replace(/[^\w.\-ก-๙ ]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file';
/** Validate + decode evidence. Returns { explanation, files:[{ name, contentType, buf }] }. Throws invalid-argument. */
function validateEvidence({ explanation, files }) {
  const bad = (m) => err('invalid-argument', m);
  const text = typeof explanation === 'string' ? explanation.trim() : '';
  if (text.length < 20) throw bad('อธิบายสิ่งที่แก้ไขอย่างน้อย 20 ตัวอักษร');
  if (text.length > 4000) throw bad('คำอธิบายยาวเกิน 4000 ตัวอักษร');
  const list = files == null ? [] : files;
  if (!Array.isArray(list)) throw bad('files ไม่ถูกต้อง');
  if (list.length > EVIDENCE_MAX_FILES) throw bad(`แนบไฟล์ได้ไม่เกิน ${EVIDENCE_MAX_FILES} ไฟล์`);
  let total = 0; const used = new Set();
  const out = list.map((f) => {
    if (!f || typeof f.name !== 'string' || typeof f.data !== 'string') throw bad('files ไม่ถูกต้อง');
    let name = safeFileName(f.name);
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (!EVIDENCE_TYPES[ext] || !name.includes('.')) throw bad(`ไฟล์ ${name}: รองรับเฉพาะรูปภาพ (png, jpg, gif, webp), txt และ pdf`);
    const buf = Buffer.from(f.data, 'base64');
    total += buf.length;
    if (total > EVIDENCE_MAX_BYTES) throw bad('ไฟล์รวมกันต้องไม่เกิน 5 MB');
    if (!buf.length || !magicOk(ext, buf)) throw bad(`ไฟล์ ${name} ไม่ตรงกับชนิดไฟล์`);
    let i = 2; const base = name.replace(/\.[^.]+$/, '');
    while (used.has(name.toLowerCase())) name = `${base} (${i++}).${ext}`;
    used.add(name.toLowerCase());
    return { name, contentType: EVIDENCE_TYPES[ext], buf };
  });
  return { explanation: text, files: out };
}

/** Who may read the re-assessment history / evidence of an agent: admin, committee, approver of its area, its creator. */
function canViewHistory(agent, user) {
  if (user?.role === 'admin' || user?.role === 'committee') return null;
  if (isCreator(agent, user)) return null;
  const areas = Array.isArray(agent?.approveArea) ? agent.approveArea : [];
  if (isApproverRole(user?.role) && (user.approveAreas || []).some((a) => areas.includes(a))) return null;
  return 'ไม่มีสิทธิ์ดูประวัติการประเมินใหม่ของรายการนี้';
}

/** Count real outcomes of a send loop. Each result is a sendMail result ({status}) or {error:true}. */
function tallyDeliveries(results) {
  const t = { sent: 0, held: 0, skipped: 0, dryRun: 0, disabled: 0, failed: 0 };
  (results || []).forEach((r) => {
    if (!r || r.error) t.failed += 1;
    else if (r.status === 'sent') t.sent += 1;
    else if (r.status === 'held') t.held += 1;
    else if (r.status === 'skipped-domain') t.skipped += 1;
    else if (r.status === 'disabled') t.disabled += 1;
    else if (r.status === 'dry-run') t.dryRun += 1;
    else t.failed += 1;
  });
  return t;
}

/** F10: a real calendar date (yyyy-mm-dd), not before today in Bangkok. Returns an error message or null. */
function validateDueDate(due, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(due || ''));
  if (!m) return 'dueDate ไม่ถูกต้อง';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return 'dueDate ไม่ใช่วันที่จริง';
  const today = new Date((now || new Date()).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  return String(due) < today ? 'dueDate ต้องไม่เป็นวันที่ผ่านมาแล้ว' : null;
}

/** F7c: bound client JSON. Returns clean { answers, decl } or throws invalid-argument. */
function sanitizeSubmitInput({ answers, decl }, config) {
  const bad = (m) => err('invalid-argument', m);
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw bad('answers ไม่ถูกต้อง');
  const known = new Set((config.questions || []).map((q) => q.id));
  const cleanAnswers = {};
  Object.entries(answers).forEach(([k, v]) => {
    if (!known.has(k) || typeof v !== 'string' || v.length > 60) throw bad('answers ไม่ถูกต้อง');
    cleanAnswers[k] = v;
  });
  const cleanDecl = {};
  if (decl != null) {
    if (typeof decl !== 'object' || Array.isArray(decl)) throw bad('decl ไม่ถูกต้อง');
    Object.entries(decl).forEach(([k, v]) => {
      if (!DECL_KEYS.includes(k) || typeof v !== 'string') throw bad('decl ไม่ถูกต้อง');
      const t = v.trim();
      if (t.length > 2000) throw bad('decl ยาวเกินไป');
      cleanDecl[k] = t;
    });
  }
  return { answers: cleanAnswers, decl: cleanDecl };
}

/** F2: plain statement of what a send really did (inbox written vs Teams/Email outcome). */
function summarizeSend({ inbox = 0, sent = 0, held = 0, skipped = 0, dryRun = 0, disabled = 0, failed = 0, remaining = 0 }) {
  const parts = [];
  if (inbox) parts.push(`ส่ง Inbox แล้ว ${inbox} ข้อความ`);
  const m = [];
  if (sent) m.push(`ส่งแล้ว ${sent}`);
  if (held) m.push(`ถูกพักไว้ ${held}`);
  if (skipped) m.push(`ข้าม (นอก domain) ${skipped}`);
  if (dryRun) m.push(`ไม่ได้ส่งจริง (dry run ${dryRun})`);
  if (disabled) m.push(`ปิดการส่งอยู่ ${disabled}`);
  if (failed) m.push(`ล้มเหลว ${failed}`);
  if (m.length) parts.push(`Teams/Email: ${m.join(' · ')}`);
  if (remaining) parts.push(`ยังไม่ได้ส่งถึง ${remaining} คน (หมดเวลาต่อครั้ง) กด Send อีกครั้งเพื่อส่งต่อ (ส่งเฉพาะคนที่ยังมีรายการ not done; คนที่ได้รับแล้วจะได้รับเตือนซ้ำ)`);
  return parts.length ? parts.join(' · ').replace(' · ยังไม่ได้ส่งถึง', m.length || inbox ? ' · ยังไม่ได้ส่งถึง' : ' · ยังไม่ได้ส่งถึง') : 'ไม่มีข้อความที่ส่งออก';
}

/** R12: stop STARTING new deliveries once elapsed wall-clock reaches the limit. */
const shouldStopSending = (elapsedMs, limitMs) => elapsedMs >= limitMs;

module.exports = {
  applyRequest, validateEvidence, canViewHistory, EVIDENCE_MAX_BYTES,
  defaultMessageParts, validateMessage, validateAgentIds, selectRows,
  shouldStopSending,
  validateDueDate, sanitizeSubmitInput, summarizeSend,
  evaluateAnswers, backfillVerdict, backfillStatus, inBackfillScope, creatorDigests,
  canSubmit, canDecideReview, notPassRecipients, renderBackfillMessage, formatDueDate, applySubmit, applyDecision, tallyDeliveries,
  normalizeProgress, isPairedSubSkill, getTier,
};
