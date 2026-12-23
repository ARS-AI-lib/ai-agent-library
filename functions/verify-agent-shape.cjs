// F5, second layer: malformed agent docs must not throw in the shared readers. Offline.
const fs = require('fs'); const path = require('path');
const { cleanAgent, agentFromDoc } = require('./agentShape');
const delay = require('./delayAlertRules');
const { buildEmbedText } = require('./embedText');
const { lexicalRank } = require('./skillsMcp/searchRules');
let failed = 0;
const t = (n, f) => { let ok = false, x = ''; try { ok = f() !== false; } catch (e) { x = e.message; } if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n} ${x}`); };
const srv = fs.readFileSync(path.join(__dirname, 'agentShape.js'), 'utf8');
const cli = fs.readFileSync(path.join(__dirname, '../src/lib/agentShape.js'), 'utf8');
const core = (s) => s.slice(s.indexOf('const TEXT'), s.indexOf('/** Firestore doc snapshot')).replace('export function', 'function');
t('client and server copies identical', () => core(srv) === core(cli));
const rules = fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8');
const create = rules.slice(rules.indexOf('function validAgentShape'), rules.indexOf('// ── /agents ──'));
const ruleFields = [...create.matchAll(/d\.get\('(\w+)', ''\) is string/g)].map((m) => m[1]);
t('every text/list field in the rules is cleaned here', () => ruleFields.length === 33 && ruleFields.every((k) => srv.includes(`'${k}'`)));
const M = { toString: 1 };
const good = { agentName: 'Good', description: 'd', aiAgent: false, skillMd: true, matchingAgent: 'P', creator: 'A', createdBy: 'u', creatorEmails: ['a@arise.tech'], approvalStatus: 'approved',
  devProgress: 50, coreAbility: 'legacy', launchDate: '1/2/2026', phaseSince: { toDate: () => new Date() } };
t('good and legacy values untouched', () => JSON.stringify(cleanAgent(good)) === JSON.stringify(good) && cleanAgent(good).phaseSince === good.phaseSince);
t('real id wins over a stored id', () => agentFromDoc({ id: 'real', data: () => ({ id: 'fake' }) }).id === 'real');
const bads = ['agentName', 'description', 'creator', 'matchingAgent', 'owner', 'launchDate', 'devProgress', 'creatorEmails', 'coreAbility', 'sdlcProcessMapping', 'input'].flatMap((k) => [
  { ...good, [k]: M }, { ...good, [k]: [M, 'x'] }, { ...good, [k]: 5 }]).concat({ ...good, launchDate: { toDate: 1 } }, { ...good, launchDate: 'nope' });
const now = new Date('2026-12-21T06:00:00Z');
bads.forEach((b, i) => {
  const all = [cleanAgent({ ...b, id: `b${i}` }), { ...good, id: 'g1' }, { ...good, id: 'g2', aiAgent: true, skillMd: false, agentName: 'P' }];
  t(`bad doc ${i}: digest, embed text and search survive`, () => { delay.buildDigests(all, { milestones: [], now }); all.forEach((a) => { buildEmbedText(a); delay.isPairedSubSkill(a, all); }); lexicalRank(all.map((a) => ({ id: a.id, a })), 'good'); });
});
for (const f of ['src/hooks/useAgents.js', 'src/hooks/useMyRejected.js', 'src/components/ExportDataModal.jsx']) t(`${f} loads through agentFromDoc`, () => { const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); return s.includes('agentFromDoc') && !s.includes('{ id: d.id, ...d.data() }'); });
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
