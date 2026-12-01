import { useState } from 'react';
import UsageReportPage from './UsageReportPage';
import FeedbackReport from './FeedbackReport';

// "Usage & Feedback" popup (2026-12-01). The Feedback tab is shown to Admin + Committee only;
// the server (feedbackReport callable) re-checks the role, so hiding the tab is not the boundary.
export default function UsageFeedbackPanel({ canSeeFeedback }) {
  const [tab, setTab] = useState('usage');
  if (!canSeeFeedback) return <UsageReportPage embedded />;
  return (
    <div>
      <div className="usage-page" style={{ paddingBottom: 0 }}>
        <div className="usage-filters" role="tablist" aria-label="Usage & Feedback views">
          <button type="button" role="tab" aria-selected={tab === 'usage'} className={`usage-toggle${tab === 'usage' ? ' on' : ''}`} onClick={() => setTab('usage')}>Usage</button>
          <button type="button" role="tab" aria-selected={tab === 'feedback'} className={`usage-toggle${tab === 'feedback' ? ' on' : ''}`} onClick={() => setTab('feedback')}>Feedback</button>
        </div>
      </div>
      {tab === 'usage' ? <UsageReportPage embedded /> : (
        <div className="usage-page">
          <div className="usage-head"><div><h2>Agent/Skill Feedback</h2></div></div>
          <FeedbackReport />
        </div>
      )}
    </div>
  );
}
