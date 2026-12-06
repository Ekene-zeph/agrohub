import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CheckSquare,
  CloudOff,
  Coins,
  Home,
  KeyRound,
  LogOut,
  MapPin,
  RefreshCw,
  Shield,
  Sprout,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resetDemoData } from '../lib/demoClient';
import { isSupabaseConfigured } from '../lib/supabase';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    profile,
    farm,
    isOnline,
    pendingSyncCount,
    syncing,
    lastSyncNotice,
    syncNow,
    signOut,
    clearSyncNotice,
  } = useAuth();
  const location = useLocation();

  const navItems: NavItem[] = React.useMemo(() => {
    if (!profile) return [];
    if (profile.role === 'admin') {
      return [{ to: '/admin', label: 'Admin', icon: <Shield size={20} aria-hidden="true" /> }];
    }
    if (profile.role === 'worker') {
      return [
        { to: '/', label: 'Today', icon: <Home size={20} aria-hidden="true" /> },
        { to: '/tasks', label: 'Tasks', icon: <CheckSquare size={20} aria-hidden="true" /> },
        { to: '/fields', label: 'Fields', icon: <MapPin size={20} aria-hidden="true" /> },
      ];
    }
    return [
      { to: '/', label: 'Home', icon: <Home size={20} aria-hidden="true" /> },
      { to: '/fields', label: 'Fields', icon: <MapPin size={20} aria-hidden="true" /> },
      { to: '/tasks', label: 'Tasks', icon: <CheckSquare size={20} aria-hidden="true" /> },
      { to: '/money', label: 'Money', icon: <Coins size={20} aria-hidden="true" /> },
      { to: '/reports', label: 'Reports', icon: <BarChart3 size={20} aria-hidden="true" /> },
    ];
  }, [profile]);

  const isCurrent = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-bar">
          <div className="brand-group">
            <Link to={profile?.role === 'admin' ? '/admin' : '/'} className="brand-link">
              <Sprout size={22} aria-hidden="true" />
              <span>FarmWise</span>
            </Link>
            {farm && <span className="farm-subtitle">· {farm.name}</span>}
          </div>

          <div className="header-actions">
            {profile?.role === 'owner' && (
              <Link to="/workers" className="header-btn" aria-label="Manage workers">
                <Users size={16} aria-hidden="true" />
                <span>Workers</span>
              </Link>
            )}
            <Link to="/change-password" className="header-btn" aria-label="Change password" title="Change password">
              <KeyRound size={16} aria-hidden="true" />
            </Link>
            <button type="button" className="header-btn" onClick={() => void signOut()} aria-label="Log out">
              <LogOut size={16} aria-hidden="true" />
              <span>Out</span>
            </button>
          </div>
        </div>

        {navItems.length > 0 && (
          <nav className="desktop-nav" aria-label="Primary">
            <div className="desktop-nav-inner">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isCurrent(item.to) ? 'page' : undefined}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
              {profile?.role === 'owner' && (
                <Link
                  to="/workers"
                  aria-current={isCurrent('/workers') ? 'page' : undefined}
                >
                  <Users size={20} aria-hidden="true" />
                  <span>Workers</span>
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>

      <main className="app-main">
        {!isSupabaseConfigured && (
          <div className="status-strip" style={{ background: '#e0f2fe', color: '#0c4a6e', border: '1px solid #7dd3fc' }} role="status">
            <span>
              Local Preview ({profile?.role}: {profile?.name}) — add <code>.env</code> for live Supabase
            </span>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void signOut()}
              >
                Switch role
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  resetDemoData();
                  window.location.reload();
                }}
              >
                Reset demo
              </button>
            </div>
          </div>
        )}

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

        {lastSyncNotice && pendingSyncCount === 0 && (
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
                  aria-current={isCurrent(item.to) ? 'page' : undefined}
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
