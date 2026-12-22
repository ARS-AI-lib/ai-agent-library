// Pure rules for the SDLC process suggestion (no Firestore / network).
// Verified by functions/verify-sdlc-suggest.cjs.
'use strict';
const crypto = require('crypto');

const VERDICTS = ['sdlc', 'not_sdlc', 'unsure'];
const MAX_PROCESSES = 2;

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const lc = (v) => String(v == null ? '' : v).trim().toLowerCase();
const clamp = (n) => { const x = Number(n); return Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : 0; };

// Keep only what the catalog knows (CLAUDE.md §31: the AI may not invent entities).
function validateSuggestion(raw, catalog) {
  const r = raw && typeof raw === 'object' ? raw : {};
  let verdict = VERDICTS.includes(r.verdict) ? r.verdict : 'unsure';
  const seen = new Set();
  let processes = [];
  for (const p of Array.isArray(r.processes) ? r.processes : []) {
    const id = str(p && p.id);
    if (!id || seen.has(id) || !catalog.processes.has(id)) continue;
    seen.add(id);
    processes.push({ id, confidence: clamp(p.confidence), reason: str(p.reason) });
    if (processes.length >= MAX_PROCESSES) break;
  }
  // The model sometimes answers on a 0-10 scale (9 = 90%) although the schema asks for percent (seen on prod 2026-12-21:
  // 34 of 64 answers). Every kept confidence being 1-10 can only be that scale — a real percent answer for a process the
  // model picked is never that low for ALL of them — so scale the whole item. Mixed values (85 next to 9) are left alone.
  if (processes.length && processes.every((p) => p.confidence >= 1 && p.confidence <= 10)) {
    processes = processes.map((p) => ({ ...p, confidence: p.confidence * 10 }));
  }
  let useCase = null;
  if (verdict === 'not_sdlc') {
    processes = [];
  } else if (processes.length) {
    const list = catalog.useCasesByProcess.get(processes[0].id) || [];
    const uc = str(r.useCase);
    useCase = uc && list.includes(uc) ? uc : null;
  }
  if (verdict === 'sdlc' && !processes.length) verdict = 'unsure';
  let workType = str(r.workType) || null;
  if (workType && !catalog.workTypes.includes(workType)) {
    workType = verdict === 'not_sdlc' && catalog.workTypes.includes('Other') ? 'Other' : null;
  }
  return {
    verdict, processes, useCase, workType,
    reason: str(r.reason),
    currentFits: typeof r.currentFits === 'boolean' ? r.currentFits : null,
  };
}

// One stored entry: numbered ids -> "<id> <name>", name-keyed processes -> their Firestore id
// (readers such as extractProcessId match by id).
function mappingEntry(p) { return /^\d/.test(p.id) ? `${p.id} ${p.name}` : p.id; }

function processIdFromEntry(entry, catalog) {
  const e = str(entry);
  const m = /^(\d+\.\d+[A-Za-z]?)/.exec(e);
  if (m) return m[1];
  if (catalog.processes.has(e)) return e;
  for (const p of catalog.processes.values()) if (lc(p.name) === lc(e)) return p.id;
  return null;
}

// Returns plain Firestore field values. A `null` value means "delete this field":
// the caller maps null -> FieldValue.delete(). Never touches approveArea.
function buildMappingWrite(choice, catalog, { by, at } = {}) {
  if (choice && choice.notApplicable) {
    const { workType, reason } = choice.notApplicable;
    return {
      sdlcStage: null, sdlcProcessMapping: null, useCase: null,
      sdlcNotApplicable: { workType: workType || null, reason: reason || '', by, at },
    };
  }
  const ids = (choice && choice.processes) || [];
  if (!ids.length) throw new Error('buildMappingWrite: no processes and no notApplicable');
  const procs = ids.map((id) => {
    const p = catalog.processes.get(id);
    if (!p) throw new Error(`unknown process ${id}`);
    return p;
  });
  const stages = [];
  for (const p of procs) if (p.stage && !stages.includes(p.stage)) stages.push(p.stage);
  return {
    sdlcProcessMapping: procs.map(mappingEntry),
    useCase: choice.useCase ? [choice.useCase] : [],
    sdlcStage: stages,
    sdlcNotApplicable: null, // setting a process clears the marker
  };
}

const arr = (v) => (Array.isArray(v) ? v : []);

function canReviewSdlc(user, agent) {
  const u = user || {}; const a = agent || {};
  if (u.role === 'admin' || u.role === 'committee') return true;
  if (u.role === 'approver' || u.role === 'techCoach' || u.role === 'staff') {
    const mine = new Set(arr(u.approveAreas));
    if (arr(a.approveArea).some((x) => mine.has(x))) return true;
  }
  const email = lc(u.email);
  if (email && arr(a.creatorEmails).some((e) => lc(e) === email)) return true;
  return !!(u.uid && a.createdBy && a.createdBy === u.uid);
}

function needsSdlcReview(agent) {
  const a = agent || {};
  if (a.approvalStatus !== 'approved' || a.archived === true || a.internalTool === true) return 'none';
  if (a.sdlcNotApplicable) return 'none';
  const m = a.sdlcProcessMapping;
  const has = Array.isArray(m) ? m.length > 0 : !!str(m);
  return has ? 'none' : 'no_process';
}

function contentHash(d) {
  const x = d || {};
  const s = [x.name, x.type, x.description, x.relatedRole, x.input, x.output, x.sdlcProcessMapping]
    .map((v) => lc(Array.isArray(v) ? v.join(',') : v)).join('|');
  return crypto.createHash('sha1').update(s).digest('hex');
}

const DRAFT_KEYS = ['name', 'agentName', 'type', 'description', 'relatedRole', 'input', 'output', 'sdlcProcessMapping'];
const MAX_FIELD = 4000; const MAX_TOTAL = 20000;
const bad = (message) => ({ ok: false, code: 'invalid-argument', message });

// Validates the suggestSdlc request body (no trust in client types).
function checkSuggestInput(data) {
  const d = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  if (d.force !== undefined && typeof d.force !== 'boolean') return bad('force must be boolean.');
  const force = d.force === true;
  if (d.draft !== undefined && d.draft !== null) {
    const raw = d.draft;
    if (typeof raw !== 'object' || Array.isArray(raw)) return bad('draft must be an object.');
    const draft = {}; let total = 0;
    for (const k of DRAFT_KEYS) {
      let v = raw[k];
      if (v === undefined || v === null) continue;
      if (Array.isArray(v) && v.every((x) => typeof x === 'string')) v = v.join(', ');
      if (typeof v !== 'string') return bad(`draft.${k} must be a string.`);
      if (v.length > MAX_FIELD) return bad(`draft.${k} too long.`);
      total += v.length; draft[k] = v;
    }
    if (total > MAX_TOTAL) return bad('draft too large.');
    return { ok: true, mode: 'registration', draft, force };
  }
  if (d.mode !== 'missing' && d.mode !== 'existing') return bad('mode must be missing or existing.');
  const ids = d.agentIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20) return bad('agentIds must be 1-20 ids.');
  if (!ids.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 200 && !x.includes('/'))) return bad('agentIds must be non-empty strings.');
  return { ok: true, mode: d.mode, agentIds: [...new Set(ids)], force };
}

function splitBatches(items, size) {
  const out = []; const n = Math.max(1, size | 0);
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

module.exports = { checkSuggestInput, splitBatches, VERDICTS, validateSuggestion, buildMappingWrite, mappingEntry, processIdFromEntry, canReviewSdlc, needsSdlcReview, contentHash };
