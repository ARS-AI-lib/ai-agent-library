// Firestore + bucket implementation of the MCP data source (2026-12-09). The intranet version replaces this file.
const { isInstallable } = require('./installRules');

const norm = (s) => String(s || '').toLowerCase();

function row(id, a) {
  return {
    id, name: a.agentName || '', description: String(a.description || '').slice(0, 300), owner: a.owner || '',
    status: a.devProgress === 100 || String(a.devProgress) === '100%' ? 'Ready to Use' : 'In development',
    file: a.endpointFile ? { name: a.endpointFile.name, size: a.endpointFile.size } : null,
  };
}

/** deps: { db, FieldValue, readBucketFile(path)->Buffer, weekKey() } */
function makeDataSource({ db, FieldValue, readBucketFile, weekKey }) {
  let cache = { at: 0, rows: [] };
  async function installable() {
    if (Date.now() - cache.at < 60e3) return cache.rows;
    const snap = await db.collection('agents').where('approvalStatus', '==', 'approved').get();
    const rows = [];
    snap.forEach((d) => { const a = d.data(); if (isInstallable(a).ok) rows.push({ id: d.id, a }); });
    cache = { at: Date.now(), rows };
    return rows;
  }
  return {
    async searchSkills(query, limit) {
      const words = norm(query).split(/\s+/).filter((w) => w.length > 1);
      const scored = (await installable()).map(({ id, a }) => {
        const name = norm(a.agentName); const rest = norm([a.description, a.owner, a.category, a.coreAbility, a.relatedRole].flat().join(' '));
        const s = words.reduce((n, w) => n + (name.includes(w) ? 3 : 0) + (rest.includes(w) ? 1 : 0), 0);
        return { id, a, s };
      }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).slice(0, limit);
      return scored.map(({ id, a }) => row(id, a));
    },
    async getSkill(id) {
      const snap = await db.collection('agents').doc(String(id)).get();
      if (!snap.exists) return null;
      const a = snap.data();
      const ok = isInstallable(a);
      return { ...row(snap.id, a), installable: ok.ok, ...(ok.ok ? {} : { notInstallableBecause: ok.reason }) };
    },
    async getAgent(id) {
      const snap = await db.collection('agents').doc(String(id)).get();
      return snap.exists ? snap.data() : null;
    },
    readFile: readBucketFile,
    /** One marker per user+agent+week (same scheme as an endpoint click) so the Usage report counts it. */
    async recordInstall(id, user) {
      const marker = db.collection('agentEvents').doc(`${id}__${user.uid}__${weekKey()}__endpoint`);
      try {
        await marker.create({ agentId: id, uid: user.uid, kind: 'endpoint', period: weekKey(), via: 'mcp', createdAt: FieldValue.serverTimestamp() });
      } catch (e) { if (e?.code === 6 || /already exists/i.test(e?.message || '')) return; throw e; }
      await db.collection('agentStats').doc(id).set({ endpointClicks: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    },
  };
}

module.exports = { makeDataSource };
