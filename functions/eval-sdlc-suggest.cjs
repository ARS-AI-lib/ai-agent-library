// SDLC suggestion eval (2026-12-18). Read-only Firestore; calls Vertex. Writes nothing.
//   node functions/eval-sdlc-suggest.cjs
// Uses the real prompt (buildSdlcPrompt), validation (validateSuggestion), cards, work types
// and the same model config as runSuggest. Batches of 8 (runSuggest only batches in review
// mode, which writes /sdlcSuggestions, so the call is replicated here without the write).
const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { buildSdlcPrompt } = require('./sdlcSuggestPrompt');
const rules = require('./sdlcSuggestRules');
const { WORK_TYPES } = require('./sdlcWorkTypes');
const mc = require('./modelConfig');
const CARDS = require('./sdlcProcessCards.json');

const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), 'ai-agent-lib');
const ai = new GoogleGenAI({ vertexai: true, project: 'wolfy-481609', location: 'asia-southeast1' });
const N_LOO = 60, SHOW = 15;
const pid = (s) => (String(s || '').match(/^\s*(\d+\.\d+[A-Za-z]?)\b/) || [])[1] || null;
const procIds = (a) => String(a.sdlcProcessMapping || '').split(',').map(pid).filter(Boolean);

async function loadCatalog() {
  const [ps, us] = await Promise.all([db.collection('sdlcProcesses').get(), db.collection('sdlcUseCases').get()]);
  const processes = new Map();
  ps.docs.forEach((d) => { const x = d.data(); const id = String(x.id || d.id); processes.set(id, { id, name: x.name || '', stage: x.stage || '' }); });
  const useCasesByProcess = new Map();
  us.docs.forEach((d) => { const x = d.data(); if (!x.processId || !x.name) return; const l = useCasesByProcess.get(String(x.processId)) || []; if (!l.includes(x.name)) l.push(x.name); useCasesByProcess.set(String(x.processId), l); });
  return { processes, useCasesByProcess, workTypes: WORK_TYPES };
}

async function suggest(items, catalog) {
  const out = {};
  for (let i = 0; i < items.length; i += 8) {
    const batch = items.slice(i, i + 8);
    const { system, user, schema } = buildSdlcPrompt({ items: batch, cards: CARDS, catalog });
    let raw = [];
    for (let t = 0; t < 3; t += 1) {
      try {
        const r = await ai.models.generateContent({ model: mc.GEN_MODEL, contents: [{ role: 'user', parts: [{ text: user }] }],
          config: { systemInstruction: system, temperature: 0, responseMimeType: 'application/json', responseSchema: schema, thinkingConfig: { thinkingLevel: 'LOW' }, httpOptions: { timeout: 60000 } } });
        raw = JSON.parse(r.text || '[]'); break;
      } catch (e) { if (t === 2) { console.error('AI call failed:', e.message); process.exit(2); } }
    }
    const by = new Map(raw.map((x) => [String(x && x.key), x]));
    batch.forEach((it) => { out[it.key] = rules.validateSuggestion(by.get(it.key), catalog); });
  }
  return out;
}

(async () => {
  const catalog = await loadCatalog();
  const stageOf = (id) => catalog.processes.get(id)?.stage || '(none)';
  const agents = (await db.collection('agents').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const pool = agents.filter((a) => a.approvalStatus === 'approved' && !a.archived && a.internalTool !== true && procIds(a).some((x) => catalog.processes.has(x)))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  // spread across stages: round-robin over stage buckets
  const buckets = new Map();
  pool.forEach((a) => { const s = stageOf(procIds(a).find((x) => catalog.processes.has(x))); (buckets.get(s) || buckets.set(s, []).get(s)).push(a); });
  const picks = []; const lists = [...buckets.entries()].sort().map(([, l]) => l);
  for (let r = 0; picks.length < N_LOO && lists.some((l) => l[r]); r += 1) lists.forEach((l) => { if (l[r] && picks.length < N_LOO) picks.push(l[r]); });
  console.log(`model=${mc.GEN_MODEL} think=LOW  pool=${pool.length} sample=${picks.length} stages=${buckets.size}`);

  const items = picks.map((a) => ({ key: a.id, name: a.agentName, type: a.aiAgent === false && a.skillMd === true ? 'Skill' : 'Agent', description: a.description, relatedRole: a.relatedRole, input: a.input, output: a.output })); // no stored process
  const res = await suggest(items, catalog);
  const stat = {}; let t1 = 0, t2 = 0; const dis = [];
  picks.forEach((a) => {
    const stored = procIds(a).filter((x) => catalog.processes.has(x)); const s = res[a.id];
    const ids = s.processes.map((p) => p.id);
    const h1 = ids[0] && stored.includes(ids[0]); const h2 = ids.slice(0, 2).some((x) => stored.includes(x));
    const st = stageOf(stored[0]); stat[st] = stat[st] || { n: 0, h1: 0, h2: 0 };
    stat[st].n += 1; stat[st].h1 += h1 ? 1 : 0; stat[st].h2 += h2 ? 1 : 0; t1 += h1 ? 1 : 0; t2 += h2 ? 1 : 0;
    if (!h2) dis.push({ name: a.agentName, stored: stored.join(','), suggested: `${s.verdict}:${ids.join(',') || '-'}`, reason: s.reason });
  });
  const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
  console.log(`\nLOO top-1 ${pct(t1, picks.length)}  top-2 ${pct(t2, picks.length)}`);
  Object.entries(stat).forEach(([k, v]) => console.log(`  ${k.padEnd(28)} n=${v.n} top1=${pct(v.h1, v.n)} top2=${pct(v.h2, v.n)}`));
  console.log(`\nDisagreements (top-2 miss): ${dis.length}; showing ${Math.min(SHOW, dis.length)}`);
  dis.slice(0, SHOW).forEach((d) => console.log(` - ${d.name} | stored ${d.stored} | suggested ${d.suggested}\n     ${d.reason}`));

  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'eval-sdlc-nonsdlc-cases.json'), 'utf8'));
  const cr = await suggest(cases.map((c, i) => ({ key: `case${i}`, ...c })), catalog);
  let nn = 0, nnHit = 0, sn = 0, sHit = 0; const miss = [];
  cases.forEach((c, i) => {
    const s = cr[`case${i}`]; const ok = c.expect === 'not_sdlc' ? s.verdict === 'not_sdlc' : s.verdict === 'sdlc';
    if (c.expect === 'not_sdlc') { nn += 1; nnHit += ok ? 1 : 0; } else { sn += 1; sHit += ok ? 1 : 0; }
    if (!ok) miss.push(`${c.name} expect=${c.expect} got=${s.verdict} ${s.processes.map((p) => p.id).join(',')} workType=${s.workType} | ${s.reason}`);
  });
  console.log(`\nnon-SDLC hits ${nnHit}/${nn}   software hits ${sHit}/${sn}`);
  miss.forEach((m) => console.log(` miss: ${m}`));
})();
