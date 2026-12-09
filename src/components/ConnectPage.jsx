import { useState } from 'react';
import PageHeader, { BrandMark } from './PageHeader';
import ConnectPanel from './ConnectPanel';
import { useAuth } from '../hooks/useAuth';
import { failMsg } from '../lib/copy';

// `/connect` — standalone link to "Connect AI Tools" (the same panel also opens as a popup in the app).
// Gate: useAuth only yields a user for a verified company account (arise.tech / infinitaskt.com — anyone else is
// signed out and shown domainError), and a user without a role gets "no access". The token callables repeat both
// checks on the server, so this page is a convenience, never the security boundary.
export default function ConnectPage() {
  const { user, role, loading, signIn, domainError } = useAuth();
  const [error, setError] = useState('');

  const card = (children) => (
    <div className="fdl-wrap"><div className="fdl-card"><BrandMark />{children}<a className="v7-back fdl-back" href="/">← AI Agent Library</a></div></div>
  );
  if (loading) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบสิทธิ์…</p></>);
  if (!user) {
    return card(
      <>
        <h2>Sign in to connect your AI tool</h2>
        <p className="fdl-mu">หน้านี้เปิดได้เฉพาะบัญชีอีเมลขององค์กรเท่านั้น</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p className="fdl-err">{error}</p>}
      </>,
    );
  }
  if (!role) {
    return card(<><h2>ยังไม่ได้รับสิทธิ์เข้าใช้งาน</h2><p className="fdl-mu">บัญชี {user.email} ยังไม่มี role — ติดต่อ admin เพื่อขอสิทธิ์</p></>);
  }
  return (
    <div>
      <PageHeader user={user} />
      <ConnectPanel />
    </div>
  );
}
