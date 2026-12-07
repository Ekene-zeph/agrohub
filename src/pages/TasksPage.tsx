import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatLagosDate, todayLagosDate } from '../lib/format';
import { applyOutboxToRows, applyOutboxToTasks, getOutbox, readCache, writeCache, type OutboxItem } from '../lib/offlineDb';
import { loadFarmRows } from '../lib/farmData';
import { saveRowWithOfflineSupport } from '../lib/syncEngine';
import { isNetworkError, supabase } from '../lib/supabase';
import type { CropCycle, FarmWorker, Field, Task, TaskStatus } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

type FilterTab = 'all' | TaskStatus;

/** Cached tasks + tasks created offline + queued status changes. */
function mergeTasks(tasks: Task[], outbox: OutboxItem[]): Task[] {
  return applyOutboxToTasks(applyOutboxToRows(tasks, outbox, 'tasks'), outbox).sort((a, b) =>
    a.due_on.localeCompare(b.due_on)
  );
}

export function TasksPage() {
  const { user, profile, isOnline, syncVersion, refreshPendingCount } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const workerFilter = searchParams.get('worker');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [workers, setWorkers] = useState<FarmWorker[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [cropCycleId, setCropCycleId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [dueOn, setDueOn] = useState(todayLagosDate());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const outbox = await getOutbox(user.id);

    const fromCache = async () => {
      const [cTasks, cFields, cCycles] = await Promise.all([
        readCache<Task[]>(user.id, 'tasks'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
      ]);
      setTasks(mergeTasks(cTasks || [], outbox));
      setFields(cFields || []);
      setCycles(cCycles || []);
      return cFields || [];
    };

    try {
      const rawWorkers = (await loadFarmRows<FarmWorker>(user.id, 'farm_workers', { column: 'name' })).filter(
        (w) => w.active
      );
      setWorkers(rawWorkers);
      if (!workerId && rawWorkers.length > 0) setWorkerId(rawWorkers[0].id);

      let loadedFields: Field[];
      if (!navigator.onLine) {
        loadedFields = await fromCache();
      } else {
        const [tasksRes, fieldsRes, cyclesRes] = await Promise.all([
          supabase.from('tasks').select('*').order('due_on', { ascending: true }),
          supabase.from('fields').select('*').order('name', { ascending: true }),
          supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
        ]);
        if (tasksRes.error) throw tasksRes.error;
        if (fieldsRes.error) throw fieldsRes.error;
        if (cyclesRes.error) throw cyclesRes.error;

        const rawTasks = (tasksRes.data || []) as Task[];
        loadedFields = (fieldsRes.data || []) as Field[];
        const rawCycles = (cyclesRes.data || []) as CropCycle[];
        await Promise.all([
          writeCache(user.id, 'tasks', rawTasks),
          writeCache(user.id, 'fields', loadedFields),
          writeCache(user.id, 'crop_cycles', rawCycles),
        ]);
        setTasks(mergeTasks(rawTasks, outbox));
        setFields(loadedFields);
        setCycles(rawCycles);
      }
      if (!fieldId && loadedFields.length > 0) setFieldId(loadedFields[0].id);
    } catch (err) {
      if (isNetworkError(err)) {
        await fromCache();
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load tasks.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id, fieldId, workerId]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.farm_id || !user) return;
    setFormError(null);

    if (!title.trim() || !fieldId || !workerId || !dueOn) {
      setFormError('Title, field, worker, and due date are required.');
      return;
    }

    setSaving(true);
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'tasks',
      row: {
        farm_id: profile.farm_id,
        field_id: fieldId,
        crop_cycle_id: cropCycleId || null,
        worker_id: workerId,
        title: title.trim(),
        description: description.trim(),
        due_on: dueOn,
        status: 'todo',
      },
    });
    setSaving(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }

    const now = new Date().toISOString();
    const created = {
      ...(res.row as unknown as Task),
      status_updated_at: now,
      created_at: now,
      updated_at: now,
      pendingSync: res.queued,
    };
    setTasks((prev) => [...prev, created].sort((a, b) => a.due_on.localeCompare(b.due_on)));
    await refreshPendingCount();
    setTitle('');
    setDescription('');
    setCropCycleId('');
    setShowForm(false);
  };

  if (loading) return <LoadingState message="Loading tasks..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const fieldMap = new Map(fields.map((f) => [f.id, f.name]));
  const workerMap = new Map(workers.map((w) => [w.id, w.name]));
  const filteredWorker = workerFilter ? workerMap.get(workerFilter) : undefined;
  const byWorker = workerFilter ? tasks.filter((t) => t.worker_id === workerFilter) : tasks;
  const fieldCycles = cycles.filter((c) => c.field_id === fieldId);

  const visibleTasks = filter === 'all' ? byWorker : byWorker.filter((t) => t.status === filter);

  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>Tasks</h1>
        {(
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowForm((s) => !s)}
            aria-expanded={showForm}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{showForm ? 'Close' : 'New task'}</span>
          </button>
        )}
      </div>

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Assign a task</h2>
          {fields.length === 0 ? (
            <div className="alert alert-info">
              Add a field first before creating a task. <Link to="/fields">Go to fields</Link>
            </div>
          ) : (
            <form className="form-stack" onSubmit={handleCreateTask} noValidate>
              {formError && (
                <div className="alert alert-error" role="alert">
                  {formError}
                </div>
              )}
              <div className="form-group">
                <label htmlFor="task-title">Task title</label>
                <input
                  id="task-title"
                  type="text"
                  placeholder="Weed maize rows"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="task-field">Field</label>
                <select
                  id="task-field"
                  value={fieldId}
                  onChange={(e) => {
                    setFieldId(e.target.value);
                    setCropCycleId('');
                  }}
                  required
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              {fieldCycles.length > 0 && (
                <div className="form-group">
                  <label htmlFor="task-cycle">Crop cycle (optional)</label>
                  <select
                    id="task-cycle"
                    value={cropCycleId}
                    onChange={(e) => setCropCycleId(e.target.value)}
                  >
                    <option value="">General field task</option>
                    {fieldCycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.crop_name} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label htmlFor="task-assignee">Worker</label>
                {workers.length === 0 ? (
                  <div className="alert alert-info">
                    Add a worker first. <Link to="/workers">Go to workers</Link>
                  </div>
                ) : (
                  <select id="task-assignee" value={workerId} onChange={(e) => setWorkerId(e.target.value)} required>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="task-due">Due date</label>
                <input
                  id="task-due"
                  type="date"
                  value={dueOn}
                  onChange={(e) => setDueOn(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="task-desc">Instructions (optional)</label>
                <textarea
                  id="task-desc"
                  placeholder="Clear weeds between rows 1 to 10."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={saving || workers.length === 0}>
                {saving ? 'Saving...' : 'Assign task'}
              </button>
            </form>
          )}
        </div>
      )}

      {workerFilter && (
        <div className="row-wrap">
          <span className="text-muted">Showing tasks for {filteredWorker || 'one worker'}.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSearchParams({})}>
            Show all workers
          </button>
        </div>
      )}

      <div className="tab-row" role="group" aria-label="Filter tasks by status">
        {(
          [
            { key: 'all', label: `All (${byWorker.length})` },
            { key: 'todo', label: `To do (${byWorker.filter((t) => t.status === 'todo').length})` },
            { key: 'done', label: `Done (${byWorker.filter((t) => t.status === 'done').length})` },
            { key: 'problem', label: `Problem (${byWorker.filter((t) => t.status === 'problem').length})` },
          ] as { key: FilterTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            className="tab-btn"
            aria-pressed={filter === tab.key}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleTasks.length === 0 ? (
        <EmptyState
          title="No tasks here"
          description={
            tasks.length === 0
              ? 'Assign a task to a worker with a deadline, then mark it done when it is finished.'
              : 'No tasks match this filter.'
          }
        />
      ) : (
        <div className="stack-sm">
          {visibleTasks.map((task) => (
            <Link
              key={task.id}
              to={`/tasks/${task.id}`}
              className="card stack-sm"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <div className="row-between">
                <strong style={{ fontSize: '1.0625rem' }}>{task.title}</strong>
                <div className="row-wrap">
                  {task.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  <span
                    className={`badge ${
                      task.status === 'done'
                        ? 'badge-success'
                        : task.status === 'problem'
                          ? 'badge-danger'
                          : 'badge-neutral'
                    }`}
                  >
                    {task.status === 'done' ? 'Done' : task.status === 'problem' ? 'Problem' : 'To do'}
                  </span>
                </div>
              </div>
              <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                {fieldMap.get(task.field_id) || 'Field'} · Due {formatLagosDate(task.due_on)}
                {task.worker_id && workerMap.get(task.worker_id) ? ` · ${workerMap.get(task.worker_id)}` : ''}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
