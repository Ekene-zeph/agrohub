import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Coins, Fuel, Milk, Search, Sprout } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { harvestCountdown, isLowStock, stockByInput, vaccinationStatus } from '../lib/alerts';
import { HARVEST_REMINDER_DAYS } from '../lib/cropCalendar';
import { loadFarmRows } from '../lib/farmData';
import { daysBetween, formatLagosDate, formatNairaFromKobo, formatQuantity, todayLagosDate } from '../lib/format';
import { applyOutboxToRows, applyOutboxToTasks, getOutbox, readCache, writeCache, type OutboxItem } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import { updateTaskStatusWithOfflineSupport } from '../lib/syncEngine';
import type {
  Animal,
  CropCycle,
  FarmInput,
  FarmWorker,
  Field,
  InputMovement,
  Task,
  TaskStatus,
  Transaction,
} from '../types/database';
import { ErrorState, LoadingState } from '../components/StateViews';

interface Alert {
  key: string;
  to: string;
  title: string;
  meta: string;
  badge: { label: string; tone: string };
  /** Lower sorts first. */
  rank: number;
}

function mergeTasks(tasks: Task[], outbox: OutboxItem[]): Task[] {
  return applyOutboxToTasks(applyOutboxToRows(tasks, outbox, 'tasks'), outbox);
}

