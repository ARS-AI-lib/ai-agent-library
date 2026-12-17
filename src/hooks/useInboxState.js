import { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { pruneReadIds, pruneDismissedIds } from '../lib/inbox';

// Per-user Inbox read state at /users/{uid}/inbox/state (rules: owner only).
// Server-side so unread counts match on every device. Every write goes through
// pruneReadIds: ids of announcements that no longer exist / have expired are
// dropped and the list is capped, so the doc cannot grow without bound.
const IDLE = { readIds: [], dismissedIds: [], ready: false };

export default function useInboxState(uid, enabled) {
  const active = !!enabled && !!uid;
  const [state, setState] = useState({ uid: null, readIds: [], dismissedIds: [], ready: false });

  useEffect(() => {
    if (!active) return undefined;
    return onSnapshot(
      doc(db, 'users', uid, 'inbox', 'state'),
      (snap) => {
        const d = snap.exists() ? snap.data() : {};
        setState({
          uid,
          readIds: Array.isArray(d.readIds) ? d.readIds : [],
          dismissedIds: Array.isArray(d.dismissedPopupIds) ? d.dismissedPopupIds : [],
          ready: true,
        });
      },
      () => setState({ uid, readIds: [], dismissedIds: [], ready: true }),
    );
  }, [active, uid]);

  const current = active && state.uid === uid ? state : IDLE;
  const readIds = useMemo(() => new Set(current.readIds), [current.readIds]);

  const dismissedIds = useMemo(() => new Set(current.dismissedIds), [current.dismissedIds]);

  // patch = { readIds?, dismissedPopupIds? }. Merge-writes only what changed; a dismissal always carries readIds
  // too (the rules require readIds to be a list, and "Don't show again" counts as read).
  const write = useCallback((patch) => {
    if (!active) return;
    // Optimistic: the badge drops immediately; the snapshot confirms it.
    setState((st) => ({
      uid,
      readIds: patch.readIds ?? st.readIds,
      dismissedIds: patch.dismissedPopupIds ?? st.dismissedIds,
      ready: true,
    }));
    setDoc(doc(db, 'users', uid, 'inbox', 'state'), { ...patch, updatedAt: serverTimestamp() }, { merge: true })
      .catch((e) => console.warn('inbox state write failed', e));
  }, [active, uid]);

  // knownIds = ids of the announcements currently active for this user.
  const markRead = useCallback((id, knownIds) => {
    if (!id || current.readIds.includes(id)) return;
    write({ readIds: pruneReadIds([...current.readIds, id], knownIds) });
  }, [current.readIds, write]);

  // ids = ids to mark read; knownIds = what may stay stored (defaults to ids).
  const markAllRead = useCallback((ids, knownIds) => {
    const next = pruneReadIds([...current.readIds, ...(ids || [])], knownIds || ids);
    if (next.length === current.readIds.length && next.every((x, i) => x === current.readIds[i])) return;
    write({ readIds: next });
  }, [current.readIds, write]);

  // "Don't show again" on a popup announcement: remembered per account AND marked read in the Inbox.
  // annIds = active announcement ids (for dismissedPopupIds); knownIds = announcements + `msg:` ids (for readIds),
  // so dismissing never drops the read marks of Inbox messages.
  const dismissPopup = useCallback((id, annIds, knownIds) => {
    if (!id) return;
    write({
      readIds: pruneReadIds([...new Set([...current.readIds, id])], knownIds || annIds),
      dismissedPopupIds: pruneDismissedIds([...new Set([...current.dismissedIds, id])], annIds),
    });
  }, [current.readIds, current.dismissedIds, write]);

  return { readIds, dismissedIds, ready: current.ready, markRead, markAllRead, dismissPopup };
}
