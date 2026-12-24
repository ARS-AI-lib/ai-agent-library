// Firestore + bucket implementation of the MCP data source (2026-12-09). The intranet version replaces this file.
const { cleanAgent } = require('../agentShape');
const { fileBelongsTo } = require('../workflowPackageRules');
const { randomBytes } = require('crypto');
const { isInstallable } = require('./installRules');
const { hashToken } = require('./tokenRules');
const { lexicalRank, semanticRank, fuse } = require('./searchRules');
const { REQUEST_TTL_MS } = require('./stepUpRules');

const REQUEST_ID_RE = /^ir_[A-Za-z0-9_-]{20,60}$/;

const progressOf = (a) => { const n = typeof a.devProgress === 'number' ? a.devProgress : parseInt(String(a.devProgress || '').replace('%', ''), 10); return isNaN(n) ? 0 : n; };
const typeOf = (a) => (a.isWorkflow === true ? 'workflow' : (a.aiAgent === false && a.skillMd === true ? 'skill' : 'agent'));
const listOf = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).map(String).filter(Boolean);
const lc = (s) => String(s || '').toLowerCase();

/** Discovery rule (2026-12-17): only Pilot (90–99%) and Ready to Use (100%) items are offered. */
function discoverable(a) {
  return a.approvalStatus === 'approved' && a.archived !== true && a.internalTool !== true && progressOf(a) >= 90;
}

/** Filters of search_skills; every one optional. `rows` = [{id, a}]. */
function applyFilters(rows, f = {}) {
  return rows.filter(({ a }) => {
    if (f.type && typeOf(a) !== f.type) return false;
    if (f.status === 'pilot' && progressOf(a) >= 100) return false;
    if (f.status === 'ready' && progressOf(a) < 100) return false;
    if (f.category && !listOf(a.category).some((c) => lc(c) === lc(f.category))) return false;
    if (f.approveArea && !listOf(a.approveArea).some((c) => lc(c) === lc(f.approveArea))) return false;
    if (f.owner && !lc(a.owner).includes(lc(f.owner))) return false;
    if (f.installableOnly && !isInstallable(a).ok) return false;
    return true;
  });
}

function overview(rows) {
  const by = (fn) => { const m = {}; rows.forEach(({ a }) => fn(a).forEach((k) => { m[k] = (m[k] || 0) + 1; })); return m; };
  return {
    total: rows.length,
    installableViaMcp: rows.filter(({ a }) => isInstallable(a).ok).length,
    byStatus: { 'Ready to Use': rows.filter(({ a }) => progressOf(a) >= 100).length, Pilot: rows.filter(({ a }) => progressOf(a) < 100).length },
    byType: by((a) => [typeOf(a)]),
    byCategory: by((a) => listOf(a.category)),
    byApproveArea: by((a) => listOf(a.approveArea)),
  };
}

function row(id, a) {
  const ok = isInstallable(a);
  return {
    type: typeOf(a), category: listOf(a.category), approveArea: listOf(a.approveArea),
    installable: ok.ok, ...(ok.ok ? {} : { notInstallableBecause: ok.reason }), endpoint: String(a.endpoint || ''),
    id, name: a.agentName || '', skillName: a.endpointFile?.skillPackage?.ok ? a.endpointFile.skillPackage.name : null,
    version: a.endpointFileVersion || 1,
    description: String(a.description || '').slice(0, 300), owner: a.owner || '',
    status: progressOf(a) >= 100 ? 'Ready to Use' : 'Pilot',
    file: a.endpointFile ? { name: a.endpointFile.name, size: a.endpointFile.size } : null,
  };
}

