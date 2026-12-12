// Guard the Usage report's pure helpers (2026-11-10).
//   node functions/verify-usage-page.cjs
//
// Same loader as verify-category-groups.cjs: strip import/export so the SHIPPED
// src/lib/usageReport.js is what gets tested. This module imports nothing.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, injected = {}) {
  const code = fs
    .readFileSync(path.join(SRC, file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const body = `${code}\n;return { ${[...new Set(decls)].join(', ')} };`;
  return new Function(...names, body)(...names.map((n) => injected[n]));
}

const U = loadEsm('usageReport.js');
const { CSV_COLUMNS, CSV_HEADERS, groupUsageRows, INSTALL_TYPES, installationType, installationDetail, withInstallationFields } = U;

let fails = 0;
const eq = (a, b, msg) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) {
    console.log('   got     :', JSON.stringify(a));
    console.log('   expected:', JSON.stringify(b));
    fails++;
  }
};

// 1-2. CSV columns: the old "Project / Task" column became "Installation Type" + "Detail" (2026-12-12)
eq(CSV_COLUMNS, ['agentName', 'owner', 'area', 'category', 'adopterName', 'adopterEmail', 'installationType', 'installationDetail', 'adoptedDate'],
  'CSV_COLUMNS = installation type + detail replace project');
eq(CSV_COLUMNS.includes('source') || CSV_COLUMNS.includes('project'), false, 'raw source / project are not CSV columns any more');

// 3. headers
eq(CSV_HEADERS, ['Agent/Skill Name', 'Owner', 'Area', 'Category', 'Adopter', 'Adopter Email', 'Installation Type', 'Detail', 'Adopted Date'],
  'CSV_HEADERS: Installation Type + Detail');

// Installation type (2026-12-12): derived from the server's `source`
eq(INSTALL_TYPES.map((t) => t.key), ['web', 'portfolio', 'mcp'], 'three installation types, in display order');
eq([{ source: 'Library' }, { source: 'Portfolio' }, { source: 'MCP install' }, {}, { source: 'something new' }].map(installationType),
  ['web', 'portfolio', 'mcp', 'web', 'web'], 'source → type (Library / missing / unknown = web)');
eq([installationDetail({ source: 'Portfolio', project: 'Proj · Task' }), installationDetail({ source: 'Portfolio' }),
  installationDetail({ source: 'MCP install', installCount: 3 }), installationDetail({ source: 'MCP install', installCount: 1 }),
  installationDetail({ source: 'MCP install' }), installationDetail({ source: 'Library', project: 'ignored' })],
  ['Proj · Task', '', '3 installs', '', '', ''], 'detail: Portfolio = project/task, MCP = install count when > 1, web = none');
eq(withInstallationFields({ source: 'MCP install', installCount: 2, agentName: 'X' }),
  { source: 'MCP install', installCount: 2, agentName: 'X', installationType: 'MCP install', installationDetail: '2 installs' },
  'CSV row gets the readable type label + detail');

// 4-7. grouping by agent — one bucket per AGENT ID, label = its name
const rows = [
  { agentId: 'A1', agentName: 'TC Writer', owner: 'Team A', adopterEmail: 'x@arise.tech' },
  { agentId: 'A1', agentName: 'TC Writer', owner: 'Team A', adopterEmail: 'y@arise.tech' },
  { agentId: 'B1', agentName: 'Guardrail', owner: 'Team B', adopterEmail: 'z@arise.tech' },
  { agentId: 'C1', agentName: '', owner: 'Team A', adopterEmail: 'w@arise.tech' },
];
const g = groupUsageRows(rows, 'agent');
eq(g.map((x) => x.label), ['TC Writer', 'Guardrail', '(no name)'],
  'groups sorted by size desc, empty name labeled (no name)');
eq(g[0].rows.map((r) => r.adopterEmail), ['x@arise.tech', 'y@arise.tech'],
  'input order kept inside a group');
eq(g[0].rows.length, 2, 'group row count = badge number');

// 8. 🔴 two DIFFERENT agents that share a name must NOT merge (spec: same agent)
const dup = [
  { agentId: 'P1', agentName: 'Copilot', owner: 'T', adopterEmail: 'a@arise.tech' },
  { agentId: 'P2', agentName: 'Copilot', owner: 'T', adopterEmail: 'b@arise.tech' },
];
const gd = groupUsageRows(dup, 'agent');
eq(gd.length, 2, 'distinct agents sharing a name stay in separate buckets');
eq(gd.every((x) => x.label === 'Copilot'), true, 'both duplicate-name buckets are labeled Copilot');
eq(gd.every((x) => x.rows.length === 1), true, 'each duplicate-name bucket holds only its own adopter');

// 9. two nameless DIFFERENT agents also stay separate (keyed by id, not the label)
eq(groupUsageRows([
  { agentId: 'N1', agentName: '', adopterEmail: 'p@arise.tech' },
  { agentId: 'N2', agentName: '', adopterEmail: 'q@arise.tech' },
], 'agent').length, 2, 'different nameless agents do not collapse into one bucket');

// 10-11. owner grouping + fallback + empty input
eq(groupUsageRows(rows, 'owner').map((x) => x.label), ['Team A', 'Team B'], 'owner grouping works');
eq(groupUsageRows([{ owner: '' }], 'owner')[0].label, '(no owner)', 'owner fallback bucket');
eq(groupUsageRows([], 'agent'), [], 'empty input → []');

if (fails) { console.error(`\n✗ ${fails} case(s) failed`); process.exit(1); }
console.log('\n✓ all usage-page cases pass');
