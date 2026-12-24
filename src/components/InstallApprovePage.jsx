import { useEffect, useState } from 'react';
import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { BrandMark } from './PageHeader';
import { useAuth } from '../hooks/useAuth';
import { auth } from '../lib/firebase';
import { getFunctions, httpsCallable } from '../lib/callable';
import { failMsg } from '../lib/copy';

const call = (name, data) => httpsCallable(getFunctions(undefined, 'asia-southeast1'), name)(data || {}).then((r) => r.data);

// `/install/approve?r=<requestId>` — where install_skill (MCP) sends the user (2026-12-17). Installing a skill through an AI
// tool needs a person signed in with a company Google account to approve it here; the callable re-checks that the
// signed-in account owns the request and that the Google sign-in is recent (needs-recent-signin → we re-authenticate once).
export default function InstallApprovePage() {
  const { user, role, loading, signIn, domainError } = useAuth();
  const requestId = new URLSearchParams(window.location.search).get('r') || '';
  const [info, setInfo] = useState(null);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reauth, setReauth] = useState(false);

  useEffect(() => {
    if (!user || !role || !requestId) return;
    call('installRequestInfo', { requestId }).then(setInfo).catch((e) => setError(failMsg('ตรวจสอบคำขอติดตั้ง', e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, role, requestId]);

  const card = (children) => <div className="fdl-wrap"><div className="fdl-card"><BrandMark />{children}</div></div>;
  const decide = async (decision) => {
    setBusy(true); setError('');
    const run = () => call('decideInstall', { requestId, decision });
    try {
      let d;
      try { d = await run(); }
      catch (e) {
        if (e?.details?.code !== 'needs-recent-signin') throw e;
        setReauth(true);   // sign-in older than 12 h: confirm with Google once more, then retry
        await reauthenticateWithPopup(auth.currentUser, new GoogleAuthProvider());
        setReauth(false);
        d = await run();
      }
      setDone(d.status);
    } catch (e) { setReauth(false); setError(failMsg('ทำรายการ', e)); }
    setBusy(false);
  };

  if (!requestId) return card(<><h2>ลิงก์ไม่ถูกต้อง</h2><p className="fdl-mu">ไม่พบรหัสคำขอติดตั้ง — ให้ AI เรียก install_skill ใหม่</p></>);
  if (loading) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบสิทธิ์…</p></>);
  if (!user) {
    return card(
      <>
        <h2>Sign in to approve the install</h2>
        <p className="fdl-mu">ลงชื่อเข้าใช้ด้วยบัญชี Google ขององค์กร (arise.tech / infinitaskt.com) เพื่ออนุมัติการติดตั้ง Skill ผ่านเครื่องมือ AI</p>
        {domainError && <div className="msg error" style={{ marginBottom: 12 }}><span className="dot" style={{ background: '#ea4335' }} />{domainError}</div>}
        <button className="btn btn-primary" onClick={() => signIn().catch((e) => setError(failMsg('เข้าสู่ระบบ', e)))}>ลงชื่อเข้าใช้ด้วย Google</button>
        {error && <p className="fdl-err">{error}</p>}
      </>,
    );
  }
  if (!role) return card(<><h2>ยังไม่ได้รับสิทธิ์เข้าใช้งาน</h2><p className="fdl-mu">บัญชี {user.email} ยังไม่มี role — ติดต่อ admin เพื่อขอสิทธิ์</p></>);
  if (done) {
    return card(done === 'approved'
      ? <><h2>อนุมัติแล้ว</h2><p className="fdl-mu">กลับไปที่เครื่องมือ AI แล้วบอกว่าอนุมัติแล้ว เครื่องมือจะดาวน์โหลดและติดตั้ง Skill ให้ต่อ — ปิดหน้านี้ได้เลย</p></>
      : <><h2>ปฏิเสธการติดตั้งแล้ว</h2><p className="fdl-mu">จะไม่มีไฟล์ถูกส่งให้เครื่องมือ AI — ปิดหน้านี้ได้เลย</p></>);
  }
  if (error && !info) return card(<><h2>เปิดคำขอไม่ได้</h2><p className="fdl-err">{error}</p></>);
  if (!info) return card(<><div className="spin" /><p className="fdl-mu">กำลังตรวจสอบคำขอ…</p></>);
  if (!info.isMine) {
    return card(<><h2>ลิงก์นี้เป็นของบัญชีอื่น</h2><p className="fdl-mu">คำขอติดตั้งนี้ถูกสร้างจากบัญชีอื่น (บัญชีที่ใช้เชื่อมต่อเครื่องมือ AI) — ลงชื่อเข้าใช้ด้วยบัญชีนั้น หรือให้ AI เรียก install_skill ใหม่จากบัญชีของคุณ · ตอนนี้ลงชื่อเข้าใช้เป็น {user.email}</p></>);
  }
  if (info.state !== 'pending') {
    const why = { approved: 'ถูกอนุมัติไปแล้ว', denied: 'ถูกปฏิเสธไปแล้ว', expired: 'หมดอายุแล้ว (15 นาที)' }[info.state] || 'ใช้ไม่ได้แล้ว';
    return card(<><h2>คำขอนี้{why}</h2><p className="fdl-mu">ถ้ายังต้องการติดตั้ง ให้ AI เรียก install_skill ใหม่</p></>);
  }
  return card(
    <>
      <h2>Approve skill install</h2>
      <p className="fdl-mu">
        <b>{info.libraryName}</b>{info.skillName ? ` (${info.skillName})` : ''} · เวอร์ชัน {info.version}<br />
        ทีมเจ้าของ <b>{info.owner || '—'}</b> · อัปโหลดไฟล์โดย <b>{info.uploadedBy || '—'}</b>{info.uploadedAt ? ` เมื่อ ${new Date(info.uploadedAt).toLocaleDateString('th-TH')}` : ''}<br />
        {info.sameName && <><b>⚠️ มีรายการอื่นใช้ชื่อเดียวกัน — ตรวจเจ้าของให้แน่ใจก่อนอนุญาต</b><br /></>}
        ขอติดตั้งผ่านเครื่องมือ AI <b>{info.clientName}</b> (ชื่อที่เครื่องมือแจ้งมาเอง) ในนามของ <b>{user.email}</b><br />
        กดอนุมัติเฉพาะเมื่อคุณเป็นคนสั่งให้ AI ติดตั้ง Skill นี้เอง
      </p>
      {reauth && <p className="fdl-mu">ต้องยืนยันตัวตนด้วย Google อีกครั้ง (ลงชื่อเข้าใช้ล่าสุดเกิน 12 ชั่วโมง) — กำลังเปิดหน้าต่างยืนยัน…</p>}
      {error && <p className="fdl-err">{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button className="btn btn-primary" disabled={busy} onClick={() => decide('approve')}>Allow install</button>
        <button className="btn btn-secondary" disabled={busy} onClick={() => decide('deny')}>Deny</button>
      </div>
    </>,
  );
}
