import { canSeeSdlcReview } from '../lib/sdlcReview';
import { useEffect, useRef, useState } from 'react';
import { rebuildAllVectors } from '../lib/reindex';
import { useTheme } from '../hooks/useTheme';
import { toast } from '../lib/toast';
import { failMsg } from '../lib/copy';
import { GUIDE_URL } from '../lib/guide';

// V7 header (2026-10-01, menu trimmed 2026-12-18). Segmented tabs with icons,
// and the ☰ menu grouped into Data / Reports / Admin. A group heading renders
// only when at least one of its items is visible to this user. Workshop and
// SDLC Timeline are no longer linked from this menu (still reachable by URL);
// the dark/light toggle moved out of the menu to its own icon button between
// the avatar and the ☰ button.

const ICON = {
  lib: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z',
  sdlc: 'M4 6h16M4 12h16M4 18h10',
  dash: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  export: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  attach: 'M21 12l-9 9a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
  timeline: 'M4 6h10M4 12h16M4 18h7',
  usage: 'M4 20V10M10 20V4M16 20v-7',
  gov: 'M12 2l8 3v6c0 5-3.5 9.5-8 11-4.5-1.5-8-6-8-11V5l8-3zM9 12l2 2 4-4',
  workshop: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  announce: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12',
  assessment: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9',
  sdlcreview: 'M5 4h14v16H5zM9 9h6M9 13h6',
  roles: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-4 4-6 8-6s7 2 8 6',
  reindex: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  subs: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 14l2 2 4-4',
  connect: 'M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0V8zM12 17v5',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
};

