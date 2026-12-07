import type { ActivityType, TaskStatus } from '../types/database';
import {
  enqueueOutbox,
  getOutbox,
  markOutboxItemFailed,
  removeOutboxItem,
  type OutboxActivityLogItem,
  type OfflineRowTable,
  type OutboxItem,
  type OutboxRowItem,
  type OutboxTaskStatusItem,
} from './offlineDb';
import { isNetworkError, supabase } from './supabase';

export interface SyncResult {
  syncedCount: number;
  /** Items still waiting to be sent (network/auth problems — will retry). */
  remainingCount: number;
  /** Items the server rejected; kept for the user to retry or discard. */
  failedCount: number;
  lastError: string | null;
}

export const TASK_NOT_UPDATABLE_MESSAGE =
  'This task was not updated — it may have been reassigned or deleted.';

type SyncErrorKind = 'network' | 'auth' | 'rejected';

/**
 * Decide what to do with a failed sync request:
 * - network: stop and keep everything queued (retry when connection is stable)
 * - auth: session expired/missing — stop and keep everything queued (retry after sign-in)
 * - rejected: the server refused this specific change — keep it as "failed" for the user
 */
export function classifySyncError(err: unknown): SyncErrorKind {
  if (isNetworkError(err)) return 'network';
  const e = (typeof err === 'object' && err !== null ? err : {}) as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
  };
  const code = String(e.code ?? '');
  const status = Number(e.status ?? 0);
  const msg = String(e.message ?? err ?? '').toLowerCase();
  if (
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    status === 401 ||
    msg.includes('jwt') ||
    msg.includes('auth session missing') ||
    msg.includes('refresh token') ||
    msg.includes('authentication required')
  ) {
    return 'auth';
  }
  return 'rejected';
}

async function sendOutboxItem(item: OutboxItem): Promise<{ error: unknown | null }> {
  if (item.kind === 'row_upsert') {
    const { error } = await supabase
      .from(item.payload.table)
      .upsert(item.payload.row, { onConflict: 'id' });
    return { error };
  }

  if (item.kind === 'activity_log') {
    const { error } = await supabase
      .from('activity_logs')
      .upsert(item.payload, { onConflict: 'id', ignoreDuplicates: true });
    return { error };
  }

  const { data, error } = await supabase
    .from('tasks')
    .update({ status: item.payload.status })
    .eq('id', item.payload.taskId)
    .select('id');
  if (error) return { error };
  // RLS hides rows the user may no longer update; that returns 0 rows, not an error.
  if (!Array.isArray(data) || data.length === 0) {
    return { error: { message: TASK_NOT_UPDATABLE_MESSAGE } };
  }
  return { error: null };
}

/**
 * Queue an activity log with a device-generated UUID so retries are idempotent.
 */
export async function saveActivityLogWithOfflineSupport(params: {
  userId: string;
  fieldId: string;
  cropCycleId?: string | null;
  taskId?: string | null;
  type: ActivityType;
  note: string;
  happenedAt?: string;
}): Promise<{ queued: boolean; id: string; error: string | null }> {
  const id = crypto.randomUUID();
  const happened_at = params.happenedAt || new Date().toISOString();
  const payload = {
    id,
    field_id: params.fieldId,
    crop_cycle_id: params.cropCycleId ?? null,
    task_id: params.taskId ?? null,
    user_id: params.userId,
    type: params.type,
    note: params.note.trim(),
    happened_at,
  };

  if (navigator.onLine) {
    const { error } = await supabase
      .from('activity_logs')
      .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });

    if (!error) {
      return { queued: false, id, error: null };
    }
    if (!isNetworkError(error)) {
      return { queued: false, id, error: error.message };
    }
  }

  const item: OutboxActivityLogItem = {
    id: `log:${id}`,
    userId: params.userId,
    kind: 'activity_log',
    queuedAt: new Date().toISOString(),
    payload,
  };
  await enqueueOutbox(item);
  return { queued: true, id, error: null };
}

/**
 * Update a task status online or queue it in IndexedDB when offline.
 * Last change received by the server wins.
 */
