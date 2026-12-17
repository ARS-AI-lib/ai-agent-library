// Guard the endpoint file naming standard (2026-12-18).   node functions/verify-endpoint-file-name.cjs
const N = require('./endpointFileName');
const R = require('./endpointFileRules');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };
const name = (agentId, agentName, ext = 'zip') => N.standardFileName({ agentId, agentName, ext });

eq(name('jNc2veSeeiBKqpXe8hDz', '[Talent-Capybara] impact-analysis'), 'jnc_e8hdz_talent-capybara-impact-analysis.zip', 'new id + brackets');
eq(name('agent_0102', '1. knowledge selector'), 'age_t0102_1-knowledge-selector.zip', 'legacy agent_ id loses the underscore before slicing');
eq(name('agent_0103', '1.identity.md', 'md'), 'age_t0103_1-identity.md', 'trailing .md of the name is dropped');
eq(name('agent_0093', 'นส. รับรองหักเงินเดือนนำส่ง'), 'age_t0093.zip', 'Thai-only name → id part only');
eq(name('agent_0096', 'AIPhbt - Document Extraction - สัญญาจ้าง'), 'age_t0096_aiphbt-document-extraction.zip', 'Thai part cut, English kept');
eq(name('abc123', 'X'), 'abc_bc123_x.zip', 'short id (6 chars): first 3 and last 5 simply overlap');
eq(name('ABCDEFGHIJ', 'Name'), 'abc_fghij_name.zip', 'id is lowercased');
eq(name('abcdefghij', 'a'.repeat(300)).length <= 3 + 1 + 5 + 1 + 80 + 4, true, 'slug capped at 80 chars');
eq(name('abcdefghij', '  &&  Hello,   World!!  '), 'abc_fghij_hello-world.zip', 'spaces and punctuation collapse to one -');
eq(name('abcdefghij', undefined), 'abc_fghij.zip', 'missing name');
eq(name('abcdefghij', 'x', 'MD'), 'abc_fghij_x.md', 'extension lowercased');

// type + allowed extensions
eq(N.isSkillItem({ aiAgent: false, skillMd: true }), true, 'Skill = aiAgent false + skillMd true');
eq([N.isSkillItem({ aiAgent: true, skillMd: false }), N.isSkillItem({ aiAgent: true, skillMd: true }), N.isSkillItem({})], [false, false, false], 'Agent / Agent+Skill-doc / empty are not Skill');
eq(N.allowedExtFor({ aiAgent: false, skillMd: true }), ['zip', 'md'], 'Skill accepts zip + md only');
eq(N.allowedExtFor({ isWorkflow: true }), ['zip', 'md'], 'Workflow accepts zip + md only');
eq(N.allowedExtFor({ aiAgent: true }), ['zip', 'md', 'txt', 'pdf', 'csv'], 'Agent keeps the five types');

// checkUploadFile with a per-type allowlist
const buf = Buffer.from('%PDF-1.4 hello');
eq(R.checkUploadFile({ filename: 'a.pdf', buf, allowedExt: ['zip', 'md'] })?.message.includes('.pdf'), true, 'Skill upload of .pdf is refused and the message names the type');
eq(R.checkUploadFile({ filename: 'a.pdf', buf }), null, 'without a per-type list the old behaviour is unchanged');
eq(R.checkUploadFile({ filename: 'a.md', buf: Buffer.from('# hi'), allowedExt: ['zip', 'md'] }), null, 'Skill .md is fine');

// ── planRename (Task 4): existing files get the standard display name; storagePath is never part of the plan
const ag = (id, name, file, extra = {}) => ({ id, agentName: name, endpointFile: file, ...extra });
eq(N.planRename(ag('jNc2veSeeiBKqpXe8hDz', '[Talent-Capybara] impact-analysis', { name: 'impact-analysis-skills-main.zip', storagePath: 'x/y' })), { from: 'impact-analysis-skills-main.zip', to: 'jnc_e8hdz_talent-capybara-impact-analysis.zip' }, 'planRename: old name → standard name');
eq(N.planRename(ag('jNc2veSeeiBKqpXe8hDz', '[Talent-Capybara] impact-analysis', { name: 'jnc_e8hdz_talent-capybara-impact-analysis.zip', storagePath: 'x/y' })), null, 'planRename: already standard → null (idempotent)');
eq(N.planRename(ag('a1', 'X', null)), null, 'planRename: no file → null');
eq(N.planRename(ag('a1', 'X', { name: '', storagePath: 'p' })), null, 'planRename: file without a name → null (nothing to rename)');
eq(N.planRename(ag('abcdefghij', 'X', { name: 'a.pdf', storagePath: 'p' }, { aiAgent: false, skillMd: true })).to, 'abc_fghij_x.pdf', 'planRename keeps the real extension even if a Skill has a legacy .pdf');
eq(Object.keys(N.planRename(ag('abcdefghij', 'X', { name: 'a.zip', storagePath: 'p' }))).sort(), ['from', 'to'], 'planRename result has only from/to — storagePath is never in the plan');
const many = Array.from({ length: 401 }, (_, i) => ag(`agent_${String(i).padStart(4, '0')}`, `Same Name`, { name: 'f.zip', storagePath: 'p' }));
eq(new Set(many.map((a) => N.planRename(a).to)).size, 401, 'planRename: 401 items with the SAME Library name still get 401 distinct file names');

