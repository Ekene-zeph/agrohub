import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isValidPhone } from '../lib/format';
import { invokeManageUsers, supabase } from '../lib/supabase';
import type { Profile } from '../types/database';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../components/StateViews';

export function WorkersPage() {
  const { profile, isOnline } = useAuth();
  const [workers, setWorkers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadWorkers = useCallback(async () => {
    if (!profile?.farm_id || profile.role !== 'owner') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const { data, error: qErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('farm_id', profile.farm_id)
      .eq('role', 'worker')
      .order('name', { ascending: true });

    setLoading(false);
    if (qErr) {
      setError(qErr.message);
      return;
    }
    setWorkers((data || []) as Profile[]);
  }, [profile?.farm_id, profile?.role]);

  useEffect(() => {
    void loadWorkers();
  }, [loadWorkers]);

  if (profile?.role !== 'owner') {
    return (
      <ForbiddenState
        title="Workers page is owner-only"
        description="Only the farm owner can add or deactivate workers."
      />
    );
  }

  const handleAddWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isOnline) {
      setFormError('Connect to the internet to add a worker.');
      return;
    }
    if (!name.trim()) {
      setFormError('Enter the worker name.');
      return;
    }
    if (!isValidPhone(phone)) {
      setFormError('Enter a valid phone number.');
      return;
    }
    if (password.length < 6) {
      setFormError('Temporary password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    const { data, error: fnErr } = await invokeManageUsers<{ worker: Profile }>({
      action: 'create_worker',
      name: name.trim(),
      phone,
      password,
    });
    setSaving(false);

    if (fnErr || !data) {
      setFormError(fnErr?.message || 'Could not create worker account.');
      return;
    }

    setWorkers((prev) => [...prev, data.worker].sort((a, b) => a.name.localeCompare(b.name)));
    setName('');
    setPhone('');
    setPassword('');
    setShowForm(false);
  };

  const toggleWorkerActive = async (worker: Profile) => {
    if (!isOnline) return;
    setBusyId(worker.id);
    const { data, error: fnErr } = await invokeManageUsers<{ worker: Profile }>({
      action: 'set_worker_active',
      workerId: worker.id,
      active: !worker.active,
    });
    setBusyId(null);

    if (fnErr || !data) {
      setError(fnErr?.message || 'Failed to update worker status.');
      return;
    }

    setWorkers((prev) => prev.map((w) => (w.id === worker.id ? data.worker : w)));
  };

  if (loading) return <LoadingState message="Loading workers..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadWorkers()} />;

  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>Workers</h1>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowForm((s) => !s)}
          aria-expanded={showForm}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{showForm ? 'Close' : 'Add worker'}</span>
        </button>
      </div>

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>New worker account</h2>
          <p className="text-muted" style={{ margin: 0 }}>
            Share the phone number and temporary password with your worker so they can log in.
          </p>
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}
          <form className="form-stack" onSubmit={handleAddWorker} noValidate>
            <div className="form-group">
              <label htmlFor="worker-name">Full name</label>
              <input
                id="worker-name"
                type="text"
                placeholder="Musa Ibrahim"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="worker-phone">Phone number</label>
              <input
                id="worker-phone"
                type="tel"
                inputMode="tel"
                placeholder="08098765432"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="worker-pass">Temporary password</label>
              <div className="password-wrap">
                <input
                  id="worker-pass"
                  type={showPass ? 'text' : 'password'}
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-pressed={showPass}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPass((s) => !s)}
                >
                  {showPass ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              <span className="form-hint">At least 6 characters. They will be asked to change it.</span>
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={saving || !isOnline}>
              {saving ? 'Creating worker...' : 'Create worker'}
            </button>
          </form>
        </div>
      )}

      {workers.length === 0 ? (
        <EmptyState
          title="No workers yet"
          description="Add a worker with their phone number and a temporary password to assign tasks."
          action={
            !showForm ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
                Add first worker
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="stack-sm">
          {workers.map((w) => (
            <article key={w.id} className="card row-between">
              <div>
                <strong>{w.name}</strong>
                <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                  {w.phone}
                </div>
                <div className="row-wrap" style={{ marginTop: '0.35rem' }}>
                  <span className={`badge ${w.active ? 'badge-success' : 'badge-danger'}`}>
                    {w.active ? 'Active' : 'Deactivated'}
                  </span>
                  {w.must_change_password && (
                    <span className="badge badge-warning">Temp password</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${w.active ? 'btn-danger' : 'btn-secondary'}`}
                disabled={busyId === w.id || !isOnline}
                onClick={() => void toggleWorkerActive(w)}
              >
                {w.active ? <UserX size={16} aria-hidden="true" /> : <UserCheck size={16} aria-hidden="true" />}
                <span>{w.active ? 'Deactivate' : 'Reactivate'}</span>
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
