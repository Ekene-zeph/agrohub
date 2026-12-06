import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatLagosDate, todayLagosDate } from '../lib/format';
import { applyOutboxToTasks, getOutbox, readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import type { CropCycle, Field, Profile, Task, TaskStatus } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

type FilterTab = 'all' | TaskStatus;

export function TasksPage() {
  const { user, profile, isOnline, syncVersion } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [cropCycleId, setCropCycleId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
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

    if (!navigator.onLine) {
      const [cTasks, cFields, cCycles, cMembers] = await Promise.all([
        readCache<Task[]>(user.id, 'tasks'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
        readCache<Profile[]>(user.id, 'members'),
      ]);
      setTasks(applyOutboxToTasks(cTasks || [], outbox));
      setFields(cFields || []);
      setCycles(cCycles || []);
      setMembers(cMembers || []);
      setLoading(false);
      return;
    }

    try {
      const [tasksRes, fieldsRes, cyclesRes, membersRes] = await Promise.all([
        supabase.from('tasks').select('*').order('due_on', { ascending: true }),
        supabase.from('fields').select('*').order('name', { ascending: true }),
        supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
        profile.role === 'owner'
          ? supabase.from('profiles').select('*').eq('active', true).order('name', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (fieldsRes.error) throw fieldsRes.error;
      if (cyclesRes.error) throw cyclesRes.error;
      if (membersRes.error) throw membersRes.error;

      const rawTasks = (tasksRes.data || []) as Task[];
      const rawFields = (fieldsRes.data || []) as Field[];
      const rawCycles = (cyclesRes.data || []) as CropCycle[];
      const rawMembers = (membersRes.data || []) as Profile[];

      await Promise.all([
        writeCache(user.id, 'tasks', rawTasks),
        writeCache(user.id, 'fields', rawFields),
        writeCache(user.id, 'crop_cycles', rawCycles),
        profile.role === 'owner' ? writeCache(user.id, 'members', rawMembers) : Promise.resolve(),
      ]);

      setTasks(applyOutboxToTasks(rawTasks, outbox));
      setFields(rawFields);
      setCycles(rawCycles);
      setMembers(rawMembers);

      if (!fieldId && rawFields.length > 0) setFieldId(rawFields[0].id);
      if (!assignedTo && rawMembers.length > 0) {
        const firstWorker = rawMembers.find((m) => m.role === 'worker') || rawMembers[0];
        setAssignedTo(firstWorker.id);
      }
    } catch (err) {
      if (isNetworkError(err)) {
        const [cTasks, cFields, cCycles, cMembers] = await Promise.all([
          readCache<Task[]>(user.id, 'tasks'),
          readCache<Field[]>(user.id, 'fields'),
          readCache<CropCycle[]>(user.id, 'crop_cycles'),
          readCache<Profile[]>(user.id, 'members'),
        ]);
        setTasks(applyOutboxToTasks(cTasks || [], outbox));
        setFields(cFields || []);
        setCycles(cCycles || []);
        setMembers(cMembers || []);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load tasks.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id, profile?.role, fieldId, assignedTo]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.farm_id || !user) return;
    setFormError(null);

    if (!isOnline) {
      setFormError('Connect to the internet to create and assign tasks.');
      return;
    }
    if (!title.trim() || !fieldId || !assignedTo || !dueOn) {
      setFormError('Title, field, assignee, and due date are required.');
      return;
    }

    setSaving(true);
    const { data, error: insErr } = await supabase
      .from('tasks')
      .insert({
        farm_id: profile.farm_id,
        field_id: fieldId,
        crop_cycle_id: cropCycleId || null,
        assigned_to: assignedTo,
        title: title.trim(),
        description: description.trim(),
        due_on: dueOn,
        status: 'todo',
      })
      .select('*')
      .single();
    setSaving(false);

    if (insErr) {
      setFormError(insErr.message);
      return;
    }

    const updated = [...tasks, data as Task].sort((a, b) => a.due_on.localeCompare(b.due_on));
    setTasks(updated);
    await writeCache(user.id, 'tasks', updated);
    setTitle('');
    setDescription('');
    setCropCycleId('');
    setShowForm(false);
  };

  if (loading) return <LoadingState message="Loading tasks..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const isOwner = profile?.role === 'owner';
  const fieldMap = new Map(fields.map((f) => [f.id, f.name]));
  const memberMap = new Map(members.map((m) => [m.id, m.name]));
  const fieldCycles = cycles.filter((c) => c.field_id === fieldId);

  const visibleTasks = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);

  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>Tasks</h1>
        {isOwner && (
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

      {isOwner && showForm && (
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
                <label htmlFor="task-assignee">Assign to</label>
                <select
                  id="task-assignee"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  required
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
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
              <button type="submit" className="btn btn-primary btn-block" disabled={saving || !isOnline}>
                {saving ? 'Saving...' : 'Assign task'}
              </button>
            </form>
          )}
        </div>
      )}

      <div className="tab-row" role="group" aria-label="Filter tasks by status">
        {(
          [
            { key: 'all', label: `All (${tasks.length})` },
            { key: 'todo', label: `To do (${tasks.filter((t) => t.status === 'todo').length})` },
            { key: 'done', label: `Done (${tasks.filter((t) => t.status === 'done').length})` },
            { key: 'problem', label: `Problem (${tasks.filter((t) => t.status === 'problem').length})` },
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
            isOwner
              ? 'Assign a task to a worker or yourself to track field work.'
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
                {isOwner && memberMap.get(task.assigned_to) ? ` · ${memberMap.get(task.assigned_to)}` : ''}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
