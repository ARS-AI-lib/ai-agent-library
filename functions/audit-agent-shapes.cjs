/** READ-ONLY. Field types/sizes across /agents, and which workflow links share a package.
 *  node functions/audit-agent-shapes.cjs [--db ai-agent-lib]   Prints no field values. */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { sharesPackage } = require('./workflowPackageRules');
const i = process.argv.indexOf('--db');
const db = getFirestore(initializeApp({ projectId: 'wolfy-481609' }), i > 0 ? process.argv[i + 1] : 'ai-agent-lib');
const typeOf = (v) => v === null ? 'null' : Array.isArray(v)
  ? `list<${[...new Set(v.map(typeOf))].sort().join('|')}>` : v?.toDate ? 'timestamp' : typeof v;
(async () => {
  const agents = await db.collection('agents').get();
  const stat = {};
  for (const d of agents.docs) for (const [k, v] of Object.entries(d.data())) {
    const s = (stat[k] ||= { types: {}, max: 0 });
    const t = typeOf(v); s.types[t] = (s.types[t] || 0) + 1;
    if (typeof v === 'string' || Array.isArray(v)) s.max = Math.max(s.max, v.length);
  }
  console.log('agents', agents.size);
  for (const k of Object.keys(stat).sort()) console.log(k.padEnd(24), JSON.stringify(stat[k].types), 'maxLen', stat[k].max);
  const byId = new Map(agents.docs.map((d) => [d.id, d.data()]));
  for (const [id, a] of byId) if (a.isWorkflow === true) for (const m of a.childSkillIds || []) {
    const c = byId.get(m);
    console.log('workflow', id, a.approvalStatus, '->', m, c ? (sharesPackage(a, c) ? 'SHARED' : 'INDEPENDENT') : 'MISSING');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
