import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { normalizePhone } from '../lib/format';
import { loadFarmRows, type WithSync } from '../lib/farmData';
import { applyOutboxToTasks, getOutbox, readCache } from '../lib/offlineDb';
import { saveRowWithOfflineSupport } from '../lib/syncEngine';
import type { FarmWorker, Task } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

export function WorkersPage() {
  const { user, profile, syncVersion, isOnline, refreshPendingCount } = useAuth();
  const [workers, setWorkers] = useState<WithSync<FarmWorker>[]>([]);
  const [openTaskCount, setOpenTaskCount] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadWorkers = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await loadFarmRows<FarmWorker>(user.id, 'farm_workers', { column: 'name' });
      setWorkers(rows.sort((a, b) => a.name.localeCompare(b.name)));
      // Tasks are cached by the Home and Tasks pages; good enough for a count.
      const tasks = applyOutboxToTasks((await readCache<Task[]>(user.id, 'tasks')) || [], await getOutbox(user.id));
      const counts = new Map<string, number>();
      for (const t of tasks) {
        if (t.status !== 'done' && t.worker_id) counts.set(t.worker_id, (counts.get(t.worker_id) || 0) + 1);
      }
      setOpenTaskCount(counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workers.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadWorkers();
  }, [loadWorkers, syncVersion, isOnline]);

  const handleAddWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile?.farm_id) return;
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter the worker name.');
      return;
    }
    setSaving(true);
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'farm_workers',
      row: {
        farm_id: profile.farm_id,
        name: name.trim(),
        phone: phone.trim() ? normalizePhone(phone) : '',
        active: true,
      },
    });
    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    const now = new Date().toISOString();
    setWorkers((prev) =>
      [...prev, { ...(res.row as unknown as FarmWorker), created_at: now, updated_at: now, pendingSync: res.queued }].sort(
        (a, b) => a.name.localeCompare(b.name)
      )
    );
    await refreshPendingCount();
    setName('');
    setPhone('');
    setShowForm(false);
  };

  const toggleActive = async (worker: FarmWorker) => {
    if (!user) return;
    setError(null);
    setBusyId(worker.id);
    const { pendingSync: _p, ...row } = worker as WithSync<FarmWorker>;
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'farm_workers',
      row: { ...row, active: !worker.active },
    });
    setBusyId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setWorkers((prev) =>
      prev.map((w) => (w.id === worker.id ? { ...w, active: !worker.active, pendingSync: res.queued } : w))
    );
    await refreshPendingCount();
  };

  if (loading) return <LoadingState message="Loading workers..." />;
  if (error && workers.length === 0) return <ErrorState message={error} onRetry={() => void loadWorkers()} />;

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0 }}>Workers</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Workers don&apos;t need the app. Add them by name, then assign tasks from the Tasks page.
          </p>
        </div>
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

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>New worker</h2>
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}
          <form className="form-stack" onSubmit={handleAddWorker} noValidate>
            <div className="form-group">
              <label htmlFor="worker-name">Name</label>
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
              <label htmlFor="worker-phone">Phone number (optional)</label>
              <input
                id="worker-phone"
                type="tel"
                inputMode="tel"
                placeholder="08098765432"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
              {saving ? 'Saving...' : 'Add worker'}
            </button>
          </form>
        </div>
      )}

      {workers.length === 0 ? (
        <EmptyState
          title="No workers yet"
          description="Add the people who work on your farm so you can assign them tasks."
          action={
            !showForm ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
                Add first worker
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="list-card">
          {workers.map((w) => {
            const open = openTaskCount.get(w.id) || 0;
            return (
              <div key={w.id} className="list-row">
                <span className="list-row-body">
                  <span className="list-row-title">{w.name}</span>
                  <span className="list-row-meta">
                    {w.phone ? `${w.phone} · ` : ''}
                    {open === 0 ? 'No open tasks' : `${open} open ${open === 1 ? 'task' : 'tasks'}`}
                  </span>
                </span>
                <span className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                  {w.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  {!w.active && <span className="badge badge-neutral">Inactive</span>}
                  {open > 0 && (
                    <Link to={`/tasks?worker=${w.id}`} className="btn btn-secondary btn-sm">
                      Tasks
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyId === w.id}
                    onClick={() => void toggleActive(w)}
                    aria-label={w.active ? `Deactivate ${w.name}` : `Reactivate ${w.name}`}
                  >
                    {w.active ? <UserX size={16} aria-hidden="true" /> : <UserCheck size={16} aria-hidden="true" />}
                    <span>{w.active ? 'Deactivate' : 'Reactivate'}</span>
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
