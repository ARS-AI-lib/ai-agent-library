import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/theme.css'
import './styles/v7.css'
import './styles/forms.css'

import App from './App.jsx'
import TimelinePage from './components/TimelinePage.jsx'
import FileDownloadPage from './components/FileDownloadPage.jsx'
import UsageReportPage from './components/UsageReportPage.jsx'
import AssessmentResultsPage from './components/AssessmentResultsPage.jsx'
import AssessBackfillPage from './components/AssessBackfillPage.jsx'
import AssessmentBackfillPage from './components/AssessmentBackfillPage.jsx'
import SdlcReviewPage from './components/SdlcReviewPage.jsx'
import WorkshopPage from './components/WorkshopPage.jsx'
import OAuthConsentPage from './components/OAuthConsentPage.jsx'
import InstallApprovePage from './components/InstallApprovePage.jsx'
import ConnectPage from './components/ConnectPage';
import GuidePage from './components/GuidePage.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { IncludeExternalProvider } from './hooks/useIncludeExternal.jsx'
import NewVersionBanner from './components/NewVersionBanner.jsx'

// V7 look is scoped under body.v7 (see styles/v7.css).
document.body.classList.add('v7');

// Lightweight path routing (no router lib): the SPA serves every path via the
// Firebase rewrite, so we pick the root component by pathname. /timeline is a
// standalone, access-gated page opened in a new tab from the hamburger menu.
//
// /f/{agentId} is the download gate for library-hosted files (2026-08-18). It
// relies on exactly the same rewrite: the URL looks like a file but resolves to
// this SPA, which forces SSO before any byte is served. That indirection IS the
// security property — a static Hosting path or a Storage download token would
// both hand the file to anyone holding the link.
const path = window.location.pathname.replace(/\/+$/, '');
const Root = path === '/timeline' ? TimelinePage
  : path === '/usage' ? UsageReportPage
    : path === '/assessments' ? AssessmentResultsPage
    : path === '/assess' ? AssessBackfillPage
    : path === '/assessment-backfill' ? AssessmentBackfillPage
    : path === '/sdlc-review' ? SdlcReviewPage
    : path === '/workshop' ? WorkshopPage
    : path === '/guide' ? GuidePage
    : path === '/connect' ? ConnectPage
    : path === '/oauth/consent' ? OAuthConsentPage
    : path === '/install/approve' ? InstallApprovePage
      : path.startsWith('/f/') ? FileDownloadPage
        : App;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <IncludeExternalProvider>
        <Root />
      </IncludeExternalProvider>
      <NewVersionBanner />
    </ErrorBoundary>
  </StrictMode>,
)