/** deps: { db, FieldValue, readBucketFile(path)->Buffer, weekKey(), embedQuery(text)->number[]|null (optional) } */
function makeDataSource({ db, FieldValue, readBucketFile, weekKey, embedQuery, record, filePrefix = 'endpointFiles' }) {
  /** A stored path is data: hide a file that is not in this item's own (or shared workflow) folder. */
  async function ownFile(id, a) {
    if (a.endpointFile && !(await fileBelongsTo(db, filePrefix, id, a, a.endpointFile.storagePath))) delete a.endpointFile;
    return a;
  }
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
    snap.forEach((d) => { const a = cleanAgent(d.data()); if (discoverable(a)) rows.push({ id: d.id, a }); });
    cache = { at: Date.now(), rows };
    return rows;
  }
  return {
    async libraryOverview(category) {
      const rows = await installable();
      return overview(category ? applyFilters(rows, { category }) : rows);
    },
    async searchSkills(query, limit, filters) {
      const rows = applyFilters(await installable(), filters);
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
      const a = await ownFile(snap.id, cleanAgent(snap.data()));
      const ok = isInstallable(a);
      return { ...row(snap.id, a), installable: ok.ok, ...(ok.ok ? {} : { notInstallableBecause: ok.reason }) };
    },
    async getAgent(id) {
      const snap = await db.collection('agents').doc(String(id)).get();
      return snap.exists ? ownFile(snap.id, snap.data()) : null;
    },
    readFile: readBucketFile,
    /** One-time download ticket (raw value returned once; only its hash is stored, server-only collection). */
    async createDownloadTicket(agentId, uid, ttlMs, tokenHash, grantId, fileKey) {
      const ticket = `dl_${randomBytes(32).toString('base64url')}`;
      await db.collection('mcpDownloads').doc(hashToken(ticket)).create({
        agentId, uid, fileKey: fileKey || null, tokenHash: tokenHash || null, grantId: grantId || null, createdAt: FieldValue.serverTimestamp(), expiresAt: new Date(Date.now() + ttlMs), usedAt: null,
      });
      return ticket;
    },
    /** Marks the ticket used (first caller wins). → { agentId, uid } or { error } */
    async consumeDownloadTicket(ticket) {
      const ref = db.collection('mcpDownloads').doc(hashToken(ticket));
      return db.runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data();
        if (!d) return { error: 'unknown link' };
        if (d.usedAt) return { error: 'this link was already used — ask the AI to run install_skill again', uid: d.uid, agentId: d.agentId };
        const exp = d.expiresAt?.toMillis ? d.expiresAt.toMillis() : 0;
        if (exp <= Date.now()) return { error: 'this link has expired — ask the AI to run install_skill again', uid: d.uid, agentId: d.agentId };
        tx.update(ref, { usedAt: FieldValue.serverTimestamp() });
        return { agentId: d.agentId, uid: d.uid, tokenHash: d.tokenHash, grantId: d.grantId || null, fileKey: d.fileKey || null };
      });
    },
    /**
     * Install request (2026-12-17): install_skill only opens one; files come after the user approves it in the browser.
     * The request id is the doc id. It is not a credential — every use needs the owner's own token (get_install_files)
     * or the owner's signed-in browser session (decideInstall). A pending, unexpired request for the same user + skill is reused.
     */
    async createOrReuseInstallRequest({ agentId, fileKey, user, clientName, tool, newId }) {
      const now = Date.now();
      const open = await db.collection('mcpInstallRequests').where('uid', '==', user.uid).where('agentId', '==', agentId).where('status', '==', 'pending').get();
      for (const d of open.docs) {
        const exp = d.data().expiresAt?.toMillis ? d.data().expiresAt.toMillis() : 0;
        if (exp > now && (d.data().fileKey || '') === (fileKey || '')) return { requestId: d.id, reused: true, expiresAt: exp };
      }
      const requestId = newId();
      const expiresAt = now + REQUEST_TTL_MS;
      await db.collection('mcpInstallRequests').doc(requestId).create({
        agentId, fileKey: fileKey || null, uid: user.uid, email: user.email || '', clientName: clientName || '', tool: tool || '',
        tokenHash: user.tokenHash || null, grantId: user.grantId || null,
        status: 'pending', createdAt: FieldValue.serverTimestamp(), expiresAt: new Date(expiresAt), decidedAt: null,
      });
      return { requestId, reused: false, expiresAt };
    },
    async getInstallRequest(requestId) {
      if (!REQUEST_ID_RE.test(String(requestId || ''))) return null;
      const snap = await db.collection('mcpInstallRequests').doc(requestId).get();
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },
    /** pending → approved|denied, exactly once. Returns the stored request, or null when it was no longer pending. */
    async decideInstallRequest(requestId, status) {
      const ref = db.collection('mcpInstallRequests').doc(requestId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const d = snap.data();
        if (!d || d.status !== 'pending') return null;
        tx.update(ref, { status, decidedAt: FieldValue.serverTimestamp() });
        return { id: requestId, ...d, status };
      });
    },
    /** Audit row (server-only /mcpAudit). The caller builds it with stepUpRules.auditRow. Never throws. */
    async audit(row) {
      try { await db.collection('mcpAudit').add({ ...row, at: FieldValue.serverTimestamp() }); }
      catch (e) { console.error('mcp audit failed:', e?.message); }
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