// ── planRenameForNewName: an approved Library rename carries the file name along
const stdOld = N.standardFileName({ agentId: 'abcdefghij', agentName: 'Old Name', ext: 'zip' });
eq(N.planRenameForNewName({ endpointFile: { name: stdOld, storagePath: 'p' } }, 'abcdefghij', 'New Name'), { from: stdOld, to: 'abc_fghij_new-name.zip' }, 'rename approved: the file follows the new Library name');
eq(N.planRenameForNewName({ endpointFile: { name: stdOld, storagePath: 'p' } }, 'abcdefghij', 'Old Name (ชื่อไทย)'), null, 'rename that only adds Thai text: file name unchanged → null');
eq(N.planRenameForNewName({}, 'abcdefghij', 'New Name'), null, 'rename of an item without a file → null');
eq(N.planRenameForNewName({ endpointFile: { name: 'whatever.zip', storagePath: 'p' } }, 'abcdefghij', 'New Name').to, 'abc_fghij_new-name.zip', 'an old non-standard file name is normalised at the same time');

// ── client mirror (src/lib/endpointFileName.js) must agree with the server rule
const fs = require('fs'); const path = require('path');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
let C = null;
try { C = loadEsm('endpointFileName.js'); } catch (e) { console.log('  (client mirror not loadable:', e.message, ')'); }
const SAMPLES = [
  ['jNc2veSeeiBKqpXe8hDz', '[Talent-Capybara] impact-analysis', 'zip'], ['agent_0102', '1. knowledge selector', 'md'],
  ['agent_0103', '1.identity.md', 'md'], ['agent_0093', 'นส. รับรองหักเงินเดือนนำส่ง', 'zip'],
  ['agent_0096', 'AIPhbt - Document Extraction - สัญญาจ้าง', 'zip'], ['abc123', 'X', 'zip'], ['ABCDEFGHIJ', 'Name', 'ZIP'],
  ['abcdefghij', 'a'.repeat(300), 'zip'], ['abcdefghij', '  &&  Hello,   World!!  ', 'md'], ['abcdefghij', undefined, 'zip'],
  ['xyz987654321', 'Meeting Summarizer (v2).zip', 'zip'], ['id-with-dash_9', 'Café déjà vu', 'zip'],
];
eq(C ? SAMPLES.map(([agentId, agentName, ext]) => C.standardFileName({ agentId, agentName, ext })) : null, SAMPLES.map(([agentId, agentName, ext]) => N.standardFileName({ agentId, agentName, ext })), 'client standardFileName == server on 12 samples');
const TYPES = [{ aiAgent: false, skillMd: true }, { isWorkflow: true }, { aiAgent: true }, { aiAgent: true, skillMd: true }, {}];
eq(C ? TYPES.map((t) => C.allowedExtFor(t)) : null, TYPES.map((t) => N.allowedExtFor(t)), 'client allowedExtFor == server on 5 item shapes');
eq(C ? [C.acceptAttrFor({ aiAgent: false, skillMd: true }), C.acceptAttrFor({ aiAgent: true })] : null, ['.zip,.md', '.zip,.md,.txt,.pdf,.csv'], 'file picker accept attribute per type');
eq(C ? /\.zip.*\.md/.test(C.fileHint({ aiAgent: false, skillMd: true })) && /SKILL\.md/.test(C.fileHint({ aiAgent: false, skillMd: true })) && !/\.pdf/.test(C.fileHint({ aiAgent: false, skillMd: true })) : null, true, 'Skill hint names .zip/.md and SKILL.md, not .pdf');
eq(C ? /\.pdf/.test(C.fileHint({ aiAgent: true })) : null, true, 'Agent hint lists the wider set');

console.log(fails ? `\n${fails} FAILED` : '\n✓ all endpoint-file-name cases pass');
process.exit(fails ? 1 : 0);
