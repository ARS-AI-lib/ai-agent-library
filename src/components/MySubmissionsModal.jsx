import { useMemo, useState } from 'react';
import { isMyAgent, normalizeProgress, fmtDate, toJsDate, typeBadgeName } from '../lib/agentUtils';
import { agentStatus, ST_DEF } from '../lib/status';
import { getType, getTier, TIER_DEF } from '../lib/tier';
import { nextStep } from '../lib/mySubmissions';
import useEscapeKey from '../hooks/useEscapeKey';
import useMyRejected from '../hooks/useMyRejected';
import { isAssessmentNotPassed } from '../lib/assessmentBackfill';
import { getFunctions, httpsCallable } from '../lib/callable';
import { toast } from '../lib/toast';
import { ScreeningSide } from './ScreeningQuestions';
import { useScreeningConfig } from '../hooks/useScreeningConfig';
import { normalizeAnswers, optionOf, fixOf } from '../lib/screening';

// V7 board 11 · My submissions. Read-only: every button opens the normal
// Agent Detail modal, where the real actions (and their permission checks)
// live. Nothing on this page writes.
//
// Sources, all already loaded or already allowed by the rules:
//  - approved (incl. archived) → allAgents, filtered by isMyAgent (creatorEmails)
//  - pending                   → pending, same filter
//  - rejected                  → the same createdBy==uid query PendingApprovalModal uses,
//                                ALSO filtered by isMyAgent: createdBy is unreliable (it can
//                                point at a rejecter/admin, not the creator), so a doc you
//                                only rejected must not show up as your submission.

const TABS = [
  ['all', 'All'],
  ['needs', 'Needs you'],
  ['review', 'Waiting for review'],
  ['progress', 'In progress'],
  ['ready', 'Ready'],
  ['assess', 'Not passed assessment'],
];

// Not-passed assessment tab (2026-11-30): what the creator can do next, by stored status.
const ASM_STEP = {
  fail: { text: 'ยังไม่ผ่าน Assessment — ขอประเมินใหม่ได้', btn: 'Request re-assessment' },
  pending_review: { text: 'ส่งคำขอประเมินใหม่แล้ว — รอ Approver อนุญาต', btn: null },
  reopened: { text: 'Approver อนุญาตแล้ว — ทำแบบประเมินใหม่ได้', btn: 'Re-assess now' },
};

function bucket(a, step) {
  if (step.tone === 'act') return 'needs';
  // Rejected/withdrawn needs no action, so it is NOT "needs you". It gets its
  // own bucket that matches no tab, so it only shows under "All" (removing it
  // from 'needs' alone would misfile it into "In progress" below).
  if (step.tone === 'bad') return 'rejected';
  if (a.approvalStatus === 'pending' || step.tone === 'wait') return 'review';
  if (step.tone === 'ok') return 'ready';
  return 'progress';
}

// Status pill: review / not-approved states are not library statuses, so they
// get their own label; everything else uses the shared ST_DEF bucket.
function statusOf(a) {
  if (a.approvalStatus === 'rejected') return { lb: 'Not approved', cls: 'rej' };
  if (a.approvalStatus === 'pending') return { lb: 'Waiting for review', cls: 'wait' };
  const sd = ST_DEF[agentStatus(a)];
  return { lb: sd.lb, sd };
}

function metaOf(a) {
  if (a.approvalStatus === 'rejected') return a.rejectedAt ? `Decided ${fmtDate(a.rejectedAt)}` : 'Not approved';
  if (a.approvalStatus === 'pending') return a.createdAt ? `Submitted ${fmtDate(a.createdAt)}` : 'Submitted';
  const d = toJsDate(a.updatedAt) || toJsDate(a.createdAt);
  if (!d) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  return days <= 0 ? 'Updated today' : `Updated ${days} day${days === 1 ? '' : 's'} ago`;
}

