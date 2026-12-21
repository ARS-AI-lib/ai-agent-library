// Builds the installable skill skills/sdlc-process-classifier (2026-12-21) from the SAME sources the Library uses:
//   functions/sdlcProcessCards.json  (process knowledge cards)   functions/sdlcProcessIds.json (id · name · stage)
//   functions/sdlcWorkTypes.js       (work types)                Firestore sdlcUseCases        (use cases, read-only, ADC)
// Writes references/processes.md + references/work-types.md, zips the folder to skills/dist/sdlc-process-classifier.zip and
// checks the zip with the Library's own package check (inspectSkillPackage), so it installs through the MCP server too.
//   node scripts/build-sdlc-skill.cjs [--db ai-agent-lib]      Re-run when the process cards or use cases change.
const fs = require('fs');
const path = require('path');
// functions/ owns the dependencies (fflate, firebase-admin); resolve them from there whatever the cwd is.
const fReq = require('module').createRequire(path.join(__dirname, '..', 'functions', 'index.js'));
const { zipSync } = fReq('fflate');
const { initializeApp, applicationDefault } = fReq('firebase-admin/app');
const { getFirestore } = fReq('firebase-admin/firestore');
const { inspectSkillPackage } = require('../functions/skillsMcp/installRules');
const { WORK_TYPE_GROUPS } = require('../functions/sdlcWorkTypes');

const ROOT = path.join(__dirname, '..', 'skills', 'sdlc-process-classifier');
const OUT = path.join(__dirname, '..', 'skills', 'dist', 'sdlc-process-classifier.zip');
const dbArg = process.argv.indexOf('--db');
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'wolfy-481609' }), dbArg > 0 ? process.argv[dbArg + 1] : 'ai-agent-lib');

(async () => {
  const cards = require('../functions/sdlcProcessCards.json');
  const ids = require('../functions/sdlcProcessIds.json');
  const stageOf = new Map(ids.map((p) => [p.id, p.stage]));
  const nameOf = new Map(ids.map((p) => [p.id, p.name]));
  const ucSnap = await db.collection('sdlcUseCases').get();
  const ucBy = new Map();
  ucSnap.docs.forEach((d) => { const x = d.data(); if (!x.processId || !x.name) return; const l = ucBy.get(String(x.processId)) || []; if (!l.includes(x.name)) l.push(x.name); ucBy.set(String(x.processId), l); });

  // numbered processes first (by number), then the name-keyed ones alphabetically
  const num = (id) => (/^\d/.test(id) ? id.split('.').map((n) => n.padStart(4, '0')).join('.') : null);
  const sorted = [...cards].sort((a, b) => { const x = num(a.id), y = num(b.id); if (x && y) return x < y ? -1 : 1; if (x) return -1; if (y) return 1; return a.id < b.id ? -1 : 1; });
  const lines = ['# The 58 SDLC processes', '',
    'Process id → name · stage, what the process is, and the use cases that belong to it. Answer only with ids and use cases listed here.',
    'Numbered ids (e.g. `10.1`) are written as the id; the processes without a number use their name as the id.', ''];
  let stage = null;
  for (const c of sorted) {
    const st = stageOf.get(c.id) || '-';
    lines.push(`## ${c.id}${/^\d/.test(c.id) ? ` ${nameOf.get(c.id) || c.name}` : ''} · ${st}`, '', c.card.trim(), '');
    const ucs = ucBy.get(c.id) || [];
    lines.push(ucs.length ? `**Use cases:** ${ucs.join(' | ')}` : '**Use cases:** none listed', '');
    stage = st;
  }
  fs.mkdirSync(path.join(ROOT, 'references'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'references', 'processes.md'), lines.join('\n'));

  const wt = ['# Work types for "not in SDLC" answers', '', 'Use exactly one of these. If nothing fits, use `Other`.', ''];
  WORK_TYPE_GROUPS.forEach((g) => { wt.push(`## ${g.group}`, '', g.items.map((i) => `- ${i}`).join('\n'), ''); });
  wt.push('## Other', '', '- Other — anything that is neither software delivery nor one of the types above (e.g. contact-centre operations).', '');
  fs.writeFileSync(path.join(ROOT, 'references', 'work-types.md'), wt.join('\n'));

  // zip: the folder sits at the zip root so `unzip -d ~/.claude/skills` gives ~/.claude/skills/sdlc-process-classifier/SKILL.md
  const files = {};
  const walk = (dir, rel) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name); const r = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(p, r); else files[r] = fs.readFileSync(p);
  });
  walk(ROOT, 'sdlc-process-classifier');
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, Buffer.from(zipSync(files)));

  const pkg = inspectSkillPackage(fs.readFileSync(OUT), 'zip');
  console.log(`processes ${sorted.length} · use-case lists ${[...ucBy.values()].filter((l) => l.length).length} · zip ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
  console.log('Library package check:', pkg.ok ? `OK · installs as "${pkg.name}" · ${pkg.files.length} files` : `NOT OK: ${pkg.reason}`);
  if (!pkg.ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
