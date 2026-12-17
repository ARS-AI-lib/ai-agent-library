import { useEffect, useState } from 'react';
import { BrandMark } from './PageHeader';
import { useAuth } from '../hooks/useAuth';
import { getFunctions, httpsCallable } from '../lib/callable';
import { failMsg } from '../lib/copy';

const call = (name, data) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name)(data || {}).then((r) => r.data);
const KEYS = ['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'resource'];

// `/oauth/consent` — where /oauth/authorize sends the browser (2026-12-12). The user signs in with the same company
// Google sign-in as the web app, sees which AI tool is asking, and allows or cancels. The code is issued by the
// oauthApprove callable (company gate + redirect allowlist re-checked there); this page never builds the redirect itself.
export default function OAuthConsentPage() {
  const { user, role, loading, signIn, domainError } = useAuth();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const q = new URLSearchParams(window.location.search);
  const params = Object.fromEntries(KEYS.filter((k) => q.get(k)).map((k) => [k, q.get(k)]));

  useEffect(() => {
    if (!user || !role) return;
    call('oauthClientInfo', params).then(setInfo).catch((e) => setError(failMsg('ตรวจสอบคำขอเชื่อมต่อ', e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, role]);

  const card = (children) => <div className="fdl-wrap"><div className="fdl-card"><BrandMark />{children}</div></div>;
  const decide = async (deny) => {
    setBusy(true); setError('');
    try { const d = await call('oauthApprove', { ...params, deny }); window.location.replace(d.redirectTo); }
    catch (e) { setError(failMsg('ทำรายการ', e)); setBusy(false); }
  };

  if (loading) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบสิทธิ์…</p></>);
  if (!user) {
    return card(
      <>
        <h2>Sign in to connect your AI tool</h2>
        <p className="fdl-mu">ลงชื่อเข้าใช้ด้วยบัญชี Google ขององค์กร (arise.tech / infinitaskt.com) เพื่อให้เครื่องมือ AI ค้นหาและติดตั้ง Skill จาก AI Agent Library</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p className="fdl-err">{error}</p>}
      </>,
    );
  }
  if (!role) return card(<><h2>ยังไม่ได้รับสิทธิ์เข้าใช้งาน</h2><p className="fdl-mu">บัญชี {user.email} ยังไม่มี role — ติดต่อ admin เพื่อขอสิทธิ์ ระบบไม่ได้อนุญาตให้เครื่องมือ AI เชื่อมต่อ</p></>);
  if (error && !info) return card(<><h2>เชื่อมต่อไม่ได้</h2><p className="fdl-err">{error}</p></>);
  if (!info) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบคำขอ…</p></>);
  return card(
    <>
      <h2>Allow {info.clientName} to access AI Agent Library?</h2>
      <p className="fdl-mu">{info.clientName} จะค้นหา ดูรายละเอียด และติดตั้ง Skill จาก Library ในนามของ <b>{user.email}</b> (อ่านอย่างเดียว ไม่แก้ไขข้อมูลใน Library) · เมื่อกด Allow ระบบจะกลับไปที่ {info.returnHost}</p>
      {error && <p className="fdl-err">{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button className="btn btn-primary" disabled={busy} onClick={() => decide(false)}>Allow</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => decide(true)}>Cancel</button>
      </div>
      <p className="fdl-mu" style={{ marginTop: 14 }}>เพิกถอนได้ทุกเมื่อที่หน้า Connect AI Tools → Connected apps</p>
    </>,
  );
}
