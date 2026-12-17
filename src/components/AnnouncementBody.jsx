import { useState } from 'react';
import { splitLinks } from '../lib/inbox';

// Shared by the Inbox rows and the announcement popup (2026-12-17) — moved verbatim from InboxModal.jsx.
// Plain text only: every segment is a React text node; only http(s) segments
// (splitLinks gives them an href) become links. Never dangerouslySetInnerHTML.
export function AnnouncementBody({ text }) {
  return (
    <div className="v7-ann-body">
      {splitLinks(text).map((seg, i) => (seg.href
        ? <a key={i} href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>
        : <span key={i}>{seg.text}</span>))}
    </div>
  );
}

// Inline image (2026-12-02). Re-validated at render: only png/jpeg/webp data URLs are ever put in src.
export function AnnouncementImage({ src, title }) {
  const [big, setBig] = useState(false);
  return (
    <>
      <button type="button" className="v7-ann-img" onClick={() => setBig(true)} aria-label="Enlarge image">
        <img src={src} alt={title} />
      </button>
      {big && (
        <div className="v7-ann-lightbox" role="dialog" aria-label={title}
          onClick={(e) => { e.stopPropagation(); setBig(false); }}>
          <img src={src} alt={title} />
        </div>
      )}
    </>
  );
}
