import { useState } from 'react';
import '../styles/Connect.css';

// A read-only text box with a copy icon at its right end (2026-12-09). Used for everything a user must paste
// into a terminal or an AI tool: the token, the setup command, the "Install the skill …" sentence.
export default function CopyBox({ text, label = 'Copy', className = '' }) {
  const [done, setDone] = useState(false);
  const finish = () => { setDone(true); setTimeout(() => setDone(false), 1500); };
  // Clipboard API first; some browsers/contexts refuse it, so fall back to a hidden textarea + execCommand.
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    if (ok) finish();
  };
  const copy = () => {
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(finish, fallback);
    else fallback();
  };
  return (
    <div className={`cn-copybox ${className}`}>
      <code>{text}</code>
      <button type="button" className={`cn-copyicon${done ? ' done' : ''}`} onClick={copy} aria-label={done ? 'Copied' : label} title={done ? 'Copied' : label}>
        {done ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
        )}
      </button>
    </div>
  );
}
