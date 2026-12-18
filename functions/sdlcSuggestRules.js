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
  const procs = ids.map((id) => {
    const p = catalog.processes.get(id);
    if (!p) throw new Error(`unknown process ${id}`);
    return p;
  });
  const stages = [];
  for (const p of procs) if (p.stage && !stages.includes(p.stage)) stages.push(p.stage);
  return {
    sdlcProcessMapping: procs.map((p) => `${p.id} ${p.name}`).join(', '),
    useCase: choice.useCase ? [choice.useCase] : [],
    sdlcStage: stages,
    sdlcNotApplicable: null, // setting a process clears the marker
  };
}

const arr = (v) => (Array.isArray(v) ? v : []);

function canReviewSdlc(user, agent) {
  const u = user || {}; const a = agent || {};
  if (u.role === 'admin' || u.role === 'committee') return true;
  if (u.role === 'approver' || u.role === 'staff') {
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

module.exports = { VERDICTS, validateSuggestion, buildMappingWrite, canReviewSdlc, needsSdlcReview, contentHash };
