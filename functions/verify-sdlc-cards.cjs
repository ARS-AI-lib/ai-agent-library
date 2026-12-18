// Verifies functions/sdlcProcessCards.json (Task 1 of SDLC suggest).
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
let cards; try { cards = JSON.parse(fs.readFileSync(path.join(__dirname, 'sdlcProcessCards.json'), 'utf8')); } catch (e) { console.log('FAIL: cards file missing/invalid', e.message); process.exit(1); }
const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'sdlcProcessIds.json'), 'utf8'));
const desc = JSON.parse(fs.readFileSync(path.join(__dirname, 'process-descriptions.json'), 'utf8'));
ok(ids.length === 58, 'sdlcProcessIds has 58');
ok(cards.length === 58, `58 cards (got ${cards.length})`);
ok(new Set(cards.map(c => c.id)).size === cards.length, 'ids unique');
const fsIds = new Map(ids.map(p => [p.id, p.name]));
const BAN = ['Nantiphat', 'Warisa', 'Nicha', 'Arnon'];
for (const c of cards) {
  ok(fsIds.has(c.id), `${c.id} exists in Firestore ids`);
  ok(fsIds.get(c.id) === c.name, `${c.id} name matches Firestore`);
  ok(typeof c.card === 'string' && c.card.length > 0, `${c.id} card non-empty`);
  ok(c.card.length <= 900, `${c.id} card <= 900 (${c.card.length})`);
  ok(c.source === 'pdf' || c.source === 'workshop', `${c.id} source valid`);
  if (c.source === 'pdf') ok(c.card.length >= 300, `${c.id} pdf card >= 300 (${c.card.length})`);
  if (c.source === 'workshop') ok(c.card.length >= 100, `${c.id} workshop card >= 100`);
  ok(/^\d+\.\d+[A-Za-z]?$/.test(c.id) ? c.source === 'pdf' : c.source === 'workshop', `${c.id} source matches id kind`);
  ok(Object.prototype.hasOwnProperty.call(desc, c.id) || Object.prototype.hasOwnProperty.call(desc, c.name) || c.source === 'pdf', `${c.id} known in descriptions`);
  for (const b of BAN) ok(!c.card.includes(b), `${c.id} has no person name ${b}`);
}
for (const p of ids) ok(cards.some(c => c.id === p.id), `card for ${p.id}`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
