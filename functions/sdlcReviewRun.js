// Callable bodies for applySdlcMapping + listSdlcReview (db injected, testable offline).
// A person confirms every change here; the AI never writes to an agent.
'use strict';
const { cleanAgent } = require('./agentShape');
const rules = require('./sdlcSuggestRules');
const { toItem } = require('./sdlcSuggestRun');
const EXT = require('./externalRules');

const STATUSES = ['no_process', 'maybe_wrong', 'not_sdlc', 'reviewed'];
const MAX_ROWS = 500;
const str = (v) => (typeof v === 'string' ? v.trim() : '');

async function callerOf(db, request) {
  const u = (await db.collection('users').doc(request.auth.uid).get()).data() || {};
  return { uid: request.auth.uid, email: String(request.auth.token?.email || '').toLowerCase(), role: u.role, approveAreas: u.approveAreas || [] };
}

// deps: { HttpsError, serverTimestamp, deleteField, loadCatalog }
async function runApply({ db, request, deps }) {
  const { HttpsError } = deps;
  const bad = (m) => new HttpsError('invalid-argument', m);
  const d = request.data && typeof request.data === 'object' ? request.data : {};
  const agentId = str(d.agentId);
  if (!agentId || agentId.includes('/') || agentId.length > 200) throw bad('agentId required.');
  const hasProc = Array.isArray(d.processes) && d.processes.length > 0;
  const hasNa = d.notApplicable !== undefined && d.notApplicable !== null;
  if (hasProc === hasNa) throw bad('Choose processes or Not in SDLC, not both or neither.');
  const catalog = await deps.loadCatalog();
  let choice;
  if (hasNa) {
    const n = d.notApplicable;
    const workType = str(n && n.workType); const reason = str(n && n.reason).slice(0, 500);
    if (!catalog.workTypes.includes(workType)) throw bad('Unknown work type.');
    choice = { notApplicable: { workType, reason } };
  } else {
    if (d.processes.length > 5 || !d.processes.every((x) => typeof x === 'string')) throw bad('Invalid processes.');
    const ids = [...new Set(d.processes.map((x) => x.trim()))];
    if (!ids.every((id) => catalog.processes.has(id))) throw bad('Unknown process id.');
    const useCase = str(d.useCase);
    if (useCase && !(catalog.useCasesByProcess.get(ids[0]) || []).includes(useCase)) throw bad('Use case does not belong to the first process.');
    choice = { processes: ids, useCase: useCase || undefined };
  }
  const snap = await db.collection('agents').doc(agentId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Item not found.');
  const agent = snap.data();
  const caller = await callerOf(db, request);
  if (!rules.canReviewSdlc(caller, agent)) throw new HttpsError('permission-denied', 'You cannot review this item.');
  if (agent.approvalStatus !== 'approved' || agent.archived === true) throw new HttpsError('failed-precondition', 'Only approved, non-archived items can be mapped.');
  const w = rules.buildMappingWrite(choice, catalog, { by: caller.email, at: deps.serverTimestamp() });
  const out = {};
  for (const [k, v] of Object.entries(w)) out[k] = v === null ? deps.deleteField() : v;
  out.sdlcReviewedBy = caller.email; out.sdlcReviewedAt = deps.serverTimestamp(); out.updatedAt = deps.serverTimestamp();
  await db.collection('agents').doc(agentId).update(out);
  return { ok: true };
}

const hasMapping = (a) => (Array.isArray(a.sdlcProcessMapping) ? a.sdlcProcessMapping.length > 0 : !!str(a.sdlcProcessMapping));
const currentOf = (a) => (Array.isArray(a.sdlcProcessMapping) ? a.sdlcProcessMapping.join(' · ') : str(a.sdlcProcessMapping));
const iso = (t) => { try { const x = t && (t.toDate ? t.toDate() : t); const dt = x instanceof Date ? x : x ? new Date(x) : null; return dt && !isNaN(dt) ? dt.toISOString() : null; } catch { return null; } };

async function runList({ db, request, deps }) {
  const { HttpsError } = deps;
  const d = request.data && typeof request.data === 'object' ? request.data : {};
  if (d.status !== undefined && d.status !== null && !STATUSES.includes(d.status)) throw new HttpsError('invalid-argument', 'Unknown status.');
  const includeExternal = EXT.parseIncludeExternal(d, HttpsError);
  const area = str(d.area); const owner = str(d.owner).toLowerCase();
  const caller = await callerOf(db, request);
  const all = (await db.collection('agents').get()).docs;
  const cands = [];
  for (const doc of all) {
    const a = cleanAgent(doc.data());
    if (a.approvalStatus !== 'approved' || a.archived === true) continue;
    if (!rules.canReviewSdlc(caller, a)) continue;
    if (!includeExternal && EXT.isExternal(a)) continue;
    if (area && !(Array.isArray(a.approveArea) ? a.approveArea : []).includes(area)) continue;
    if (owner && String(a.owner || '').toLowerCase() !== owner) continue;
    const noProc = rules.needsSdlcReview(a) === 'no_process';
    const mapped = hasMapping(a) && !a.sdlcNotApplicable && a.internalTool !== true;
    cands.push({ id: doc.id, a, noProc, mapped, needSug: noProc || mapped });
  }
  // Batch-read cached suggestions (only for rows that can show one).
  const refs = cands.filter((c) => c.needSug).map((c) => ({ c, ref: db.collection('sdlcSuggestions').doc(c.id) }));
  for (let k = 0; k < refs.length; k += 300) {
    const chunk = refs.slice(k, k + 300);
    const snaps = typeof db.getAll === 'function'
      ? await db.getAll(...chunk.map((x) => x.ref))
      : await Promise.all(chunk.map((x) => x.ref.get()));
    snaps.forEach((s, n) => {
      const c = chunk[n].c; const v = s.exists ? s.data() : null;
      if (v && v.suggestion && v.hash === rules.contentHash(toItem(c.id, c.a))) { c.sug = v.suggestion; c.at = iso(v.at); }
    });
  }
  const rows = []; let truncated = false;
  for (const c of cands) {
    const a = c.a; const groups = [];
    if (c.noProc) groups.push('no_process');
    if (a.sdlcNotApplicable) groups.push('not_sdlc');
    if (a.sdlcReviewedAt) groups.push('reviewed');
    if (c.mapped && c.sug && c.sug.currentFits === false) groups.push('maybe_wrong');
    const pick = d.status ? (groups.includes(d.status) ? d.status : null) : (groups[0] || null);
    if (!pick) continue;
    if (rows.length >= MAX_ROWS) { truncated = true; break; }
    rows.push({
      id: c.id, external: EXT.isExternal(a), name: a.agentName ?? a.name ?? '', owner: a.owner || '', approveArea: Array.isArray(a.approveArea) ? a.approveArea : [],
      status: pick, current: currentOf(a), suggestion: c.sug || null, analyzedAt: c.at || null,
    });
  }
  return { rows, truncated };
}

module.exports = { runApply, runList };