export function DashboardPage() {
  const { profile, farm, user, isOnline, syncVersion, refreshPendingCount } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [workers, setWorkers] = useState<FarmWorker[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [inputs, setInputs] = useState<FarmInput[]>([]);
  const [movements, setMovements] = useState<InputMovement[]>([]);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ taskId: string; title: string; previous: TaskStatus } | null>(null);

  const today = todayLagosDate();
  const thisMonth = today.slice(0, 7);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const outbox = await getOutbox(user.id);

    const fromCache = async () => {
      const [t, f, c, tx] = await Promise.all([
        readCache<Task[]>(user.id, 'tasks'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
        readCache<Transaction[]>(user.id, 'transactions'),
      ]);
      setTasks(mergeTasks(t || [], outbox));
      setFields(f || []);
      setCycles(applyOutboxToRows(c || [], outbox, 'crop_cycles'));
      setTransactions(tx || []);
    };

    try {
      const [w, a, i, m] = await Promise.all([
        loadFarmRows<FarmWorker>(user.id, 'farm_workers', { column: 'name' }),
        loadFarmRows<Animal>(user.id, 'animals', { column: 'tag' }),
        loadFarmRows<FarmInput>(user.id, 'inputs', { column: 'name' }),
        loadFarmRows<InputMovement>(user.id, 'input_movements', { column: 'happened_on' }),
      ]);
      setWorkers(w);
      setAnimals(a.filter((x) => x.active));
      setInputs(i);
      setMovements(m);

      if (!navigator.onLine) {
        await fromCache();
        return;
      }
      const [tRes, fRes, cRes, txRes] = await Promise.all([
        supabase.from('tasks').select('*').order('due_on', { ascending: true }),
        supabase.from('fields').select('*').order('name', { ascending: true }),
        supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
        supabase.from('transactions').select('*').order('happened_on', { ascending: false }),
      ]);
      for (const r of [tRes, fRes, cRes, txRes]) if (r.error) throw r.error;
      const t = (tRes.data || []) as Task[];
      const f = (fRes.data || []) as Field[];
      const c = (cRes.data || []) as CropCycle[];
      const tx = (txRes.data || []) as Transaction[];
      await Promise.all([
        writeCache(user.id, 'tasks', t),
        writeCache(user.id, 'fields', f),
        writeCache(user.id, 'crop_cycles', c),
        writeCache(user.id, 'transactions', tx),
      ]);
      setTasks(mergeTasks(t, outbox));
      setFields(f);
      setCycles(applyOutboxToRows(c, outbox, 'crop_cycles'));
      setTransactions(tx);
    } catch (err) {
      if (isNetworkError(err)) await fromCache();
      else setError(err instanceof Error ? err.message : 'Failed to load the home screen.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  if (profile?.role === 'admin') return <Navigate to="/admin" replace />;
  if (loading) return <LoadingState message="Loading today..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const setTaskStatus = async (taskId: string, status: TaskStatus): Promise<boolean> => {
    if (!user) return false;
    setBusyTaskId(taskId);
    const res = await updateTaskStatusWithOfflineSupport({ userId: user.id, taskId, status });
    setBusyTaskId(null);
    if (res.error) {
      setError(res.error);
      return false;
    }
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status, pendingSync: res.queued } : t)));
    await refreshPendingCount();
    return true;
  };

  const fieldName = new Map(fields.map((f) => [f.id, f.name]));
  const workerName = new Map(workers.map((w) => [w.id, w.name]));

  const todaysTasks = tasks
    .filter((t) => t.status !== 'done' && t.due_on <= today)
    .sort((a, b) => Number(b.status === 'problem') - Number(a.status === 'problem') || a.due_on.localeCompare(b.due_on));
  const upcomingCount = tasks.filter((t) => t.status !== 'done' && t.due_on > today).length;

  // Alerts: harvests coming up, vaccinations due, low stock.
  const alerts: Alert[] = [];
  for (const c of cycles) {
    if (c.status === 'harvested' || !c.expected_harvest_on) continue;
    const days = daysBetween(today, c.expected_harvest_on);
    if (days > HARVEST_REMINDER_DAYS) continue;
    alerts.push({
      key: `h-${c.id}`,
      to: '/calendar',
      title: `Harvest ${c.crop_name}`,
      meta: `${fieldName.get(c.field_id) || 'Field'} · expected ${formatLagosDate(c.expected_harvest_on)}`,
      badge: harvestCountdown(c.expected_harvest_on, today),
      rank: days,
    });
  }
  for (const a of animals) {
    const status = vaccinationStatus(a.next_vaccination_on, today);
    if (!status || !a.next_vaccination_on) continue;
    const days = daysBetween(today, a.next_vaccination_on);
    if (days > 7) continue;
    alerts.push({
      key: `v-${a.id}`,
      to: '/livestock',
      title: `Vaccinate ${a.tag}${a.vaccine_name ? ` (${a.vaccine_name})` : ''}`,
      meta: a.name || 'Livestock',
      badge: status,
      rank: days,
    });
  }
  const stock = stockByInput(movements);
  for (const i of inputs) {
    const left = stock.get(i.id) || 0;
    if (!isLowStock(i, left)) continue;
    alerts.push({
      key: `s-${i.id}`,
      to: '/inputs',
      title: `${i.name} is low`,
      meta: `${formatQuantity(left)} ${i.unit} left`,
      badge: { label: 'Low stock', tone: 'badge-danger' },
      rank: 1,
    });
  }
  alerts.sort((a, b) => a.rank - b.rank);

  const monthTx = transactions.filter((t) => t.happened_on.startsWith(thisMonth));
  const monthProfit = monthTx.reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * Number(t.amount_kobo), 0);
  const monthName = new Intl.DateTimeFormat('en-NG', { month: 'long', timeZone: 'Africa/Lagos' }).format(new Date());

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: 0 }}>Today</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          {farm?.name ? `${farm.name} · ` : ''}
          {formatLagosDate(today)}
        </p>
      </div>

      <nav className="quick-grid" aria-label="Record">
        <Link to="/tasks" className="quick-btn">
          <ClipboardList size={20} aria-hidden="true" />
          <span>Assign task</span>
        </Link>
        <Link to="/calendar" className="quick-btn">
          <Sprout size={20} aria-hidden="true" />
          <span>Plant a crop</span>
        </Link>
        <Link to="/livestock" className="quick-btn">
          <Milk size={20} aria-hidden="true" />
          <span>Milk &amp; eggs</span>
        </Link>
        <Link to="/inputs" className="quick-btn">
          <Fuel size={20} aria-hidden="true" />
          <span>Log input use</span>
        </Link>
        <Link to="/money" className="quick-btn">
          <Coins size={20} aria-hidden="true" />
          <span>Record money</span>
        </Link>
        <Link to="/crop-care" className="quick-btn">
          <Search size={20} aria-hidden="true" />
          <span>Crop care</span>
        </Link>
      </nav>

      {undo && (
        <div className="undo-strip" role="status">
          <span>
            Marked <strong>{undo.title}</strong> as done.
          </span>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busyTaskId === undo.taskId}
              onClick={async () => {
                if (await setTaskStatus(undo.taskId, undo.previous)) setUndo(null);
              }}
            >
              Undo
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUndo(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="dash-columns">
        <section aria-labelledby="tasks-heading">
          <div className="section-head">
            <h2 id="tasks-heading" className="section-label">
              Tasks due ({todaysTasks.length})
            </h2>
            <Link to="/tasks" className="view-link">
              {upcomingCount > 0 ? `${upcomingCount} upcoming` : 'All tasks'}
            </Link>
          </div>
          {todaysTasks.length === 0 ? (
            <div className="card stack-sm">
              <p style={{ margin: 0, fontWeight: 600 }}>No tasks due today.</p>
              <Link to="/tasks" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
                Assign a task
              </Link>
            </div>
          ) : (
            <div className="list-card">
              {todaysTasks.map((task) => {
                const overdue = task.due_on < today;
                return (
                  <div key={task.id} className="list-row">
                    <span className="list-row-body">
                      <Link to={`/tasks/${task.id}`} className="list-row-title task-title-link">
                        {task.title}
                      </Link>
                      <span className="list-row-meta">
                        {task.worker_id ? `${workerName.get(task.worker_id) || 'Worker'} · ` : ''}
                        {fieldName.get(task.field_id) || 'Field'}
                        {overdue ? ` · due ${formatLagosDate(task.due_on)}` : ''}
                      </span>
                    </span>
                    <span className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                      {task.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                      {task.status === 'problem' && <span className="badge badge-danger">Problem</span>}
                      {overdue && task.status !== 'problem' && <span className="badge badge-warning">Overdue</span>}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyTaskId === task.id}
                        onClick={async () => {
                          if (await setTaskStatus(task.id, 'done')) {
                            setUndo({ taskId: task.id, title: task.title, previous: task.status });
                          }
                        }}
                        aria-label={`Mark ${task.title} done`}
                      >
                        <CheckCircle2 size={16} aria-hidden="true" />
                        <span>Done</span>
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="alerts-heading">
          <div className="section-head">
            <h2 id="alerts-heading" className="section-label">
              Alerts ({alerts.length})
            </h2>
          </div>
          {alerts.length === 0 ? (
            <div className="card">
              <p style={{ margin: 0, fontWeight: 600 }}>No harvests, vaccinations, or low stock to deal with.</p>
            </div>
          ) : (
            <div className="list-card">
              {alerts.map((a) => (
                <Link key={a.key} to={a.to} className="list-row">
                  <span className="list-row-body">
                    <span className="list-row-title">{a.title}</span>
                    <span className="list-row-meta">{a.meta}</span>
                  </span>
                  <span className={`badge badge-plain ${a.badge.tone}`}>{a.badge.label}</span>
                </Link>
              ))}
            </div>
          )}

          <Link to="/money" className="month-card">
            <span className="stat-label">Profit in {monthName}</span>
            <span className={`month-card-value tabular ${monthProfit < 0 ? 'text-negative' : ''}`}>
              {formatNairaFromKobo(monthProfit)}
            </span>
            <span className="list-row-meta">
              {monthTx.length} {monthTx.length === 1 ? 'entry' : 'entries'} this month
            </span>
          </Link>
        </section>
      </div>
    </div>
  );
}
