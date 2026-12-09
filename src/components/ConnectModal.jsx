import { useEffect } from 'react';
import ReportModal from './ReportModal';
import ConnectPanel from './ConnectPanel';

// "Connect AI Tools" as a popup (2026-12-09), opened from the ☰ menu and from the skill detail. Escape closes only
// this popup (the detail modal underneath keeps its own listener). Only rendered inside the signed-in app.
export default function ConnectModal({ onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return <ReportModal label="Connect AI Tools" onClose={onClose}><ConnectPanel /></ReportModal>;
}
