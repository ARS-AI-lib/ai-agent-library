import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DEFAULT_CONFIG } from '../lib/screening';

// Live /config/screening (Assessment Settings, 2026-11-26). Falls back to DEFAULT_CONFIG until the
// doc arrives or when it is missing/invalid, so the registration and deploy flows never break.
// Writes never happen here: they go through the manageScreeningConfig callable.
export function useScreeningConfigState() {
  const [state, setState] = useState({ cfg: null, loaded: false });
  useEffect(() => onSnapshot(
    doc(db, 'config', 'screening'),
    (snap) => {
      const d = snap.exists() ? snap.data() : null;
      setState({ cfg: d && Array.isArray(d.questions) && d.questions.length && d.thresholds ? d : null, loaded: true });
    },
    () => setState({ cfg: null, loaded: true }),
  ), []);
  return { config: state.cfg || DEFAULT_CONFIG, loaded: state.loaded };
}
export function useScreeningConfig() {
  return useScreeningConfigState().config;
}
