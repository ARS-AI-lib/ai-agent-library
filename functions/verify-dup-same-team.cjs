const fs = require('fs'); const path = require('path');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const mod = loadEsm('dupBlock.js'); const { duplicateBlock, isSameTeamCandidate } = mod;
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
const A = (o) => ({ approvalStatus: 'approved', archived: false, creatorEmails: [], ...o });
const all = [A({ agentName: 'X', owner: 'Team A', creatorEmails: ['Bob@Arise.tech'] }),
  A({ agentName: 'Y', owner: 'Team B' }), A({ agentName: 'P', owner: 'Team A', approvalStatus: 'pending' }),
  A({ agentName: 'R', owner: 'Team A', archived: true }), { agentName: 'N', owner: 'Team A' }];
const me = { owner: 'Team A', email: 'me@arise.tech' };
t('owner', isSameTeamCandidate({ agentName: 'X' }, me, all));
t('email ci', isSameTeamCandidate({ agentName: 'X' }, { owner: 'Z', email: 'bob@arise.tech' }, all));
t('other team', !isSameTeamCandidate({ agentName: 'Y' }, me, all));
t('unknown', !isSameTeamCandidate({ agentName: 'Nope' }, me, all));
t('pending', !isSameTeamCandidate({ agentName: 'P' }, me, all));
t('archived', !isSameTeamCandidate({ agentName: 'R' }, me, all));
t('no arrays', !isSameTeamCandidate({ agentName: 'X' }, {}, undefined));
const st = (c) => isSameTeamCandidate(c, me, all);
const r = (name, conf, verdict = 'likely_overlap', risk) => ({ overall_risk: risk, candidates: [{ agentName: name, confidence: conf, verdict }] });
let d = duplicateBlock(r('X', 75), () => false, { sameTeam: st });
t('choice', d.needsVersionChoice && !d.needsJustification && !d.blocked && d.sameTeamCandidate.agentName === 'X');
d = duplicateBlock(r('Y', 75), () => false, { sameTeam: (c) => isSameTeamCandidate(c, me, all) });
t('diff team 75', !d.needsVersionChoice && !d.needsJustification);
d = duplicateBlock(r('Y', 85), () => false, { sameTeam: st });
t('diff 85 justify', d.needsJustification && !d.needsVersionChoice);
d = duplicateBlock(r('X', 72, 'clear_duplicate'), () => false, { sameTeam: st });
t('clear blocks', d.blocked && !d.needsVersionChoice);
d = duplicateBlock(r('X', 75), (n) => n === 'X', { sameTeam: st });
t('archived no choice', !d.needsVersionChoice);
d = duplicateBlock(r('P', 75), () => false, { sameTeam: st });
t('not approved no choice', !d.needsVersionChoice);
d = duplicateBlock(r('X', 65), () => false, { sameTeam: st });
t('below 70', !d.needsVersionChoice);
d = duplicateBlock(r('X', 85), () => false);
t('legacy no opts', d.needsJustification && d.needsVersionChoice === false && d.sameTeamCandidate === null);
const two = (cs) => ({ candidates: cs });
d = duplicateBlock(two([{ agentName: 'Y', confidence: 80, verdict: 'likely_overlap' }, { agentName: 'X', confidence: 75, verdict: 'likely_overlap' }]), () => false, { sameTeam: st });
t('other 80 + same 75 -> choice', d.needsVersionChoice && d.sameTeamCandidate.agentName === 'X' && !d.needsJustification);
d = duplicateBlock(two([{ agentName: 'Y', confidence: 72, verdict: 'likely_overlap' }, { agentName: 'X', confidence: 70, verdict: 'likely_overlap' }]), () => false, { sameTeam: st });
t('other 72 + same 70 -> choice', d.needsVersionChoice && d.sameTeamCandidate.agentName === 'X');
d = duplicateBlock(two([{ agentName: 'X', confidence: 71, verdict: 'likely_overlap' }, { agentName: 'X2', confidence: 78, verdict: 'likely_overlap' }]), () => false, { sameTeam: () => true });
t('higher same-team wins', d.sameTeamCandidate.agentName === 'X2');
d = duplicateBlock(r('X', 75), (n) => n === 'X', { sameTeam: () => true });
t('archived via callback, sameTeam true -> no choice', !d.needsVersionChoice);
const { topOverlaps } = mod;
{
  const reg = { A: { id: 'a' }, B: { id: 'b' }, C: { id: 'c' }, D: { id: 'd' }, E: { id: 'e' }, S: { id: 's' }, Z: { id: 'z' } };
  const ctx = { selfName: 'S', isArchived: (n) => n === 'Z', findAgent: (n) => reg[n] || null };
  const cs = [
    { agentName: 'A', confidence: 90, verdict: 'clear_duplicate' }, { agentName: 'B', confidence: 75, verdict: 'likely_overlap' },
    { agentName: 'C', confidence: 69, verdict: 'likely_overlap' }, { agentName: 'D', confidence: 80, verdict: 'similar' },
    { agentName: 'S', confidence: 99, verdict: 'clear_duplicate' }, { agentName: 'Z', confidence: 95, verdict: 'clear_duplicate' },
    { agentName: 'Gone', confidence: 95, verdict: 'clear_duplicate' }, { agentName: 'E', confidence: 72, verdict: 'likely_overlap' }];
  const o = topOverlaps(cs, ctx);
  t('top: filters+sorts', o.map((x) => x.name).join() === 'A,B,E');
  t('top: carries agent', o[0].agent.id === 'a' && o[0].confidence === 90);
  t('top: max', topOverlaps(cs, ctx, 2).length === 2);
  t('top: bad input', topOverlaps(undefined, ctx).length === 0 && topOverlaps(null, {}).length === 0);
}
{
  const { mergeUseExisting } = mod; const L = 'ขอให้ใช้/ปรับปรุงรายการเดิมแทน: N — u';
  t('merge empty', mergeUseExisting('', 'N', 'u') === L && mergeUseExisting(undefined, 'N', 'u') === L);
  t('merge append', mergeUseExisting('ซ้ำ ', 'N', 'u') === 'ซ้ำ\n' + L);
  t('merge no dup', mergeUseExisting('x\n' + L, 'N', 'u') === 'x\n' + L);
}
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
