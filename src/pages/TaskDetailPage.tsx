import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatLagosDate, formatLagosDateTime } from '../lib/format';
import {
  applyOutboxToLogs,
  applyOutboxToRows,
  applyOutboxToTasks,
  getOutbox,
  readCache,
  writeCache,
} from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import {
  saveActivityLogWithOfflineSupport,
  updateTaskStatusWithOfflineSupport,
} from '../lib/syncEngine';
import type { ActivityLog, ActivityType, Field, Task, TaskStatus, FarmWorker } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { ProblemReportForm } from '../components/ProblemReportForm';

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, profile, isOnline, syncVersion, refreshPendingCount } = useAuth();

  const [task, setTask] = useState<Task | null>(null);
  const [fieldName, setFieldName] = useState<string>('Field');
  const [workers, setWorkers] = useState<FarmWorker[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [reportingProblem, setReportingProblem] = useState(false);

  const [logType, setLogType] = useState<ActivityType>('note');
  const [note, setNote] = useState('');
  const [savingLog, setSavingLog] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!id || !user) return;
    setLoading(true);
    setError(null);
    const outbox = await getOutbox(user.id);
    setWorkers(applyOutboxToRows((await readCache<FarmWorker[]>(user.id, 'rows_farm_workers')) || [], outbox, 'farm_workers'));

    if (!navigator.onLine) {
      const [cTasks, cFields, cLogs] = await Promise.all([
        readCache<Task[]>(user.id, 'tasks'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<ActivityLog[]>(user.id, 'activity_logs'),
      ]);
      const overlaid = applyOutboxToTasks(applyOutboxToRows(cTasks || [], outbox, 'tasks'), outbox);
      const found = overlaid.find((t) => t.id === id) || null;
      setTask(found);
      if (found) {
        const f = (cFields || []).find((fld) => fld.id === found.field_id);
        if (f) setFieldName(f.name);
      }
      setLogs(
        applyOutboxToLogs(
          (cLogs || []).filter((l) => l.task_id === id),
          outbox,
          { taskId: id },
          profile?.name
        )
      );
      setLoading(false);
      return;
    }

    try {
      const [taskRes, logsRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('id', id).maybeSingle(),
        supabase.from('activity_logs').select('*').eq('task_id', id).order('happened_at', { ascending: false }),
      ]);
      if (taskRes.error) throw taskRes.error;
      if (logsRes.error) throw logsRes.error;

      // A task created offline is not on the server yet; take it from the outbox.
      const rawTask =
        (taskRes.data as Task | null) ??
        (applyOutboxToRows([] as Task[], outbox, 'tasks').find((t) => t.id === id) || null);
      if (rawTask) {
        const overlaid = applyOutboxToTasks(applyOutboxToRows([rawTask], outbox, 'tasks'), outbox)[0];
        setTask(overlaid);
        const { data: fld } = await supabase
          .from('fields')
          .select('name')
          .eq('id', rawTask.field_id)
          .maybeSingle();
        if (fld?.name) setFieldName(fld.name);
      } else {
        setTask(null);
      }

      const serverLogs = (logsRes.data || []) as ActivityLog[];
      setLogs(applyOutboxToLogs(serverLogs, outbox, { taskId: id }, profile?.name));

      const prevLogs = (await readCache<ActivityLog[]>(user.id, 'activity_logs')) || [];
      const otherLogs = prevLogs.filter((l) => l.task_id !== id);
      await writeCache(user.id, 'activity_logs', [...serverLogs, ...otherLogs]);
    } catch (err) {
      if (isNetworkError(err)) {
        const [cTasks, cFields, cLogs] = await Promise.all([
          readCache<Task[]>(user.id, 'tasks'),
          readCache<Field[]>(user.id, 'fields'),
          readCache<ActivityLog[]>(user.id, 'activity_logs'),
        ]);
        const found = applyOutboxToTasks(applyOutboxToRows(cTasks || [], outbox, 'tasks'), outbox).find((t) => t.id === id) || null;
        setTask(found);
        if (found) {
          const f = (cFields || []).find((fld) => fld.id === found.field_id);
          if (f) setFieldName(f.name);
        }
        setLogs(
          applyOutboxToLogs(
            (cLogs || []).filter((l) => l.task_id === id),
            outbox,
            { taskId: id },
            profile?.name
          )
        );
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load task.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, user, profile?.name]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  const handleStatusChange = async (status: TaskStatus) => {
    if (!user || !task) return;
    setUpdatingStatus(true);
    setFeedback(null);
    setFormErr(null);

    const res = await updateTaskStatusWithOfflineSupport({
      userId: user.id,
      taskId: task.id,
      status,
    });
    setUpdatingStatus(false);

    if (res.error) {
      setFormErr(res.error);
      return;
    }

    setTask({ ...task, status, pendingSync: res.queued });
    setFeedback(
      res.queued ? 'Status saved on phone — waiting to sync.' : `Task marked as ${status}.`
    );
    await refreshPendingCount();
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !task) return;
    setFormErr(null);
    setFeedback(null);

    if (!note.trim()) {
      setFormErr('Enter a note or problem description.');
      return;
    }

    setSavingLog(true);
    const happenedAt = new Date().toISOString();
    const res = await saveActivityLogWithOfflineSupport({
      userId: user.id,
      fieldId: task.field_id,
      cropCycleId: task.crop_cycle_id,
      taskId: task.id,
      type: logType,
      note,
      happenedAt,
    });
    setSavingLog(false);

    if (res.error) {
      setFormErr(res.error);
      return;
    }

    const optimistic: ActivityLog = {
      id: res.id,
      field_id: task.field_id,
      crop_cycle_id: task.crop_cycle_id,
      task_id: task.id,
      user_id: user.id,
      type: logType,
      note: note.trim(),
      happened_at: happenedAt,
      created_at: happenedAt,
      updated_at: happenedAt,
      pendingSync: res.queued,
      author_name: profile?.name,
    };

    setLogs((prev) => [optimistic, ...prev]);
    setNote('');
    setFeedback(res.queued ? 'Note saved on phone — waiting to sync.' : 'Note added to task.');
    await refreshPendingCount();
  };

  if (loading) return <LoadingState message="Loading task..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!task) {
    return (
      <EmptyState
        title="Task not found"
        description="This task does not exist or is not assigned to your account."
        action={
          <Link to="/tasks" className="btn btn-secondary">
            Back to tasks
          </Link>
        }
      />
    );
  }

  return (
    <div className="stack">
      <Link to="/tasks" className="row-wrap" style={{ textDecoration: 'none', fontWeight: 700 }}>
        <ArrowLeft size={18} aria-hidden="true" />
        <span>All tasks</span>
      </Link>

      <div className="card stack-sm">
        <div className="row-between">
          <h1 style={{ margin: 0 }}>{task.title}</h1>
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
        <p className="text-muted" style={{ margin: 0 }}>
          <Link to={`/fields/${task.field_id}`}>{fieldName}</Link> · Due {formatLagosDate(task.due_on)}
          {task.worker_id && workers.find((w) => w.id === task.worker_id)
            ? ` · ${workers.find((w) => w.id === task.worker_id)!.name}`
            : ''}
        </p>
        {task.description && <p style={{ margin: 0 }}>{task.description}</p>}

        <div className="row-wrap" style={{ marginTop: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-success"
            disabled={updatingStatus || task.status === 'done'}
            onClick={() => void handleStatusChange('done')}
          >
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>Mark done</span>
          </button>
          <button
            type="button"
            className="btn btn-warning"
            disabled={updatingStatus || reportingProblem}
            onClick={() => {
              setFeedback(null);
              setFormErr(null);
              setReportingProblem(true);
            }}
            aria-expanded={reportingProblem}
          >
            <AlertCircle size={18} aria-hidden="true" />
            <span>Report problem</span>
          </button>
          {task.status !== 'todo' && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={updatingStatus}
              onClick={() => void handleStatusChange('todo')}
            >
              <RotateCcw size={18} aria-hidden="true" />
              <span>Reopen</span>
            </button>
          )}
        </div>

        {reportingProblem && user && (
          <ProblemReportForm
            userId={user.id}
            task={task}
            onCancel={() => setReportingProblem(false)}
            onReported={({ queued, logId, note: problemNote, happenedAt }) => {
              setReportingProblem(false);
              setTask({ ...task, status: 'problem', pendingSync: queued });
              setLogs((prev) => [
                {
                  id: logId,
                  field_id: task.field_id,
                  crop_cycle_id: task.crop_cycle_id,
                  task_id: task.id,
                  user_id: user.id,
                  type: 'problem',
                  note: problemNote,
                  happened_at: happenedAt,
                  created_at: happenedAt,
                  updated_at: happenedAt,
                  pendingSync: queued,
                  author_name: profile?.name,
                },
                ...prev,
              ]);
              setFeedback(queued ? 'Problem saved on phone — waiting to sync.' : 'Problem saved on this task.');
              void refreshPendingCount();
            }}
          />
        )}
      </div>

      {formErr && (
        <div className="alert alert-error" role="alert">
          {formErr}
        </div>
      )}
      {feedback && (
        <div className="alert alert-success" role="status">
          {feedback}
        </div>
      )}

      <div className="card stack">
        <h2 style={{ margin: 0 }}>Add work note or problem</h2>
        <form className="form-stack" onSubmit={handleAddNote}>
          <fieldset className="radio-pills">
            <legend>Log type</legend>
            {(
              [
                { value: 'note', label: 'Work note' },
                { value: 'problem', label: 'Problem' },
                { value: 'treatment', label: 'Treatment' },
                { value: 'irrigation', label: 'Irrigation' },
              ] as { value: ActivityType; label: string }[]
            ).map((opt) => (
              <div className="radio-pill" key={opt.value}>
                <input
                  type="radio"
                  id={`task-log-${opt.value}`}
                  name="taskLogType"
                  value={opt.value}
                  checked={logType === opt.value}
                  onChange={() => setLogType(opt.value)}
                />
                <label htmlFor={`task-log-${opt.value}`}>{opt.label}</label>
              </div>
            ))}
          </fieldset>
          <div className="form-group">
            <label htmlFor="task-note-input">Note</label>
            <textarea
              id="task-note-input"
              placeholder="Completed weeding on north rows..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={savingLog}>
            {savingLog ? 'Saving...' : isOnline ? 'Save note' : 'Save offline (will sync)'}
          </button>
        </form>
      </div>

      <section className="stack-sm" aria-labelledby="task-logs-heading">
        <h2 id="task-logs-heading" style={{ margin: 0 }}>
          Task updates
        </h2>
        {logs.length === 0 ? (
          <EmptyState
            title="No notes yet"
            description="Notes or problems logged on this task appear here."
          />
        ) : (
          logs.map((log) => (
            <article key={log.id} className="card stack-sm">
              <div className="row-between">
                <span className={`badge ${log.type === 'problem' ? 'badge-danger' : 'badge-neutral'}`}>
                  {log.type}
                </span>
                <div className="row-wrap">
                  {log.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  <span className="text-muted" style={{ fontSize: '0.8125rem' }}>
                    {formatLagosDateTime(log.happened_at)}
                  </span>
                </div>
              </div>
              <p style={{ margin: 0 }}>{log.note}</p>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
