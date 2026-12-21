import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import PageHeader from './PageHeader';
import { useAuth } from '../hooks/useAuth';
import { db } from '../lib/firebase';
import { getFunctions, httpsCallable } from '../lib/callable';
import { failMsg } from '../lib/copy';
import { isExternal } from '../lib/external';
import { useIncludeExternal } from '../hooks/useIncludeExternal';
import IncludeExternalToggle from './IncludeExternalToggle';
import ExternalPill from './ExternalPill';
import { WORK_TYPES, STATUS_ORDER, statusLabel, rowToChoice, downloadReviewCsv, canSeeSdlcReview, chunk, progressText, partialText, makeLatest, batchDone } from '../lib/sdlcReview';
import '../styles/UsageReport.css';
import '../styles/SdlcReview.css';

/**
 * /sdlc-review — a person confirms (or edits) the AI's SDLC process suggestion for existing items.
 * The AI never writes to an item; every change goes through applySdlcMapping (server checks permission).
 */
const call = (name, payload) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name, name === 'suggestSdlc' ? { timeout: 120000 } : undefined)(payload).then((r) => r.data);
const BATCH = 20;
const emptyEdit = (row) => {
  const c = rowToChoice(row);
  return { notSdlc: !!(c && c.notApplicable), p1: c?.processes?.[0] || '', p2: c?.processes?.[1] || '', useCase: c?.useCase || '', workType: c?.notApplicable?.workType || '', reason: c?.notApplicable?.reason || '' };
};

