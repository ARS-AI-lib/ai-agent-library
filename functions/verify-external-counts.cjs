#!/usr/bin/env node
// Group-header count formatting (client). Offline.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const C = loadEsm('external.js');
let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`✓ ${name}`); } catch (e) { bad += 1; console.log(`✗ ${name} — ${e.message.split('\n')[0]}`); } };
t('18 + 16', () => assert.deepStrictEqual(C.formatGroupCount({ internal: 18, external: 16 }), { main: '18', ext: '16' }));
t('external 0 -> no ext', () => assert.deepStrictEqual(C.formatGroupCount({ internal: 18, external: 0 }), { main: '18', ext: null }));
t('0 + 3', () => assert.deepStrictEqual(C.formatGroupCount({ internal: 0, external: 3 }), { main: '0', ext: '3' }));
t('0 + 0', () => assert.deepStrictEqual(C.formatGroupCount({ internal: 0, external: 0 }), { main: '0', ext: null }));
t('works with splitCount', () => assert.deepStrictEqual(C.formatGroupCount(C.splitCount([{ externalSource: true }, {}, {}])), { main: '2', ext: '1' }));
process.exit(bad ? 1 : 0);
