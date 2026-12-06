import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ActivityLog, ActivityType, Task, TaskStatus } from '../types/database';

export interface OutboxActivityLogItem {
  id: string;
  userId: string;
  kind: 'activity_log';
  queuedAt: string;
  payload: {
    id: string;
    field_id: string;
    crop_cycle_id: string | null;
    task_id: string | null;
    user_id: string;
    type: ActivityType;
    note: string;
    happened_at: string;
  };
}

export interface OutboxTaskStatusItem {
  id: string;
  userId: string;
  kind: 'task_status';
  queuedAt: string;
  payload: {
    taskId: string;
    status: TaskStatus;
  };
}

export type OutboxItem = OutboxActivityLogItem | OutboxTaskStatusItem;

interface CacheEntry {
  cacheKey: string;
  userId: string;
  updatedAt: string;
  value: unknown;
}

interface FarmWiseDB extends DBSchema {
  cache: {
    key: string;
    value: CacheEntry;
    indexes: { 'by-user': string };
  };
  outbox: {
    key: string;
    value: OutboxItem;
    indexes: { 'by-user': string; 'by-queuedAt': string };
  };
}

let dbPromise: Promise<IDBPDatabase<FarmWiseDB>> | null = null;

function getDb(): Promise<IDBPDatabase<FarmWiseDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FarmWiseDB>('farmwise-offline-v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('cache')) {
          const cacheStore = db.createObjectStore('cache', { keyPath: 'cacheKey' });
          cacheStore.createIndex('by-user', 'userId');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outboxStore = db.createObjectStore('outbox', { keyPath: 'id' });
          outboxStore.createIndex('by-user', 'userId');
          outboxStore.createIndex('by-queuedAt', 'queuedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function readCache<T>(userId: string, key: string): Promise<T | null> {
  try {
    const db = await getDb();
    const entry = await db.get('cache', `${userId}:${key}`);
    return entry ? (entry.value as T) : null;
  } catch {
    return null;
  }
}

export async function writeCache<T>(userId: string, key: string, value: T): Promise<void> {
  try {
    const db = await getDb();
    await db.put('cache', {
      cacheKey: `${userId}:${key}`,
      userId,
      updatedAt: new Date().toISOString(),
      value,
    });
  } catch {
    // Ignore storage quota errors in restricted private modes
  }
}

export async function enqueueOutbox(item: OutboxItem): Promise<void> {
  const db = await getDb();
  await db.put('outbox', item);
}

export async function getOutbox(userId: string): Promise<OutboxItem[]> {
  try {
    const db = await getDb();
    const items = await db.getAllFromIndex('outbox', 'by-user', userId);
    return items.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } catch {
    return [];
  }
}

export async function removeOutboxItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('outbox', id);
}

export async function countOutbox(userId: string): Promise<number> {
  const items = await getOutbox(userId);
  return items.length;
}

/**
 * Overlay queued task status changes onto fetched/cached tasks so the UI
 * reflects offline edits immediately with a "Waiting to sync" flag.
 */
export function applyOutboxToTasks(tasks: Task[], outbox: OutboxItem[]): Task[] {
  const latestByTask = new Map<string, TaskStatus>();
  for (const item of outbox) {
    if (item.kind === 'task_status') {
      latestByTask.set(item.payload.taskId, item.payload.status);
    }
  }
  if (latestByTask.size === 0) return tasks;

  return tasks.map((task) => {
    const pendingStatus = latestByTask.get(task.id);
    if (!pendingStatus) return task;
    return {
      ...task,
      status: pendingStatus,
      pendingSync: true,
    };
  });
}

/**
 * Merge queued offline activity logs with server/cached logs, deduplicating by UUID.
 */
export function applyOutboxToLogs(
  logs: ActivityLog[],
  outbox: OutboxItem[],
  filter?: { fieldId?: string; taskId?: string },
  authorName?: string
): ActivityLog[] {
  const existingIds = new Set(logs.map((l) => l.id));
  const pendingLogs: ActivityLog[] = [];

  for (const item of outbox) {
    if (item.kind !== 'activity_log') continue;
    if (existingIds.has(item.payload.id)) continue;
    if (filter?.fieldId && item.payload.field_id !== filter.fieldId) continue;
    if (filter?.taskId && item.payload.task_id !== filter.taskId) continue;

    pendingLogs.push({
      ...item.payload,
      created_at: item.queuedAt,
      updated_at: item.queuedAt,
      pendingSync: true,
      author_name: authorName,
    });
  }

  return [...pendingLogs, ...logs].sort((a, b) =>
    b.happened_at.localeCompare(a.happened_at)
  );
}
