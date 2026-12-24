// Round 3: the queue must match the rules, and never carry an unseen skill. Offline.
const fs = require('fs'); const path = require('path');
const load = (file, injected = {}) => {
  const code = fs.readFileSync(path.join(__dirname, '../src/lib', file), 'utf8').replace(/^\s*import[\s\S]*?;\s*$/gm, '').replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:async )?(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map((n) => injected[n]));
};
const tier = load('tier.js'); const tal = load('talent.js');
const TAL = { isApproverRole: tal.isApproverRole, talentBlocksDecision: tal.talentBlocksDecision, isTalentTeamName: tal.isTalentTeamName, TALENT_AREA: tal.TALENT_AREA };
const U = load('agentUtils.js', { getType: tier.getType, getTier: tier.getTier, ...TAL });
const Q = load('pendingQueue.js', { agentApproveAreas: (a) => a.approveArea || [], isPairedSubSkill: U.isPairedSubSkill, pairedSubSkills: U.pairedSubSkills,
  canDecideRename: U.canDecideRename, isWorkflow: U.isWorkflow, childSkillIdList: U.childSkillIdList, matchingAgentNames: U.matchingAgentNames, ...TAL });
let failed = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const V = (role, extra = {}) => Q.queueViewer({ role, isAdmin: role === 'admin', isCommittee: role === 'committee', approveAreas: ['QA'], uid: 'me', email: 'Me@arise.tech', ...extra });
const item = (x = {}) => ({ approveArea: ['QA'], createdBy: 'u', creatorEmails: [], ...x });
const mine = item({ createdBy: 'me' }); const listed = item({ creatorEmails: ['me@arise.tech'] }); const other = item({ approveArea: ['Security'] });
eq('approver: own area yes; own, listed and other area no', [item(), mine, listed, other].map((a) => Q.canDecideItem(a, V('approver'))), [true, false, false, false]);
eq('committee: any area, never own', [item(), mine, listed, other].map((a) => Q.canDecideItem(a, V('committee'))), [true, false, false, true]);
eq('admin: everything', [mine, other].map((a) => Q.canDecideItem(a, V('admin'))), [true, true]);
const parent = { id: 'p', agentName: 'P', aiAgent: true, skillMd: false, createdBy: 'u', creator: 'Ann', devProgress: 40 };
const real = { id: 's', agentName: 'S', aiAgent: false, skillMd: true, createdBy: 'u', creator: 'Ann', matchingAgent: 'P', devProgress: 10, approveArea: ['QA'] };
const claim = { ...real, id: 'x', agentName: 'X', createdBy: 'attacker' };   // copies the creator text only
const all = [parent, real, claim];
eq('cascade: only skills the same person registered', Q.deployCascade(parent, all).map((s) => s.id), ['s']);
eq('a claiming skill keeps its own deploy row', Q.visibleDeployRequests([{ ...parent, approveArea: ['QA'] }, real, claim], all, V('admin')).map((a) => a.id), ['p', 'x']);
const modal = fs.readFileSync(path.join(__dirname, '../src/components/PendingApprovalModal.jsx'), 'utf8');
eq('every cascade is filtered by canApprove', [/deployCascade\(agent, agents\)\.filter\(canApprove\)/.test(modal), /findCascadeSiblings\(agent\)\.filter\(canApprove\)/.test(modal), /of pairedSubSkills\(agent, agents\)/.test(modal)], [true, true, false]);
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
