import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Search, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { invokeManageUsers } from '../lib/supabase';
import type { Profile } from '../types/database';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../components/StateViews';

export function AdminPage() {
  const { profile, isOnline } = useAuth();
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(
    async (searchText: string) => {
      if (profile?.role !== 'admin') {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      const { data, error: fnErr } = await invokeManageUsers<{ users: Profile[] }>({
        action: 'list_users',
        query: searchText,
      });
      setLoading(false);
      if (fnErr || !data) {
        setError(fnErr?.message || 'Failed to load user accounts.');
        return;
      }
      setUsers(data.users);
    },
    [profile?.role]
  );

  useEffect(() => {
    void loadUsers('');
  }, [loadUsers]);

  if (profile?.role !== 'admin') {
    return (
      <ForbiddenState
        title="Admin access only"
        description="Only system administrators can find, disable, or reset user accounts."
      />
    );
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadUsers(query);
  };

  const handleToggleActive = async (target: Profile) => {
    if (!isOnline) return;
    setBusyId(target.id);
    setNotice(null);
    const { data, error: fnErr } = await invokeManageUsers<{ user: Profile }>({
      action: 'set_user_active',
      userId: target.id,
      active: !target.active,
    });
    setBusyId(null);

    if (fnErr || !data) {
      setError(fnErr?.message || 'Could not update account status.');
      return;
    }

    setUsers((prev) =>
      prev.map((u) => (u.id === target.id ? { ...u, active: data.user.active } : u))
    );
    setNotice(`${target.name} is now ${data.user.active ? 'active' : 'disabled'}.`);
  };

  const handleResetPassword = async (target: Profile) => {
    if (!isOnline) return;
    if (tempPassword.length < 6) {
      setError('Temporary password must be at least 6 characters.');
      return;
    }
    setBusyId(target.id);
    setError(null);
    setNotice(null);

    const { data, error: fnErr } = await invokeManageUsers<{ user: Profile }>({
      action: 'reset_user_password',
      userId: target.id,
      tempPassword,
    });
    setBusyId(null);

    if (fnErr || !data) {
      setError(fnErr?.message || 'Could not reset password.');
      return;
    }

    setUsers((prev) =>
      prev.map((u) => (u.id === target.id ? { ...u, must_change_password: true } : u))
    );
    setNotice(`Temporary password set for ${target.name}.`);
    setResetUserId(null);
    setTempPassword('');
  };

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: 0 }}>System admin</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          Find accounts, disable access, or issue a temporary password.
        </p>
      </div>

      <search>
        <form className="card row-wrap" onSubmit={handleSearch}>
          <label htmlFor="admin-search" className="visually-hidden">
            Search users by name or phone
          </label>
          <input
            id="admin-search"
            type="search"
            placeholder="Search by name, phone, or role..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1, minWidth: '180px' }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!isOnline}>
            <Search size={16} aria-hidden="true" />
            <span>Find</span>
          </button>
        </form>
      </search>

      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading accounts..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadUsers(query)} />
      ) : users.length === 0 ? (
        <EmptyState
          title="No matching accounts"
          description="Try clearing your search filter or checking the phone number."
        />
      ) : (
        <div className="stack-sm">
          {users.map((u) => (
            <article key={u.id} className="card stack-sm">
              <div className="row-between">
                <div>
                  <strong>{u.name}</strong>
                  <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                    {u.phone} · {u.role}
                    {u.farms?.name ? ` · ${u.farms.name}` : ''}
                  </div>
                </div>
                <div className="row-wrap">
                  <span className={`badge ${u.active ? 'badge-success' : 'badge-danger'}`}>
                    {u.active ? 'Active' : 'Disabled'}
                  </span>
                  {u.must_change_password && (
                    <span className="badge badge-warning">Reset pending</span>
                  )}
                </div>
              </div>

              {u.id !== profile.id && (
                <div className="row-wrap">
                  <button
                    type="button"
                    className={`btn btn-sm ${u.active ? 'btn-danger' : 'btn-secondary'}`}
                    disabled={busyId === u.id || !isOnline}
                    onClick={() => void handleToggleActive(u)}
                  >
                    {u.active ? <UserX size={16} aria-hidden="true" /> : <UserCheck size={16} aria-hidden="true" />}
                    <span>{u.active ? 'Disable' : 'Enable'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyId === u.id || !isOnline}
                    onClick={() => {
                      setResetUserId(resetUserId === u.id ? null : u.id);
                      setTempPassword('');
                    }}
                  >
                    <KeyRound size={16} aria-hidden="true" />
                    <span>Reset password</span>
                  </button>
                </div>
              )}

              {resetUserId === u.id && (
                <div className="row-wrap" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                  <input
                    type="text"
                    placeholder="New temporary password (6+ chars)"
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    style={{ flex: 1, minWidth: '180px' }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyId === u.id}
                    onClick={() => void handleResetPassword(u)}
                  >
                    Save reset
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
