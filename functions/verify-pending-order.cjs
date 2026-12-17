// Guard the New-queue review order (2026-12-17): main Agent / Workflow first, Starter before other members.
//   node functions/verify-pending-order.cjs
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); } catch (e) { if (spec.startsWith('.')) return next(spec + '.js', ctx); throw e; }
}`), pathToFileURL(__filename));
(async () => {
  const { orderPendingForReview } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'lib', 'pendingQueue.js')).href);
  let fails = 0;
  const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };
  const skill = { aiAgent: false, skillMd: true };
  const ids = (l) => orderPendingForReview(l).map((a) => a.id);

  // Agent + Skill: sub-skills arrived first, the Agent last → Agent still leads
  const agent = { id: 'A', agentName: 'Main Agent', aiAgent: true, skillMd: false, createdBy: 'u1' };
  const s1 = { id: 'S1', agentName: 'Skill One', ...skill, createdBy: 'u1', matchingAgent: 'Main Agent' };
  const s2 = { id: 'S2', agentName: 'Skill Two', ...skill, createdBy: 'u1', matchingAgent: 'Main Agent' };
  eq(ids([s1, s2, agent]), ['A', 'S1', 'S2'], 'Agent first, then its skills');

  // Workflow: members before the starter in the input → workflow, starter, then members in step order
  const wf = { id: 'W', agentName: 'Flow', ...skill, isWorkflow: true, createdBy: 'u2', childSkillIds: ['ST', 'M1', 'M2'] };
  const st = { id: 'ST', agentName: 'Starter', ...skill, createdBy: 'u2', matchingAgent: 'Flow' };
  const m1 = { id: 'M1', agentName: 'Member 1', ...skill, createdBy: 'u2', matchingAgent: 'Flow' };
  const m2 = { id: 'M2', agentName: 'Member 2', ...skill, createdBy: 'u2', matchingAgent: 'Flow' };
  eq(ids([m2, m1, st, wf]), ['W', 'ST', 'M1', 'M2'], 'Workflow, then Starter, then members in step order');

  // Unrelated items keep their place; groups sit where their first member appeared
  const solo = { id: 'X', agentName: 'Solo', aiAgent: true, skillMd: false, createdBy: 'u3' };
  eq(ids([solo, s1, agent, s2]), ['X', 'A', 'S1', 'S2'], 'solo item stays put; group holds its first position');

  // Head not in the list (outside the viewer's area): nothing to anchor on, so input order is kept and nothing is dropped
  eq(ids([m2, st]), ['M2', 'ST'], 'without the workflow doc the members keep input order');
  // A skill that merely shares a parent NAME but another submitter is not grouped
  const other = { id: 'O', agentName: 'Other', ...skill, createdBy: 'u9', matchingAgent: 'Main Agent' };
  eq(ids([other, agent]), ['O', 'A'], 'same name, different submitter → not grouped');
  eq(ids([]), [], 'empty list');
  const input = [s1, agent]; orderPendingForReview(input);
  eq(input.map((a) => a.id), ['S1', 'A'], 'input array not mutated');
  console.log(fails ? `\n${fails} FAILED` : '\n✓ all pending-order cases pass');
  process.exit(fails ? 1 : 0);
})();