export default function SdlcReviewPage() {
  const { user, role, loading, roleReady, signIn, domainError } = useAuth();
  const [includeExternal] = useIncludeExternal();
  const aliveRef = useRef(true);
  const latest = useRef(makeLatest());
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  const [status, setStatus] = useState('no_process');
  const [data, setData] = useState(null);       // { rows, truncated }
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [aiBanner, setAiBanner] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [area, setArea] = useState('');
  const [owner, setOwner] = useState('');
  const [q, setQ] = useState('');
  const [skipped, setSkipped] = useState(() => new Set());   // session-only
  const [editing, setEditing] = useState(null);              // { id, ...fields }
  const [rowBusy, setRowBusy] = useState('');
  const [accepting, setAccepting] = useState('');            // row id showing the confirm step
  const [procs, setProcs] = useState([]);
  const [ucs, setUcs] = useState([]);

  const load = async (st = status) => {
    const tok = latest.current.next();
    try { const d = await call('listSdlcReview', { status: st, includeExternal }); if (aliveRef.current && latest.current.isLatest(tok)) { setData(d); setError(''); } }
    catch (e) { if (aliveRef.current && latest.current.isLatest(tok)) setError(failMsg('โหลดรายการ', e)); }
  };
  useEffect(() => { if (user && roleReady) { setData(null); load(status); } }, [user, roleReady, status, includeExternal]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user || !roleReady) return;
    Promise.all([getDocs(collection(db, 'sdlcProcesses')), getDocs(collection(db, 'sdlcUseCases'))]).then(([p, u]) => {
      if (!aliveRef.current) return;
      setProcs(p.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.name));
      setUcs(u.docs.map((d) => d.data()).filter((x) => x.name));
    }).catch(() => {});
  }, [user, roleReady]);

  const procName = useMemo(() => Object.fromEntries(procs.map((p) => [p.id, p.name])), [procs]);
  const label = (id) => (!procName[id] ? id : /^\d/.test(id) ? `${id} ${procName[id]}` : procName[id]);
  const rows = useMemo(() => data?.rows || [], [data]);
  const areaOpts = useMemo(() => [...new Set(rows.flatMap((r) => r.approveArea))].sort(), [rows]);
  const ownerOpts = useMemo(() => [...new Set(rows.map((r) => r.owner).filter(Boolean))].sort(), [rows]);
  const shown = useMemo(() => rows.filter((r) => !skipped.has(r.id)
    && (!area || r.approveArea.includes(area)) && (!owner || r.owner === owner)
    && (!q || r.name.toLowerCase().includes(q.toLowerCase()))), [rows, skipped, area, owner, q]);

  async function save(row, payload) {
    setRowBusy(row.id); setError('');
    try {
      await call('applySdlcMapping', { agentId: row.id, ...payload });
      if (!aliveRef.current) return;
      setData((d) => ({ ...d, rows: d.rows.filter((r) => r.id !== row.id) }));
      setEditing(null); setAccepting('');
      setInfo(`Saved: ${row.name}`);
    } catch (e) { if (aliveRef.current) setError(failMsg('บันทึก', e)); }
    finally { if (aliveRef.current) setRowBusy(''); }
  }
  const acceptPayload = (row) => {
    const c = rowToChoice(row); if (!c) return null;
    return c.notApplicable ? { processes: [], notApplicable: c.notApplicable } : { processes: c.processes, ...(c.useCase ? { useCase: c.useCase } : {}) };
  };
  const editPayload = (ed) => {
    if (ed.notSdlc) return ed.workType ? { processes: [], notApplicable: { workType: ed.workType, reason: ed.reason.trim() } } : null;
    const processes = [ed.p1, ed.p2].filter(Boolean);
    if (!processes.length || (processes.length === 2 && processes[0] === processes[1])) return null;
    return { processes, ...(ed.useCase ? { useCase: ed.useCase } : {}) };
  };

  async function analyze(mode) {
    if (busy) return;
    setBusy(true); setError(''); setInfo(''); setAiBanner('');
    try {
      let ids;
      if (mode === 'missing') {
        const d = await call('listSdlcReview', { status: 'no_process', includeExternal });
        ids = d.rows.filter((r) => !r.suggestion).map((r) => r.id);
      } else {
        const snap = await getDocs(collection(db, 'agents'));
        ids = snap.docs.filter((x) => { const a = x.data(); return (includeExternal || !isExternal(a)) && a.approvalStatus === 'approved' && a.archived !== true && a.internalTool !== true && !a.sdlcNotApplicable && (Array.isArray(a.sdlcProcessMapping) ? a.sdlcProcessMapping.length : !!a.sdlcProcessMapping); }).map((x) => x.id);
      }
      if (!ids.length) { setInfo('ไม่มีรายการที่ต้องวิเคราะห์'); return; }
      const batches = chunk(ids, BATCH); let done = 0; let stopped = false;
      for (let b = 0; b < batches.length; b++) {
        setProgress(progressText(b + 1, batches.length));
        let r;
        try { r = await call('suggestSdlc', { agentIds: batches[b], mode }); }
        catch (e) { setAiBanner(partialText(done, ids.length)); setError(failMsg('วิเคราะห์', e)); stopped = true; break; }
        done = batchDone(done, r.results);
        if (r.error) { setAiBanner(partialText(done, ids.length)); stopped = true; break; }
      }
      if (done === ids.length) setInfo(`วิเคราะห์เสร็จ ${ids.length} รายการ`);
      else if (!stopped) setInfo(`วิเคราะห์ ${done} รายการ (ข้ามรายการที่ไม่มีสิทธิ์ตรวจสอบ)`);
    } catch (e) { setError(failMsg('วิเคราะห์', e)); }
    finally {
      const st = mode === 'existing' ? 'maybe_wrong' : 'no_process';
      setProgress(''); setBusy(false);
      if (status === st) await load(st); else setStatus(st);   // one load path: the status effect loads when it changes
    }
  }

  if (loading) return <div className="tl-center"><div className="spin" /><span>กำลังโหลด…</span></div>;
  if (!user) {
    return (
      <div className="tl-center">
        <h2>Sign in to continue</h2>
        <p style={{ color: 'var(--mu)', fontSize: 13 }}>หน้านี้ใช้ได้เฉพาะบัญชีขององค์กร</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p style={{ color: 'var(--late)' }}>{error}</p>}
      </div>
    );
  }
  if (!roleReady) return <div className="tl-center"><div className="spin" /><span>กำลังตรวจสิทธิ์…</span></div>;

  const ed = editing;
  const setEd = (patch) => setEditing((e) => ({ ...e, ...patch }));
  const ucOpts = (pid) => ucs.filter((u) => u.processId === pid).map((u) => u.name);

  return (
    <>
      <PageHeader user={user} />
      <div className="usage-page sgr-wrap">
        <div className="usage-head">
          <div>
            <h2>SDLC Mapping Review</h2>
            <p className="sgr-sub">AI แนะนำ Process ให้ แต่ไม่เขียนข้อมูลเอง — ต้องมีคนกดยืนยันทุกรายการ (เห็นเฉพาะรายการที่คุณมีสิทธิ์)</p>
          </div>
          <div className="sgr-actions">
            <IncludeExternalToggle />
            {canSeeSdlcReview(role) && <button className="btn btn-primary" onClick={() => analyze('missing')} disabled={busy}>Analyze</button>}
            {canSeeSdlcReview(role) && <button className="btn btn-secondary" onClick={() => analyze('existing')} disabled={busy}>Check existing mappings</button>}
            <button className="btn btn-secondary" onClick={() => downloadReviewCsv(shown, undefined, includeExternal)} disabled={!shown.length}>↓ Download CSV</button>
          </div>
        </div>

        <div className="usage-filters">
          <label>Status
            <select value={status} disabled={busy} onChange={(e) => { setStatus(e.target.value); setSkipped(new Set()); setEditing(null); setAccepting(''); }}>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </label>
          <label>Area
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">All areas</option>{areaOpts.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label>Owner
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">All owners</option>{ownerOpts.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label>Search
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name…" />
          </label>
        </div>

        {!canSeeSdlcReview(role) && <div className="sgr-note">รายการที่แสดงคือ Agent/Skill ของคุณเอง — ใช้ Accept / Edit / Skip ได้ตามปกติ (ปุ่ม Analyze ใช้ได้เฉพาะผู้ดูแล)</div>}
        {progress && <div className="sgr-note">{progress}</div>}
        {aiBanner && <div className="msg error sgr-banner"><span className="dot" style={{ background: '#ea4335' }} />{aiBanner}</div>}
        {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
        {info && <div className="sgr-note sgr-ok">{info}</div>}
        {data?.truncated && <div className="sgr-note">แสดงเพียงบางส่วนของรายการ — จัดการแล้วโหลดใหม่เพื่อดูส่วนที่เหลือ</div>}
        {!data && !error && <div className="tl-center"><div className="spin" /><span>กำลังโหลดรายการ…</span></div>}

        {data && (
          <>
            <div className="usage-count">{shown.length} item{shown.length === 1 ? '' : 's'}{skipped.size ? ` · ${skipped.size} skipped this session` : ''}</div>
            {!shown.length ? <div className="empty-state">ไม่มีรายการในสถานะนี้</div> : (
              <div className="sgr-list">
                {shown.map((r) => {
                  const s = r.suggestion; const c = rowToChoice(r); const busyRow = rowBusy === r.id;
                  const isEd = ed && ed.id === r.id;
                  return (
                    <div className={`sgr-row${r.external ? ' ext-muted' : ''}`} key={r.id}>
                      <div className="sgr-main">
                        <div className="usage-strong">{r.name} {r.external && <ExternalPill />} <span className={`sgr-pill sgr-${r.status}`}>{statusLabel(r.status)}</span></div>
                        <div className="usage-dim">{r.owner || '—'} · {r.approveArea.join(', ') || '—'}</div>
                        <div className="sgr-cur"><span className="usage-dim">Current:</span> {r.current || '—'}</div>
                        {s ? (
                          <div className="sgr-sug">
                            <span className="usage-dim">AI:</span>{' '}
                            {s.verdict === 'sdlc' && (s.processes || []).map((p) => <span className="sgr-chip" key={p.id}>{label(p.id)}</span>)}
                            {s.verdict === 'sdlc' && s.useCase && <span className="usage-dim"> · Use case: {s.useCase}</span>}
                            {s.verdict === 'not_sdlc' && <span className="sgr-chip">Not in SDLC · {s.workType}</span>}
                            {s.verdict === 'unsure' && <span className="usage-dim">Unsure</span>}
                            {s.reason && <div className="usage-dim sgr-reason">{s.reason}</div>}
                          </div>
                        ) : <div className="usage-dim">ยังไม่ได้วิเคราะห์ — กด Analyze</div>}
                        {accepting === r.id && c && (
                          <div className="sgr-confirm">
                            <b>{r.current || '(none)'}</b> → <b>{c.notApplicable ? `Not in SDLC · ${c.notApplicable.workType}` : c.processes.map(label).join(' + ')}</b>
                            {c.notApplicable?.reason && <div className="usage-dim">{c.notApplicable.reason}</div>}
                            <div className="sgr-btns">
                              <button className="btn btn-primary btn-sm" disabled={busyRow} onClick={() => save(r, acceptPayload(r))}>{busyRow ? 'Saving…' : 'Confirm'}</button>
                              <button className="btn btn-secondary btn-sm" disabled={busyRow} onClick={() => setAccepting('')}>Cancel</button>
                            </div>
                          </div>
                        )}
                        {isEd && (
                          <div className="sgr-edit">
                            <label className="sgr-chk"><input type="checkbox" checked={ed.notSdlc} onChange={(e) => setEd({ notSdlc: e.target.checked })} /> Not in SDLC</label>
                            {ed.notSdlc ? (
                              <>
                                <label>Work type
                                  <select value={ed.workType} onChange={(e) => setEd({ workType: e.target.value })}>
                                    <option value="">Select…</option>{WORK_TYPES.map((w) => <option key={w} value={w}>{w}</option>)}
                                  </select>
                                </label>
                                <label>Reason
                                  <input value={ed.reason} maxLength={500} onChange={(e) => setEd({ reason: e.target.value })} placeholder="ทำไมงานนี้ไม่อยู่ใน SDLC" />
                                </label>
                              </>
                            ) : (
                              <>
                                <label>Process 1
                                  <select value={ed.p1} onChange={(e) => setEd({ p1: e.target.value, useCase: '' })}>
                                    <option value="">Select…</option>{procs.map((p) => <option key={p.id} value={p.id}>{label(p.id)}{p.stage ? ` (${p.stage})` : ''}</option>)}
                                  </select>
                                </label>
                                <label>Process 2 (optional)
                                  <select value={ed.p2} onChange={(e) => setEd({ p2: e.target.value })}>
                                    <option value="">None</option>{procs.filter((p) => p.id !== ed.p1).map((p) => <option key={p.id} value={p.id}>{label(p.id)}</option>)}
                                  </select>
                                </label>
                                <label>Use case (of Process 1)
                                  <select value={ed.useCase} disabled={!ed.p1} onChange={(e) => setEd({ useCase: e.target.value })}>
                                    <option value="">None</option>{ucOpts(ed.p1).map((u) => <option key={u} value={u}>{u}</option>)}
                                  </select>
                                </label>
                              </>
                            )}
                            <div className="sgr-btns">
                              <button className="btn btn-primary btn-sm" disabled={busyRow || !editPayload(ed)} onClick={() => save(r, editPayload(ed))}>{busyRow ? 'Saving…' : 'Save'}</button>
                              <button className="btn btn-secondary btn-sm" disabled={busyRow} onClick={() => setEditing(null)}>Cancel</button>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="sgr-btns sgr-side">
                        <button className="btn btn-primary btn-sm" disabled={!c || busyRow} title={c ? '' : 'ไม่มีคำแนะนำที่ใช้ได้'} onClick={() => { setEditing(null); setAccepting(r.id); }}>Accept</button>
                        <button className="btn btn-secondary btn-sm" disabled={busyRow} onClick={() => { setAccepting(''); setEditing({ id: r.id, ...emptyEdit(r) }); }}>Edit</button>
                        <button className="btn btn-secondary btn-sm" disabled={busyRow} onClick={() => setSkipped((p) => new Set(p).add(r.id))}>Skip</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
