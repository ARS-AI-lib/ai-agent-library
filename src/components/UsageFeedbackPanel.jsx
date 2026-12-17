import { useState } from 'react';
import UsageReportPage from './UsageReportPage';
import FeedbackReport from './FeedbackReport';
import McpAuditReport from './McpAuditReport';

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
          <button type="button" role="tab" aria-selected={tab === 'mcp'} className={`usage-toggle${tab === 'mcp' ? ' on' : ''}`} onClick={() => setTab('mcp')}>MCP Audit</button>
        </div>
      </div>
      {tab === 'usage' ? <UsageReportPage embedded /> : (
        <div className="usage-page">
          {tab === 'feedback' ? <FeedbackReport /> : <McpAuditReport />}
        </div>
      )}
    </div>
  );
}
