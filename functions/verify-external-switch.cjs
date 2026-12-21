#!/usr/bin/env node
// Include-External switch helpers (client only). Offline.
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
const boom = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
const fake = (v) => { const m = { v }; return { m, getItem: () => m.v, setItem: (_k, x) => { m.v = x; } }; };

for (const start of [true, false]) {
  t(`chip ON from include=${start}`, () => assert.deepStrictEqual(C.chipToggle({ include: start, restore: null }, true), { include: true, restore: start }));
  t(`chip ON then OFF restores ${start}`, () => {
    const on = C.chipToggle({ include: start, restore: null }, true);
    assert.deepStrictEqual(C.chipToggle(on, false), { include: start, restore: null });
  });
}
t('chip OFF with restore null -> false', () => assert.deepStrictEqual(C.chipToggle({ include: true, restore: null }, false), { include: false, restore: null }));
t('readStored throwing storage -> false', () => assert.strictEqual(C.readStored(boom), false));
t('readStored garbage -> false', () => assert.strictEqual(C.readStored(fake('yes')), false));
t('readStored null -> false', () => assert.strictEqual(C.readStored(fake(null)), false));
t('readStored 1 -> true', () => assert.strictEqual(C.readStored(fake('1')), true));
t('readStored 0 -> false', () => assert.strictEqual(C.readStored(fake('0')), false));
t('writeStored throwing does not throw', () => C.writeStored(true, boom));
t('writeStored writes 1/0', () => { const s = fake(null); C.writeStored(true, s); assert.strictEqual(s.m.v, '1'); C.writeStored(false, s); assert.strictEqual(s.m.v, '0'); });
t('no storage available does not throw', () => { C.writeStored(true, undefined); C.readStored(undefined); });
for (const start of [true, false]) t(`sequence include=${start}: chip on then off ends at ${start}`, () => {
  let st = { include: start, restore: null };
  st = C.chipToggle(st, true); assert.strictEqual(st.include, true);
  st = C.chipToggle(st, false); assert.strictEqual(st.include, start);
});
if (bad) { console.log(`\n${bad} failed`); process.exit(1); }
console.log('\nall passed');
