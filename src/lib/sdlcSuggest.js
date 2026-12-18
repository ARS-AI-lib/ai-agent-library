// Client helpers for the AI SDLC process suggestion (registration panel).
// Pure — the callable and Firestore stay in the component. Server rules:
// functions/sdlcSuggestRules.js (mappingEntry is mirrored; drift test in
// functions/verify-sdlc-suggest-client.cjs).

const lc = (v) => String(v == null ? '' : v).trim().toLowerCase();
const list = (v) => (v instanceof Set ? [...v] : Array.isArray(v) ? v : (v ? [v] : []));

// Numbered ids -> "<id> <name>", name-keyed processes -> just the name.
export function mappingEntry(p) { return /^\d/.test(p.id) ? `${p.id} ${p.name}` : p.name; }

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

// Same inputs as the server's contentHash: a changed form never reuses a stale result.
export function suggestKey(form) {
  const d = draftFromForm(form);
  return [d.agentName, d.type, d.description, d.relatedRole, d.input, d.output, d.sdlcProcessMapping]
    .map((v) => lc(Array.isArray(v) ? v.join(',') : v)).join('|');
}

// catalog = { processes: Map<id,{id,name,stage}> }. Returns a new form.
export function applySuggestionToForm(form, suggestion, catalog) {
  if (!suggestion || suggestion.verdict === 'not_sdlc') {
    return { ...form, sdlcProcessMapping: new Set(), sdlcStage: new Set(), useCase: new Set() };
  }
  const procs = (suggestion.processes || []).map((p) => catalog.processes.get(p.id)).filter(Boolean);
  if (!procs.length) return form;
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
