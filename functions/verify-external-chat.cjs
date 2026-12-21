#!/usr/bin/env node
// ALPHA tool totals follow the Include-External switch (offline; real skills.js via loadEsm).
const fs = require('fs'); const path = require('path'); const assert = require('assert');
const lib = path.join(__dirname, '..', 'src', 'lib');
const real = (f) => fs.readFileSync(path.join(lib, f), 'utf8');
function load() {
  // stub heavy imports; keep external.js real
  const ext = real('external.js').replace(/^export\s+/gm, '');
  let code = real('skills.js').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const stubs = `
    const rankCandidates=()=>[],findDuplicates=()=>[],scoreDraftAgainst=()=>0,findConnectionSuggestions=()=>[];
    const getType=(a)=>a.aiAgent===false?'skill':'agent', getTier=()=>'T1', isInternalOrExternal=()=>'Internal';
    const ST_DEF=new Proxy({}, {get:()=>({lb:'X'})}), agentStatus=()=>'td';
    const PROCESS_AREA={}, agentApproveAreas=()=>[];
    const splitRoles=(r)=>[].concat(r||[]), agentProcessIds=(a)=>a.procs||[], agentUseCaseNames=()=>[], agentCategories=()=>[], isSdlcNotApplicable=()=>false;
  `;
  const body = `${stubs}\n${ext}\n${code}\n;return { SKILLS };`;
  return new Function(body)();
}
let M;
try { M = load(); } catch (e) { console.log('✗ load —', e.message); process.exit(1); }
const mk = (id, extFlag, procs) => ({ id, agentName: id, externalSource: extFlag, procs, devProgress: 50 });
const lib1 = [mk('a', false, ['1']), mk('b', true, ['2']), mk('c', true, []), mk('d', false, [])];
const base = { library: lib1, processes: [{ id: '1', name: 'P1' }, { id: '2', name: 'P2' }, { id: '3', name: 'P3' }], useCases: [], categories: [] };
let bad = 0; const t = (n, f) => { try { f(); console.log('✓ ' + n); } catch (e) { bad++; console.log('✗ ' + n + ' — ' + e.message.split('\n')[0]); } };
const run = (n, a, c) => M.SKILLS[n].run(a, { ...base, ...c });
t('query_library OFF: total excludes external + externalExcluded', () => { const r = run('query_library', {}, { includeExternal: false }); assert.equal(r.total, 2); assert.equal(r.externalExcluded, 2); });
t('query_library default (undefined) behaves OFF', () => assert.equal(run('query_library', {}, {}).total, 2));
t('query_library ON: today\'s total, no externalExcluded', () => { const r = run('query_library', {}, { includeExternal: true }); assert.equal(r.total, 4); assert.ok(!('externalExcluded' in r)); });
t('listed items always include external, flagged', () => { for (const inc of [false, true]) { const r = run('query_library', {}, { includeExternal: inc }); assert.equal(r.agents.length, 4); assert.deepEqual(r.agents.map((x) => x.external), [false, true, true, false].sort(() => 0)); } });
t('group counts follow switch', () => { const off = run('query_library', { groupBy: 'owner' }, { includeExternal: false }); assert.equal(Object.values(off.counts).reduce((x, y) => x + y, 0), 2); assert.equal(off.externalExcluded, 2); const on = run('query_library', { groupBy: 'owner' }, { includeExternal: true }); assert.equal(Object.values(on.counts).reduce((x, y) => x + y, 0), 4); });
t('query_sdlc agentCount: OFF drops external coverage', () => { const off = run('query_sdlc', { withAgentCounts: true }, { includeExternal: false }); assert.equal(off.processes.find((p) => p.id === '2').agentCount, 0); assert.equal(off.externalExcluded, 2); const on = run('query_sdlc', { withAgentCounts: true }, { includeExternal: true }); assert.equal(on.processes.find((p) => p.id === '2').agentCount, 1); assert.ok(!('externalExcluded' in on)); });
t('sdlc_gap_match totals follow switch', () => { const off = run('sdlc_gap_match', {}, { includeExternal: false }); assert.equal(off.totalGaps, 2); assert.equal(off.totalUnmapped, 1); assert.equal(off.externalExcluded, 1); const on = run('sdlc_gap_match', {}, { includeExternal: true }); assert.equal(on.totalGaps, 1); assert.equal(on.totalUnmapped, 2); assert.ok(!('externalExcluded' in on)); });
process.exit(bad ? 1 : 0);
