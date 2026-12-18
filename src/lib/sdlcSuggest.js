// Client helpers for the AI SDLC process suggestion (registration panel).
// Pure — the callable and Firestore stay in the component. Server rules:
// functions/sdlcSuggestRules.js (mappingEntry is mirrored; drift test in
// functions/verify-sdlc-suggest-client.cjs).

const lc = (v) => String(v == null ? '' : v).trim().toLowerCase();
const list = (v) => (v instanceof Set ? [...v] : Array.isArray(v) ? v : (v ? [v] : []));

// Numbered ids -> "<id> <name>", name-keyed processes -> their Firestore id.
export function mappingEntry(p) { return /^\d/.test(p.id) ? `${p.id} ${p.name}` : p.id; }

// The draft sent to the callable (fields on its whitelist only).
export function draftFromForm(form) {
  return {
    agentName: String(form.agentName || '').trim(),
    type: String(form.type || ''),
    description: String(form.description || '').trim(),
    relatedRole: list(form.relatedRole),
    input: String(form.input || '').trim(),
    output: String(form.output || '').trim(),
    sdlcProcessMapping: list(form.sdlcProcessMapping),
  };
}

// Typed inputs only. The process mapping is excluded on purpose: applying the suggestion
// changes it, and the key must stay stable so Back -> Next keeps the cached result + choice.
export function suggestKey(form) {
  const d = draftFromForm(form);
  return [d.agentName, d.type, d.description, d.relatedRole, d.input, d.output]
    .map((v) => lc(Array.isArray(v) ? v.join(',') : v)).join('|');
}

// Usable result of a suggestSdlc response (a partial 'ai-failed' may still carry results.draft).
export function pickDraftResult(res) {
  const r = res && res.data && res.data.results && res.data.results.draft;
  return r && typeof r === 'object' ? r : null;
}

// catalog = { processes: Map<id,{id,name,stage}> }. Returns a new form,
// or null when nothing could be applied (no suggested process is in the catalog).
export function applySuggestionToForm(form, suggestion, catalog) {
  if (!suggestion || suggestion.verdict === 'not_sdlc') {
    return { ...form, sdlcProcessMapping: new Set(), sdlcStage: new Set(), useCase: new Set() };
  }
  const procs = (suggestion.processes || []).map((p) => catalog.processes.get(p.id)).filter(Boolean);
  if (!procs.length) return null;
  return {
    ...form,
    sdlcProcessMapping: new Set(procs.map(mappingEntry)),
    sdlcStage: new Set(procs.map((p) => p.stage).filter(Boolean)),
    useCase: new Set(suggestion.useCase ? [suggestion.useCase] : []),
  };
}

// Fields merged into the PARENT agent doc at submit.
export function suggestionPayload(suggestion, accepted) {
  const s = suggestion || {};
  const out = {
    sdlcSuggestion: {
      verdict: s.verdict || 'unsure',
      processes: (s.processes || []).map((p) => ({ id: p.id, confidence: p.confidence ?? null })),
      useCase: s.useCase || null,
      workType: s.workType || null,
      reason: s.reason || '',
      hash: s.hash || null,
      accepted: !!accepted,
    },
  };
  if (accepted && s.verdict === 'not_sdlc') {
    out.sdlcNotApplicable = { workType: s.workType || null, reason: s.reason || '' };
  }
  return out;
}
