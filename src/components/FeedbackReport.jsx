import { Fragment, useEffect, useMemo, useState } from 'react';
import { getFunctions, httpsCallable } from '../lib/callable';
import { AREA_ORDER } from '../lib/approveAreas';
import { fmtDate } from '../lib/agentUtils';
import { filterFeedback, feedbackRows, groupFeedbackRows, feedbackCsvRows, surveySummary, FEEDBACK_CSV_COLUMNS, FEEDBACK_CSV_HEADERS } from '../lib/feedbackReport';
import { USABILITY, OUTCOMES } from '../lib/ratingSurvey';
import { downloadCsv } from '../lib/csv';
import { failMsg } from '../lib/copy';
import '../styles/UsageReport.css';
import '../styles/Screening.css';

/**
 * Feedback tab of "Usage & Feedback" (2026-12-01) — Admin + Committee only.
 * Shows WHO rated/commented. Everywhere else ratings stay anonymous; the names come only from
 * the `feedbackReport` callable, which re-checks the role server-side.
 */
const stars = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
const COLS = 6;
const pct = (v) => (v === null ? '—' : `${Math.round(v)}%`);
const avg = (v) => (v === null ? '—' : v.toFixed(1));
const USABILITY_LABEL = Object.fromEntries(USABILITY.map((u) => [u.key, u.label]));
const USABILITY_SHORT = { immediate: 'Immediate', needs_work: 'Needs work', unusable: 'Unusable' };

// Survey split + the four outcome averages, as one line of chips (KPI strip and per-agent rows).
function SurveyLine({ s }) {
  if (!s.answered) return <span className="asr-muted">ยังไม่มีคำตอบ</span>;
  return (
    <span className="fb-chips">
      {USABILITY.map((u) => <span key={u.key} className={`fb-chip fb-${u.key}`}>{USABILITY_SHORT[u.key]} {pct(s.pct[u.key])}</span>)}
    </span>
  );
}