function Ic({ d, size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function initials(user) {
  const full = (user?.displayName || user?.email || '?').trim();
  const parts = full.split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export default function Nav({
  search, setSearch,
  agentCount, skillCount,
  user, role, onSignOut,
  activeTab, setActiveTab,
  onOpenExport, onOpenRoleGroups, canManageRoleGroups, onOpenAssessment, canSeeAssessment, onOpenUsage, onOpenConnect, onNewAnnouncement, canPostAnnouncement, onOpenUpload, canUploadFiles, canSeeUsage, canSeeDashboard, isAdmin,
  onOpenMySubmissions, mySubsNeedAction = 0, myAssessmentTodo = 0,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const dark = theme === 'dark';
  const [reindexing, setReindexing] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    function onKey(e) { if (e.key === 'Escape') setMenuOpen(false); }
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onKey); };
  }, []);

  // V7 polish F: "/" or Cmd/Ctrl+K jumps to search (not while typing).
  const searchRef = useRef(null);
  useEffect(() => {
    function onKey(e) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        if (!searchRef.current) return;
        e.preventDefault();
        searchRef.current.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const close = () => setMenuOpen(false);
  const go = (href) => { window.location.href = href; close(); };

  async function rebuild() {
    setReindexing(true);
    try {
      const r = await rebuildAllVectors();
      toast(`Search index updated · ${r.scanned} รายการ (อัปเดต ${r.embedded})`);
    } catch (e) {
      toast(failMsg('อัปเดตการค้นหา', e));
    } finally {
      setReindexing(false);
      close();
    }
  }

  const tabs = [
    { key: 'lib', label: 'Agent Library', show: true },
    { key: 'sdlc', label: 'SDLC AI Adoption', show: true },
    { key: 'dash', label: 'Dashboard', show: canSeeDashboard },
  ].filter((t) => t.show);

  const reports = [
    canSeeUsage && { k: 'usage', label: 'Usage & Feedback', on: () => { onOpenUsage?.(); close(); } },
  ].filter(Boolean);
  const admin = [
    canPostAnnouncement && { k: 'announce', label: 'New announcement', on: () => { onNewAnnouncement?.(); close(); } },
    canSeeAssessment && { k: 'assessment', label: 'Assessment', on: () => { onOpenAssessment?.(); close(); } },
    canSeeSdlcReview(role) && { k: 'sdlcreview', label: 'SDLC Mapping Review', on: () => go('/sdlc-review') },
    canManageRoleGroups && { k: 'roles', label: 'Role Group Management', on: () => { onOpenRoleGroups?.(); close(); } },
    isAdmin && { k: 'reindex', label: reindexing ? 'Rebuilding…' : 'Rebuild Search Index', on: rebuild, disabled: reindexing },
  ].filter(Boolean);

  const Item = ({ k, label, on, disabled }) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={on}>
      <span className="mi-icon"><Ic d={ICON[k]} />{label}</span>
    </button>
  );

  return (
    <nav className="nav v7-nav">
      <div className="nav-brand">
        <span className="v7-brand-mark" aria-hidden="true">
          <img src="/ai-library-logo.png" alt="" />
        </span>
        <div>
          <h1>AI Agent Library</h1>
          <p>Powered by Wolfy</p>
        </div>
      </div>

      <div className="v7-seg" role="tablist" aria-label="Sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={activeTab === t.key}
            className={`v7-seg-btn ${activeTab === t.key ? 'active' : ''}`}
            onClick={() => setActiveTab(t.key)}
          >
            <Ic d={ICON[t.key]} size={14} />{t.label}
          </button>
        ))}
      </div>

      {activeTab !== 'dash' && (
        <div className="nav-search">
          <div className="nav-search-wrap">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="nav-search-inp"
              placeholder="Search name, owner, description, ability, role…"
              ref={searchRef}
              aria-keyshortcuts="/ Meta+K Control+K"
              aria-label="Search the library"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!search && <kbd className="v7-kbd" aria-hidden="true">⌘K</kbd>}
          </div>
        </div>
      )}

      <div className="nav-r">
        <span className="v7-count ag"><strong>{agentCount}</strong><span>Agents</span></span>
        <span className="v7-count sk"><strong>{skillCount}</strong><span>Skills</span></span>
        <span className="v7-nav-sep" aria-hidden="true" />

        {/* Avatar = My submissions (board 1). The dot means at least one of
            my items needs an action from me. */}
        {onOpenMySubmissions && (
          <button
            type="button"
            className="v7-avatar-only"
            title="My submissions"
            aria-label={`My submissions${mySubsNeedAction > 0 ? `, ${mySubsNeedAction} need your action` : ''}${myAssessmentTodo > 0 ? `, ${myAssessmentTodo} not passed assessment` : ''}`}
            onClick={onOpenMySubmissions}
          >
            {user?.photoURL ? <img src={user.photoURL} alt="" /> : initials(user)}
            {mySubsNeedAction > 0 && <span className="v7-avatar-dot" />}
            {myAssessmentTodo > 0 && <span className="v7-avatar-bad" title={`${myAssessmentTodo} รายการยังไม่ผ่าน Assessment`}>{myAssessmentTodo > 9 ? '9+' : myAssessmentTodo}</span>}
          </button>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={dark}
          className="v7-avatar-btn"
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleTheme}
        >
          {dark ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <line x1="12" y1="1.5" x2="12" y2="3.5" /><line x1="12" y1="20.5" x2="12" y2="22.5" />
              <line x1="3.5" y1="12" x2="1.5" y2="12" /><line x1="22.5" y1="12" x2="20.5" y2="12" />
              <line x1="5.1" y1="5.1" x2="3.7" y2="3.7" /><line x1="20.3" y1="20.3" x2="18.9" y2="18.9" />
              <line x1="5.1" y1="18.9" x2="3.7" y2="20.3" /><line x1="20.3" y1="3.7" x2="18.9" y2="5.1" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12.4A9 9 0 1 1 11.6 3a7 7 0 0 0 9.4 9.4z" />
            </svg>
          )}
        </button>

        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            className="v7-avatar-btn"
            title="Menu"
            aria-label="Menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          {menuOpen && (
            <div className="menu v7-menu" role="menu" aria-label="Main menu">
              {user && (
                <div className="v7-menu-user">
                  <span className="v7-avatar lg">{initials(user)}</span>
                  <div>
                    <strong>{user.displayName || user.email}</strong>
                    <span>{user.email}{role ? ` · ${role === 'techCoach' ? 'Tech Coach' : `${role.charAt(0).toUpperCase()}${role.slice(1)}`}` : ''}</span>
                  </div>
                </div>
              )}
              {onOpenMySubmissions && (
                <Item k="subs" label="My Submissions" on={() => { onOpenMySubmissions(); close(); }} />
              )}

              <div className="v7-menu-head">Data</div>
              <Item k="export" label="Export Data" on={() => { onOpenExport?.(); close(); }} />
              {/* Visible to admin/staff/approver; the callable re-checks role + area. */}
              {canUploadFiles && <Item k="attach" label="Manage Endpoint File" on={() => { onOpenUpload?.(); close(); }} />}

              <div className="v7-menu-head">Related Apps</div>
              <Item k="gov" label="AI Governance" on={() => { window.open('https://wolfy-ai-governance.web.app/', '_blank', 'noopener,noreferrer'); close(); }} />

              {reports.length > 0 && <div className="v7-menu-head">Reports</div>}
              {reports.map((r) => <Item key={r.k} {...r} />)}

              {admin.length > 0 && <div className="v7-menu-head">Admin</div>}
              {admin.map((r) => <Item key={r.k} {...r} />)}

              <div className="v7-menu-head">Help</div>
              <Item k="connect" label="Connect AI Tools" on={() => { onOpenConnect?.(); close(); }} />
              <Item k="help" label="User Guide" on={() => { window.open(GUIDE_URL, '_blank', 'noopener,noreferrer'); close(); }} />

              <div className="v7-menu-sep" />
              <button type="button" role="menuitem" className="danger" onClick={() => { close(); onSignOut?.(); }}>
                <span className="mi-icon"><Ic d={ICON.out} />Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
