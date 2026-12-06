import type { ActivityType, TaskStatus } from '../types/database';
import {
  enqueueOutbox,
  getOutbox,
  removeOutboxItem,
  type OutboxActivityLogItem,
  type OutboxTaskStatusItem,
} from './offlineDb';
import { isNetworkError, supabase } from './supabase';

export interface SyncResult {
  syncedCount: number;
  remainingCount: number;
  lastError: string | null;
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
    const { error } = await supabase
      .from('tasks')
      .update({ status: params.status })
      .eq('id', params.taskId);

    if (!error) {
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
 * Flush queued activity logs and task status updates in chronological order.
 */
export async function flushOutbox(userId: string): Promise<SyncResult> {
  const items = await getOutbox(userId);
  if (items.length === 0) {
    return { syncedCount: 0, remainingCount: 0, lastError: null };
  }

  if (!navigator.onLine) {
    return { syncedCount: 0, remainingCount: items.length, lastError: null };
  }

  let syncedCount = 0;
  let lastError: string | null = null;

  for (const item of items) {
    if (item.kind === 'activity_log') {
      const { error } = await supabase
        .from('activity_logs')
        .upsert(item.payload, { onConflict: 'id', ignoreDuplicates: true });

      if (error) {
        if (isNetworkError(error)) {
          lastError = 'Waiting for stable network to finish syncing.';
          break;
        }
        // Permission or constraint error: record error and keep/drop? Drop invalid item so it doesn't block queue
        lastError = error.message;
        await removeOutboxItem(item.id);
        continue;
      }

      await removeOutboxItem(item.id);
      syncedCount += 1;
    } else if (item.kind === 'task_status') {
      const { error } = await supabase
        .from('tasks')
        .update({ status: item.payload.status })
        .eq('id', item.payload.taskId);

      if (error) {
        if (isNetworkError(error)) {
          lastError = 'Waiting for stable network to finish syncing.';
          break;
        }
        lastError = error.message;
        await removeOutboxItem(item.id);
        continue;
      }

      await removeOutboxItem(item.id);
      syncedCount += 1;
    }
  }

  const remaining = await getOutbox(userId);
  return {
    syncedCount,
    remainingCount: remaining.length,
    lastError,
  };
}
