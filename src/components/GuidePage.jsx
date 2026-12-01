import { useState } from 'react';
import PageHeader, { BrandMark } from './PageHeader';
import { useAuth } from '../hooks/useAuth';
import { failMsg } from '../lib/copy';

// `/guide` — the user guide, opened from the ☰ menu. Same sign-in gate as /f/{id}: the page asks for
// a company account first, then frames the static guide that ships with the app.
export default function GuidePage() {
  const { user, loading, signIn, domainError } = useAuth();
  const [error, setError] = useState('');

  const card = (children) => (
    <div className="fdl-wrap">
      <div className="fdl-card">
        <BrandMark />
        {children}
        <a className="v7-back fdl-back" href="/">← AI Agent Library</a>
      </div>
    </div>
  );

  if (loading) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบสิทธิ์…</p></>);

  if (!user) {
    return card(
      <>
        <h2>Sign in to read the User Guide</h2>
        <p className="fdl-mu">คู่มือนี้เปิดได้เฉพาะบัญชีขององค์กร</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>
          ลงชื่อเข้าใช้ด้วย Google
        </button>
        {error && <p className="fdl-err">{error}</p>}
      </>,
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <PageHeader user={user} />
      <iframe title="AI Agent Library User Guide" src="/guide-static/index.html" style={{ flex: 1, width: '100%', border: 0 }} />
    </div>
  );
}
