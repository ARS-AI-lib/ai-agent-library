import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from './PageHeader';
import DeclField from './DeclField';
import { ScreeningQuestions, ScreeningSide } from './ScreeningQuestions';
import { useAuth } from '../hooks/useAuth';
import { useScreeningConfig } from '../hooks/useScreeningConfig';
import { getFunctions, httpsCallable } from '../lib/callable';
import { DECL_FIELDS } from '../lib/declaration';
import { goToField } from '../lib/formFocus';
import { nextItem, isAssessable, declErrorFields } from '../lib/assessmentBackfill';
import { optionOf, normalizeAnswers, fixOf } from '../lib/screening';
import { failMsg } from '../lib/copy';
import '../styles/UsageReport.css';
import '../styles/Screening.css';
import '../styles/AssessBackfill.css';

/**
 * Creator assessment page (/assess, 2026-11-27). Lists the caller's items that still need the
 * screening assessment; one form per item (missing declaration fields + all C questions), then
 * "Submit and next". ?agent=<id> preselects, ?review=1 = re-assessment of an item an approver re-opened
 * (2026-11-30: the old answers are pre-filled, every D and C answer is editable, the options that failed
 * last time are red, and the submit needs an explanation + optional evidence files).
 */
const EVIDENCE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt'];
const EVIDENCE_MAX = 5 * 1024 * 1024;
const toBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const call = (name, payload) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name)(payload).then((r) => r.data);
const FIELDS = [...DECL_FIELDS.map((f) => [f.key, f.label]), ['description', 'Description']];
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }) : '—');
const fmtDue = (d) => { const [y, m, dd] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };

