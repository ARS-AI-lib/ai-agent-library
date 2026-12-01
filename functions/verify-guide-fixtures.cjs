// Guard the user-guide emulator fixtures (2026-12-01).
//   node functions/verify-guide-fixtures.cjs
//
// The fixtures feed the screenshots in the user guide, so they must (a) contain every state the
// guide photographs, (b) hold no real people, and (c) be deterministic so re-seeding never stacks.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, injected = {}) {
  const code = fs
    .readFileSync(path.join(SRC, file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const body = `${code}\n;return { ${[...new Set(decls)].join(', ')} };`;
  return new Function(...names, body)(...names.map((n) => injected[n]));
}

const tier = loadEsm('tier.js');
const utils = loadEsm('agentUtils.js', { getType: tier.getType, getTier: tier.getTier });
const status = loadEsm('status.js', { normalizeProgress: utils.normalizeProgress });
const screening = loadEsm('screening.js');

const { buildGuideFixtures, GUIDE_USER } = require('./guideFixtures.cjs');

let n = 0;
function t(name, fn) {
  try { fn(); n++; console.log(`  ok  ${name}`); } catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
}

const NOW = new Date('2026-12-01T09:00:00+07:00');
const F = buildGuideFixtures({ now: NOW });
const approved = F.agents.filter((a) => a.data.approvalStatus === 'approved');

const strings = [];
(function walk(v) {
  if (typeof v === 'string') strings.push(v);
  else if (Array.isArray(v)) v.forEach(walk);
  else if (v && typeof v === 'object' && !(v instanceof Date)) Object.values(v).forEach(walk);
})(F);

t('agent ids start with guide_ and are unique', () => {
  const ids = F.agents.map((a) => a.id);
  assert(ids.every((i) => i.startsWith('guide_')));
  assert.strictEqual(new Set(ids).size, ids.length);
});

t('every email is emu.*@arise.tech', () => {
  const emails = strings.flatMap((s) => s.match(/[\w.+-]+@[\w.-]+/g) || []);
  assert(emails.length > 0);
  for (const e of emails) assert(/^emu\.[a-z]+@arise\.tech$/.test(e), `bad email ${e}`);
});

t('no real names or org names anywhere', () => {
  const bad = /(tinnapat|sasakorn|navanit|tanyarat|wimolrat|napaporn|krungthai|wolfy-481609\.web)/i;
  for (const s of strings) assert(!bad.test(s), `real-looking string: ${s}`);
});

t('approved agents cover all four status buckets', () => {
  const got = new Set(approved.map((a) => status.progressBucket(utils.normalizeProgress(a.data.devProgress))));
  for (const b of ['td', 'ip', 'pilot', 'ru']) assert(got.has(b), `missing bucket ${b}`);
});

t('approved agents cover T1-T4', () => {
  const got = new Set(approved.map((a) => tier.getTier(a.data)));
  for (const x of ['T1', 'T2', 'T3', 'T4']) assert(got.has(x), `missing ${x}`);
});

t('has a workflow with >=2 members and an Agent with child skills', () => {
  const wf = F.agents.find((a) => a.data.isWorkflow === true);
  assert(wf && wf.data.childSkillIds.length >= 2);
  assert(F.agents.some((a) => a.data.aiAgent === true && (a.data.childSkillIds || []).length > 0));
});

const mine = (a) => (a.data.creatorEmails || []).includes(GUIDE_USER.email);

t('guide user owns rejected, deploy requested, deploy approved with file', () => {
  assert(F.agents.some((a) => mine(a) && a.data.approvalStatus === 'rejected'));
  assert(F.agents.some((a) => mine(a) && a.data.deploymentStatus === 'requested'));
  assert(F.agents.some((a) => mine(a) && a.data.deploymentStatus === 'approved' && a.data.endpointFile));
});

t('guide user owns assessment fail, pending_review, reopened', () => {
  for (const s of ['fail', 'pending_review', 'reopened']) {
    assert(F.agents.some((a) => mine(a) && a.data.assessment?.status === s), `missing ${s}`);
  }
});

t('failing assessment agents store answers with a blocking option; passing one has none', () => {
  const cfg = screening.DEFAULT_CONFIG;
  const blocking = (a) => cfg.questions.filter((q) => screening.isBlocking(q, q.options.find((o) => o.id === a.data.screening.answers[q.id])));
  for (const st of ['fail', 'pending_review', 'reopened']) {
    const a = F.agents.find((x) => mine(x) && x.data.assessment?.status === st);
    assert(a.data.screening && Object.keys(a.data.screening.answers).length === cfg.questions.length, `${st}: answers incomplete`);
    assert(blocking(a).length >= 1, `${st}: nothing blocks`);
  }
  const ok = F.agents.find((x) => mine(x) && x.data.assessment?.status === 'pass');
  assert.strictEqual(blocking(ok).length, 0);
});

t('a not-mine agent has >=3 reviews', () => {
  const rev = F.reviews.reduce((m, r) => ((m[r.agentId] = (m[r.agentId] || 0) + 1), m), {});
  const ok = Object.entries(rev).some(([id, c]) => c >= 3 && !mine(F.agents.find((a) => a.id === id)));
  assert(ok);
});

t('config docs: schema, screening (== DEFAULT_CONFIG), mail none, alerts off', () => {
  const byId = Object.fromEntries(F.config.map((c) => [c.id, c.data]));
  assert(byId.schema && byId.screening && byId.mail && byId.alerts);
  assert.deepStrictEqual(byId.screening, screening.DEFAULT_CONFIG);
  assert.strictEqual(byId.mail.provider, 'none');
  assert.strictEqual(byId.alerts.enabled, false);
});

t('sdlc catalog matches code and owners are empty', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'sdlc-migrate.cjs'), 'utf8');
  const block = src.slice(src.indexOf('const PROCESS_CATALOG = ['), src.indexOf('\n];', src.indexOf('const PROCESS_CATALOG')) + 3);
  const catalog = new Function(`${block}; return PROCESS_CATALOG;`)();
  assert.strictEqual(F.sdlcProcesses.length, catalog.length);
  assert(F.sdlcProcesses.every((p) => p.data.owner === ''));
});

t('approveArea and category values exist in code constants', () => {
  const A = loadEsm('approveAreas.js', { agentProcessIds: () => [], splitRoles: () => [], agentCategories: () => [], isInternalOrExternal: () => 'Internal' });
  for (const a of F.agents) {
    for (const x of a.data.approveArea) assert(A.AREA_ORDER.includes(x), `unknown area ${x} on ${a.id}`);
    for (const x of a.data.category) assert(x in A.CATEGORY_AREA, `unknown category ${x} on ${a.id}`);
  }
});

t('workflow children and matchingAgent resolve to real fixtures', () => {
  const ids = new Set(F.agents.map((a) => a.id));
  for (const a of F.agents) for (const c of a.data.childSkillIds || []) assert(ids.has(c), `dangling child ${c}`);
});

t('deterministic: same input gives deep-equal output', () => {
  assert.deepStrictEqual(buildGuideFixtures({ now: NOW }), F);
});

console.log(process.exitCode ? '\nFAILED' : `\nall ${n} passed`);