export default function MySubmissionsModal({ user, allAgents = [], pending = [], onOpenAgent, onClose, onNew }) {
  useEscapeKey(onClose);
  const [tab, setTab] = useState('all');
  const rejected = useMyRejected(user?.uid);

  const items = useMemo(() => {
    const byId = new Map();
    // Order matters: later sets win. The pending listener can briefly still
    // hold an item that was just approved, so the approved copy goes last.
    [...pending, ...allAgents].filter((a) => isMyAgent(a, user)).forEach((a) => byId.set(a.id, a));
    // createdBy is unreliable (it can name the rejecter, not the creator), so the
    // rejected listener can hand us items we never created — filter by real creator.
    rejected.filter((a) => isMyAgent(a, user)).forEach((a) => byId.set(a.id, a));
    const rank = { act: 0, bad: 1, wait: 2, mute: 3, ok: 4 };
    return [...byId.values()]
      .map((a) => { const step = nextStep(a); return { a, step, b: bucket(a, step) }; })
      .sort((x, y) => rank[x.step.tone] - rank[y.step.tone] || String(x.a.agentName).localeCompare(String(y.a.agentName)));
  }, [allAgents, pending, rejected, user]);

  const notPassed = items.filter(({ a }) => a.approvalStatus === 'approved' && !a.archived && isAssessmentNotPassed(a));
  const [asmBusy, setAsmBusy] = useState('');
  const [asmView, setAsmView] = useState(null);   // agent whose stored assessment result is shown
  const config = useScreeningConfig();
  async function requestReassessment(a) {
    if (!window.confirm(`ส่งคำขอประเมินใหม่สำหรับ "${a.agentName}"? เมื่อ Approver อนุญาตแล้วจะทำแบบประเมินใหม่ได้`)) return;
    setAsmBusy(a.id);
    try {
      await httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'backfillSubmit')({ agentId: a.id, mode: 'request' });
      toast('ส่งคำขอประเมินใหม่แล้ว — รอ Approver อนุญาต');
    } catch (e) { toast(`ส่งคำขอไม่สำเร็จ: ${e.message || e}`); } finally { setAsmBusy(''); }
  }
  const count = (k) => (k === 'all' ? items.length : k === 'assess' ? notPassed.length : items.filter((i) => i.b === k).length);
  const shown = tab === 'all' ? items : tab === 'assess' ? notPassed : items.filter((i) => i.b === tab);
  const needs = count('needs');

  return (
    <div className="mov open" onClick={(e) => e.target.classList.contains('mov') && onClose()}>
      <div className="mbox wide v7-subs-box">
        <button className="mclose" onClick={onClose} aria-label="Close">✕</button>
        <h2 className="mtitle">My submissions</h2>
        <div className="msub">
          {needs > 0 ? <><strong style={{ color: 'var(--tx)' }}>{needs} {needs === 1 ? 'item needs' : 'items need'} you</strong> · รายการอื่นยังไม่ต้องดำเนินการ</> : 'ไม่มีรายการที่ต้องดำเนินการ'}
        </div>

        <div className="v7-subs-bar">
          <div className="v7-inbox-filter" role="tablist" aria-label="Filter submissions">
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`${tab === k ? 'active' : ''}${k === 'assess' && count(k) > 0 ? ' bad' : ''}`} onClick={() => setTab(k)}>
                {label}<span>{count(k)}</span>
              </button>
            ))}
          </div>
          {onNew && (
            <button type="button" className="btn-new" onClick={onNew}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              New
            </button>
          )}
        </div>

        {tab === 'assess' ? (shown.length === 0 ? (
          <div className="v7-inbox-empty">ไม่มีรายการที่ยังไม่ผ่าน Assessment</div>
        ) : (
          <div className="v7-subs-grid">
            {shown.map(({ a }) => {
              const tier = getTier(a);
              const td = TIER_DEF[tier];
              const s = ASM_STEP[a.assessment.status];
              const reasons = (a.assessment.reasons || []).map((x) => (x === 'High' ? 'ระดับ High' : x)).join(', ');
              return (
                <article key={a.id} className="v7-sub-card urgent" role="button" tabIndex={0} style={{ cursor: 'pointer' }} title="ดูผล Assessment"
                  onClick={() => setAsmView(a)} onKeyDown={(e) => { if (e.key === 'Enter') setAsmView(a); }}>
                  <div className="v7-ac-top">
                    <span className="tier-badge" style={{ color: td.color, background: td.bg }} title={td.label}>{tier} {typeBadgeName(a)}</span>
                    <span className="v7-ac-scope">{a.owner || '—'}</span>
                    <span className="status-pill v7-ac-status rej"><span className="status-dot" />Not passed</span>
                  </div>
                  <h3 style={{ color: 'var(--late)' }}>{a.agentName}</h3>
                  <div className="v7-next-box urgent">
                    <span>Next step</span>
                    <p>{s.text}{reasons ? ` · ไม่ผ่านเพราะ ${reasons}` : ''}</p>
                  </div>
                  <div className="v7-ac-foot">
                    <span>{normalizeProgress(a.devProgress)}%</span>
                    {a.assessment.status === 'fail' && (
                      <button type="button" className="v7-sub-btn pri" disabled={asmBusy === a.id} onClick={(e) => { e.stopPropagation(); requestReassessment(a); }}>{asmBusy === a.id ? '…' : s.btn}</button>
                    )}
                    {a.assessment.status === 'reopened' && (
                      <button type="button" className="v7-sub-btn pri" onClick={(e) => { e.stopPropagation(); window.location.href = `/assess?agent=${encodeURIComponent(a.id)}&review=1`; }}>{s.btn}</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )) : shown.length === 0 ? (
          <div className="v7-inbox-empty">{items.length === 0 ? 'ยังไม่มีรายการที่คุณเป็น Creator' : 'ไม่มีรายการในหมวดนี้'}</div>
        ) : (
          <div className="v7-subs-grid">
            {shown.map(({ a, step, b }) => {
              const st = statusOf(a);
              const tier = getTier(a);
              const td = TIER_DEF[tier];
              const urgent = b === 'needs';
              const openable = a.approvalStatus === 'approved' || a.approvalStatus === 'pending';
              const btnLabel = a.approvalStatus === 'rejected' ? null
                : step.tone === 'act' ? step.text
                : step.tone === 'ok' ? 'See reviews'
                : 'View';
              return (
                <article key={a.id} className={`v7-sub-card ${urgent ? 'urgent' : ''}`}>
                  <div className="v7-ac-top">
                    <span className="tier-badge" style={{ color: td.color, background: td.bg }} title={td.label}>{tier} {typeBadgeName(a)}</span>
                    <span className="v7-ac-scope">{a.owner || '—'}</span>
                    <span
                      className={`status-pill v7-ac-status ${st.cls || ''}`}
                      style={st.sd ? { color: st.sd.color, background: st.sd.bg, borderColor: st.sd.bd } : undefined}
                    >
                      <span className="status-dot" style={st.sd ? { background: st.sd.dot || st.sd.color } : undefined} />
                      {st.lb}
                    </span>
                  </div>
                  <h3>{a.agentName}</h3>
                  <div className={`v7-next-box ${urgent ? 'urgent' : ''}`}>
                    <span>Next step</span>
                    <p>{step.tone === 'act' || step.tone === 'bad' ? `${step.text} — ${step.hint}` : step.hint}</p>
                  </div>
                  <div className="v7-ac-foot">
                    <span>{metaOf(a)}{a.approvalStatus !== 'rejected' && ` · ${normalizeProgress(a.devProgress)}%`}</span>
                    {btnLabel && openable && (
                      <button type="button" className={`v7-sub-btn ${step.tone === 'act' ? 'pri' : ''}`} onClick={() => onOpenAgent?.(a)}>
                        {btnLabel}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      {asmView && (() => {
        const ans = normalizeAnswers(config, asmView.screening?.answers || {});
        const reasons = (asmView.assessment?.reasons || []).map((x) => (x === 'High' ? 'ระดับ High' : x)).join(', ');
        return (
          <div className="mov open" onClick={(e) => { e.stopPropagation(); if (e.target.classList.contains('mov')) setAsmView(null); }}>
            <div className="mbox" role="dialog" aria-label="Assessment result" style={{ maxWidth: 560 }}>
              <button className="mclose" onClick={() => setAsmView(null)} aria-label="Close">✕</button>
              <h2 className="mtitle">Assessment result</h2>
              <div className="msub"><strong style={{ color: 'var(--late)' }}>{asmView.agentName}</strong> · ไม่ผ่าน{reasons ? ` (${reasons})` : ''}</div>
              {Object.keys(ans).length ? (
                <>
                  <ScreeningSide config={config} answers={ans} questionIds={config.questions.map((q) => q.id)} blockKey="blocksDeploy" />
                  <ul className="asr-answers" style={{ marginTop: 12 }}>
                    {config.questions.map((q) => {
                      const o = optionOf(config, q.id, ans[q.id]);
                      const f = fixOf(q, o);
                      return (
                        <li key={q.id}>
                          <span className="as-code">{q.code}</span>
                          <span className="asr-q">{q.th}</span>
                          <span className={`asr-a ${f === 'none' ? '' : 'fix'}`} style={f === 'must' ? { color: 'var(--late)' } : undefined}>{o ? o.th : 'ยังไม่ตอบ'}{f === 'must' ? ' · Required' : f === 'should' ? ' · Suggestion' : ''}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : <div className="v7-inbox-empty">ไม่พบคำตอบที่บันทึกไว้</div>}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