export async function updateTaskStatusWithOfflineSupport(params: {
  userId: string;
  taskId: string;
  status: TaskStatus;
}): Promise<{ queued: boolean; error: string | null }> {
  if (navigator.onLine) {
    const { data, error } = await supabase
      .from('tasks')
      .update({ status: params.status })
      .eq('id', params.taskId)
      .select('id');

    if (!error) {
      if (!Array.isArray(data) || data.length === 0) {
        return { queued: false, error: TASK_NOT_UPDATABLE_MESSAGE };
      }
      return { queued: false, error: null };
    }
    if (!isNetworkError(error)) {
      return { queued: false, error: error.message };
    }
  }

  const item: OutboxTaskStatusItem = {
    id: `task:${params.taskId}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`,
    userId: params.userId,
    kind: 'task_status',
    queuedAt: new Date().toISOString(),
    payload: {
      taskId: params.taskId,
      status: params.status,
    },
  };
  await enqueueOutbox(item);
  return { queued: true, error: null };
}

/**
 * Report a problem on a task: save the worker's description as a `problem`
 * activity log on the task, then flag the task. The log is saved first so a
 * task is never flagged without its reason. Both steps work offline.
 */
export async function reportTaskProblem(params: {
  userId: string;
  task: { id: string; field_id: string; crop_cycle_id: string | null };
  note: string;
}): Promise<{ queued: boolean; logId: string | null; happenedAt: string; error: string | null }> {
  const happenedAt = new Date().toISOString();
  const note = params.note.trim();
  if (!note) {
    return { queued: false, logId: null, happenedAt, error: 'Describe the problem before sending.' };
  }

  const log = await saveActivityLogWithOfflineSupport({
    userId: params.userId,
    fieldId: params.task.field_id,
    cropCycleId: params.task.crop_cycle_id,
    taskId: params.task.id,
    type: 'problem',
    note,
    happenedAt,
  });
  if (log.error) {
    return { queued: false, logId: null, happenedAt, error: log.error };
  }

  const status = await updateTaskStatusWithOfflineSupport({
    userId: params.userId,
    taskId: params.task.id,
    status: 'problem',
  });
  if (status.error) {
    // The note is saved; only the flag failed. Report it so the user can retry.
    return { queued: log.queued, logId: log.id, happenedAt, error: status.error };
  }

  return { queued: log.queued || status.queued, logId: log.id, happenedAt, error: null };
}

/**
 * Flush queued activity logs and task status updates in chronological order.
 */
export async function flushOutbox(userId: string): Promise<SyncResult> {
  const all = await getOutbox(userId);
  const pending = all.filter((item) => !item.failed);
  const alreadyFailed = all.length - pending.length;

  if (pending.length === 0 || !navigator.onLine) {
    return { syncedCount: 0, remainingCount: pending.length, failedCount: alreadyFailed, lastError: null };
  }

  let syncedCount = 0;
  let lastError: string | null = null;

  for (const item of pending) {
    const { error } = await sendOutboxItem(item);

    if (!error) {
      await removeOutboxItem(item.id);
      syncedCount += 1;
      continue;
    }

    const kind = classifySyncError(error);
    if (kind === 'network') {
      lastError = 'Waiting for stable network to finish syncing.';
      break;
    }
    if (kind === 'auth') {
      lastError = 'Your session has expired. Log out and sign in again to finish syncing.';
      break;
    }

    // Rejected by the server: keep it, flagged, so the user's work is never silently lost.
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'The server rejected this change.';
    await markOutboxItemFailed(item, message);
    lastError = message;
  }

  const after = await getOutbox(userId);
  return {
    syncedCount,
    remainingCount: after.filter((item) => !item.failed).length,
    failedCount: after.filter((item) => item.failed).length,
    lastError,
  };
}

/**
 * Create or update a row in one of the manager's own tables (workers, animals,
 * animal logs, inputs, stock movements). Saves straight away when online;
 * otherwise queues it on the phone and syncs later. The row id is generated on
 * the device so retries never create duplicates.
 */
export async function saveRowWithOfflineSupport<T extends Record<string, unknown>>(params: {
  userId: string;
  table: OfflineRowTable;
  row: T & { id?: string };
}): Promise<{ queued: boolean; row: T & { id: string }; error: string | null }> {
  const row = { ...params.row, id: params.row.id || crypto.randomUUID() } as T & { id: string };

  if (navigator.onLine) {
    const { error } = await supabase.from(params.table).upsert(row, { onConflict: 'id' });
    if (!error) return { queued: false, row, error: null };
    if (!isNetworkError(error)) return { queued: false, row, error: error.message };
  }

  const item: OutboxRowItem = {
    id: `row:${params.table}:${row.id}:${Date.now()}`,
    userId: params.userId,
    kind: 'row_upsert',
    queuedAt: new Date().toISOString(),
    payload: { table: params.table, row },
  };
  await enqueueOutbox(item);
  return { queued: true, row, error: null };
}
