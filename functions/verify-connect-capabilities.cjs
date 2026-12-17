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

const { CAPABILITIES, setupCommandOAuth, TOOLS, OAUTH_TOOLS, OAUTH_STEPS, ENTERPRISE_CONNECTOR_NAME } = loadEsm('mcpConnect.js');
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
ok(upd.includes('.ailib.json'), 'update explains the .ailib.json check');
ok(!!by.install && by.install.how.join(' ').includes('~/.claude/skills/'), 'install mentions Claude Code folder');

// OAuth setup (2026-12-12): URL only, no token anywhere
const U = 'https://lib.test/mcp';
ok(typeof setupCommandOAuth === 'function', 'setupCommandOAuth exists');
if (typeof setupCommandOAuth === 'function') {
  ok(setupCommandOAuth('claude-code', U) === `claude mcp add --transport http ai-lib ${U} --scope user`, 'claude-code OAuth command');
  for (const t of TOOLS) {
    const c = setupCommandOAuth(t.key, U);
    ok(c.includes(U), `${t.key}: OAuth setup shows the URL`);
    ok(!/Bearer|<YOUR_TOKEN>|ailib_/.test(c), `${t.key}: OAuth setup has no token`);
  }
}

// Claude Enterprise tab (2026-12-17): admin-provided connector, no URL/token to paste
ok(OAUTH_TOOLS[0].key === 'claude-enterprise' && OAUTH_TOOLS.length === TOOLS.length + 1, 'OAuth tabs start with Claude Enterprise');
ok(!TOOLS.some((t) => t.key === 'claude-enterprise'), 'token tabs do not offer Claude Enterprise');
ok(setupCommandOAuth('claude-enterprise', U) === ENTERPRISE_CONNECTOR_NAME, 'enterprise shows the connector name');
ok(setupCommandOAuth('claude-enterprise', U).length > 0 && OAUTH_STEPS['claude-enterprise'].steps.some((x) => x.copy), 'enterprise has a copy step for the connector name');
for (const t of OAUTH_TOOLS) ok(OAUTH_STEPS[t.key]?.steps?.length >= 2 && OAUTH_STEPS[t.key].steps.some((x) => x.copy), `${t.key}: has steps with a copy box`);

console.log(fails ? `FAIL ${fails}/${n}` : `PASS ${n}/${n}`);
process.exit(fails ? 1 : 0);
