// Guard "Sort -> Rating" (2026-12-17).   node functions/verify-sort-rating.cjs
const fs = require('fs');
const path = require('path');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const { compareByRating } = loadEsm('agentStats.js');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '\u2713' : '\u2717'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };

// r1..r5 = star counts
const st = (r1, r2, r3, r4, r5) => ({ r1, r2, r3, r4, r5 });
const sort = (list) => [...list].sort((x, y) => compareByRating(x.s, y.s)).map((x) => x.id);
const none = {};
eq(sort([{ id: 'unrated', s: none }, { id: 'four', s: st(0, 0, 0, 1, 0) }, { id: 'five', s: st(0, 0, 0, 0, 1) }]), ['five', 'four', 'unrated'], 'higher average first, unrated last');
eq(sort([{ id: 'one5', s: st(0, 0, 0, 0, 1) }, { id: 'three5', s: st(0, 0, 0, 0, 3) }]), ['three5', 'one5'], 'same average: more reviews first');
eq(sort([{ id: 'b', s: st(0, 0, 0, 4, 6) }, { id: 'a', s: st(0, 0, 0, 7, 3) }]), ['b', 'a'], 'unrounded mean decides (4.6 vs 4.3)');
eq(sort([{ id: 'x', s: undefined }, { id: 'y', s: st(1, 0, 0, 0, 0) }]), ['y', 'x'], 'a 1-star item still ranks above an unrated one');
eq(compareByRating(undefined, undefined), 0, 'two unrated items tie');
console.log(fails ? `\n${fails} FAILED` : '\n\u2713 all sort-rating cases pass');
process.exit(fails ? 1 : 0);
