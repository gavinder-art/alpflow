import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const isWorkflowBuilder = location.pathname.startsWith('/workflows/builder');
  const [isLocked, setIsLocked] = useState(false);
  const sidebarRef = useRef(null);

  const handleSidebarClick = (e) => {
    if (e.target.closest('.sidebar__link')) {
      setIsLocked(false);
      return;
    }
    setIsLocked((prev) => !prev);
  };

  useEffect(() => {
    if (!isLocked) return;

    const handleDocumentClick = (e) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target)) {
        setIsLocked(false);
      }
    };

    document.addEventListener('click', handleDocumentClick);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
    };
  }, [isLocked]);

  // Helper to mask PII Email for UI Display
  const maskEmail = (email) => {
    if (!email) return '';
    const [namePart, domain] = email.split('@');
    if (namePart.length <= 3) {
      return `${namePart[0]}***@${domain}`;
    }
    return `${namePart.slice(0, 2)}***${namePart.slice(-1)}@${domain}`;
  };

  // Helper to get active contextual title
  const getPageTitle = (pathname) => {
    if (pathname.startsWith('/profile')) return 'My Profile';
    if (pathname.startsWith('/admin/dashboard')) return 'Admin Console';
    if (pathname.startsWith('/admin/users')) return 'User Accounts';
    if (pathname.startsWith('/admin/agents/create')) return 'Create Voice Agent';
    if (pathname.startsWith('/admin/agents/edit')) return 'Configure Voice Agent';
    if (pathname.startsWith('/admin/agents')) return 'Telephony Agents';
    if (pathname.startsWith('/admin/call-history')) return 'Admin Call History';
    if (pathname.startsWith('/admin/settings')) return 'Settings';
    if (pathname.startsWith('/dashboard')) return 'Dealer console';
    if (pathname.startsWith('/campaign/')) return 'Campaign Details';
    if (pathname.startsWith('/campaign')) return 'Campaigns';
    if (pathname.startsWith('/workflows/builder')) return 'Workflow Builder';
    if (pathname.startsWith('/workflows')) return 'Workflows';
    if (pathname.startsWith('/call-history')) return 'Call History Logs';
    if (pathname.startsWith('/report')) return 'Analytics Reports';
    if (pathname.startsWith('/developer')) return 'Developer Portal';
    if (pathname.startsWith('/wallet')) return user?.role === 'USER' ? 'My Wallet' : 'Wallet Management';
    return 'Alpever Platform';
  };

  return (
    <div className="app-shell">
      {/* Collapsible Hover Sidebar */}
      <div
        ref={sidebarRef}
        className={`app-shell__sidebar ${isLocked ? 'is-locked' : ''}`}
        onClick={handleSidebarClick}
      >
        <aside className="sidebar">
          {/* Logo / Brand */}
          <div className="sidebar__header">
            <img src="/logo.png" alt="Alpever Logo" className="sidebar__logo-icon" style={{ objectFit: 'cover' }} />
            <div className="sidebar__logo-text-wrapper">
              <div className="sidebar__logo-text">Alpever</div>
              <span className="sidebar__logo-sub">
                {user?.role === 'SUPERADMIN'
                  ? 'Super Admin'
                  : user?.role === 'ADMIN'
                    ? 'ORG Portal'
                    : 'Dealer Portal'}
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="sidebar__nav" style={{ flexGrow: 1 }}>
            {(user?.role === 'ADMIN' || user?.role === 'SUPERADMIN') ? (
              <>
                <Link to="/admin/dashboard" className={`sidebar__link ${location.pathname === '/admin/dashboard' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="9"></rect>
                      <rect x="14" y="3" width="7" height="5"></rect>
                      <rect x="14" y="12" width="7" height="9"></rect>
                      <rect x="3" y="16" width="7" height="5"></rect>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Dashboard</span>
                </Link>
                <Link to="/campaign" className={`sidebar__link ${location.pathname === '/campaign' || location.pathname.startsWith('/campaign/') ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Campaigns</span>
                </Link>
                <Link to="/workflows" className={`sidebar__link ${location.pathname.startsWith('/workflows') ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="18" r="3"></circle>
                      <circle cx="6" cy="6" r="3"></circle>
                      <path d="M6 9v12"></path>
                      <path d="M18 9v3a3 3 0 0 1-3 3H9"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Workflows</span>
                </Link>
                <Link to="/admin/call-history" className={`sidebar__link ${location.pathname === '/admin/call-history' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Call History</span>
                </Link>
                <Link to="/report" className={`sidebar__link ${location.pathname === '/report' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="20" x2="18" y2="10"></line>
                      <line x1="12" y1="20" x2="12" y2="4"></line>
                      <line x1="6" y1="20" x2="6" y2="14"></line>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Reports</span>
                </Link>
                {user?.role !== 'SUPERADMIN' && (
                  <Link to="/admin/users" className={`sidebar__link ${location.pathname === '/admin/users' ? 'sidebar__link--active' : ''}`}>
                    <span className="sidebar__link-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                        <circle cx="9" cy="7" r="4"></circle>
                      </svg>
                    </span>
                    <span className="sidebar__link-text">Users</span>
                  </Link>
                )}
                {user?.role === 'SUPERADMIN' && (
                  <Link to="/admin/oems" className={`sidebar__link ${(location.pathname === '/admin/oems' || location.pathname === '/admin/orgs') ? 'sidebar__link--active' : ''}`}>
                    <span className="sidebar__link-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                        <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                        <line x1="12" y1="22.08" x2="12" y2="12"></line>
                      </svg>
                    </span>
                    <span className="sidebar__link-text">OEMs</span>
                  </Link>
                )}
                <Link to="/admin/agents" className={`sidebar__link ${location.pathname.startsWith('/admin/agents') ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                      <path d="M8 21V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v16"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Agents</span>
                </Link>

                <Link to="/wallet" className={`sidebar__link ${location.pathname === '/wallet' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect>
                      <line x1="12" y1="4" x2="12" y2="20"></line>
                      <line x1="2" y1="10" x2="22" y2="10"></line>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Wallet</span>
                </Link>
                <Link to="/developer" className={`sidebar__link ${location.pathname === '/developer' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="16 18 22 12 16 6"></polyline>
                      <polyline points="8 6 2 12 8 18"></polyline>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Developer</span>
                </Link>
                {user?.role === 'SUPERADMIN' && (
                  <Link
                    to="/admin/settings"
                    className={`sidebar__link ${location.pathname.startsWith('/admin/settings') ? 'sidebar__link--active' : ''}`}
                    style={{ marginTop: 'auto' }}
                  >
                    <span className="sidebar__link-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                      </svg>
                    </span>
                    <span className="sidebar__link-text">Settings</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link to="/dashboard" className={`sidebar__link ${location.pathname === '/dashboard' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="9"></rect>
                      <rect x="14" y="3" width="7" height="5"></rect>
                      <rect x="14" y="12" width="7" height="9"></rect>
                      <rect x="3" y="16" width="7" height="5"></rect>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Dashboard</span>
                </Link>
                <Link to="/campaign" className={`sidebar__link ${location.pathname === '/campaign' || location.pathname.startsWith('/campaign/') ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Campaigns</span>
                </Link>
                <Link to="/workflows" className={`sidebar__link ${location.pathname.startsWith('/workflows') ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="18" r="3"></circle>
                      <circle cx="6" cy="6" r="3"></circle>
                      <path d="M6 9v12"></path>
                      <path d="M18 9v3a3 3 0 0 1-3 3H9"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Workflows</span>
                </Link>
                <Link to="/call-history" className={`sidebar__link ${location.pathname === '/call-history' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Call History</span>
                </Link>
                <Link to="/report" className={`sidebar__link ${location.pathname === '/report' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="20" x2="18" y2="10"></line>
                      <line x1="12" y1="20" x2="12" y2="4"></line>
                      <line x1="6" y1="20" x2="6" y2="14"></line>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Reports</span>
                </Link>
                <Link to="/developer" className={`sidebar__link ${location.pathname === '/developer' ? 'sidebar__link--active' : ''}`}>
                  <span className="sidebar__link-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="16 18 22 12 16 6"></polyline>
                      <polyline points="8 6 2 12 8 18"></polyline>
                    </svg>
                  </span>
                  <span className="sidebar__link-text">Developer</span>
                </Link>
                {user?.role === 'SUPERADMIN' && (
                  <Link
                    to="/admin/settings"
                    className={`sidebar__link ${location.pathname.startsWith('/admin/settings') ? 'sidebar__link--active' : ''}`}
                    style={{ marginTop: 'auto' }}
                  >
                    <span className="sidebar__link-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                      </svg>
                    </span>
                    <span className="sidebar__link-text">Settings</span>
                  </Link>
                )}
              </>
            )}
          </nav>

          {/* Footer User & Log Out Profile Card */}
          <div className="sidebar__footer">
            <div className="sidebar__user-info text-truncate">
              <div className="sidebar__user-email text-truncate" title={user?.email} style={{ margin: 0 }}>
                {maskEmail(user?.email)}
              </div>
            </div>
            <button onClick={logout} className="sidebar__link sidebar__link--signout" title="Sign Out">
              <span className="sidebar__link-icon" style={{ color: '#dc2626' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
              </span>
              <span className="sidebar__link-text" style={{ color: '#dc2626' }}>Sign Out</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Main Content Area */}
      <div className={`app-shell__main ${isWorkflowBuilder ? 'app-shell__main--builder' : ''}`}>
        {/* Sticky Topbar (Hidden on Workflow Builder for expanded canvas space) */}
        {!isWorkflowBuilder && (
          <header className="topbar">
            <div className="topbar__left">
              <h1 className="topbar__title">{getPageTitle(location.pathname)}</h1>
            </div>
            <div className="topbar__right">
              <Link to="/profile" className="topbar__user text-decoration-none" style={{ color: 'inherit' }}>
                <div className="topbar__avatar">
                  {((user) => {
                    const displayName = user?.name || user?.email || 'A';
                    return displayName.charAt(0).toUpperCase();
                  })(user)}
                </div>
                <div className="topbar__user-info">
                  <span className="topbar__user-name">
                    {user?.name || (user?.email ? user.email.split('@')[0].replace(/^\w/, c => c.toUpperCase()) : 'Admin')}
                  </span>
                  <span className="topbar__user-role">
                    {user?.role === 'SUPERADMIN' ? 'Super Administrator' : (user?.role === 'ADMIN' ? 'ORG Admin' : 'Dealer Agent')}
                  </span>
                </div>
              </Link>
            </div>
          </header>
        )}

        {/* Dynamic content page */}
        <main className={`app-shell__content ${isWorkflowBuilder ? 'app-shell__content--builder' : ''}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default Layout;
