#!/usr/bin/env node
// A skill linked to a parent that is ALREADY Ready to Use must update its own progress (2026-12-21).
// Offline: loads the real src/lib/agentUtils.js and the server port in delayAlertRules.js, checks both give the same answer.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, injected = {}) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map((n) => injected[n]));
}
const tier = loadEsm('tier.js');
const U = loadEsm('agentUtils.js', { getType: tier.getType, getTier: tier.getTier });
const S = require('./delayAlertRules');

let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`✓ ${name}`); } catch (e) { bad += 1; console.log(`✗ ${name} — ${e.message.split('\n')[0]}`); } };

const agent = (id, p, extra = {}) => ({ id, agentName: id, aiAgent: true, skillMd: false, approvalStatus: 'approved', devProgress: p, childSkillIds: [], ...extra });
const skill = (id, p, extra = {}) => ({ id, agentName: id, aiAgent: false, skillMd: true, approvalStatus: 'approved', devProgress: p, ...extra });
// Both implementations must agree on every case.
const both = (s, all) => { const a = U.isPairedSubSkill(s, all); const b = S.isPairedSubSkill(s, all); assert.strictEqual(a, b, `client ${a} vs server ${b}`); return a; };

t('linked to a parent still in development → locked (follows it)', () => {
  const p = agent('P', 50, { childSkillIds: ['S'] });
  assert.strictEqual(both(skill('S', 0), [p, skill('S', 0)]), true);
});
t('linked to a Ready-to-Use parent, skill below 100% → independent (the reported case)', () => {
  const p = agent('P', 100, { childSkillIds: ['S'], deploymentStatus: 'approved' });
  const s = skill('S', 0);
  assert.strictEqual(both(s, [p, s]), false);
});
t('percent-string progress ("100%") counts as Ready to Use', () => {
  const p = agent('P', '100%', { childSkillIds: ['S'] });
  const s = skill('S', '40%');
  assert.strictEqual(both(s, [p, s]), false);
});
t('skill already at 100% under a Ready parent stays paired (not counted twice)', () => {
  const p = agent('P', 100, { childSkillIds: ['S'] });
  const s = skill('S', 100);
  assert.strictEqual(both(s, [p, s]), true);
});
t('two parents, one still developing → still locked to that one', () => {
  const p1 = agent('P1', 100, { childSkillIds: ['S'] }); const p2 = agent('P2', 60, { childSkillIds: ['S'] });
  const s = skill('S', 10);
  assert.strictEqual(both(s, [p1, p2, s]), true);
});
t('two parents, both Ready → independent', () => {
  const p1 = agent('P1', 100, { childSkillIds: ['S'] }); const p2 = agent('P2', 100, { childSkillIds: ['S'] });
  const s = skill('S', 10);
  assert.strictEqual(both(s, [p1, p2, s]), false);
});
t('a workflow that is Ready to Use: member below 100% is independent; workflow in development: locked', () => {
  const wf = (p) => skill('W', p, { isWorkflow: true, childSkillIds: ['M'] });
  const m = skill('M', 20);
  assert.strictEqual(both(m, [wf(100), m]), false);
  assert.strictEqual(both(m, [wf(50), m]), true);
});
t('the older name + same-submitter pairing follows the same rule', () => {
  const p = agent('Copilot', 100, { createdBy: 'u1' });
  const s = skill('S', 0, { createdBy: 'u1', matchingAgent: 'Copilot' });
  assert.strictEqual(both(s, [p, s]), false);
  assert.strictEqual(both(s, [{ ...p, devProgress: 70 }, s]), true);
});
t('a skill linked to nothing is never "paired"', () => {
  const s = skill('S', 0);
  assert.strictEqual(both(s, [agent('P', 100), s]), false);
});
t('cascade: an independent child is NOT touched by its Ready parent; a following child still is', () => {
  const parent = agent('P', 100, { childSkillIds: ['A', 'B'] });
  const a = skill('A', 0);                                  // independent (parent already ready)
  const other = agent('Q', 50, { childSkillIds: ['B'] });   // B also follows a developing parent
  const b = skill('B', 0);
  const all = [parent, other, a, b];
  assert.deepStrictEqual(U.cascadeTargets(parent, all).map((x) => x.id), ['B'], 'B still follows Q so it stays a target of P');
  assert.deepStrictEqual(U.cascadeTargets(other, all).map((x) => x.id), ['B']);
  assert.deepStrictEqual(U.cascadeTargets(parent, [parent, a]).map((x) => x.id), [], 'A alone: nothing to cascade');
});
t('cascade: a child of a parent that is still developing is included (existing behaviour kept)', () => {
  const parent = agent('P', 90, { childSkillIds: ['A'] });
  const a = skill('A', 0);
  assert.deepStrictEqual(U.cascadeTargets(parent, [parent, a]).map((x) => x.id), ['A']);
});
t('cascade: a child already ahead of its parent is still skipped (existing guard kept)', () => {
  const parent = agent('P', 30, { childSkillIds: ['A'] });
  const a = skill('A', 60);
  assert.deepStrictEqual(U.cascadeTargets(parent, [parent, a]).map((x) => x.id), []);
});

console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
