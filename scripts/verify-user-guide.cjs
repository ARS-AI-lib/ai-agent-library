// Guards for the user guide (2026-12-01).
//   node scripts/verify-user-guide.cjs --manifest   screenshots + callouts
//   node scripts/verify-user-guide.cjs --page       public/guide-static/index.html against the code
//   node scripts/verify-user-guide.cjs --menu       the in-app menu entry and the Glossary merge
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const GUIDE = path.join(ROOT, 'docs', 'user-guide');
const OUT = path.join(ROOT, 'public', 'guide-static');
const IMG = path.join(OUT, 'img');
const SRC = path.join(ROOT, 'src');

function loadEsm(file, injected = {}) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...names, `${code}\n;return { ${[...new Set(decls)].join(', ')} };`)(...names.map((n) => injected[n]));
}

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log(`  ok  ${name}`); } catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
}

const modes = process.argv.slice(2);

if (modes.includes('--manifest')) {
  const manifest = JSON.parse(fs.readFileSync(path.join(GUIDE, 'shots.json'), 'utf8'));
  t('every shot has its image file', () => {
    for (const s of manifest) assert(fs.existsSync(path.join(OUT, s.file)), `missing ${s.file}`);
  });
  t('callout coordinates are percentages inside the image', () => {
    for (const s of manifest) for (const c of s.callouts) {
      assert(c.x >= 0 && c.x <= 100 && c.y >= 0 && c.y <= 100, `${s.id} #${c.n} at ${c.x},${c.y}`);
      assert(c.text && c.text.trim(), `${s.id} #${c.n} has no text`);
    }
  });
  t('callout numbers run 1..k per image', () => {
    for (const s of manifest) s.callouts.forEach((c, i) => assert.strictEqual(c.n, i + 1, `${s.id} numbering`));
  });
  t('sections 1-10 each have at least one shot', () => {
    const got = new Set(manifest.map((s) => s.section));
    for (let i = 1; i <= 10; i++) assert(got.has(i), `no shot for section ${i}`);
  });
  t('no stray images and total size under 12 MB', () => {
    const files = fs.readdirSync(IMG);
    const used = new Set(manifest.map((s) => path.basename(s.file)));
    for (const f of files) assert(used.has(f), `stray image ${f}`);
    const total = files.reduce((n, f) => n + fs.statSync(path.join(IMG, f)).size, 0);
    assert(total < 12 * 1024 * 1024, `images are ${(total / 1048576).toFixed(1)} MB`);
  });
}