export default function FeedbackReport() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [owner, setOwner] = useState('');
  const [area, setArea] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [groupOwner, setGroupOwner] = useState(false);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let alive = true;
    httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'feedbackReport')({})
      .then(({ data }) => { if (alive) setItems(data?.items || []); })
      .catch((e) => { if (alive) setError(failMsg('โหลดข้อมูล feedback', e)); });
    return () => { alive = false; };
  }, []);

  const owners = useMemo(() => [...new Set((items || []).map((x) => x.owner).filter(Boolean))].sort(), [items]);
  const shown = useMemo(() => filterFeedback(items || [], { owner, area, from, to }), [items, owner, area, from, to]);
  const rows = useMemo(() => feedbackRows(shown), [shown]);
  const kpi = useMemo(() => surveySummary(shown), [shown]);
  const groups = groupOwner ? groupFeedbackRows(rows) : [{ owner: null, rows }];

  const exportCsv = () => downloadCsv(
    feedbackCsvRows(shown), `agent-feedback-${new Date().toISOString().slice(0, 10)}.csv`, FEEDBACK_CSV_COLUMNS, FEEDBACK_CSV_HEADERS,
  );

  const Row = ({ r }) => {
    const isOpen = open === r.agentId;
    return (
      <Fragment>
        <tr className={`asr-row${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? null : r.agentId)} aria-expanded={isOpen}>
          <td className="usage-strong"><span className="asr-caret" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>{r.agentName}</td>
          <td>{r.owner || '—'}</td>
          <td className="usage-dim">{r.area || '—'}</td>
          <td className="usage-mono" title="จำนวนคะแนนแยกตามดาว">
            {r.ratingCount} · {[5, 4, 3, 2, 1].filter((s) => r.dist[s]).map((s) => `${s}★×${r.dist[s]}`).join(' ')}
          </td>
          <td className="usage-mono">{r.commentCount}</td>
          <td className="usage-mono">{r.lastAt ? fmtDate(new Date(r.lastAt)) : '—'}</td>
        </tr>
        {isOpen && (
          <tr>
            <td colSpan={COLS} className="asr-detail-cell">
              <div className="asr-detail">
                {r.survey.answered > 0 && (
                  <div className="fb-avgs">
                    <span>Usable for my work? <SurveyLine s={r.survey} /></span>
                    {OUTCOMES.map((o) => <span key={o.key}>{o.label}: <b>{avg(r.survey.avg[o.key])}</b>/5</span>)}
                  </div>
                )}
                <div className="asr-sec">Ratings & comments<span>{r.ratingCount} ratings · {r.commentCount} comments</span></div>
                {r.entries.map((e) => (
                  <div key={e.uid} className="asr-hist">
                    <div className="asr-hist-h">
                      {e.name || '(unknown user)'} <span className="asr-muted">· {e.email || e.uid}</span>
                      <span className="asr-muted"> · {e.updatedAt ? fmtDate(new Date(e.updatedAt)) : '—'}</span>
                    </div>
                    <div><span style={{ color: 'var(--warn)' }}>{stars(e.rating)}</span> <span className="asr-muted">({e.rating}/5)</span></div>
                    {e.usability ? (
                      <div className="fb-ans">
                        <span className={`fb-chip fb-${e.usability}`}>{USABILITY_LABEL[e.usability]}</span>
                        {e.outcomes && OUTCOMES.map((o) => <span key={o.key} className="asr-muted"> · {o.label} <b>{e.outcomes[o.key]}</b></span>)}
                      </div>
                    ) : <div className="asr-muted">ให้คะแนนก่อนมีแบบสอบถาม — ไม่มีคำตอบ</div>}
                    {String(e.comment || '').trim() && <div className="asr-hist-x">{e.comment}</div>}
                  </div>
                ))}
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div>
      {/* Same place as the Usage tab: title left, Download CSV right, above the filters. */}
      <div className="usage-head">
        <div><h2>Agent/Skill Feedback</h2></div>
        <button className="btn btn-secondary" onClick={exportCsv} disabled={!shown.length}>↓ Download CSV</button>
      </div>

      <div className="usage-filters">
        <label>Owner
          <select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">All owners</option>
            {owners.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <label>Area
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All areas</option>
            {AREA_ORDER.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className={`usage-toggle${groupOwner ? ' on' : ''}`} onClick={() => setGroupOwner((v) => !v)}>Group by Owner</button>
        {(owner || area || from || to) && (
          <button type="button" className="usage-clear" onClick={() => { setOwner(''); setArea(''); setFrom(''); setTo(''); }}>Clear filters</button>
        )}
      </div>

      {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
      {items === null && !error && <div className="tl-center"><div className="spin" /><span>กำลังโหลด feedback…</span></div>}
      {items !== null && (
        <>
          <div className="fb-kpi">
            <div className="fb-kpi-h">Survey results<span>{kpi.answered} answered of {kpi.total} ratings</span></div>
            {kpi.answered === 0 ? <div className="asr-muted">ยังไม่มีคำตอบแบบสอบถามตามเงื่อนไขนี้</div> : (
              <>
                <div className="fb-kpi-row">
                  {USABILITY.map((u) => (
                    <div key={u.key} className={`fb-kpi-card fb-${u.key}`}><b>{pct(kpi.pct[u.key])}</b><span>{u.label}</span><i>{kpi.usability[u.key]} ratings</i></div>
                  ))}
                </div>
                <div className="fb-kpi-row">
                  {OUTCOMES.map((o) => (
                    <div key={o.key} className="fb-kpi-card"><b>{avg(kpi.avg[o.key])}<small>/5</small></b><span>{o.label}</span></div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="usage-count">{rows.length} Agent/Skill · {shown.length} ratings</div>
          {rows.length === 0 ? <div className="empty-state">ยังไม่มี feedback ตามเงื่อนไขนี้</div> : (
            <div className="usage-scroll">
              <table className="usage-table">
                <thead><tr><th>Agent/Skill Name</th><th>Owner</th><th>Area</th><th>Ratings</th><th>Comments</th><th>Last feedback</th></tr></thead>
                {groups.map((g) => (
                  <tbody key={g.owner ?? 'all'}>
                    {g.owner !== null && <tr className="usage-group"><td colSpan={COLS}>{g.owner}<span className="usage-badge">{g.rows.length}</span></td></tr>}
                    {g.rows.map((r) => <Row key={r.agentId} r={r} />)}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
