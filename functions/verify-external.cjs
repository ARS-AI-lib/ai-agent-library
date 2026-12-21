#!/usr/bin/env node
// External-skill rule: client module (src/lib/external.js) and server module (functions/externalRules.js)
// must behave identically. Offline.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const C = loadEsm('external.js');
const S = require('./externalRules');

let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`✓ ${name}`); } catch (e) { bad += 1; console.log(`✗ ${name} — ${e.message.split('\n')[0]}`); } };

const ext = (id) => ({ id, externalSource: true });
const int = (id) => ({ id, externalSource: false });
const plain = (id) => ({ id });
const mixed = [int('a'), ext('b'), plain('c'), ext('d'), { id: 'e', externalSource: 'true' }];

for (const [label, M] of [['client', C], ['server', S]]) {
  t(`${label}: isExternal true only for boolean true`, () => {
    assert.strictEqual(M.isExternal(ext('x')), true);
    assert.strictEqual(M.isExternal({ externalSource: 'true' }), false);
    assert.strictEqual(M.isExternal({}), false);
    assert.strictEqual(M.isExternal(int('x')), false);
    assert.strictEqual(M.isExternal(null), false);
    assert.strictEqual(M.isExternal(undefined), false);
  });
  t(`${label}: countable OFF drops external, ON returns same array`, () => {
    assert.deepStrictEqual(M.countable(mixed, false).map((a) => a.id), ['a', 'c', 'e']);
    assert.strictEqual(M.countable(mixed, true), mixed);
    assert.deepStrictEqual(M.countable(null, false), []);
    assert.deepStrictEqual(M.countable(undefined, true), []);
    assert.deepStrictEqual(M.countable({}, true), []);
  });
  t(`${label}: splitCount`, () => {
    assert.deepStrictEqual(M.splitCount(mixed), { internal: 3, external: 2 });
    assert.deepStrictEqual(M.splitCount([]), { internal: 0, external: 0 });
    assert.deepStrictEqual(M.splitCount(null), { internal: 0, external: 0 });
  });
  t(`${label}: sourceLabel`, () => {
    assert.strictEqual(M.sourceLabel(ext('x')), 'External');
    assert.strictEqual(M.sourceLabel(int('x')), 'Internal');
    assert.strictEqual(M.sourceLabel(null), 'Internal');
  });
  t(`${label}: filterRowsByAgent (Map and object, unknown/no id kept)`, () => {
    const rows = [{ agentId: 'a' }, { agentId: 'b' }, { agentId: 'gone' }, { note: 'no id' }];
    const map = new Map([['a', int('a')], ['b', ext('b')]]);
    const obj = { a: int('a'), b: ext('b') };
    assert.deepStrictEqual(M.filterRowsByAgent(rows, map, false).map((r) => r.agentId), ['a', 'gone', undefined]);
    assert.deepStrictEqual(M.filterRowsByAgent(rows, obj, false).map((r) => r.agentId), ['a', 'gone', undefined]);
    assert.strictEqual(M.filterRowsByAgent(rows, map, true).length, 4);
    assert.deepStrictEqual(M.filterRowsByAgent(null, map, false), []);
  });
}

t('drift: client and server agree on every export', () => {
  const rows = [{ agentId: 'a' }, { agentId: 'b' }, { agentId: 'z' }, {}];
  const map = new Map([['a', int('a')], ['b', ext('b')]]);
  for (const a of [...mixed, null, undefined, {}]) {
    assert.strictEqual(C.isExternal(a), S.isExternal(a));
    assert.strictEqual(C.sourceLabel(a), S.sourceLabel(a));
  }
  for (const inc of [true, false]) {
    assert.deepStrictEqual(C.countable(mixed, inc), S.countable(mixed, inc));
    assert.deepStrictEqual(C.filterRowsByAgent(rows, map, inc), S.filterRowsByAgent(rows, map, inc));
  }
  assert.deepStrictEqual(C.splitCount(mixed), S.splitCount(mixed));
  for (const k of ['isExternal', 'countable', 'splitCount', 'sourceLabel', 'filterRowsByAgent']) {
    assert.strictEqual(typeof C[k], 'function', `client missing ${k}`);
    assert.strictEqual(typeof S[k], 'function', `server missing ${k}`);
  }
});

if (bad) { console.log(`\n${bad} failed`); process.exit(1); }
console.log('\nall passed');