if (modes.includes('--page')) {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const html = read('public/guide-static/index.html');
  const manifest = JSON.parse(read('docs/user-guide/shots.json'));
  const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');

  t('title and every section exist', () => {
    assert(html.includes('<title>AI Agent Library User Guide</title>'));
    for (const id of ['start', 'screen', 'find', 'detail', 'alpha', 'register', 'track', 'progress', 'endpoint-version', 'reassess', 'faq', 'glossary']) assert(html.includes(`id="${id}"`), `section ${id}`);
  });
  t('images are exactly the manifest', () => {
    const srcs = [...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]).sort();
    assert.deepStrictEqual(srcs, manifest.map((s) => s.file).sort());
  });
  t('no real names or addresses anywhere in the page or images list', () => {
    const bad = /(tinnapat|sasakorn|navanit|tanyarat|wimolrat|napaporn|krungthai)/i;
    assert(!bad.test(html), 'real-looking name in page');
    const emails = html.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
    for (const e of emails) assert(/^emu\.[a-z]+@arise\.tech$/.test(e), `unexpected address ${e}`);
  });
  t('numbers in the text match the code', () => {
    const ef = loadEsm('lib/endpointFiles.js');
    assert(text.includes(`${ef.MAX_UPLOAD_BYTES / 1048576} MB`), 'upload limit');
    for (const ext of ef.ALLOWED_EXT) assert(html.includes(`.${ext}`), `extension .${ext}`);
    const pre = read('src/components/PreRegModal.jsx');
    const min = Number(pre.match(/const MIN_DETAIL_LEN = (\d+)/)[1]);
    assert(text.includes(`อย่างน้อย ${min} ตัวอักษร`), 'Description/Business Value minimum');
    const dup = read('src/lib/dupBlock.js');
    const justify = Number(dup.match(/JUSTIFY_OVERLAP = (\d+)/)[1]);
    const minJ = Number(dup.match(/MIN_JUSTIFICATION = (\d+)/)[1]);
    assert(text.includes(`${justify}% ขึ้นไป`) && text.includes(`อย่างน้อย ${minJ} ตัวอักษร`), 'overlap reason rule');
    assert(/clear_duplicate is >= (\d+)/.test(dup) && text.includes(`${dup.match(/clear_duplicate is >= (\d+)/)[1]}% ขึ้นไป`), 'hard block threshold');
    const same = Number(dup.match(/SAME_TEAM_OVERLAP = (\d+)/)[1]);
    assert(text.includes(`ความมั่นใจ ${same}% ขึ้นไป`) && text.includes('เวอร์ชันใหม่ของรายการเดิม'), 'same-team versioning rule');
    const ev = read('functions/assessmentBackfillRules.js');
    const files = ev.match(/EVIDENCE_MAX_FILES = (\d+)/)[1];
    const mb = Number(ev.match(/EVIDENCE_MAX_BYTES = (\d+) \* 1024 \* 1024/)[1]);
    assert(text.includes(`${files} ไฟล์`) && text.includes(`${mb} MB`), 'evidence limits');
    assert(/text\.length < (\d+)/.test(ev) && text.includes(`อย่างน้อย ${ev.match(/text\.length < (\d+)/)[1]} ตัวอักษร`), 're-assessment explanation minimum');
    const cfg = loadEsm('lib/screening.js').DEFAULT_CONFIG;
    assert(text.includes(`Low 0–${cfg.thresholds.md - 1}`) || html.includes(`Low 0–${cfg.thresholds.md - 1}`), 'Low band');
    assert(text.includes(`${cfg.thresholds.md}–${cfg.thresholds.hi - 1}`), 'Medium band');
    assert(text.includes(`${cfg.thresholds.hi} ขึ้นไป`), 'High band');
    const subs = read('src/lib/mySubmissions.js');
    assert(/ถึง (\d+)%/.test(subs) && text.includes(`ถึง ${subs.match(/ถึง (\d+)%/)[1]}%`), 'deploy request progress');
  });
  t('endpoint retention wording matches the prune rule (current + 1 previous)', () => {
    const fn = read('functions/index.js');
    assert(/where\('version', '<', currentVersion - 1\)/.test(fn), 'prune rule changed: update the guide wording');
    assert(text.includes('ก่อนหน้า 1 เวอร์ชัน'), 'guide must say current + 1 previous');
    assert(!/ก่อนหน้า 2 เวอร์ชัน/.test(text), 'guide still claims 2 previous versions');
  });
  t('attach-file wording admits approvers/staff/admin, not only creators', () => {
    const ef = read('src/lib/endpointFiles.js');
    assert(/!isApproverRole\(role\) && role !== 'staff'/.test(ef) && /if \(isAdmin\) return true/.test(ef), 'canAttachFileTo changed: update the guide wording');
    assert(/approver\/staff/.test(text) && /admin/.test(text.slice(text.indexOf('Manage Endpoint File'))), 'guide must mention who else sees the menu');
  });
  t('MCP section numbers match the server rules (token days, max tokens, link minutes, idle grant days)', () => {
    const T = require(path.join(ROOT, 'functions', 'skillsMcp', 'tokenRules'));
    const I = require(path.join(ROOT, 'functions', 'skillsMcp', 'installRules'));
    const O = require(path.join(ROOT, 'functions', 'skillsMcp', 'oauthRules'));
    const sec = html.slice(html.indexOf('id="install-mcp"'), html.indexOf('id="reassess"')).replace(/<[^>]+>/g, ' ');
    assert(sec.includes(`อายุ ${T.TOKEN_DAYS} วัน`), `token lifetime should read ${T.TOKEN_DAYS} days`);
    assert(sec.includes(`สูงสุด ${T.MAX_ACTIVE_TOKENS} อัน`), `max tokens should read ${T.MAX_ACTIVE_TOKENS}`);
    assert(sec.includes(`อายุ ${I.DOWNLOAD_TTL_MS / 60000} นาที`), `download link should read ${I.DOWNLOAD_TTL_MS / 60000} minutes`);
    assert(sec.includes(`เกิน ${Math.round(O.GRANT_IDLE_MS / 864e5)} วัน`), 'idle grant days');
  });
  t('footer names the photographed code version from the runbook', () => {
    const hash = read('docs/user-guide/RUNBOOK.md').match(/photographed: `([0-9a-f]{7})`/)[1];
    assert(html.includes(`<code>${hash}</code>`), `footer lacks ${hash}`);
  });
}

if (modes.includes('--menu')) {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  t('src/lib/guide.js exports GUIDE_URL pointing at the in-app /guide route', () => {
    const g = read('src/lib/guide.js');
    assert(/export const GUIDE_URL = '\/guide'/.test(g), "GUIDE_URL must be the in-app route '/guide' (same origin, behind sign-in)");
  });
  t('Nav menu offers User Guide and no longer offers Glossary', () => {
    const nav = read('src/components/Nav.jsx');
    assert(nav.includes('label="User Guide"'), 'no User Guide item');
    assert(!/Glossary/.test(nav), 'Nav still mentions Glossary');
    assert(nav.includes('GUIDE_URL'), 'Nav does not use GUIDE_URL');
  });
  t('/guide route requires sign-in and frames the static guide', () => {
    const main = read('src/main.jsx');
    assert(/path === '\/guide' \? GuidePage/.test(main), "main.jsx does not route '/guide' to GuidePage");
    const g = read('src/components/GuidePage.jsx');
    assert(/useAuth\(\)/.test(g) && /signIn/.test(g), 'GuidePage must force sign-in');
    assert(g.includes('/guide-static/index.html') && /<iframe/.test(g), 'GuidePage must frame /guide-static/index.html');
  });
  t('guide page is a standalone document (doctype, viewport, lang)', () => {
    const h = read('public/guide-static/index.html');
    assert(/^<!doctype html>/i.test(h) && /<meta name="viewport"/.test(h) && /<html lang="th">/.test(h));
  });
  t('GlossaryModal and its state are gone from src', () => {
    assert(!fs.existsSync(path.join(SRC, 'components', 'GlossaryModal.jsx')), 'GlossaryModal.jsx still exists');
    for (const f of ['App.jsx', 'components/Nav.jsx', 'styles/v7.css']) assert(!/GlossaryModal|showGlossary|onOpenGlossary|v7-gloss/.test(read(`src/${f}`)), `${f} still references the glossary panel`);
  });
  t('every glossary term appears in the guide page', () => {
    const { GLOSSARY } = loadEsm('lib/glossary.js');
    const html = read('public/guide-static/index.html');
    const sec = html.slice(html.indexOf('id="glossary"'));
    for (const g of GLOSSARY) assert(sec.includes(g.k.replace(/&/g, '&amp;')), `missing term ${g.k}`);
  });
}

console.log(process.exitCode ? '\nFAILED' : `\nall ${passed} passed`);
