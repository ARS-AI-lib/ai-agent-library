// Guard the share link + deep-link decision (2026-12-17).   node functions/verify-deep-link.cjs
const fs = require('fs');
const path = require('path');
function loadEsm(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', file), 'utf8').replace(/^\s*import\s[^;]*;\s*$/gm, '').replace(/^export\s+/gm, '');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const { shareUrl, canShare, deepLinkOutcome, SHARE_ORIGIN } = loadEsm('deepLink.js');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got', JSON.stringify(a), '\n  want', JSON.stringify(b)); fails++; } };

eq(SHARE_ORIGIN, 'https://wolfy-ai-library.web.app', 'share origin is the canonical app');
eq(shareUrl('abc123'), 'https://wolfy-ai-library.web.app/?agent=abc123', 'shareUrl builds the deep link');
eq(shareUrl('a b/c'), 'https://wolfy-ai-library.web.app/?agent=a%20b%2Fc', 'shareUrl encodes the id');
eq([canShare({ approvalStatus: 'approved' }), canShare({ approvalStatus: 'pending' }), canShare({ approvalStatus: 'rejected' }), canShare({ approvalStatus: 'approved', archived: true }), canShare(null)], [true, false, false, false, false], 'canShare only for approved, non-archived');
const hit = { id: 'a1' };
eq(deepLinkOutcome({ agent: hit, id: 'a1', view: null, canOpenQueue: false }), 'open', 'outcome open when found');
eq(deepLinkOutcome({ agent: null, id: 'zz', view: null, canOpenQueue: true }), 'queue', 'outcome queue for an approver with an unknown id');
eq(deepLinkOutcome({ agent: null, id: 'zz', view: null, canOpenQueue: false }), 'notfound', 'outcome notfound for a base user with an unknown id');
eq(deepLinkOutcome({ agent: null, id: null, view: null, canOpenQueue: true }), 'none', 'outcome none without params');
eq(deepLinkOutcome({ agent: null, id: null, view: 'pending', canOpenQueue: true }), 'queue', 'view=pending opens the queue for an approver');
eq(deepLinkOutcome({ agent: null, id: null, view: 'pending', canOpenQueue: false }), 'none', 'view=pending for a base user is none');
console.log(fails ? `\n${fails} FAILED` : '\n✓ all deep-link cases pass');
process.exit(fails ? 1 : 0);
