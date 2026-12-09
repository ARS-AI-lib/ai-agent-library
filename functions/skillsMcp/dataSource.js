// Firestore + bucket implementation of the MCP data source (2026-12-09). The intranet version replaces this file.
const { randomBytes } = require('crypto');
const { isInstallable } = require('./installRules');
const { hashToken } = require('./tokenRules');

const norm = (s) => String(s || '').toLowerCase();

function row(id, a) {
  return {
    id, name: a.agentName || '', skillName: a.endpointFile?.skillPackage?.ok ? a.endpointFile.skillPackage.name : null,
    description: String(a.description || '').slice(0, 300), owner: a.owner || '',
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
    /** One-time download ticket (raw value returned once; only its hash is stored, server-only collection). */
    async createDownloadTicket(agentId, uid, ttlMs, tokenHash) {
      const ticket = `dl_${randomBytes(32).toString('base64url')}`;
      await db.collection('mcpDownloads').doc(hashToken(ticket)).create({
        agentId, uid, tokenHash: tokenHash || null, createdAt: FieldValue.serverTimestamp(), expiresAt: new Date(Date.now() + ttlMs), usedAt: null,
      });
      return ticket;
    },
    /** Marks the ticket used (first caller wins). → { agentId, uid } or { error } */
    async consumeDownloadTicket(ticket) {
      const ref = db.collection('mcpDownloads').doc(hashToken(ticket));
      return db.runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data();
        if (!d) return { error: 'unknown link' };
        if (d.usedAt) return { error: 'this link was already used — ask the AI to run install_skill again' };
        const exp = d.expiresAt?.toMillis ? d.expiresAt.toMillis() : 0;
        if (exp <= Date.now()) return { error: 'this link has expired — ask the AI to run install_skill again' };
        tx.update(ref, { usedAt: FieldValue.serverTimestamp() });
        return { agentId: d.agentId, uid: d.uid, tokenHash: d.tokenHash };
      });
    },
    /**
     * One marker per user+agent (kind 'mcp-install'). The first install counts as adoption (+1 endpointClicks,
     * like the other adoption sources); later installs are updates: installCount/lastVersion only.
     */
    async recordInstall(id, user, version) {
      const marker = db.collection('agentEvents').doc(`${id}__${user.uid}__mcp`);
      const first = await db.runTransaction(async (tx) => {
        const snap = await tx.get(marker);
        if (snap.exists) {
          tx.update(marker, { installCount: FieldValue.increment(1), lastVersion: version || 1, lastAt: FieldValue.serverTimestamp() });
          return false;
        }
        tx.create(marker, {
          agentId: id, uid: user.uid, kind: 'mcp-install', installCount: 1, firstVersion: version || 1, lastVersion: version || 1,
          createdAt: FieldValue.serverTimestamp(), lastAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      if (first) await db.collection('agentStats').doc(id).set({ endpointClicks: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    },
  };
}

module.exports = { makeDataSource };
