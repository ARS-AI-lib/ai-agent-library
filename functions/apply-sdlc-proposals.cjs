// Apply the AI's SDLC proposals for items that have none (2026-12-21). DRY-RUN by default.
//   node functions/apply-sdlc-proposals.cjs [--db ai-agent-lib] [--in proposals.json]            # dry run
//   node functions/apply-sdlc-proposals.cjs --apply --by you@arise.tech                          # writes
// Input = the file written by propose-sdlc-missing.cjs. Only verdict `sdlc` rows that pass EVERY check below are written;
// everything else is listed as HELD for a person (SDLC Mapping Review page). Never touches approveArea.
// Same write as the applySdlcMapping callable (buildMappingWrite: replace, stage recomputed, sdlcNotApplicable cleared).
// Before writing it saves the old values of every field it touches to .superpowers/sdlc-apply-backup-<time>.json.
const fs = require('fs');
const path = require('path');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const rules = require('./sdlcSuggestRules');
const { WORK_TYPES } = require('./sdlcWorkTypes');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPLY = process.argv.includes('--apply');
const DB_ID = arg('--db', 'ai-agent-lib');
const IN = arg('--in', path.join(__dirname, '..', '.superpowers', 'sdlc-proposals-v2.json'));
const BY = arg('--by', '');
const MIN_CONF = 80;

// Items a person judged wrong or doubtful after comparing the AI answer with category/area/description (2026-12-21).
const HOLD_NAMES = new Set(['humanizer', 'Starwolf - ปรับภาษาให้เข้ากับแต่ละ Style นัก', 'นกต่อ - ปรับคำให้เข้าใจง่าย พร้อมส่งออก',
  'manager-decision-coach', 'AIPhbt - Low Quality Detection', 'Doc Keeper', 'Workshop Design & Preparation', 'Team-Mood-Check',
  'Security Chatbot - [Safe เก่ง]', 'Data Source Generator']);
const HOLD_PREFIX = ['Starwolf', 'นกต่อ - ปรับคำ'];
const SDLC_AREAS = new Set(['Development', 'QA', 'Business Analysis', 'UI & Visual Design', 'Architecture', 'Delivery Management', 'SRE & Reliability', 'SIT', 'UX Research']);
const SDLC_CATS = new Set(['Software Development', 'Requirements & Product', 'QA', 'Design & UI', 'Project & Delivery', 'Architecture', 'DevOps & Platform', 'SIT', 'UX Research']);

const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), DB_ID);

async function loadCatalog() {
  const [ps, us] = await Promise.all([db.collection('sdlcProcesses').get(), db.collection('sdlcUseCases').get()]);
  const processes = new Map();
  ps.docs.forEach((d) => { const x = d.data(); const id = String(x.id || d.id); processes.set(id, { id, name: x.name || '', stage: x.stage || '' }); });
  const useCasesByProcess = new Map();
  us.docs.forEach((d) => { const x = d.data(); if (!x.processId || !x.name) return; const l = useCasesByProcess.get(String(x.processId)) || []; if (!l.includes(x.name)) l.push(x.name); useCasesByProcess.set(String(x.processId), l); });
  return { processes, useCasesByProcess, workTypes: WORK_TYPES };
}

