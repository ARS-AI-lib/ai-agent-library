// Client logic of the SDLC suggestion (registration panel).
//   node functions/verify-sdlc-suggest-client.cjs
const fs = require('fs');
const path = require('path');
const assert = require('assert');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const S = loadEsm('sdlcSuggest.js');
const rules = require('./sdlcSuggestRules.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

const procs = new Map([
  ['2.2', { id: '2.2', name: 'High-Level User Story Development', stage: 'Plan' }],
  ['4.1', { id: '4.1', name: 'High-Level Design', stage: 'Design' }],
  ['CI_CD Pipeline Development', { id: 'CI_CD Pipeline Development', name: 'CI/CD Pipeline Development', stage: 'Build' }],
  ['Incident Management', { id: 'Incident Management', name: 'Incident Management', stage: 'Operate' }],
]);
const catalog = { processes: procs };
const form = () => ({
  agentName: 'X', type: 'Skill', description: 'desc', relatedRole: new Set(['BA']), input: 'i', output: 'o',
  sdlcStage: new Set(['Old']), sdlcProcessMapping: new Set(['9.9 Old']), useCase: new Set(['old uc']),
});

t('applySuggestionToForm sdlc: 2 processes, 2 stages', () => {
  const f = S.applySuggestionToForm(form(), { verdict: 'sdlc', processes: [{ id: '2.2' }, { id: '4.1' }], useCase: 'UC1' }, catalog);
  assert.deepStrictEqual([...f.sdlcProcessMapping], ['2.2 High-Level User Story Development', '4.1 High-Level Design']);
  assert.deepStrictEqual([...f.sdlcStage].sort(), ['Design', 'Plan']);
  assert.deepStrictEqual([...f.useCase], ['UC1']);
});
t('nothing applied -> null', () => {
  assert.strictEqual(S.applySuggestionToForm(form(), { verdict: 'sdlc', processes: [{ id: '99.9' }] }, catalog), null);
});
t('suggestKey ignores the mapping the suggestion sets (Back/Next keeps choice)', () => {
  const k = S.suggestKey(form());
  const applied = S.applySuggestionToForm(form(), { verdict: 'sdlc', processes: [{ id: '2.2' }] }, catalog);
  assert.strictEqual(S.suggestKey(applied), k);
  const cleared = S.applySuggestionToForm(form(), { verdict: 'not_sdlc' }, catalog);
  assert.strictEqual(S.suggestKey(cleared), k);
});
t('pickDraftResult uses partial results despite error', () => {
  assert.deepStrictEqual(S.pickDraftResult({ data: { error: 'ai-failed', results: { draft: { verdict: 'sdlc' } } } }), { verdict: 'sdlc' });
  assert.strictEqual(S.pickDraftResult({ data: { error: 'ai-failed', results: {} } }), null);
  assert.strictEqual(S.pickDraftResult(null), null);
});
t('applySuggestionToForm not_sdlc empties sets', () => {
  const f = S.applySuggestionToForm(form(), { verdict: 'not_sdlc', processes: [] }, catalog);
  assert.strictEqual(f.sdlcProcessMapping.size + f.sdlcStage.size + f.useCase.size, 0);
});
t('mappingEntry parity with server', () => {
  for (const p of procs.values()) assert.strictEqual(S.mappingEntry(p), rules.mappingEntry(p));
});
t('name-keyed entry is the id; processIdFromEntry id + legacy name', () => {
  const p = procs.get('CI_CD Pipeline Development');
  assert.strictEqual(S.mappingEntry(p), 'CI_CD Pipeline Development');
  assert.strictEqual(rules.mappingEntry(p), 'CI_CD Pipeline Development');
  assert.strictEqual(rules.processIdFromEntry('CI/CD Pipeline Development', { processes: procs }), 'CI_CD Pipeline Development');
  assert.strictEqual(rules.processIdFromEntry('CI_CD Pipeline Development', { processes: procs }), 'CI_CD Pipeline Development');
});
t('real extractProcessId resolves the stored id', () => {
  const A = loadEsm('agentUtils.js');
  assert.ok(procs.has(A.extractProcessId('CI_CD Pipeline Development')));
});
t('suggestionPayload shapes', () => {
  const s = { verdict: 'sdlc', processes: [{ id: '2.2', confidence: 80 }], useCase: null, workType: null, reason: 'r', hash: 'h' };
  const kept = S.suggestionPayload(s, false);
  assert.strictEqual(kept.sdlcSuggestion.accepted, false);
  assert.strictEqual(kept.sdlcNotApplicable, undefined);
  const ns = { verdict: 'not_sdlc', processes: [], workType: 'Other', reason: 'because' };
  const acc = S.suggestionPayload(ns, true);
  assert.strictEqual(acc.sdlcSuggestion.accepted, true);
  assert.deepStrictEqual(acc.sdlcNotApplicable, { workType: 'Other', reason: 'because' });
  assert.strictEqual(S.suggestionPayload(ns, false).sdlcNotApplicable, undefined);
});
t('suggestKey stable and sensitive', () => {
  assert.strictEqual(S.suggestKey(form()), S.suggestKey(form()));
  assert.notStrictEqual(S.suggestKey(form()), S.suggestKey({ ...form(), description: 'other' }));
});
t('draftFromForm shape', () => {
  const d = S.draftFromForm(form());
  assert.strictEqual(d.agentName, 'X');
  assert.deepStrictEqual(d.relatedRole, ['BA']);
  assert.deepStrictEqual(d.sdlcProcessMapping, ['9.9 Old']);
});

// ── Approver "Use AI suggestion" on a pending item (2026-12-22) ──
const sug = (o) => ({ sdlcSuggestion: { verdict: 'sdlc', processes: [{ id: '2.2', confidence: 85 }, { id: '4.1', confidence: 60 }], useCase: 'UC1', reason: 'r', ...o } });
t('pendingSuggestion: sdlc verdict with no process is offered', () => {
  const c = S.pendingSuggestion({ ...sug({}), sdlcProcessMapping: [] });
  assert.strictEqual(c.kind, 'sdlc'); assert.strictEqual(c.processes.length, 2); assert.strictEqual(c.useCase, 'UC1');
});
t('pendingSuggestion: not_sdlc verdict is offered with work type', () => {
  const c = S.pendingSuggestion({ sdlcSuggestion: { verdict: 'not_sdlc', workType: 'Sales', reason: 'x' } });
  assert.deepStrictEqual([c.kind, c.workType], ['not_sdlc', 'Sales']);
});
t('pendingSuggestion: nothing when mapped, Not-SDLC, unsure, empty or missing', () => {
  assert.strictEqual(S.pendingSuggestion({ ...sug({}), sdlcProcessMapping: ['2.2 X'] }), null);
  assert.strictEqual(S.pendingSuggestion({ ...sug({}), sdlcProcessMapping: '2.2 X' }), null);
  assert.strictEqual(S.pendingSuggestion({ ...sug({}), sdlcNotApplicable: { workType: 'a' } }), null);
  assert.strictEqual(S.pendingSuggestion({ sdlcSuggestion: { verdict: 'unsure' } }), null);
  assert.strictEqual(S.pendingSuggestion({ sdlcSuggestion: { verdict: 'sdlc', processes: [] } }), null);
  assert.strictEqual(S.pendingSuggestion({}), null);
  assert.strictEqual(S.pendingSuggestion(null), null);
});
t('pendingWrite sdlc matches the server buildMappingWrite (drift)', () => {
  const choice = S.pendingSuggestion(sug({}));
  const w = S.pendingWrite(choice, catalog, { by: 'a@arise.tech', at: 'T' });
  const srv = rules.buildMappingWrite({ processes: ['2.2', '4.1'], useCase: 'UC1' }, catalog, { by: 'a@arise.tech', at: 'T' });
  assert.deepStrictEqual(w, srv);
});
t('pendingWrite not_sdlc deletes the SDLC fields and marks Not-SDLC', () => {
  const w = S.pendingWrite({ kind: 'not_sdlc', processes: [], workType: 'Sales', reason: 'x' }, catalog, { by: 'a@arise.tech', at: 'T' });
  const srv = rules.buildMappingWrite({ notApplicable: { workType: 'Sales', reason: 'x' } }, catalog, { by: 'a@arise.tech', at: 'T' });
  assert.deepStrictEqual(w, srv);
});
t('pendingWrite refuses a process missing from the catalog', () => {
  assert.strictEqual(S.pendingWrite({ kind: 'sdlc', processes: [{ id: '9.9' }], useCase: '' }, catalog), null);
  assert.strictEqual(S.pendingWrite(null, catalog), null);
});
console.log(`\n${n} passed`);
