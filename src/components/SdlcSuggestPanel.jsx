import '../styles/SdlcSuggest.css';

// AI SDLC process suggestion shown at the top of the Assessment step.
// state = { status: 'idle'|'loading'|'ready'|'error', suggestion?, choice?: 'use'|'keep'|'accept', currentHasProcess }
// The AI only suggests; a person clicks. error / idle / unsure render nothing.
export default function SdlcSuggestPanel({ state, onUse, onKeep }) {
  if (!state || state.status === 'idle' || state.status === 'error') return null;
  if (state.status === 'loading') {
    return <div className="sgs-panel sgs-loading" role="status">กำลังวิเคราะห์ SDLC process…</div>;
  }
  const s = state.suggestion;
  if (!s || s.verdict === 'unsure') return null;
  const decided = state.choice;
  const notSdlc = s.verdict === 'not_sdlc';
  if (!notSdlc && !(s.processes || []).length) return null;
  return (
    <div className="sgs-panel" role="region" aria-label="SDLC suggestion">
      <div className="sgs-head">
        <span className="sgs-badge">AI suggestion</span>
        <h3 className="sgs-title">{notSdlc ? 'Not in SDLC' : 'SDLC process'}</h3>
      </div>
      {notSdlc ? (
        <div className="sgs-body">
          {s.workType && <div className="sgs-type">Work type: <b>{s.workType}</b></div>}
          <p className="sgs-reason">{s.reason || 'งานนี้ไม่อยู่ใน SDLC process ใด'}</p>
        </div>
      ) : (
        <div className="sgs-body">
          <ul className="sgs-list">
            {s.processes.map((p) => (
              <li key={p.id}>
                <b>{p.name || p.id}</b>
                {p.stage && <span className="sgs-stage"> · {p.stage}</span>}
                {typeof p.confidence === 'number' && <span className="sgs-conf"> · {p.confidence}%</span>}
                {p.reason && <div className="sgs-reason">{p.reason}</div>}
              </li>
            ))}
          </ul>
          {s.useCase && <div className="sgs-type">Use case: <b>{s.useCase}</b></div>}
          {state.currentHasProcess && s.currentFits === false && (
            <p className="sgs-warn">Process ที่คุณเลือกไว้อาจไม่ตรงกับงานนี้</p>
          )}
        </div>
      )}
      {decided ? (
        <div className="sgs-done">
          {decided === 'keep' ? 'เก็บค่าที่คุณเลือกไว้แล้ว' : notSdlc ? 'บันทึกว่าไม่อยู่ใน SDLC แล้ว' : 'ใช้ค่าที่แนะนำแล้ว'}
        </div>
      ) : (
        <div className="sgs-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onUse}>{notSdlc ? 'Accept' : 'Use suggestion'}</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onKeep}>Keep mine</button>
        </div>
      )}
    </div>
  );
}
