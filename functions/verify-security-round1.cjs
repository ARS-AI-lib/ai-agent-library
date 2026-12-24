// Round 1: forged registration data. Offline. node functions/verify-security-round1.cjs
const fs = require('fs'); const path = require('path');
const { fileBelongsTo } = require('./workflowPackageRules');
const { downloadMeta } = require('./endpointFileRules');
const { companyOnly } = require('./mailer');
let failed = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const docs = { wf: { isWorkflow: true, createdBy: 'u1', childSkillIds: ['kid', 'stranger'] }, other: { createdBy: 'u9' } };
const db = { collection: () => ({ doc: (id) => ({ get: async () => ({ exists: id in docs, data: () => docs[id] }) }) }) };
const P = 'endpointFiles';
(async () => {
  const b = (id, agent, p) => fileBelongsTo(db, P, id, agent, p);
  eq('own folder', await b('a1', {}, `${P}/a1/v1/x.zip`), true);
  eq("another item's folder", await b('a1', {}, `${P}/other/v3/x.zip`), false);
  eq('evidence / other bucket area', await b('a1', {}, 'assessmentEvidence/a1/h/x.txt'), false);
  eq('path tricks', [await b('a1', {}, `${P}/a1/../other/x`), await b('a1', {}, `${P}/a1`), await b('a1', {}, undefined), await b('a1', {}, 5)], [false, false, false, false]);
  eq('workflow member reads the workflow folder', await b('kid', { createdBy: 'u1' }, `${P}/wf/v1/x.zip`), true);
  eq('skill merely listed by someone else does not', await b('stranger', { createdBy: 'u2' }, `${P}/wf/v1/x.zip`), false);
  eq('unlisted item naming a workflow folder', await b('a1', { createdBy: 'u1' }, `${P}/wf/v1/x.zip`), false);

  eq('normal download', downloadMeta({ name: 'age_a1_tool.zip', contentType: 'x' }), { name: 'age_a1_tool.zip', contentType: 'application/zip' });
  eq('hta is neutralised', downloadMeta({ name: 'Security-Update.hta', contentType: 'application/hta' }), { name: 'download.bin', contentType: 'application/octet-stream' });
  eq('stored content type is never trusted', downloadMeta({ name: 'a.md', contentType: 'text/html' }).contentType, 'text/markdown');
  eq('path in a name is stripped', downloadMeta({ name: '../../a.pdf' }).name, 'a.pdf');

  eq('company domains only', companyOnly(['a@arise.tech', 'B@INFINITASKT.com', 'x@gmail.com', 'y@arise.tech.evil.com', 'z@evil.com?@arise.tech', '', null]), ['a@arise.tech', 'B@INFINITASKT.com']);

  const src = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
  eq('no agent doc lets a stored id win', src.match(/\{ id: (snap|as|d)\.id, \.\.\.\1\.data\(\) \}/g) || [], []);
  eq('getEndpointFile checks ownership', /fileBelongsTo\(db, ENDPOINT_FILE_PREFIX/.test(src), true);
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
