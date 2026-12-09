// Guard the "What you can do" content on the Connect page (2026-12-09).
//   node functions/verify-connect-capabilities.cjs
const fs = require('fs');
const path = require('path');

function loadEsm(file) {
  const code = fs
    .readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}

let n = 0, fails = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL', msg); } };

const { CAPABILITIES } = loadEsm('mcpConnect.js');
ok(Array.isArray(CAPABILITIES), 'CAPABILITIES is an array');
const caps = CAPABILITIES || [];
ok(JSON.stringify(caps.map((c) => c.key)) === JSON.stringify(['search', 'details', 'install', 'update']), 'keys in order');
ok(new Set(caps.map((c) => c.key)).size === caps.length, 'keys unique');
for (const c of caps) {
  ok(/^[\x20-\x7e]+$/.test(c.label || ''), `${c.key}: label is English`);
  ok(!!c.summary && !!c.prompt, `${c.key}: summary and prompt non-empty`);
  ok(Array.isArray(c.how) && c.how.length >= 1, `${c.key}: has how text`);
  ok(!(c.how || []).join(' ').includes('~/.codex'), `${c.key}: no unverified Codex folder`);
}
const by = Object.fromEntries(caps.map((c) => [c.key, c]));
const upd = by.update ? `${by.update.summary} ${by.update.how.join(' ')}` : '';
ok(upd.includes('ติดตั้งซ้ำ'), 'update says install again');
ok(!upd.includes('check_updates'), 'update does not promise check_updates');
ok(!!by.install && by.install.how.join(' ').includes('~/.claude/skills/'), 'install mentions Claude Code folder');

console.log(fails ? `FAIL ${fails}/${n}` : `PASS ${n}/${n}`);
process.exit(fails ? 1 : 0);
