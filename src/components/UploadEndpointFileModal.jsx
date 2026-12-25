import { useMemo, useRef, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { fileHint, acceptAttrFor, standardFileName } from '../lib/endpointFileName';
import {
  ACCEPT_ATTR, ALLOWED_EXT, MAX_UPLOAD_BYTES,
  attachEndpointFile, setEndpointUrl, restoreSharedEndpoint, canAttachFileTo, formatBytes, validateUploadFile,
} from '../lib/endpointFiles';
import { notifyEvent } from '../lib/notify';
import { failMsg } from '../lib/copy';
import { skillPackageWarning } from '../lib/mcpConnect';
import Hint from './Hint';
import { buildFamilies } from '../lib/childEndpoint';

/**
 * Attach a file to an agent's `endpoint` (2026-08-18).
 *
 * ── Why the agent list is so short ──
 * Eligibility is `deploymentStatus === 'approved'`: 26 agents out of 239.
 * That is the point, not an oversight — an endpoint is where you go to USE a
 * finished thing, so attaching a package to something still at 40% would be
 * publishing an unfinished artefact. The original ask also included
 * "devProgress = 100" and "has a deployment request", but both were dropped
 * after checking live data: all 26 deploy-approved agents are already at 100,
 * and approval implies the request. Extra clauses that filter nothing are just
 * extra places to drift.
 *
 * ── Why the area filter is client-side AND server-side ──
 * This list is UX: it stops an approver hunting through agents they cannot
 * touch. `attachEndpointFile` repeats every check, because a callable is
 * reachable by anyone who knows its name — hiding a button is presentation,
 * never enforcement.
 */
export default function UploadEndpointFileModal({
  onClose, agents = [], role, isAdmin, approveAreas = [], user,
}) {
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [mode, setMode] = useState('file');   // 'file' | 'url' — one or the other, like the 100% flow
  const [url, setUrl] = useState('');
  const inputRef = useRef(null);
  useEscapeKey(onClose);

  const eligible = useMemo(() => {
    const viewer = { isAdmin, role, approveAreas, user };
    return agents
      // Admin: all · creator: own items · approver/staff: stored approveArea.
      // A base-'user' therefore sees ONLY what they created. 2026-08-19:
      // creators included (8 base-'user' creators own a deploy-approved agent);
      // 2026-10-07: moved into canAttachFileTo() so App.jsx can decide whether
      // to show the menu at all with the exact same rule.
      .filter((a) => canAttachFileTo(a, viewer))
      .sort((a, b) => {
        // Most-recently deploy-approved first. `deployDecidedAt` (set by
        // decideDeploy() in PendingApprovalModal on every approve/reject) is
        // the real value — unlike `updatedAt`, it does NOT move when an
        // unrelated later edit touches the agent (e.g. this very modal
        // attaching a file), so the order stays stable once set.
        //
        // 15 of 29 currently-approved agents predate this field (one legacy
        // bulk-approval batch from 2026-08-07, backfilled via
        // functions/backfill-deploy-decided-at.cjs) — the fallback chain
        // below keeps those usable in the meantime and after any future
        // legacy bypass. Ties fall back to createdAt, then agent name, so
        // the order never bounces around when timestamps are identical.
        const ts = (v) => v?.seconds || 0;
        return ts(b.deployDecidedAt) - ts(a.deployDecidedAt)
          || ts(b.updatedAt) - ts(a.updatedAt)
          || ts(b.createdAt) - ts(a.createdAt)
          || (a.agentName || '').localeCompare(b.agentName || '');
      });
  }, [agents, isAdmin, approveAreas, role, user]);

  // Client-side substring filter only — the eligible list is already small
  // (26 agents total today) and this is a picker, not a search feature, so
  // there is no need for the semantic/debounced machinery ControlBar uses.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return eligible;
    return eligible.filter((a) => (a.agentName || '').toLowerCase().includes(q));
  }, [eligible, query]);

  // A linked skill may publish its own endpoint (2026-12-25). `current` follows the live doc after a save.
  const families = useMemo(() => buildFamilies(agents), [agents]);
  const current = agents.find((a) => a.id === selected?.id) || selected;
  const parent = current ? families.parents.get(current.id)?.[0] : null;
  const separate = !!parent && current.ownEndpoint === true;

  async function handleUseShared() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const r = await restoreSharedEndpoint(current.id);
      setResult({ ...r, kind: 'url' });
    } catch (e) {
      setError(failMsg('กลับไปใช้ endpoint ร่วม', e));
    } finally {
      setBusy(false);
    }
  }

  function pickFile(f) {
    setResult(null);
    const err = validateUploadFile(f, selected);
    setError(err);
    setFile(err ? null : f);
  }

  async function handleUpload() {
    if (!selected || !file) return;
    setBusy(true);
    setError('');
    try {
      const r = await attachEndpointFile({ agentId: selected.id, file });
      setResult(r);
      // One notification per upload. An identical re-upload is a server no-op
      // (no new version), so there is nothing to announce.
      if (!r?.unchanged) notifyEvent('file.updated', { agentId: selected.id });
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (e) {
      setError(failMsg('อัปโหลด', e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveUrl() {
    if (!selected || !url.trim()) return;
    setBusy(true);
    setError('');
    try {
      const r = await setEndpointUrl({ agentId: selected.id, url: url.trim() });
      setResult({ ...r, kind: 'url' });
      if (!r?.unchanged) notifyEvent('file.updated', { agentId: selected.id });
      setUrl('');
    } catch (e) {
      setError(failMsg('บันทึก URL', e));
    } finally {
      setBusy(false);
    }
  }

  const existing = String(current?.endpoint || '').trim();

  return (
    <div className="mov open" onClick={(e) => e.target.classList.contains('mov') && onClose()}>
      <div className="mbox" style={{ maxWidth: 520 }}>
        <button className="mclose" onClick={onClose}>✕</button>
        <h2 className="mtitle" style={{ marginBottom: 14 }}>Manage Endpoint File <Hint text="แนบไฟล์ หรือเปลี่ยนเป็น URL ให้ Agent/Skill ที่ Deploy ได้รับอนุมัติแล้ว — ทุกครั้งเป็นเวอร์ชันใหม่ ดูประวัติได้ใน File History" /></h2>

        {eligible.length === 0 ? (
          <div className="msg info" style={{ fontSize: 11.5 }}>
            <span className="dot" style={{ background: '#4a6fa5' }} />
            {isAdmin
              ? 'ยังไม่มี Agent/Skill ที่ Deploy ได้รับอนุมัติ'
              : `ยังไม่มีรายการที่คุณแนบไฟล์ได้ (ต้องเป็นรายการที่คุณสร้าง หรืออยู่ใน Approve area ของคุณ: ${(approveAreas || []).join(', ') || 'ยังไม่ได้กำหนด'})`}
          </div>
        ) : (
          <>
            <div className="fg" style={{ marginBottom: 12 }}>
              <label>1. Select Agent / Skill <span className="hint">{eligible.length} items</span></label>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อ Agent / Skill…"
                style={{ marginBottom: 6 }}
              />
              <div className="uef-pick">
                {visible.length === 0 ? (
                  <div style={{ padding: '10px 12px', fontSize: 11.5, color: 'var(--mu2)' }}>ไม่พบรายการที่ตรงกับ "{query}"</div>
                ) : visible.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`uef-row${selected?.id === a.id ? ' sel' : ''}`}
                    onClick={() => { setSelected(a); setFile(null); setResult(null); setError(''); }}
                  >
                    <span className="uef-name">{a.agentName}</span>
                    {String(a.endpoint || '').trim() && <span className="uef-has">มีไฟล์/ลิงก์แล้ว</span>}
                    {a.ownEndpoint === true && families.parents.has(a.id) && <span className="uef-has">Separate</span>}
                    <span className="uef-area">{(a.approveArea || []).join(', ')}</span>
                  </button>
                ))}
              </div>
            </div>

            {parent && (
              <div className="msg info" style={{ fontSize: 11.5, marginBottom: 12, alignItems: 'center', gap: 8 }}>
                <span className="dot" style={{ background: '#4a6fa5' }} />
                <span style={{ flex: 1 }}>
                  {separate
                    ? <>Skill นี้ใช้ endpoint ของตัวเอง แยกจาก <strong>{parent.agentName}</strong></>
                    : <>Skill นี้ผูกกับ <strong>{parent.agentName}</strong> — ถ้าบันทึก จะใช้ endpoint ของตัวเอง มี rating แยก และไม่เปลี่ยนตามตัวหลักอีก</>}
                </span>
                {separate && (
                  <button type="button" className="btn-sm" disabled={busy} onClick={handleUseShared}>Use shared endpoint</button>
                )}
              </div>
            )}

            <div className="fg" style={{ marginBottom: 12 }}>
              <label>2. Endpoint type</label>
              <div className="usage-filters" role="tablist" aria-label="Endpoint type" style={{ margin: 0 }}>
                <button type="button" role="tab" aria-selected={mode === 'file'} className={`usage-toggle${mode === 'file' ? ' on' : ''}`} onClick={() => { setMode('file'); setError(''); setResult(null); }}>Upload file</button>
                <button type="button" role="tab" aria-selected={mode === 'url'} className={`usage-toggle${mode === 'url' ? ' on' : ''}`} onClick={() => { setMode('url'); setError(''); setResult(null); }}>Use URL</button>
              </div>
            </div>

            {mode === 'url' && (
              <div className="fg" style={{ marginBottom: 12 }}>
                <label>3. Endpoint URL <Hint text="ลิงก์ http/https ของ Agent/Skill — เปลี่ยนจากไฟล์เป็น URL ได้ ไฟล์เดิมยังเก็บอยู่ใน File History" /></label>
                <input type="text" value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder="https://…" />
              </div>
            )}

            {mode === 'file' && (<div className="fg" style={{ marginBottom: 12 }}>
              <label>
                3. Select File{' '}
                <Hint text={`${fileHint(selected)} · ขนาดไม่เกิน ${formatBytes(MAX_UPLOAD_BYTES)} — ผู้ดาวน์โหลดต้อง sign in ก่อน`} />
              </label>
              <div
                className={`uef-drop${file ? ' has' : ''}`}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              >
                {file ? `${file.name} · ${formatBytes(file.size)}` : 'Click to select file'}
              </div>
              {file && selected && (
                <div className="fhelp">Will be saved as: <code>{standardFileName({ agentId: selected.id, agentName: selected.agentName, ext: file.name.split('.').pop() })}</code> — ระบบตั้งชื่อไฟล์ให้ตามมาตรฐานอัตโนมัติ</div>
              )}
              <input
                ref={inputRef}
                type="file"
                accept={selected ? acceptAttrFor(selected) : ACCEPT_ATTR}
                style={{ display: 'none' }}
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
              />
            </div>)}

            {/* An endpoint is a single field, so uploading REPLACES whatever is
                there. 38 agents currently point at the internal GitLab — losing
                one of those silently would be a genuine data loss, so the old
                value is shown in full before the button is pressed. */}
            {selected && existing && (
              <div className="msg warn" style={{ fontSize: 11.5, marginBottom: 12, alignItems: 'flex-start' }}>
                <span className="dot" style={{ background: 'var(--msg-warn-fg)', marginTop: 5, flexShrink: 0 }} />
                <span>
                  <strong>{selected.agentName}</strong> มี endpoint อยู่แล้ว การบันทึกจะ<strong>แทนที่</strong>ค่าเดิมเป็นเวอร์ชันใหม่ (เวอร์ชันเดิมยังดูได้ใน File History)
                  <span style={{ display: 'block', marginTop: 3, wordBreak: 'break-all', color: 'var(--mu)', fontSize: 10.5 }}>{existing}</span>
                </span>
              </div>
            )}

            {error && (
              <div className="msg error" style={{ fontSize: 11.5, marginBottom: 12 }}>
                <span className="dot" style={{ background: '#ea4335' }} />{error}
              </div>
            )}
            {result?.ok && (
              <div className="msg success" style={{ fontSize: 11.5, marginBottom: 12, alignItems: 'flex-start' }}>
                <span className="dot" style={{ background: 'var(--msg-success-fg)', marginTop: 5, flexShrink: 0 }} />
                <span>
                  {result.kind === 'url'
                    ? <>เปลี่ยน endpoint เป็น URL ใหม่เรียบร้อย{result.unchanged ? ' (เหมือนเดิม ไม่มีการเปลี่ยนแปลง)' : ''}</>
                    : <>แนบ <strong>{result.name}</strong> ({formatBytes(result.size)}) เรียบร้อย</>}
                  <span style={{ display: 'block', marginTop: 3, wordBreak: 'break-all', color: 'var(--mu)', fontSize: 10.5 }}>{result.endpoint}</span>
                  {result.replacedEndpoint && (
                    <span style={{ display: 'block', marginTop: 3, color: 'var(--mu)', fontSize: 10.5 }}>
                      แทนที่ค่าเดิม: {result.replacedEndpoint}
                    </span>
                  )}
                </span>
              </div>
            )}
            {result?.ok && skillPackageWarning(result.skillPackage) && (
              <div className="msg warn" role="status" style={{ fontSize: 11.5, marginBottom: 12 }}>
                <span className="dot" style={{ background: 'var(--msg-warn-fg)' }} />
                {skillPackageWarning(result.skillPackage)}
              </div>
            )}

            <div className="btn-group">
              <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Close</button>
              {mode === 'url' ? (
                <button className="btn btn-primary" onClick={handleSaveUrl} disabled={busy || !selected || !url.trim()}>
                  {busy ? 'Saving…' : 'Save URL'}
                </button>
              ) : (
                <button className="btn btn-primary" onClick={handleUpload} disabled={busy || !selected || !file}>
                  {busy ? 'Uploading…' : 'Upload'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