(async () => {
  if (APPLY && !/@(arise\.tech|infinitaskt\.com)$/i.test(BY)) { console.error('--apply needs --by <company email> (who approved this write)'); process.exit(1); }
  const prop = JSON.parse(fs.readFileSync(IN, 'utf8'));
  if (prop.db && prop.db !== DB_ID) { console.error(`proposal file is for ${prop.db}, not ${DB_ID}`); process.exit(1); }
  const catalog = await loadCatalog();

  const ok = []; const held = [];
  for (const r of prop.rows) {
    const s = r.suggestion;
    if (!s || s.verdict !== 'sdlc') { held.push({ r, why: s ? `AI verdict ${s.verdict}` : 'no suggestion' }); continue; }
    const ps = s.processes.filter((p) => p.confidence >= MIN_CONF && catalog.processes.has(p.id));
    if (!ps.length) { held.push({ r, why: `confidence < ${MIN_CONF}` }); continue; }
    if (HOLD_NAMES.has(r.name) || HOLD_PREFIX.some((x) => r.name.startsWith(x))) { held.push({ r, why: 'doubtful after review (name list)' }); continue; }
    const area = r.approveArea || []; const cat = r.category || [];
    const sdlcLean = area.some((a) => SDLC_AREAS.has(a)) || cat.some((c) => SDLC_CATS.has(c));
    if ((area.length || cat.length) && !sdlcLean) { held.push({ r, why: 'area/category look like business work' }); continue; }
    ok.push({ r, ids: ps.map((p) => p.id), useCase: ps[0].id === s.processes[0].id ? s.useCase : null });
  }

  console.log(`database ${DB_ID} · proposals ${prop.rows.length} · WILL WRITE ${ok.length} · HELD for a person ${held.length}`);
  const by = {}; held.forEach((h) => { by[h.why] = (by[h.why] || 0) + 1; });
  console.log('held reasons:', JSON.stringify(by));
  console.log('\n— held sdlc-verdict rows (need a human) —');
  held.filter((h) => h.r.suggestion?.verdict === 'sdlc').forEach((h) => console.log(`  ${h.r.name.slice(0, 44)} | ${h.why} | ${h.r.suggestion.processes.map((p) => p.id + '@' + p.confidence).join(',')}`));
  console.log('\n— will write —');
  ok.forEach((o) => console.log(`  ${o.r.name.slice(0, 44).padEnd(44)} → ${o.ids.map((id) => id + ' ' + catalog.processes.get(id).name).join(' + ')}${o.useCase ? ` · UC: ${o.useCase}` : ''}`));
  if (!APPLY) { console.log('\n(dry run — nothing written; add --apply --by <email>)'); return; }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = { db: DB_ID, at: new Date().toISOString(), by: BY, items: {} };
  const written = []; const skipped = [];
  const FIELDS = ['sdlcProcessMapping', 'sdlcStage', 'useCase', 'sdlcNotApplicable', 'sdlcSuggestion', 'sdlcReviewedBy', 'sdlcReviewedAt', 'updatedAt'];
  const ops = [];
  for (const o of ok) {
    const ref = db.collection('agents').doc(o.r.id);
    const snap = await ref.get();
    const a = snap.exists ? snap.data() : null;
    // Re-check on the live doc: it may have changed since the proposal was made.
    if (!a || a.approvalStatus !== 'approved' || a.archived === true || rules.needsSdlcReview(a) !== 'no_process') { skipped.push(`${o.r.name} (changed since the scan)`); continue; }
    backup.items[o.r.id] = Object.fromEntries(FIELDS.map((f) => [f, a[f] === undefined ? '__absent__' : (a[f] && a[f].toDate ? a[f].toDate().toISOString() : a[f])]));
    const w = rules.buildMappingWrite({ processes: o.ids, useCase: o.useCase || undefined }, catalog, { by: BY, at: null });
    const out = {};
    for (const [k, v] of Object.entries(w)) out[k] = v === null ? FieldValue.delete() : v;
    out.sdlcSuggestion = { verdict: 'sdlc', processes: o.r.suggestion.processes, useCase: o.useCase || null, workType: null, reason: o.r.suggestion.reason, source: 'bulk-2026-12-21', accepted: true, at: new Date().toISOString() };
    out.sdlcReviewedBy = `ai-bulk:${BY}`; out.sdlcReviewedAt = FieldValue.serverTimestamp(); out.updatedAt = FieldValue.serverTimestamp();
    ops.push({ ref, out, id: o.r.id });
  }
  // The backup exists on disk BEFORE the first write, so a crash mid-way never loses the old values.
  const backupFile = path.join(__dirname, '..', '.superpowers', `sdlc-apply-backup-${stamp}.json`);
  fs.mkdirSync(path.dirname(backupFile), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 1));
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach((x) => batch.update(x.ref, x.out));
    await batch.commit();
    ops.slice(i, i + 400).forEach((x) => written.push(x.id));
  }
  console.log(`\nWROTE ${written.length} · skipped ${skipped.length} ${skipped.length ? JSON.stringify(skipped) : ''}\nbackup → ${backupFile}`);
})();
