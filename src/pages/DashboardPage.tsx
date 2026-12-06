import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Plus, Sprout, Coins, CheckSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  formatHectares,
  formatLagosDate,
  formatNairaFromKobo,
  todayLagosDate,
} from '../lib/format';
import { applyOutboxToTasks, getOutbox, readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import { updateTaskStatusWithOfflineSupport } from '../lib/syncEngine';
import type { CropCycle, Field, Task, TaskStatus, Transaction } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

export function DashboardPage() {
  const { profile, user, isOnline, syncVersion, refreshPendingCount } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || !profile || !profile.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const outbox = await getOutbox(user.id);

    if (!navigator.onLine) {
      const [cTasks, cFields, cCycles, cTx] = await Promise.all([
        readCache<Task[]>(user.id, 'tasks'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
        readCache<Transaction[]>(user.id, 'transactions'),
      ]);
      setTasks(applyOutboxToTasks(cTasks || [], outbox));
      setFields(cFields || []);
      setCycles(cCycles || []);
      setTransactions(cTx || []);
      setLoading(false);
      return;
    }

    try {
      const [tasksRes, fieldsRes, cyclesRes, txRes] = await Promise.all([
        supabase.from('tasks').select('*').order('due_on', { ascending: true }),
        supabase.from('fields').select('*').order('name', { ascending: true }),
        supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
        profile.role === 'owner'
          ? supabase.from('transactions').select('*').order('happened_on', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (fieldsRes.error) throw fieldsRes.error;
      if (cyclesRes.error) throw cyclesRes.error;
      if (txRes.error) throw txRes.error;

      const rawTasks = (tasksRes.data || []) as Task[];
      const rawFields = (fieldsRes.data || []) as Field[];
      const rawCycles = (cyclesRes.data || []) as CropCycle[];
      const rawTx = (txRes.data || []) as Transaction[];

      await Promise.all([
        writeCache(user.id, 'tasks', rawTasks),
        writeCache(user.id, 'fields', rawFields),
        writeCache(user.id, 'crop_cycles', rawCycles),
        profile.role === 'owner' ? writeCache(user.id, 'transactions', rawTx) : Promise.resolve(),
      ]);

      setTasks(applyOutboxToTasks(rawTasks, outbox));
      setFields(rawFields);
      setCycles(rawCycles);
      setTransactions(rawTx);
    } catch (err) {
      if (isNetworkError(err)) {
        const [cTasks, cFields, cCycles, cTx] = await Promise.all([
          readCache<Task[]>(user.id, 'tasks'),
          readCache<Field[]>(user.id, 'fields'),
          readCache<CropCycle[]>(user.id, 'crop_cycles'),
          readCache<Transaction[]>(user.id, 'transactions'),
        ]);
        setTasks(applyOutboxToTasks(cTasks || [], outbox));
        setFields(cFields || []);
        setCycles(cCycles || []);
        setTransactions(cTx || []);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  if (profile?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  if (loading) return <LoadingState message="Loading dashboard..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const fieldMap = new Map(fields.map((f) => [f.id, f]));
  const today = todayLagosDate();

  const handleQuickTaskStatus = async (taskId: string, status: TaskStatus) => {
    if (!user) return;
    setBusyTaskId(taskId);
    const res = await updateTaskStatusWithOfflineSupport({
      userId: user.id,
      taskId,
      status,
    });
    setBusyTaskId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status, pendingSync: res.queued } : t))
    );
    await refreshPendingCount();
  };

  if (profile?.role === 'worker') {
    const todaysTasks = tasks.filter(
      (t) => t.status !== 'done' && t.due_on <= today
    );
    const upcomingTasks = tasks.filter(
      (t) => t.status !== 'done' && t.due_on > today
    );
    const completedTasks = tasks.filter((t) => t.status === 'done');

    return (
      <div className="stack">
        <div>
          <h1>Hello, {profile.name}</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Today&apos;s tasks ({formatLagosDate(today)})
          </p>
        </div>

        {tasks.length === 0 ? (
          <EmptyState
            title="No tasks assigned yet"
            description="When your farm owner assigns work to you, it will appear here and work offline."
          />
        ) : (
          <>
            <section className="stack-sm" aria-labelledby="today-heading">
              <h2 id="today-heading">Due today or overdue ({todaysTasks.length})</h2>
              {todaysTasks.length === 0 ? (
                <div className="card">
                  <p style={{ margin: 0, fontWeight: 600 }}>All due tasks are finished.</p>
                </div>
              ) : (
                todaysTasks.map((task) => {
                  const field = fieldMap.get(task.field_id);
                  return (
                    <article key={task.id} className="card stack-sm">
                      <div className="row-between">
                        <Link to={`/tasks/${task.id}`} style={{ fontWeight: 700, fontSize: '1.0625rem' }}>
                          {task.title}
                        </Link>
                        <div className="row-wrap">
                          {task.pendingSync && (
                            <span className="badge badge-warning">Waiting to sync</span>
                          )}
                          <span className={`badge ${task.status === 'problem' ? 'badge-danger' : 'badge-neutral'}`}>
                            {task.status === 'problem' ? 'Problem' : 'To do'}
                          </span>
                        </div>
                      </div>
                      <p className="text-muted" style={{ margin: 0, fontSize: '0.875rem' }}>
                        {field ? field.name : 'Field'} · Due {formatLagosDate(task.due_on)}
                      </p>
                      {task.description && <p style={{ margin: 0 }}>{task.description}</p>}
                      <div className="row-wrap">
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={busyTaskId === task.id}
                          onClick={() => void handleQuickTaskStatus(task.id, 'done')}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          <span>Mark done</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-warning btn-sm"
                          disabled={busyTaskId === task.id}
                          onClick={() => void handleQuickTaskStatus(task.id, 'problem')}
                        >
                          <AlertCircle size={16} aria-hidden="true" />
                          <span>Report problem</span>
                        </button>
                        <Link to={`/tasks/${task.id}`} className="btn btn-secondary btn-sm">
                          Add note
                        </Link>
                      </div>
                    </article>
                  );
                })
              )}
            </section>

            {upcomingTasks.length > 0 && (
              <section className="stack-sm" aria-labelledby="upcoming-heading">
                <h2 id="upcoming-heading">Upcoming ({upcomingTasks.length})</h2>
                {upcomingTasks.map((task) => (
                  <Link key={task.id} to={`/tasks/${task.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <div className="row-between">
                      <strong>{task.title}</strong>
                      <span className="badge badge-neutral">Due {formatLagosDate(task.due_on)}</span>
                    </div>
                    <p className="text-muted" style={{ margin: '0.25rem 0 0', fontSize: '0.875rem' }}>
                      {fieldMap.get(task.field_id)?.name || 'Field'}
                    </p>
                  </Link>
                ))}
              </section>
            )}

            {completedTasks.length > 0 && (
              <p className="text-muted" style={{ margin: 0 }}>
                Completed tasks: {completedTasks.length}. <Link to="/tasks">View all tasks</Link>
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  // Owner dashboard
  const openTasks = tasks.filter((t) => t.status !== 'done');
  const activeCrops = cycles.filter((c) => c.status !== 'harvested');
  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + Number(t.amount_kobo), 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + Number(t.amount_kobo), 0);
  const seasonProfit = totalIncome - totalExpense;

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1>Farm dashboard</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Welcome back, {profile?.name}
          </p>
        </div>
      </div>

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-label">Open tasks</div>
          <div className="stat-value tabular">{openTasks.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active crops</div>
          <div className="stat-value tabular">{activeCrops.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Season profit</div>
          <div className={`stat-value tabular ${seasonProfit >= 0 ? 'text-positive' : 'text-negative'}`}>
            {formatNairaFromKobo(seasonProfit)}
          </div>
        </div>
      </div>

      <div className="row-wrap">
        <Link to="/fields" className="btn btn-primary btn-sm">
          <Plus size={16} aria-hidden="true" />
          <span>Add field / crop</span>
        </Link>
        <Link to="/tasks" className="btn btn-secondary btn-sm">
          <CheckSquare size={16} aria-hidden="true" />
          <span>Assign task</span>
        </Link>
        <Link to="/money" className="btn btn-secondary btn-sm">
          <Coins size={16} aria-hidden="true" />
          <span>Record money</span>
        </Link>
      </div>

      <section className="stack-sm" aria-labelledby="owner-tasks-heading">
        <div className="row-between">
          <h2 id="owner-tasks-heading" style={{ margin: 0 }}>
            Open tasks
          </h2>
          <Link to="/tasks">All tasks</Link>
        </div>
        {openTasks.length === 0 ? (
          <EmptyState
            title="No open tasks"
            description="Assign tasks to your workers or yourself to keep the season on track."
            action={
              <Link to="/tasks" className="btn btn-primary btn-sm">
                Create a task
              </Link>
            }
          />
        ) : (
          openTasks.slice(0, 5).map((task) => (
            <Link
              key={task.id}
              to={`/tasks/${task.id}`}
              className="card"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <div className="row-between">
                <strong>{task.title}</strong>
                <div className="row-wrap">
                  {task.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  <span className={`badge ${task.status === 'problem' ? 'badge-danger' : 'badge-neutral'}`}>
                    {task.status === 'problem' ? 'Problem' : 'To do'}
                  </span>
                </div>
              </div>
              <p className="text-muted" style={{ margin: '0.25rem 0 0', fontSize: '0.875rem' }}>
                {fieldMap.get(task.field_id)?.name || 'Field'} · Due {formatLagosDate(task.due_on)}
              </p>
            </Link>
          ))
        )}
      </section>

      <section className="stack-sm" aria-labelledby="owner-crops-heading">
        <div className="row-between">
          <h2 id="owner-crops-heading" style={{ margin: 0 }}>
            Active crops
          </h2>
          <Link to="/fields">All fields</Link>
        </div>
        {activeCrops.length === 0 ? (
          <EmptyState
            title="No active crops"
            description="Add a field and start a crop cycle with planting and expected harvest dates."
            action={
              <Link to="/fields" className="btn btn-primary btn-sm">
                <Sprout size={16} aria-hidden="true" />
                <span>Go to fields</span>
              </Link>
            }
          />
        ) : (
          activeCrops.slice(0, 5).map((cycle) => {
            const field = fieldMap.get(cycle.field_id);
            return (
              <Link
                key={cycle.id}
                to={`/fields/${cycle.field_id}`}
                className="card"
                style={{ textDecoration: 'none', color: 'inherit' }}
              >
                <div className="row-between">
                  <strong>{cycle.crop_name}</strong>
                  <span className="badge badge-success">{cycle.status}</span>
                </div>
                <p className="text-muted" style={{ margin: '0.25rem 0 0', fontSize: '0.875rem' }}>
                  {field ? `${field.name} (${formatHectares(field.size_hectares)})` : 'Field'} · Planted{' '}
                  {formatLagosDate(cycle.planted_on)}
                </p>
              </Link>
            );
          })
        )}
      </section>
    </div>
  );
}
