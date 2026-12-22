// Callable body for suggestSdlc, with db/ai injected so it is testable offline.
'use strict';
const rules = require('./sdlcSuggestRules');
const { buildSdlcPrompt } = require('./sdlcSuggestPrompt');
const REVIEW_ROLES = ['admin', 'committee', 'approver', 'techCoach', 'staff'];
const BATCH = 8;

const toItem = (key, a) => ({
  key, name: a.agentName ?? a.name, type: a.type, description: a.description,
  relatedRole: a.relatedRole, input: a.input, output: a.output, sdlcProcessMapping: a.sdlcProcessMapping,
});

// deps: { HttpsError, serverTimestamp, loadCatalog, cards, model, log }
async function runSuggest({ db, ai, request, deps }) {
  const { HttpsError, loadCatalog, cards, model } = deps;
  const log = deps.log || console.error;
  const inp = rules.checkSuggestInput(request.data);
  if (!inp.ok) throw new HttpsError(inp.code, inp.message);
  const review = inp.mode !== 'registration';
  let caller = null;
  if (review) {
    const u = (await db.collection('users').doc(request.auth.uid).get()).data() || {};
    if (!REVIEW_ROLES.includes(u.role)) throw new HttpsError('permission-denied', 'Not allowed for your role.');
    caller = { uid: request.auth.uid, email: request.auth.token?.email, role: u.role, approveAreas: u.approveAreas || [] };
  }
  const catalog = await loadCatalog();
  const items = []; const hashes = {};
  if (!review) {
    const it = toItem('draft', inp.draft);
    items.push(it); hashes.draft = rules.contentHash(it);
  } else {
    const snaps = await Promise.all(inp.agentIds.map((id) => db.collection('agents').doc(id).get()));
    for (const s of snaps) {
      if (!s.exists) continue;
      const a = s.data();
      if (!rules.canReviewSdlc(caller, a)) continue;
      if (inp.mode === 'missing' && rules.needsSdlcReview(a) !== 'no_process') continue;
      const it = toItem(s.id, a);
      items.push(it); hashes[s.id] = rules.contentHash(it);
    }
  }
  const results = {}; let todo = items;
  if (review && !inp.force && items.length) {
    const cached = await Promise.all(items.map((it) => db.collection('sdlcSuggestions').doc(it.key).get()));
    todo = [];
    items.forEach((it, i) => {
      const c = cached[i].exists ? cached[i].data() : null;
      if (c && c.hash === hashes[it.key] && c.suggestion) results[it.key] = { ...c.suggestion, hash: c.hash };
      else todo.push(it);
    });
  }
  let error;
  for (const batch of rules.splitBatches(todo, BATCH)) {
    let raw;
    try {
      const { system, user, schema } = buildSdlcPrompt({ items: batch, cards, catalog });
      const r = await ai.models.generateContent({
        model, contents: [{ role: 'user', parts: [{ text: user }] }],
        config: { systemInstruction: system, temperature: 0, responseMimeType: 'application/json', responseSchema: schema, thinkingConfig: { thinkingLevel: 'LOW' }, httpOptions: { timeout: 60000 } },
      });
      raw = JSON.parse(r.text || '[]');
    } catch (e) { log('suggestSdlc ai failed', e); error = 'ai-failed'; break; }
    const byKey = new Map((Array.isArray(raw) ? raw : []).map((x) => [String(x && x.key), x]));
    for (const it of batch) {
      const s = rules.validateSuggestion(byKey.get(it.key), catalog);
      results[it.key] = { ...s, hash: hashes[it.key] };
      if (review) {
        try { await db.collection('sdlcSuggestions').doc(it.key).set({ hash: hashes[it.key], suggestion: s, at: deps.serverTimestamp() }); }
        catch (e) { log('suggestSdlc store failed', it.key, e); }
      }
    }
  }
  return error ? { results, error } : { results };
}

module.exports = { runSuggest, toItem };
