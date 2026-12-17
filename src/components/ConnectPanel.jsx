import { useCallback, useEffect, useState } from 'react';
import { getFunctions, httpsCallable } from '../lib/callable';
import { failMsg } from '../lib/copy';
import { fmtDate } from '../lib/agentUtils';
import { TOOLS, OAUTH_TOOLS, TOOL_NOTE, OAUTH_STEPS, CAPABILITIES, EXPIRY_WARN_DAYS, mcpUrl, setupCommand, setupCommandOAuth, daysLeft } from '../lib/mcpConnect';
import CopyBox from './CopyBox';
import '../styles/Connect.css';

const call = (name, data) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name)(data || {}).then((r) => r.data);

// Content of "Connect AI Tools": create a personal token and connect an AI tool (Claude Code, Codex, …) to the
// Library MCP server. Shown in a popup (ConnectModal) and on the standalone /connect page (ConnectPage, which
// holds the sign-in gate). Render it only for a signed-in company user — the callables re-check on the server.
export default function ConnectPanel() {
  const [rows, setRows] = useState(null);
  const [grants, setGrants] = useState(null);
  const [otool, setOtool] = useState('claude-enterprise');
  const [meta, setMeta] = useState({ days: 30, max: 5 });
  const [label, setLabel] = useState('');
  const [fresh, setFresh] = useState(null);   // { token, expiresAt } — shown once
  const [tool, setTool] = useState('claude-code');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const url = mcpUrl(window.location.origin);

  const reload = useCallback(() => Promise.all([
    call('listMcpTokens').then((d) => { setRows(d.rows); setMeta({ days: d.days, max: d.max }); }).catch((e) => setError(failMsg('โหลดรายการ token', e))),
    call('listMcpGrants').then((d) => setGrants(d.rows)).catch(() => setGrants([])),
  ]), []);
  useEffect(() => { reload(); }, [reload]);
  // Refresh when the user comes back to this tab (e.g. after installing a skill) so "Last used" is current.
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [reload]);

  const act = async (key, fn) => {
    setBusy(key); setError('');
    try { await fn(); await reload(); } catch (e) { setError(failMsg('ทำรายการ', e)); } finally { setBusy(''); }
  };

  const cmd = setupCommand(tool, url, fresh?.token);
  const activeCount = (rows || []).filter((r) => r.active).length;
  const soon = (rows || []).filter((r) => r.active && daysLeft(r.expiresAt) <= EXPIRY_WARN_DAYS);

  return (
    <div className="cn-page">
      <h1>Connect AI Tools</h1>

      {error && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{error}</div>}
      {soon.length > 0 && (
        <div className="msg warn" role="status" style={{ marginBottom: 12 }}>
          <span className="dot" style={{ background: 'var(--msg-warn-fg)' }} />
          Token {soon.map((r) => `${r.label} (…${r.hint}) เหลือ ${daysLeft(r.expiresAt)} วัน`).join(', ')} — กด Renew ที่ตาราง Your tokens เพื่อต่ออายุ (ไม่ต้องตั้งค่าเครื่องมือใหม่ ใช้ token เดิมต่อได้)
        </div>
      )}

      <section className="cn-sec">
        <h2>What you can do</h2>
        <div className="cn-help" style={{ marginTop: 0, marginBottom: 8 }}>เมื่อเชื่อมต่อแล้ว สั่งให้ AI ทำสิ่งเหล่านี้ได้ กดแต่ละหัวข้อเพื่อดูวิธี</div>
        {CAPABILITIES.map((c) => (
          <details className="cn-cap" key={c.key}>
            <summary><b>{c.label}</b><span className="cn-cap-sum">{c.summary}</span></summary>
            <ul className="cn-cap-how">{c.how.map((h) => <li key={h}>{h}</li>)}</ul>
            <CopyBox text={c.prompt} label="Copy prompt" />
          </details>
        ))}
      </section>

      <section className="cn-sec">
        <h2>Connect your tool</h2>
        <div className="cn-help" style={{ marginTop: 0, marginBottom: 8 }}>ใส่แค่ URL ของ server — เครื่องมือจะเปิดเบราว์เซอร์ให้ลงชื่อเข้าใช้ด้วย Google ขององค์กร ไม่ต้องสร้างหรือก๊อป token</div>
        <div className="cn-tabs" role="tablist">
          {OAUTH_TOOLS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={otool === t.key} className={`usage-toggle${otool === t.key ? ' on' : ''}`} onClick={() => setOtool(t.key)}>{t.label}</button>
          ))}
        </div>
        <ol className="cn-steps">
          {OAUTH_STEPS[otool].steps.map((st, i) => (
            <li key={`${otool}-${i}`}>
              <span className="cn-step-n">{i + 1}</span>
              <div className="cn-step-b">
                <div className="cn-step-t">{st.text}</div>
                {st.copy && <CopyBox text={setupCommandOAuth(otool, url)} label="Copy" className="cn-cmd" />}
              </div>
            </li>
          ))}
        </ol>
        {OAUTH_STEPS[otool].note && <div className="cn-help">{OAUTH_STEPS[otool].note}</div>}
      </section>

      <section className="cn-sec">
        <h2>Connected apps</h2>
        {grants === null ? <div className="spin" /> : grants.length === 0 ? <div className="empty-state">ยังไม่มีเครื่องมือที่เชื่อมต่อด้วยการลงชื่อเข้าใช้</div> : (
          <div className="usage-scroll">
            <table className="usage-table">
              <thead><tr><th>App</th><th>Connected</th><th>Last used</th><th>Status</th><th /></tr></thead>
              <tbody>
                {grants.map((g) => (
                  <tr key={g.id}>
                    <td className="usage-strong">{g.clientName}</td>
                    <td>{g.createdAt ? fmtDate(new Date(g.createdAt)) : '—'}</td>
                    <td>{g.lastUsedAt ? fmtDate(new Date(g.lastUsedAt)) : 'Never'}</td>
                    <td>{g.active ? 'Active' : <span className="cn-bad">Revoked / expired</span>}</td>
                    <td className="cn-actions">{g.active && <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act(`g${g.id}`, () => call('revokeMcpGrant', { id: g.id }))}>Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="cn-sec cn-adv">
        <summary><h2 style={{ display: 'inline' }}>Advanced: personal token</h2></summary>
        <div className="cn-help">ใช้เมื่อเครื่องมือของคุณยังไม่รองรับการลงชื่อเข้าใช้ด้วย Google · token ใช้แทนรหัสผ่านและต้องเก็บเป็นความลับ</div>
      <section className="cn-sec">
        <h2>Create a token</h2>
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
            <CopyBox text={fresh.token} label="Copy token" />
          </div>
        )}
      </section>

      <section className="cn-sec">
        <h2>Connect with a token</h2>
        <div className="cn-tabs" role="tablist">
          {TOOLS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tool === t.key} className={`usage-toggle${tool === t.key ? ' on' : ''}`} onClick={() => setTool(t.key)}>{t.label}</button>
          ))}
        </div>
        <div className="cn-help">{TOOL_NOTE[tool]}</div>
        <CopyBox text={cmd} label="Copy command" className="cn-cmd" />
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
                    <td>{r.revoked ? <span className="cn-bad">Revoked</span> : r.active ? <span className={daysLeft(r.expiresAt) <= EXPIRY_WARN_DAYS ? 'cn-soon' : ''}>{`${fmtDate(new Date(r.expiresAt))} (${daysLeft(r.expiresAt)} days)`}</span> : <span className="cn-bad">Expired</span>}</td>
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
      </details>
    </div>
  );
}
