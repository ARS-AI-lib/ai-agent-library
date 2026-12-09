import { useCallback, useEffect, useState } from 'react';
import PageHeader, { BrandMark } from './PageHeader';
import { useAuth } from '../hooks/useAuth';
import { getFunctions, httpsCallable } from '../lib/callable';
import { failMsg } from '../lib/copy';
import { fmtDate } from '../lib/agentUtils';
import { TOOLS, TOOL_NOTE, mcpUrl, setupCommand, daysLeft } from '../lib/mcpConnect';
import '../styles/Connect.css';

const call = (name, data) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name)(data || {}).then((r) => r.data);

// `/connect` — create a personal token and connect an AI tool (Claude Code, Codex, …) to the Library MCP server
// so skills can be installed from inside the tool. Same sign-in gate as /guide; only signed-in company users see it.
export default function ConnectPage() {
  const { user, loading, signIn, domainError } = useAuth();
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState({ days: 30, max: 5 });
  const [label, setLabel] = useState('');
  const [fresh, setFresh] = useState(null);   // { token, expiresAt } — shown once
  const [tool, setTool] = useState('claude-code');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const url = mcpUrl(window.location.origin);

  const reload = useCallback(() => call('listMcpTokens')
    .then((d) => { setRows(d.rows); setMeta({ days: d.days, max: d.max }); })
    .catch((e) => setError(failMsg('โหลดรายการ token', e))), []);
  useEffect(() => { if (user) reload(); }, [user, reload]);

  const act = async (key, fn) => {
    setBusy(key); setError('');
    try { await fn(); await reload(); } catch (e) { setError(failMsg('ทำรายการ', e)); } finally { setBusy(''); }
  };
  const copy = (key, textToCopy) => navigator.clipboard?.writeText(textToCopy).then(() => { setCopied(key); setTimeout(() => setCopied(''), 1500); });

  const card = (children) => (
    <div className="fdl-wrap"><div className="fdl-card"><BrandMark />{children}<a className="v7-back fdl-back" href="/">← AI Agent Library</a></div></div>
  );
  if (loading) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบสิทธิ์…</p></>);
  if (!user) {
    return card(
      <>
        <h2>Sign in to connect your AI tool</h2>
        <p className="fdl-mu">หน้านี้เปิดได้เฉพาะบัญชีขององค์กร</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p className="fdl-err">{error}</p>}
      </>,
    );
  }

  const cmd = setupCommand(tool, url, fresh?.token);
  const activeCount = (rows || []).filter((r) => r.active).length;

  return (
    <div>
      <PageHeader user={user} />
      <div className="cn-page">
        <h1>Connect AI Tools</h1>
        <p className="cn-lead">ติดตั้ง Skill จาก AI Agent Library ลงใน Claude Code, Codex หรือเครื่องมือ AI อื่นที่รองรับ MCP ได้โดยตรง
          สร้าง token ส่วนตัวหนึ่งอัน แล้วเพิ่มเป็น MCP server ในเครื่องมือของคุณหนึ่งครั้ง จากนั้นสั่งเครื่องมือว่า
          “Install the skill … from ai-lib” ได้เลย (เฉพาะ Skill ที่อนุมัติแล้วและมีไฟล์ zip หรือ md ใน Library)</p>

        {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}

        <section className="cn-sec">
          <h2>1. Create a token</h2>
          <div className="cn-row">
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="ชื่อเรียก เช่น MacBook ที่ทำงาน (ไม่บังคับ)" aria-label="Token label" />
            <button className="btn btn-primary" disabled={busy === 'create' || activeCount >= meta.max}
              onClick={() => act('create', async () => { const d = await call('createMcpToken', { label }); setFresh(d); setLabel(''); })}>
              {busy === 'create' ? 'Creating…' : 'Create token'}
            </button>
          </div>
          <div className="cn-help">Token มีอายุ {meta.days} วัน ต่ออายุได้ และมีใช้งานพร้อมกันได้สูงสุด {meta.max} อัน · ถือเป็นรหัสผ่านส่วนตัว อย่าแชร์หรือใส่ในที่สาธารณะ</div>
          {fresh && (
            <div className="cn-fresh" role="status">
              <div><b>Token ของคุณ</b> (แสดงครั้งเดียว ก๊อปเก็บไว้ตอนนี้)</div>
              <code>{fresh.token}</code>
              <button className="btn btn-secondary btn-sm" onClick={() => copy('tok', fresh.token)}>{copied === 'tok' ? 'Copied' : 'Copy token'}</button>
            </div>
          )}
        </section>

        <section className="cn-sec">
          <h2>2. Connect your tool</h2>
          <div className="cn-tabs" role="tablist">
            {TOOLS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tool === t.key} className={`usage-toggle${tool === t.key ? ' on' : ''}`} onClick={() => setTool(t.key)}>{t.label}</button>
            ))}
          </div>
          <div className="cn-help">{TOOL_NOTE[tool]}</div>
          <pre className="cn-code">{cmd}</pre>
          <button className="btn btn-secondary btn-sm" onClick={() => copy('cmd', cmd)}>{copied === 'cmd' ? 'Copied' : 'Copy'}</button>
          {!fresh && <div className="cn-help">แทน {'<YOUR_TOKEN>'} ด้วย token ที่สร้างไว้ (ถ้าไม่ได้เก็บไว้ ให้สร้างอันใหม่)</div>}
        </section>

        <section className="cn-sec">
          <h2>Your tokens</h2>
          {rows === null ? <div className="spin" /> : rows.length === 0 ? <div className="empty-state">ยังไม่มี token</div> : (
            <div className="usage-scroll">
              <table className="usage-table">
                <thead><tr><th>Name</th><th>Token</th><th>Created</th><th>Expires</th><th>Last used</th><th /></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="usage-strong">{r.label}</td>
                      <td className="usage-mono">…{r.hint}</td>
                      <td>{r.createdAt ? fmtDate(new Date(r.createdAt)) : '—'}</td>
                      <td>{r.revoked ? <span className="cn-bad">Revoked</span> : r.active ? `${fmtDate(new Date(r.expiresAt))} (${daysLeft(r.expiresAt)} days)` : <span className="cn-bad">Expired</span>}</td>
                      <td>{r.lastUsedAt ? fmtDate(new Date(r.lastUsedAt)) : 'Never'}</td>
                      <td className="cn-actions">
                        {!r.revoked && <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(`r${r.id}`, () => call('renewMcpToken', { id: r.id }))}>Renew</button>}
                        {!r.revoked && <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(`x${r.id}`, () => call('revokeMcpToken', { id: r.id }))}>Revoke</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
