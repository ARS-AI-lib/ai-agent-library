// Firestore + bucket implementation of the MCP data source (2026-12-09). The intranet version replaces this file.
const { randomBytes } = require('crypto');
const { isInstallable } = require('./installRules');
const { hashToken } = require('./tokenRules');
const { lexicalRank, semanticRank, fuse } = require('./searchRules');

function row(id, a) {
  return {
    id, name: a.agentName || '', skillName: a.endpointFile?.skillPackage?.ok ? a.endpointFile.skillPackage.name : null,
    version: a.endpointFileVersion || 1,
    description: String(a.description || '').slice(0, 300), owner: a.owner || '',
    status: a.devProgress === 100 || String(a.devProgress) === '100%' ? 'Ready to Use' : 'In development',
    file: a.endpointFile ? { name: a.endpointFile.name, size: a.endpointFile.size } : null,
  };
}

/** deps: { db, FieldValue, readBucketFile(path)->Buffer, weekKey(), embedQuery(text)->number[]|null (optional) } */
function makeDataSource({ db, FieldValue, readBucketFile, weekKey, embedQuery, record }) {
  let cache = { at: 0, rows: [] };
  let vecCache = { at: 0, map: new Map() };
  /** /agentVectors → Map(id → vector), refreshed every 5 minutes (≈ 400 docs × 256 numbers). */
  async function vectors() {
    if (Date.now() - vecCache.at < 300e3) return vecCache.map;
    const snap = await db.collection('agentVectors').get();
    const map = new Map();
    snap.forEach((d) => { const v = d.data().v; if (Array.isArray(v)) map.set(d.id, v); });
    vecCache = { at: Date.now(), map };
    return map;
  }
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
      const rows = await installable();
      const byId = new Map(rows.map((r) => [r.id, r.a]));
      const lex = lexicalRank(rows, query);
      let sem = [];
      if (embedQuery) {
        // The embedding arm is an addition: if Vertex or the index is unavailable the keyword result still stands.
        try {
          const qv = await embedQuery(String(query).slice(0, 500));
          if (qv) sem = semanticRank(qv, await vectors(), rows.map((r) => r.id));
        } catch (e) { console.error('mcp semantic search failed:', e.message); }
      }
      return fuse([lex, sem], limit).map((id) => row(id, byId.get(id)));
    },
    /**
     * Count search/detail usage with the web's recorder (functions/agentEvents.js): one event per person per
     * agent per period, so MCP traffic never inflates a number. Never rejects — one failed id is logged only.
     */
    async recordEvents(ids, uid, kind) {
      if (!record || !uid) return;
      const results = await Promise.allSettled(ids.map((id) => record(id, uid, kind)));
      results.forEach((r) => { if (r.status === 'rejected') console.error('mcp record event failed:', r.reason?.message); });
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
    async createDownloadTicket(agentId, uid, ttlMs, tokenHash, grantId) {
      const ticket = `dl_${randomBytes(32).toString('base64url')}`;
      await db.collection('mcpDownloads').doc(hashToken(ticket)).create({
        agentId, uid, tokenHash: tokenHash || null, grantId: grantId || null, createdAt: FieldValue.serverTimestamp(), expiresAt: new Date(Date.now() + ttlMs), usedAt: null,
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
        return { agentId: d.agentId, uid: d.uid, tokenHash: d.tokenHash, grantId: d.grantId || null };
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
