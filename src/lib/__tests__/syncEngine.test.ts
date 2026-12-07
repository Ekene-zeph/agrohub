import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxItem } from '../offlineDb';

// ---------------------------------------------------------------------------
// In-memory outbox + scripted Supabase responses
// ---------------------------------------------------------------------------
let outbox: OutboxItem[] = [];
let responses: Array<{ data?: unknown; error: unknown }> = [];

vi.mock('../offlineDb', () => ({
  enqueueOutbox: vi.fn(async (item: OutboxItem) => {
    outbox.push(item);
  }),
  getOutbox: vi.fn(async () => [...outbox]),
  removeOutboxItem: vi.fn(async (id: string) => {
    outbox = outbox.filter((i) => i.id !== id);
  }),
  markOutboxItemFailed: vi.fn(async (item: OutboxItem, message: string) => {
    outbox = outbox.map((i) =>
      i.id === item.id ? { ...i, failed: { message, at: '2026-12-06T00:00:00Z' } } : i
    );
  }),
}));

vi.mock('../supabase', () => {
  const next = () => Promise.resolve(responses.shift() ?? { data: [{ id: 'x' }], error: null });
  const chain = {
    upsert: () => next(),
    update: () => chain,
    eq: () => chain,
    select: () => next(),
  };
  return {
    supabase: { from: () => chain },
    isNetworkError: (err: unknown) =>
      String((err as { message?: string })?.message ?? '').toLowerCase().includes('failed to fetch'),
  };
});

const { classifySyncError, flushOutbox, reportTaskProblem, saveRowWithOfflineSupport, TASK_NOT_UPDATABLE_MESSAGE } = await import(
  '../syncEngine'
);

function logItem(n: number): OutboxItem {
  return {
    id: `log:${n}`,
    userId: 'u1',
    kind: 'activity_log',
    queuedAt: `2026-12-06T10:0${n}:00Z`,
    payload: {
      id: `l${n}`,
      field_id: 'f1',
      crop_cycle_id: null,
      task_id: null,
      user_id: 'u1',
      type: 'note',
      note: `note ${n}`,
      happened_at: `2026-12-06T10:0${n}:00Z`,
    },
  };
}

function taskItem(n: number): OutboxItem {
  return {
    id: `task:${n}`,
    userId: 'u1',
    kind: 'task_status',
    queuedAt: `2026-12-06T10:0${n}:00Z`,
    payload: { taskId: `t${n}`, status: 'done' },
  };
}

beforeEach(() => {
  outbox = [];
  responses = [];
  vi.stubGlobal('navigator', { onLine: true });
});

describe('classifySyncError', () => {
  it('separates network, expired-session, and server-rejected errors', () => {
    expect(classifySyncError({ message: 'Failed to fetch' })).toBe('network');
    expect(classifySyncError({ code: 'PGRST301', message: 'JWT expired' })).toBe('auth');
    expect(classifySyncError({ status: 401, message: 'Unauthorized' })).toBe('auth');
    expect(classifySyncError({ code: '42501', message: 'new row violates row-level security policy' })).toBe(
      'rejected'
    );
  });
});

describe('flushOutbox', () => {
  it('syncs and removes items that succeed', async () => {
    outbox = [logItem(1), taskItem(2)];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 2, remainingCount: 0, failedCount: 0 });
    expect(outbox).toHaveLength(0);
  });

  it('keeps server-rejected items as failed instead of deleting them', async () => {
    outbox = [logItem(1), logItem(2)];
    responses = [{ error: { code: '42501', message: 'row-level security' } }, { error: null }];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 1, remainingCount: 0, failedCount: 1 });
    expect(outbox).toHaveLength(1);
    expect(outbox[0].id).toBe('log:1');
    expect(outbox[0].failed?.message).toBe('row-level security');
  });

  it('stops and keeps everything queued when the session has expired', async () => {
    outbox = [logItem(1), logItem(2)];
    responses = [{ error: { code: 'PGRST301', message: 'JWT expired' } }];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 0, remainingCount: 2, failedCount: 0 });
    expect(res.lastError).toMatch(/sign in again/i);
    expect(outbox.every((i) => !i.failed)).toBe(true);
  });

  it('stops and keeps everything queued on a network error', async () => {
    outbox = [logItem(1), logItem(2)];
    responses = [{ error: { message: 'Failed to fetch' } }];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 0, remainingCount: 2, failedCount: 0 });
  });

  it('treats a task update that matched no rows as failed, not synced', async () => {
    outbox = [taskItem(1)];
    responses = [{ data: [], error: null }];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 0, failedCount: 1 });
    expect(outbox[0].failed?.message).toBe(TASK_NOT_UPDATABLE_MESSAGE);
  });

  it('skips items already marked failed until the user retries them', async () => {
    outbox = [{ ...logItem(1), failed: { message: 'old', at: 'x' } }, logItem(2)];
    const res = await flushOutbox('u1');
    expect(res).toMatchObject({ syncedCount: 1, remainingCount: 0, failedCount: 1 });
  });
});

describe('reportTaskProblem', () => {
  const task = { id: 't1', field_id: 'f1', crop_cycle_id: null };

  it('requires a description', async () => {
    const res = await reportTaskProblem({ userId: 'u1', task, note: '   ' });
    expect(res.error).toMatch(/describe/i);
    expect(res.logId).toBeNull();
  });

  it('saves the reason first, then flags the task', async () => {
    const res = await reportTaskProblem({ userId: 'u1', task, note: 'Pump broken' });
    expect(res).toMatchObject({ queued: false, error: null });
    expect(res.logId).toBeTruthy();
  });

  it('does not flag the task if the reason could not be saved', async () => {
    responses = [{ error: { code: '42501', message: 'row-level security' } }];
    const res = await reportTaskProblem({ userId: 'u1', task, note: 'Pump broken' });
    expect(res.error).toBe('row-level security');
    expect(res.logId).toBeNull();
    // The status update response was never consumed.
    expect(responses).toHaveLength(0);
  });

  it('queues both steps when offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const res = await reportTaskProblem({ userId: 'u1', task, note: 'Pump broken' });
    expect(res).toMatchObject({ queued: true, error: null });
    expect(outbox.map((i) => i.kind)).toEqual(['activity_log', 'task_status']);
  });
});

describe('saveRowWithOfflineSupport', () => {
  const row = { farm_id: 'f1', name: 'Diesel', kind: 'fuel', unit: 'litres', low_stock_level: 20 };

  it('saves straight away when online and gives the row an id', async () => {
    const res = await saveRowWithOfflineSupport({ userId: 'u1', table: 'inputs', row });
    expect(res).toMatchObject({ queued: false, error: null });
    expect(res.row.id).toBeTruthy();
    expect(outbox).toHaveLength(0);
  });

  it('queues the row on the phone when offline, then syncs it', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const res = await saveRowWithOfflineSupport({ userId: 'u1', table: 'inputs', row });
    expect(res.queued).toBe(true);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ kind: 'row_upsert', payload: { table: 'inputs', row: { id: res.row.id } } });

    vi.stubGlobal('navigator', { onLine: true });
    const sync = await flushOutbox('u1');
    expect(sync).toMatchObject({ syncedCount: 1, remainingCount: 0 });
    expect(outbox).toHaveLength(0);
  });

  it('returns a server rejection instead of queueing it', async () => {
    responses = [{ error: { code: '23514', message: 'violates check constraint' } }];
    const res = await saveRowWithOfflineSupport({ userId: 'u1', table: 'inputs', row });
    expect(res).toMatchObject({ queued: false, error: 'violates check constraint' });
    expect(outbox).toHaveLength(0);
  });
});
