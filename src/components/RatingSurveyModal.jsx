import { useEffect, useState } from 'react';
import { STAR_LEVELS } from '../lib/agentStats';
import { USABILITY, OUTCOMES, SCALE_LABELS, surveyNoun, surveyComplete, surveyPayload } from '../lib/ratingSurvey';
import '../styles/RatingSurvey.css';

/**
 * Popup shown after a star click (2026-12-05): Q1 usability + Q2 outcomes (hidden when Q1 = unusable)
 * + optional comment. Answers go to submitRating → /agentRatings, readable by admin/committee only.
 */
export default function RatingSurveyModal({ agent, isUpdate, initial, busy, error, onSubmit, onClose }) {
  const [rating, setRating] = useState(initial.rating || 0);
  const [usability, setUsability] = useState(initial.usability || '');
  const [outcomes, setOutcomes] = useState(initial.outcomes || {});
  const [comment, setComment] = useState(initial.comment || '');
  const noun = surveyNoun(agent);
  const showQ2 = usability && usability !== 'unusable';
  const needComment = usability === 'unusable' || usability === 'needs_work';
  const ready = rating >= 1 && surveyComplete(usability, outcomes, comment);

  // Escape closes only this popup, not the detail modal underneath.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      if (!busy) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, busy]);

  const submit = (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    onSubmit({ rating, comment, ...surveyPayload(usability, outcomes) });
  };

  return (
    <div className="mov open" onClick={(e) => e.target.classList.contains('mov') && !busy && onClose()}>
      <form className="mbox rs-box" onSubmit={submit} noValidate>
        <button type="button" className="mclose" disabled={busy} onClick={onClose} aria-label="Close">✕</button>
        <h2 className="mtitle">Rate this {noun}</h2>
        <div className="rs-agent">{agent.agentName}</div>

        <div className="rs-q">
          <div className="rs-qt">Your rating <span className="rs-req">*</span></div>
          <div className="v7-stars" role="radiogroup" aria-label="Rating">
            {STAR_LEVELS.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={`${n} stars`}
                className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>★</button>
            ))}
          </div>
        </div>

        <div className="rs-q">
          <div className="rs-qt">หลังจากทดลองใช้ คุณคิดว่า {noun} นี้ใช้ได้กับงานของคุณหรือไม่ <span className="rs-req">*</span></div>
          <div className="rs-radios" role="radiogroup" aria-label="Usability">
            {USABILITY.map((u) => (
              <label key={u.key} className={`rs-radio${usability === u.key ? ' on' : ''}`}>
                <input type="radio" name="usability" checked={usability === u.key} onChange={() => setUsability(u.key)} />
                <span>{u.label}</span>
              </label>
            ))}
          </div>
        </div>

        {showQ2 && (
          <div className="rs-q">
            <div className="rs-qt">ผลลัพธ์ที่ได้จากการนำ {noun} มาใช้ <span className="rs-req">*</span></div>
            <div className="rs-grid" role="table" aria-label="Outcomes">
              <div className="rs-row rs-head" role="row">
                <span />
                {SCALE_LABELS.map((l) => <span key={l} role="columnheader">{l}</span>)}
              </div>
              {OUTCOMES.map((o) => (
                <div key={o.key} className="rs-row" role="row">
                  <span className="rs-rl" role="rowheader">{o.label}</span>
                  {SCALE_LABELS.map((l, i) => (
                    <label key={l} className="rs-cell" title={l}>
                      <input type="radio" name={`o-${o.key}`} aria-label={`${o.label}: ${l}`}
                        checked={outcomes[o.key] === i + 1}
                        onChange={() => setOutcomes((p) => ({ ...p, [o.key]: i + 1 }))} />
                      <span className="rs-dot" aria-hidden="true" />
                      <span className="rs-cl">{l}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rs-q">
          <div className="rs-qt">Comment {needComment ? <span className="rs-req">*</span> : <span className="rs-opt">(optional)</span>}</div>
          <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000}
            placeholder={
              usability === 'unusable' ? 'กรุณาให้เหตุผลที่ Agent/Skill นี้ใช้งานไม่ได้'
                : usability === 'needs_work' ? 'กรุณาบอกว่าต้องปรับส่วนไหนเพิ่ม'
                : 'Add a comment (optional) — shown anonymously'
            } aria-label="Comment" />
        </div>

        {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!ready || busy}>
            {busy ? 'Submitting…' : (isUpdate ? 'Update Rating' : 'Submit Rating')}
          </button>
        </div>
      </form>
    </div>
  );
}
