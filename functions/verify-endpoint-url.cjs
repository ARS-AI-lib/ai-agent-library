// Manage Endpoint File → "Use URL" rules (2026-12-02), offline.
//   node functions/verify-endpoint-url.cjs
const { checkEndpointUrl, planUrlSwitch } = require('./endpointFileRules');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? '✓' : '✗'} ${m}`); if (!ok) { console.log('  got     ', JSON.stringify(a)); console.log('  expected', JSON.stringify(b)); fails += 1; } };

const ORIGINS = ['https://wolfy-ai-library.web.app', 'https://wolfy-481609.web.app'];
const ok = (u) => checkEndpointUrl({ url: u, ownOrigins: ORIGINS });

eq(ok('https://gitlab.example.com/x'), { url: 'https://gitlab.example.com/x' }, 'https URL accepted');
eq(ok('gitlab.example.com/x'), { url: 'https://gitlab.example.com/x' }, 'bare host gets https');
eq(ok('  http://a.b/c  ').url, 'http://a.b/c', 'trimmed');
eq(ok('').code, 'invalid-argument', 'empty refused');
eq(ok('javascript:alert(1)').code, 'invalid-argument', 'javascript: refused');
eq(ok('data:text/html,hi').code, 'invalid-argument', 'data: refused');
eq(ok('ftp://x.y/z').code, 'invalid-argument', 'ftp: refused');
eq(ok('https://wolfy-ai-library.web.app/f/agent_1').code, 'invalid-argument', "our own /f/ link refused (that's what Upload is for)");
eq(ok('https://wolfy-ai-library.web.app/?agent=x').url, 'https://wolfy-ai-library.web.app/?agent=x', 'other pages on our host are just URLs');
eq(ok('x'.repeat(3000)).code, 'invalid-argument', 'over 2000 chars refused');

const URLV = { endpoint: 'https://old.example.com/a' };
eq(planUrlSwitch({ agent: URLV, url: 'https://old.example.com/a' }), { noop: true, backfillUrl: null }, 'same URL = no-op');
eq(planUrlSwitch({ agent: URLV, url: 'https://new.example.com/b' }), { noop: false, backfillUrl: 'https://old.example.com/a' }, 'first change of an agent with no history records the old URL as v1');
eq(planUrlSwitch({ agent: { ...URLV, endpointFileVersion: 3 }, url: 'https://new.example.com/b' }), { noop: false, backfillUrl: null }, 'agent that already has versions: nothing to backfill');
eq(planUrlSwitch({ agent: { endpoint: 'https://wolfy-ai-library.web.app/f/a', endpointFile: { storagePath: 'p' } }, url: 'https://n.example.com' }), { noop: false, backfillUrl: null }, 'file endpoint is not a URL to backfill (lazy file v1 handles it)');
eq(planUrlSwitch({ agent: {}, url: 'https://n.example.com' }), { noop: false, backfillUrl: null }, 'no endpoint at all');
console.log(fails ? `\n${fails} failed` : '\n✓ all endpoint-url cases pass');
process.exit(fails ? 1 : 0);
