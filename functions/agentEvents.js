// Shared usage-event recorder (2026-12-17). The web's recordAgentEvent callable and the MCP server both count
// through this one function, so a person is counted identically wherever they act (CLAUDE.md §51, spec
// 2026-12-17-share-mcp-stats-announcement-popup).
//
// De-duplicated per user, per agent, per kind. The period differs by kind: 'search' per Bangkok day,
// 'detail'/'endpoint' per Bangkok week. A marker doc is created with .create(): ALREADY_EXISTS *is* the dedup,
// so no read is needed. 'endpoint' markers feed the Usage report (adoption date) and never expire; the
// others are telemetry and carry an expireAt for a future TTL policy.
const EVENT_KINDS = new Set(['detail', 'endpoint', 'search']);
// Counter field on /agentStats/{agentId} per event kind.
const EVENT_FIELD = { detail: 'detailOpens', endpoint: 'endpointClicks', search: 'searchHits' };

function makeEventRecorder({ db, FieldValue, dayKey, weekKey }) {
  return async function record(agentId, uid, kind) {
    if (!agentId || !uid) throw new Error('agentId and uid are required');
    if (!EVENT_KINDS.has(kind)) throw new Error(`kind must be one of ${[...EVENT_KINDS].join('|')}`);
    const period = kind === 'search' ? dayKey() : weekKey();
    const markerRef = db.collection('agentEvents').doc(`${agentId}__${uid}__${period}__${kind}`);
    try {
      await markerRef.create({
        agentId, uid, kind, period,
        createdAt: FieldValue.serverTimestamp(),
        ...(kind === 'endpoint' ? {} : { expireAt: new Date(Date.now() + 90 * 864e5) }),
      });
    } catch (e) {
      if (e?.code === 6 || /already exists/i.test(e?.message || '')) return { counted: false, reason: 'duplicate' };
      throw e;
    }
    await db.collection('agentStats').doc(agentId).set({
      [EVENT_FIELD[kind]]: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { counted: true };
  };
}

module.exports = { EVENT_KINDS, EVENT_FIELD, makeEventRecorder };
