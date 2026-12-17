import { AnnouncementBody, AnnouncementImage } from './AnnouncementBody';
import { AUDIENCE_LABEL, isValidAnnouncementImage } from '../lib/inbox';
import { fmtDate } from '../lib/agentUtils';
import useEscapeKey from '../hooks/useEscapeKey';

// Announcement popup shown when the site opens (2026-12-17). Close = see it again next visit;
// "Don't show again" = remembered per account (and the announcement counts as read). Plain text only —
// same renderers as the Inbox, so links work and nothing is ever interpreted as HTML.
export default function AnnouncementPopup({ announcement: a, onClose, onDismiss }) {
  useEscapeKey(onClose);
  const hasImg = isValidAnnouncementImage(a.image);
  return (
    <div className="mov open v7-annpop-ov" onClick={(e) => e.target.classList.contains('mov') && onClose()}>
      <div className={`mbox v7-annpop${hasImg ? ' has-img' : ''}`} role="dialog" aria-modal="true" aria-label={a.title}>
        <button className="mclose" onClick={onClose} aria-label="Close">✕</button>
        <div className="v7-annpop-chips">
          {a.pinned && <span className="v7-ann-pin">Pinned</span>}
          {a.audience !== 'all' && <span className="v7-ann-aud">{AUDIENCE_LABEL[a.audience] || a.audience}</span>}
          {a.createdAt && <span className="v7-annpop-date">{fmtDate(a.createdAt)}</span>}
        </div>
        <h2 className="mtitle v7-annpop-title">{a.title}</h2>
        {a.body && a.body.trim() && <AnnouncementBody text={a.body} />}
        {hasImg && <AnnouncementImage src={a.image} title={a.title} />}
        <div className="v7-annpop-actions">
          <button type="button" className="btn btn-secondary btn-sm v7-annpop-btn" onClick={onDismiss}>Don't show again</button>
          <button type="button" className="btn btn-primary btn-sm v7-annpop-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
