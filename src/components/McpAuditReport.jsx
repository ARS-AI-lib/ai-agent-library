import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { getFunctions, httpsCallable } from '../lib/callable';
import { ACTION_LABEL, STATUS_LABEL, auditCsv, auditSubject, bangkokStamp, filterAuditRows, groupSearches, statusText } from '../lib/mcpAudit';
import { failMsg } from '../lib/copy';
import '../styles/UsageReport.css';

/**
 * MCP Audit tab of "Usage & Feedback" (2026-12-17) — Admin + Committee only (mcpAuditReport re-checks the role).
 * Who searched, viewed and installed Library skills through an AI tool, and which client name the tool reported.
 */
const PILL = { ok: { bg: '#e6f4ea', fg: '#1e6b34' }, pending: { bg: '#fff4d6', fg: '#8a5a00' }, fail: { bg: '#fde8e6', fg: '#b3261e' } };
const bangkokDay = (offsetDays = 0) => new Date(Date.now() + 7 * 3600e3 - offsetDays * 864e5).toISOString().slice(0, 10);

export default function McpAuditReport() {
  const [from, setFrom] = useState(bangkokDay(6));
  const [to, setTo] = useState(bangkokDay(0));
  const [email, setEmail] = useState('');
  const [action, setAction] = useState('');
  const [skill, setSkill] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openGroups, setOpenGroups] = useState(() => new Set());

  const load = useCallback(() => {
    setData(null); setError('');
    httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'mcpAuditReport')({ from, to, email })
      .then((r) => setData(r.data))
      .catch((e) => setError(failMsg('โหลดข้อมูล MCP audit', e)));
  }, [from, to, email]);
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // Action/Skill/Status are filtered here, AFTER statuses are resolved over every loaded row.
  const rows = useMemo(() => filterAuditRows(data?.rows, { action, status, skill }), [data, action, status, skill]);

  const items = useMemo(() => groupSearches(rows), [rows]);
  const keyOf = (g) => `${g.email}-${g.atMs}`;
  const toggle = (k) => setOpenGroups((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const renderRow = (r, key, child = false) => {
    const st = r._st; const sub = auditSubject(r);
    return (
      <tr key={key} className={child ? 'audit-child' : undefined}>
        <td>{bangkokStamp(r.atMs)}</td>
        <td>{ACTION_LABEL[r.action] || r.action}</td>
        <td>{r.email}</td>
        <td>{r.clientName}</td>
        <td className={sub.tone ? `audit-${sub.tone}` : undefined} title={{ lib: 'มีใน Library', ext: 'ไม่มีใน Library' }[sub.tone]}>{sub.text}</td>
        <td>
          <span style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: 12, background: PILL[st.kind].bg, color: PILL[st.kind].fg }}>{statusText(r)}</span>
          {st.reason && <div style={{ fontSize: 12, color: 'var(--mu2, #6b7280)' }}>{st.reason}</div>}
        </td>
      </tr>
    );
  };

  const exportCsv = () => {
    const blob = new Blob(['﻿', auditCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mcp-audit-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <div className="usage-head">
        <div><h2>MCP Audit</h2></div>
        <button className="btn btn-secondary" onClick={exportCsv} disabled={!rows.length}>↓ Download CSV</button>
      </div>
      <div className="usage-filters">
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label>Email<input type="text" value={email} placeholder="name@arise.tech" onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Action
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">All actions</option>
            {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Skill<input type="text" value={skill} placeholder="name or id" onChange={(e) => setSkill(e.target.value)} /></label>
        <label>Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-sm" onClick={load}>Apply</button>
      </div>
      {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
      {data === null && !error && <div className="tl-center"><div className="spin" /><span>กำลังโหลด MCP audit…</span></div>}
      {data !== null && (
        <>
          <div className="usage-count">{rows.length} events{data.truncated ? ' · ช่วงวันที่นี้มีกิจกรรมเกิน 5,000 รายการ ระบบดึงมาเฉพาะ 5,000 รายการล่าสุดแล้วจึงกรอง ผลกรองอีเมล/Skill/Action จึงอาจไม่ครบ — ย่อช่วงวันที่ให้สั้นลงเพื่อดูให้ครบ' : ''}</div>
          {rows.length === 0 ? <div className="empty-state">ไม่มีกิจกรรม MCP ตามเงื่อนไขนี้</div> : (
            <div className="usage-scroll">
              <div className="audit-legend"><span className="audit-lib">■ มีใน Library</span><span className="audit-ext">■ ไม่มีใน Library</span></div>
              <table className="usage-table">
                <thead><tr><th>Time (Bangkok)</th><th>Action</th><th>Email</th><th>Client</th><th>Skill / Search</th><th>Status</th></tr></thead>
                <tbody>
                  {items.map((x, i) => {
                    if (!x.group) return renderRow(x, `${x.atMs}-${i}`);
                    const k = keyOf(x); const isOpen = openGroups.has(k);
                    return (
                      <Fragment key={k}>
                        <tr>
                          <td>{bangkokStamp(x.atMs)}</td>
                          <td>Search ×{x.count}</td>
                          <td>{x.email}</td>
                          <td>{x.clientName}</td>
                          <td>
                            <button type="button" className="audit-more" aria-expanded={isOpen} onClick={() => toggle(k)}>
                              {isOpen ? '▾' : '▸'} ค้นหา {x.count} คำติดกัน
                            </button>
                            <span className="audit-lib"> · มีใน Library {x.inLib}</span><span className="audit-ext"> · ไม่มี {x.count - x.inLib}</span>
                          </td>
                          <td />
                        </tr>
                        {isOpen && x.rows.map((r, n) => renderRow(r, `${k}-${n}`, true))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
