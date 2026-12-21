// Propose an SDLC process for every live item that has none (2026-12-21). READ-ONLY on Firestore.
//   node functions/propose-sdlc-missing.cjs [--db ai-agent-lib] [--out proposals.json]
// Same prompt, validation and model config as the suggestSdlc callable (buildSdlcPrompt + validateSuggestion).
// Writes NOTHING to Firestore; the result goes to a local JSON file for a person to review.
// Applying is a separate step: functions/apply-sdlc-proposals.cjs (dry-run by default).
const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { buildSdlcPrompt } = require('./sdlcSuggestPrompt');
const rules = require('./sdlcSuggestRules');
const { toItem } = require('./sdlcSuggestRun');
const { WORK_TYPES } = require('./sdlcWorkTypes');
const mc = require('./modelConfig');
const CARDS = require('./sdlcProcessCards.json');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DB_ID = arg('--db', 'ai-agent-lib');
const OUT = arg('--out', path.join(__dirname, '..', '.superpowers', 'sdlc-proposals.json'));
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), DB_ID);
const ai = new GoogleGenAI({ vertexai: true, project: 'wolfy-481609', location: 'asia-southeast1' });

async function loadCatalog() {
  const [ps, us] = await Promise.all([db.collection('sdlcProcesses').get(), db.collection('sdlcUseCases').get()]);
  const processes = new Map();
  ps.docs.forEach((d) => { const x = d.data(); const id = String(x.id || d.id); processes.set(id, { id, name: x.name || '', stage: x.stage || '' }); });
  const useCasesByProcess = new Map();
  us.docs.forEach((d) => { const x = d.data(); if (!x.processId || !x.name) return; const l = useCasesByProcess.get(String(x.processId)) || []; if (!l.includes(x.name)) l.push(x.name); useCasesByProcess.set(String(x.processId), l); });
  return { processes, useCasesByProcess, workTypes: WORK_TYPES };
}

(async () => {
  console.log(`database: ${DB_ID}`);
  const catalog = await loadCatalog();
  const agents = (await db.collection('agents').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const todo = agents.filter((a) => rules.needsSdlcReview(a) === 'no_process').sort((a, b) => (a.id < b.id ? -1 : 1));
  console.log(`agents total ${agents.length} · live items with NO process: ${todo.length}`);

  const items = todo.map((a) => toItem(a.id, a));
  const results = {};
  for (let i = 0; i < items.length; i += 8) {
    const batch = items.slice(i, i + 8);
    const { system, user, schema } = buildSdlcPrompt({ items: batch, cards: CARDS, catalog });
    let raw = null;
    for (let t = 0; t < 3 && raw === null; t += 1) {
      try {
        const r = await ai.models.generateContent({ model: mc.GEN_MODEL, contents: [{ role: 'user', parts: [{ text: user }] }],
          config: { systemInstruction: system, temperature: 0, responseMimeType: 'application/json', responseSchema: schema, thinkingConfig: { thinkingLevel: 'LOW' }, httpOptions: { timeout: 60000 } } });
        raw = JSON.parse(r.text || '[]');
      } catch (e) { if (t === 2) { console.error(`batch ${i / 8 + 1} failed:`, e.message); raw = []; } }
    }
    const by = new Map(raw.map((x) => [String(x && x.key), x]));
    batch.forEach((it) => { results[it.key] = by.has(String(it.key)) ? rules.validateSuggestion(by.get(String(it.key)), catalog) : null; });
    process.stdout.write(`\r${Math.min(i + 8, items.length)}/${items.length}`);
  }
  console.log('');

  const rows = todo.map((a) => {
    const s = results[a.id];
    return {
      id: a.id, name: a.agentName || '', owner: a.owner || '', type: a.aiAgent === false && a.skillMd === true ? 'skill' : 'agent',
      approveArea: Array.isArray(a.approveArea) ? a.approveArea : [], devProgress: a.devProgress ?? null,
      suggestion: s ? { verdict: s.verdict, processes: s.processes, useCase: s.useCase, workType: s.workType, reason: s.reason } : null,
    };
  });
  const tally = { sdlc: 0, not_sdlc: 0, unsure: 0, failed: 0 };
  rows.forEach((r) => { tally[r.suggestion ? r.suggestion.verdict : 'failed'] += 1; });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ db: DB_ID, at: new Date().toISOString(), tally, rows }, null, 2));
  console.log('verdicts:', JSON.stringify(tally));
  const byStage = {};
  rows.filter((r) => r.suggestion?.verdict === 'sdlc').forEach((r) => {
    const p = r.suggestion.processes[0]; const st = catalog.processes.get(p.id)?.stage || '?';
    byStage[st] = (byStage[st] || 0) + 1;
  });
  console.log('sdlc by stage (top-1):', JSON.stringify(byStage));
  const conf = rows.filter((r) => r.suggestion?.verdict === 'sdlc').map((r) => r.suggestion.processes[0].confidence);
  const hi = conf.filter((c) => c >= 80).length, mid = conf.filter((c) => c >= 60 && c < 80).length, lo = conf.filter((c) => c < 60).length;
  console.log(`sdlc confidence: >=80 ${hi} · 60-79 ${mid} · <60 ${lo}`);
  console.log(`saved → ${OUT}`);
})();
