import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CheckSquare,
  CloudOff,
  Coins,
  Fuel,
  Home,
  KeyRound,
  LogOut,
  PawPrint,
  RefreshCw,
  Search,
  Shield,
  Sprout,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  /** Other paths that belong to this section. */
  also?: string[];
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    profile,
    farm,
    isOnline,
    pendingSyncCount,
    failedSyncCount,
    failedSyncReason,
    syncing,
    lastSyncNotice,
    syncNow,
    retryFailedSync,
    discardFailedSync,
    signOut,
    clearSyncNotice,
  } = useAuth();

  const handleDiscardFailed = () => {
    const ok = window.confirm(
      `Discard ${failedSyncCount} unsynced ${failedSyncCount === 1 ? 'change' : 'changes'}? ` +
        'This deletes them from this device and cannot be undone.'
    );
    if (ok) void discardFailedSync();
  };
  const location = useLocation();

  const navItems: NavItem[] = React.useMemo(() => {
    if (!profile) return [];
    if (profile.role === 'admin') {
      return [{ to: '/admin', label: 'Admin', icon: <Shield size={20} aria-hidden="true" /> }];
    }
    return [
      { to: '/', label: 'Home', icon: <Home size={20} aria-hidden="true" /> },
      { to: '/calendar', label: 'Crops', icon: <Sprout size={20} aria-hidden="true" />, also: ['/fields'] },
      { to: '/tasks', label: 'Tasks', icon: <CheckSquare size={20} aria-hidden="true" /> },
      { to: '/livestock', label: 'Animals', icon: <PawPrint size={20} aria-hidden="true" /> },
      { to: '/inputs', label: 'Inputs', icon: <Fuel size={20} aria-hidden="true" /> },
      { to: '/money', label: 'Money', icon: <Coins size={20} aria-hidden="true" />, also: ['/reports'] },
    ];
  }, [profile]);

  const matches = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);
  const isCurrent = (to: string, also: string[] = []) => {
    if (to === '/') return location.pathname === '/';
    return matches(to) || also.some(matches);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-bar">
          <div className="brand-group">
            <Link to={profile?.role === 'admin' ? '/admin' : '/'} className="brand-link">
              <img src="/icon-192.svg" alt="" className="brand-mark" width={34} height={34} />
              <span>Agrohub</span>
            </Link>
            {farm && (
              <Link to="/farm" className="farm-subtitle" title={`${farm.name}: edit farm profile`}>
                {farm.name}
              </Link>
            )}
          </div>

          {navItems.length > 0 && (
            <nav className="desktop-nav" aria-label="Primary">
              <div className="desktop-nav-inner">
                {navItems.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={isCurrent(item.to, item.also) ? 'page' : undefined}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                ))}
                {profile?.role === 'owner' && (
                  <>
                    <Link to="/crop-care" aria-current={isCurrent('/crop-care') ? 'page' : undefined}>
                      <Search size={18} aria-hidden="true" />
                      <span>Crop care</span>
                    </Link>
                    <Link to="/workers" aria-current={isCurrent('/workers') ? 'page' : undefined}>
                      <Users size={18} aria-hidden="true" />
                      <span>Workers</span>
                    </Link>
                  </>
                )}
              </div>
            </nav>
          )}

          <div className="header-actions">
            {profile?.role === 'owner' && (
              // Phones only: on desktop, Workers is already in the main nav bar.
              <Link to="/workers" className="header-btn header-workers" aria-label="Manage workers">
                <Users size={16} aria-hidden="true" />
                <span>Workers</span>
              </Link>
            )}
            {!isSupabaseConfigured ? null : (
              <Link to="/change-password" className="header-btn" aria-label="Change password" title="Change password">
                <KeyRound size={16} aria-hidden="true" />
              </Link>
            )}
            <button type="button" className="header-btn" onClick={() => void signOut()} aria-label="Log out">
              <LogOut size={16} aria-hidden="true" />
              <span>Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        {!isOnline && (
          <div className="status-strip offline" role="status">
            <span className="row-wrap">
              <CloudOff size={18} aria-hidden="true" />
              <span>Offline mode — tasks &amp; activity logs save on this phone.</span>
            </span>
          </div>
        )}

        {pendingSyncCount > 0 && (
          <div className="status-strip sync-pending" role="status">
            <span>
              Waiting to sync ({pendingSyncCount} {pendingSyncCount === 1 ? 'change' : 'changes'})
              {lastSyncNotice && failedSyncCount === 0 ? ` — ${lastSyncNotice}` : ''}
            </span>
            {isOnline && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void syncNow()}
                disabled={syncing}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>{syncing ? 'Syncing...' : 'Sync now'}</span>
              </button>
            )}
          </div>
        )}

        {failedSyncCount > 0 && (
          <div className="status-strip sync-failed" role="alert">
            <span>
              {failedSyncCount} offline {failedSyncCount === 1 ? 'change' : 'changes'} could not sync
              {failedSyncReason ? `: ${failedSyncReason}` : '.'}
            </span>
            <div className="status-strip-actions">
              {isOnline && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void retryFailedSync()}
                  disabled={syncing}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDiscardFailed}>
                Discard
              </button>
            </div>
          </div>
        )}

        {lastSyncNotice && pendingSyncCount === 0 && failedSyncCount === 0 && (
          <div className="status-strip sync-done" role="status">
            <span>{lastSyncNotice}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearSyncNotice}>
              Dismiss
            </button>
          </div>
        )}

        {children}
      </main>

      {navItems.length > 0 && (
        <nav className="mobile-nav" aria-label="Mobile navigation">
          <ul className="mobile-nav-list">
            {navItems.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={isCurrent(item.to, item.also) ? 'page' : undefined}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