export default function AssessBackfillPage() {
  const { user, loading, roleReady, signIn, domainError } = useAuth();
  const busyRef = useRef(false);
  const config = useScreeningConfig();
  const qs = useMemo(() => new URLSearchParams(window.location.search), []);
  const review = qs.get('review') === '1';
  const mode = review ? 'review' : 'backfill';
  const [data, setData] = useState(null);       // { items, dueDate }
  const [curId, setCurId] = useState(qs.get('agent'));
  const [answers, setAnswers] = useState({});
  const [decl, setDecl] = useState({});
  const [error, setError] = useState('');
  const [declErr, setDeclErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);   // { id, status } after a submit
  const [started, setStarted] = useState(false);
  const [explain, setExplain] = useState('');
  const [files, setFiles] = useState([]);      // File[] (evidence, re-assessment only)

  const load = async () => {
    try { const d = await call('backfillMyItems', {}); setData(d); return d; }
    catch (e) { setError(failMsg('โหลดรายการ', e)); return null; }
  };
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    call('backfillMyItems', {}).then((d) => { if (!cancelled) setData(d); }).catch((e) => { if (!cancelled) setError(failMsg('โหลดรายการ', e)); });
    return () => { cancelled = true; };
  }, [user]);

  const items = data?.items || [];
  const wanted = qs.get('agent');
  const notMine = !!(data && wanted && !items.some((x) => x.id === wanted));
  // Default selection: the first assessable item (once, when no valid ?agent was given).
  useEffect(() => {
    if (!data || started) return;
    setStarted(true);
    if (wanted && items.some((x) => x.id === wanted)) return;
    if (wanted) return;
    const first = items.find((x) => isAssessable(x, mode));
    setCurId(first ? first.id : null);
  }, [data]);   // eslint-disable-line react-hooks/exhaustive-deps

  const cur = items.find((x) => x.id === curId) || null;
  const sync = (id) => { try { const u = new URL(window.location.href); if (id) u.searchParams.set('agent', id); else u.searchParams.delete('agent'); window.history.replaceState(null, '', u); } catch { /* ignore */ } };
  const select = (id) => { sync(id); setCurId(id); setAnswers({}); setDecl({}); setError(''); setDeclErr(''); setResult(null); setExplain(''); setFiles([]); };
  // Re-assessment: start from the previous answers (D + C) — every one stays editable.
  const reassessing = review && cur && isAssessable(cur, 'review');
  useEffect(() => {
    if (!reassessing) return;
    setAnswers(normalizeAnswers(config, cur.answers || {}));
    setDecl({ ...(cur.decl || {}) });
  }, [cur?.id, reassessing]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Options chosen last time that needed fixing (Suggestion or Required) — shown red.
  const flagged = useMemo(() => {
    if (!reassessing) return null;
    const prev = normalizeAnswers(config, cur.answers || {});
    const ids = config.questions.map((q) => { const o = optionOf(config, q.id, prev[q.id]); return o && fixOf(q, o) !== 'none' ? o.id : null; }).filter(Boolean);
    return new Set(ids);
  }, [reassessing, cur?.id, config]);   // eslint-disable-line react-hooks/exhaustive-deps
  const declKeys = reassessing ? ['description', ...DECL_FIELDS.map((f) => f.key)] : (cur?.missingDecl || []);
  async function requestReview(id) {
    if (!window.confirm('ส่งคำขอประเมินใหม่? เมื่อ Approver อนุญาตแล้วจะทำแบบประเมินใหม่ได้')) return;
    setBusy(true); setError('');
    try { await call('backfillSubmit', { agentId: id, mode: 'request' }); await load(); }
    catch (e) { setError(failMsg('ส่งคำขอประเมินใหม่', e)); } finally { setBusy(false); }
  }
  function addFiles(list) {
    const next = [...files, ...list];
    const badType = next.find((f) => !EVIDENCE_EXT.includes((f.name.split('.').pop() || '').toLowerCase()));
    if (badType) { setError(`ไฟล์ ${badType.name}: รองรับเฉพาะรูปภาพ (png, jpg, gif, webp), txt และ pdf`); return; }
    if (next.reduce((n, f) => n + f.size, 0) > EVIDENCE_MAX) { setError('ไฟล์รวมกันต้องไม่เกิน 5 MB'); return; }
    if (next.length > 10) { setError('แนบไฟล์ได้ไม่เกิน 10 ไฟล์'); return; }
    setError(''); setFiles(next);
  }
  const doneCount = items.filter((x) => x.status !== 'not_done').length;

  async function submit() {
    if (busyRef.current) return;
    setError(''); setDeclErr('');
    const missing = declKeys.find((k) => !String(decl[k] ?? '').trim());
    if (missing) {
      const label = FIELDS.find(([k]) => k === missing)?.[1] || missing;
      const none = DECL_FIELDS.find((f) => f.key === missing)?.none;
      const msg = none ? `ใส่ ${label} (หรือติ๊ก "${none}")` : `ใส่ ${label}`;
      setDeclErr(missing); setError(msg); goToField('.abf-wrap', msg, declErrorFields(FIELDS.map(([, l]) => l))); return;
    }
    const unanswered = config.questions.find((q) => !optionOf(config, q.id, answers[q.id]));
    if (unanswered) {
      setError(`ตอบคำถามให้ครบ — ยังไม่ได้ตอบ ${unanswered.code}`);
      setTimeout(() => { const el = document.querySelector(`.abf-wrap [data-q="${unanswered.id}"]`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.querySelector('input[type=radio]')?.focus({ preventScroll: true }); }, 0);
      return;
    }
    if (reassessing && explain.trim().length < 20) {
      setError('อธิบายสิ่งที่แก้ไขอย่างน้อย 20 ตัวอักษร');
      setTimeout(() => document.querySelector('.abf-wrap [data-evidence]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
      return;
    }
    busyRef.current = true; setBusy(true);
    try {
      const evidence = reassessing ? { explanation: explain.trim(), files: await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) }))) } : undefined;
      const r = await call('backfillSubmit', { agentId: cur.id, answers, decl, mode: reassessing ? 'reassess' : mode, evidence });
      setResult({ id: cur.id, status: r.status, level: r.level, reasons: r.reasons || [], answers: { ...answers } });
      const d = await load();
      if (!d) setError('ส่งผลประเมินแล้ว แต่โหลดรายการใหม่ไม่สำเร็จ — โปรดรีเฟรชหน้า');
    } catch (e) {
      if (/already-exists/.test(e?.code || '') || /ประเมินแล้ว/.test(e?.message || '')) { await load(); setError(''); }
      else setError(failMsg('ส่งผลประเมิน', e));
    } finally { busyRef.current = false; setBusy(false); }
  }
  function goNext() {
    const id = nextItem(items, result.id, mode);
    sync(id); setResult(null); setAnswers({}); setDecl({}); setExplain(''); setFiles([]); setCurId(id);
  }

  if (loading) return <div className="tl-center"><div className="spin" /><span>กำลังโหลด…</span></div>;
  if (!user) {
    return (
      <div className="tl-center">
        <h2>Sign in to assess</h2>
        <p style={{ color: 'var(--mu)', fontSize: 13 }}>หน้านี้ใช้ได้เฉพาะบัญชีขององค์กร</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p style={{ color: 'var(--late)' }}>{error}</p>}
      </div>
    );
  }
  if (!roleReady) return <div className="tl-center"><div className="spin" /><span>กำลังตรวจสอบสิทธิ์…</span></div>;

  const allDone = data && !items.some((x) => isAssessable(x, mode));
  // What is left OUTSIDE the current mode: in review mode the untouched items still need a first assessment;
  // in normal mode failed items can be re-assessed. "Everything assessed" is only said when nothing is left.
  const todoFirst = items.filter((x) => x.status === 'not_done');
  const failed = items.filter((x) => x.status === 'fail');
  const doneCard = cur && !isAssessable(cur, mode) && (review && cur.status === 'not_done' ? (
    <div className="abf-note">รายการนี้ยังไม่ได้ประเมิน — ขอประเมินใหม่ได้เฉพาะรายการที่ไม่ผ่าน</div>
  ) : (
    <div className="abf-note">
      ประเมินแล้วโดย {cur.doneBy || '—'} เมื่อ {fmtDate(cur.doneAt)}
      <div className="abf-meta">ผลประเมิน: {cur.status === 'pass' ? 'ผ่าน' : `ไม่ผ่าน${(cur.reasons || []).length ? ` (${cur.reasons.map((x) => (x === 'High' ? 'ระดับ High' : x)).join(', ')})` : ''}`}</div>
      {cur.status === 'fail' && (
        <div style={{ marginTop: 8 }}><button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => requestReview(cur.id)}>Request re-assessment</button></div>
      )}
      {cur.status === 'pending_review' && <div className="abf-meta" style={{ marginTop: 6 }}>ส่งคำขอประเมินใหม่แล้ว — รอ Approver อนุญาต</div>}
      {cur.status === 'reopened' && (
        <div style={{ marginTop: 8 }}>
          <span className="abf-meta">Approver อนุญาตแล้ว — ทำแบบประเมินใหม่ได้</span>
          <div style={{ marginTop: 8 }}><button className="btn btn-primary btn-sm" onClick={() => { window.location.href = `/assess?agent=${encodeURIComponent(cur.id)}&review=1`; }}>Re-assess now</button></div>
        </div>
      )}
    </div>
  ));
  // The stored answers of an assessed item, shown read-only (same result panel as right after submit).
  const doneAnswers = cur && !isAssessable(cur, mode) && cur.status !== 'not_done' ? normalizeAnswers(config, cur.answers || {}) : null;

  return (
    <>
      <PageHeader user={user} />
      <div className="abf-wrap">
        {error && !cur && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
        {!data && !error && <div className="tl-center"><div className="spin" /></div>}
        {data && (
          <>
            {review && <div className="abf-note">ประเมินใหม่ — คำตอบเดิมถูกเติมไว้ให้แล้ว แก้ได้ทุกข้อ ตัวเลือกสีแดงคือข้อที่ไม่ผ่านหรือต้องแก้ในครั้งก่อน ผลจะตัดสินทันทีเมื่อกด Submit</div>}
            <div className="abf-chips">
              {items.map((x) => (
                <button key={x.id} type="button" className={`abf-chip${x.id === curId ? ' cur' : ''}${['fail', 'pending_review', 'reopened'].includes(x.status) ? ' fail' : x.status !== 'not_done' ? ' done' : ''}`} onClick={() => select(x.id)}>
                  {['fail', 'pending_review', 'reopened'].includes(x.status) ? '✕ ' : x.status !== 'not_done' ? '✓ ' : ''}{x.name}
                </button>
              ))}
              <span className="abf-cap">{doneCount} of {items.length} done</span>
            </div>
            {notMine && <div className="abf-note bad">ไม่พบรายการนี้ในความรับผิดชอบของคุณ</div>}
            {items.length === 0 && <div className="empty-state">ไม่มีรายการที่ต้องประเมิน</div>}
            {allDone && !result && review && todoFirst.length > 0 && (
              <div className="abf-note ok">
                ไม่มีรายการที่ได้รับอนุญาตให้ประเมินใหม่ · ยังมี {todoFirst.length} รายการที่ยังไม่ได้ประเมิน
                <div style={{ marginTop: 8 }}><button className="btn btn-primary btn-sm" onClick={() => { window.location.href = '/assess'; }}>ทำรายการที่เหลือ ({todoFirst.length})</button></div>
              </div>
            )}
            {allDone && !result && !(review && todoFirst.length > 0) && (
              <div className="abf-note ok">
                {review ? 'ไม่มีรายการที่ได้รับอนุญาตให้ประเมินใหม่' : todoFirst.length === 0 ? 'ประเมินครบทุกรายการแล้ว' : ''}
                {!review && failed.length > 0 && (
                  <div style={{ marginTop: todoFirst.length === 0 ? 8 : 0 }}>
                    มี {failed.length} รายการที่ไม่ผ่าน — เปิดรายการแล้วกด Request re-assessment เพื่อขอประเมินใหม่
                  </div>
                )}
              </div>
            )}

            {cur && (
              <>
                <div className="abf-title">
                  <h2>{cur.name}</h2>
                  <span className="abf-meta">{cur.tier} · {cur.phase}</span>
                  {data.dueDate && <span className="abf-due">Due {fmtDue(data.dueDate)}</span>}
                </div>
                {doneCard}
                {!result && doneAnswers && Object.keys(doneAnswers).length > 0 && (
                  <section className="fsec">
                    <div className="fsec-h">Assessment result</div>
                    <ScreeningSide config={config} answers={doneAnswers} questionIds={config.questions.map((q) => q.id)} blockKey="blocksDeploy" />
                  </section>
                )}
                {result && (
                  <div className={`abf-note ${result.status === 'fail' ? 'bad' : 'ok'}`}>
                    {result.status === 'fail'
                      ? `ผลประเมินไม่ผ่าน${result.reasons?.length ? ` (${result.reasons.map((x) => (x === 'High' ? 'ระดับ High' : x)).join(', ')})` : ''} — ระบบแจ้งผู้เกี่ยวข้องแล้ว กรุณาแก้ไขและขอประเมินใหม่`
                      : 'ส่งผลประเมินเรียบร้อย — ผ่านเกณฑ์'}
                  </div>
                )}
                {result?.answers && (
                  <section className="fsec">
                    <div className="fsec-h">Assessment result</div>
                    <ScreeningSide config={config} answers={result.answers} questionIds={config.questions.map((q) => q.id)} blockKey="blocksDeploy" />
                  </section>
                )}
                {!result && isAssessable(cur, mode) && (
                  <>
                    {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
                    {declKeys.length > 0 && (
                      <section className="fsec">
                        <div className="fsec-h">1. Declaration</div>
                        <div className="fgrid">
                          {declKeys.map((k) => {
                            if (k === 'description') return (
                              <div key={k} className="fg full">
                                <label>Description <span className="req">*</span></label>
                                <textarea rows={3} value={decl.description || ''} aria-invalid={declErr === k || undefined} onChange={(e) => setDecl((d) => ({ ...d, description: e.target.value }))} />
                              </div>
                            );
                            const f = DECL_FIELDS.find((x) => x.key === k);
                            return f ? <DeclField key={k} field={f} value={decl[k]} error={declErr === k} onChange={(v) => setDecl((d) => ({ ...d, [k]: v }))} /> : null;
                          })}
                        </div>
                      </section>
                    )}
                    <section className="fsec">
                      <div className="fsec-h">{declKeys.length ? '2. ' : ''}Assessment · C1–C11</div>
                      <div>
                        <ScreeningQuestions config={config} questionIds={config.questions.map((q) => q.id)} answers={answers} onChange={(qid, oid) => setAnswers((a) => ({ ...a, [qid]: oid }))} blockKey="blocksDeploy" flagged={flagged} />
                      </div>
                    </section>
                    {reassessing && (
                      <section className="fsec" data-evidence>
                        <div className="fsec-h">3. Evidence of changes</div>
                        <div className="fg full">
                          <label>What did you change? <span className="req">*</span></label>
                          <textarea rows={4} value={explain} onChange={(e) => setExplain(e.target.value)} placeholder="อธิบายว่าแก้ไขอะไรไปบ้าง เช่น ลบข้อมูลลูกค้าจริงออกจาก prompt แล้ว และทดสอบ prompt injection ผ่านแล้ว" />
                          <div className="fhelp">อย่างน้อย 20 ตัวอักษร</div>
                        </div>
                        <div className="fg full">
                          <label>Attach files</label>
                          <input type="file" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt" onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
                          <div className="fhelp">รูปภาพ (png, jpg, gif, webp), txt หรือ pdf — รวมไม่เกิน 5 MB · ไม่บังคับ</div>
                          {files.length > 0 && (
                            <ul className="abf-files">
                              {files.map((f, i) => (
                                <li key={`${f.name}${i}`}>{f.name} · {kb(f.size)} <button type="button" className="btn-sm" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>✕</button></li>
                              ))}
                              <li className="abf-meta">รวม {kb(files.reduce((n, f) => n + f.size, 0))} / 5 MB</li>
                            </ul>
                          )}
                        </div>
                      </section>
                    )}
                    <div className="fsticky">
                      <div className="fmeta">{doneCount} of {items.length} done</div>
                      <div className="fbtns"><button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'Submitting…' : 'Submit and next →'}</button></div>
                    </div>
                  </>
                )}
                {result && (
                  <div className="fsticky">
                    <div className="fmeta">{doneCount} of {items.length} done</div>
                    <div className="fbtns"><button className="btn btn-primary" onClick={goNext}>{nextItem(items, result.id, mode) ? 'Next →' : 'Finish'}</button></div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
