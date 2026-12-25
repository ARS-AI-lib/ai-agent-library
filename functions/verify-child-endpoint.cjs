// Linked skills with their own endpoint + combined ratings (2026-12-25). Offline.
const fs = require('fs'); const os = require('os'); const path = require('path');
const R = require('./childEndpointRules');
let failed = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'esm-'));
  fs.writeFileSync(`${dir}/package.json`, '{"type":"module"}');
  const lib = path.join(__dirname, '..', 'src/lib');
  for (const f of fs.readdirSync(lib).filter((x) => x.endsWith('.js'))) {
    fs.writeFileSync(`${dir}/${f}`, fs.readFileSync(`${lib}/${f}`, 'utf8').replace(/from '(\.\/[^']+?)(\.js)?'/g, "from '$1.js'"));
  }
  const C = await import(`${dir}/childEndpoint.js`);
  const S = await import(`${dir}/agentStats.js`);

  const base = { approvalStatus: 'approved', createdBy: 'u' };
  const skill = (id, x = {}) => ({ ...base, id, agentName: id, aiAgent: false, skillMd: true, ...x });
  const all = [
    { ...base, id: 'A', agentName: 'A', aiAgent: true, endpoint: 'https://a', childSkillIds: ['s1', 's2', 'gone'] },
    { ...base, id: 'B', agentName: 'B', aiAgent: true, endpoint: 'https://b', childSkillIds: ['s2'] },
    skill('s1'), skill('s2', { endpoint: 'https://b' }),
    skill('W', { isWorkflow: true, childSkillIds: ['w1', 'w2', 'w3'] }),
    skill('w1'), skill('w2', { ownEndpoint: true }), skill('w3'),
    skill('gone', { archived: true }), skill('solo'),
  ];
  all.push(skill('theirs', { createdBy: 'other' }));
  all[0].childSkillIds.push('theirs');
  const st = new Map([
    ['theirs', { r5: 3 }],
    ['A', { r5: 10, endpointClicks: 7 }], ['s1', { r2: 1, endpointClicks: 3 }],
    ['W', { r5: 5 }], ['w1', { r3: 1 }], ['w2', { r1: 1 }], ['solo', { r4: 2 }],
  ]);
  const by = (id) => all.find((a) => a.id === id);
  const src = (id) => C.ratingSource(by(id), all);
  const m = C.familyStatsMap(st, all);
  const rd = (id) => { const d = S.ratingDisplay(m.get(id)); return d.kind === 'none' ? null : [d.average, d.total]; };

  eq('parent pools every review (5.0×10 + 2.0×1 = 4.7 of 11)', rd('A'), [4.7, 11]);
  eq('parent usage is its own', m.get('A').endpointClicks, 7);
  eq('unmarked child shows no rating, keeps usage', [rd('s1'), m.get('s1').endpointClicks], [null, 3]);
  eq('unmarked child is rated on its parent', src('s1').rateOn.id, 'A');
  eq('two parents: the one whose link it holds', src('s2').rateOn.id, 'B');
  eq('archived child is not in the set', src('A').ids.includes('gone'), false);
  eq('workflow pools all members, marked one too', rd('W'), [Math.round(((25 + 3 + 1) / 7) * 10) / 10, 7]);
  eq('starter shows the workflow rating', rd('w1'), rd('W'));
  eq('starter is rated on the workflow', src('w1').rateOn.id, 'W');
  eq('marked member has its own rating', [rd('w2'), src('w2').rateOn], [[1, 1], null]);
  eq('unmarked non-starter is hidden', rd('w3'), null);
  eq('unlinked item unchanged', [rd('solo'), src('solo').parent], [[4, 2], null]);
  eq('another owner\'s linked skill keeps its own rating', [rd('theirs'), src('theirs').rateOn, src('A').ids.includes('theirs')], [[5, 3], null, false]);
  eq('mark hidden from a plain user', C.canSeeEndpointMark({ role: 'user' }), false);
  eq('mark shown to creator / staff / tech coach', [C.canSeeEndpointMark({ isCreator: true, role: 'user' }), C.canSeeEndpointMark({ role: 'staff' }), C.canSeeEndpointMark({ role: 'techCoach' })], [true, true, true]);

  // server
  const P = 'endpointFiles';
  const parents = [{ id: 'W', data: { isWorkflow: true, createdBy: 'u', endpoint: 'https://x/f/W' } }];
  const borrowed = { endpoint: 'https://x/f/W', endpointFile: { storagePath: `${P}/W/v3/a.zip`, sha256: 'h' }, endpointFileVersion: 3 };
  const s = R.ownStart({ fresh: borrowed, agentId: 'w1', prefix: P, parents, maxRow: 0 });
  eq('first own upload ignores the parent file', [s.endpoint, s.endpointFile, s.endpointFileVersion], ['', undefined, 0]);
  eq('returning skill continues its own numbering', R.ownStart({ fresh: borrowed, agentId: 'w1', prefix: P, parents, maxRow: 4 }).endpointFileVersion, 4);
  const mine = { endpoint: 'https://x/f/w1', endpointFile: { storagePath: `${P}/w1/v1/a.zip` }, endpointFileVersion: 1 };
  eq('own unmarked file is kept', R.ownStart({ fresh: mine, agentId: 'w1', prefix: P, parents, maxRow: 1 }), mine);
  eq('unlinked item is untouched', R.ownStart({ fresh: borrowed, agentId: 'z', prefix: P, parents: [], maxRow: 0 }), borrowed);
  eq('counter never goes below own history', [R.ownStart({ fresh: borrowed, agentId: 'w1', prefix: P, parents: [], maxRow: 7 }).endpointFileVersion, R.ownStart({ fresh: mine, agentId: 'w1', prefix: P, parents, maxRow: 5 }).endpointFileVersion], [7, 5]);
  eq('parent URL compared normalised', R.isParentUrl('https://app.example.com/', [{ data: { endpoint: 'https://app.example.com' } }]), true);
  eq('parent URL recognised', [R.isParentUrl('https://x/f/W', parents), R.isParentUrl('https://own', parents), R.isParentUrl('', parents)], [true, false, false]);
  eq('stranger\'s parent is not offered', R.pickSharedParent({ createdBy: 'me' }, parents, () => false), null);
  eq('own parent is offered', R.pickSharedParent({ createdBy: 'u' }, parents, () => false).id, 'W');
  eq('parent without an endpoint is refused', R.pickSharedParent({ createdBy: 'u' }, [{ data: { createdBy: 'u' } }], () => true), null);

  const idx = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
  eq('upload and URL switch write to the skill itself', /const owner = await resolveWorkflowOwner\(requestedAgentId/.test(idx), false);
  eq('a marked skill has no workflow owner', /agent\?\.ownEndpoint === true\) return null/.test(idx), true);
  eq('workflow upload skips marked members', /ownEndpoint !== true/.test(fs.readFileSync(path.join(__dirname, 'workflowPackageRules.js'), 'utf8')), true);
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
})();
