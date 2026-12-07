import { describe, expect, it } from 'vitest';
import {
  formatLagosDate,
  formatNairaFromKobo,
  isDateOnOrAfter,
  nairaToKobo,
  normalizePhone,
  phoneToSyntheticEmail,
  validatePositiveNumber,
} from '../format';
import {
  applyOutboxToLogs,
  applyOutboxToTasks,
  type OutboxItem,
} from '../offlineDb';
import type { ActivityLog, Task } from '../../types/database';

describe('format & validation rules', () => {
  it('normalizes Nigerian local and international phone numbers consistently', () => {
    expect(normalizePhone('0801 234 5678')).toBe('+2348012345678');
    expect(normalizePhone('+2348012345678')).toBe('+2348012345678');
    expect(phoneToSyntheticEmail('08012345678')).toBe('phone_2348012345678@agrohub.local');
  });

  it('converts Naira to whole kobo and enforces strictly positive amounts', () => {
    expect(nairaToKobo('15000')).toBe(1500000);
    expect(nairaToKobo('125.75')).toBe(12575);
    expect(nairaToKobo('0')).toBeNull();
    expect(nairaToKobo('-100')).toBeNull();
    expect(nairaToKobo('abc')).toBeNull();

    expect(formatNairaFromKobo(1500000)).toBe('₦15,000');
    expect(formatNairaFromKobo(-25050)).toBe('-₦250.50');
  });

  it('validates positive sizes/yields and harvest date >= planting date', () => {
    expect(validatePositiveNumber('2.5')).toBe(2.5);
    expect(validatePositiveNumber('0')).toBeNull();
    expect(validatePositiveNumber('-1')).toBeNull();

    expect(isDateOnOrAfter('2026-08-10', '2026-04-01')).toBe(true);
    expect(isDateOnOrAfter('2026-04-01', '2026-04-01')).toBe(true);
    expect(isDateOnOrAfter('2026-03-31', '2026-04-01')).toBe(false);
    expect(formatLagosDate('2026-04-01')).toContain('2026');
  });
});

describe('offline outbox overlays', () => {
  it('applies latest queued task status on top of cached tasks', () => {
    const tasks: Task[] = [
      {
        id: 't1',
        farm_id: 'f1',
        field_id: 'fld1',
        crop_cycle_id: null,
        assigned_to: 'u1',
        worker_id: null,
        title: 'Weed north plot',
        description: '',
        due_on: '2026-06-01',
        status: 'todo',
        status_updated_at: '2026-06-01T08:00:00Z',
        created_at: '2026-06-01T08:00:00Z',
        updated_at: '2026-06-01T08:00:00Z',
      },
    ];

    const outbox: OutboxItem[] = [
      {
        id: 'q1',
        userId: 'u1',
        kind: 'task_status',
        queuedAt: '2026-06-01T09:00:00Z',
        payload: { taskId: 't1', status: 'problem' },
      },
      {
        id: 'q2',
        userId: 'u1',
        kind: 'task_status',
        queuedAt: '2026-06-01T10:00:00Z',
        payload: { taskId: 't1', status: 'done' },
      },
    ];

    const overlaid = applyOutboxToTasks(tasks, outbox);
    expect(overlaid[0].status).toBe('done');
    expect(overlaid[0].pendingSync).toBe(true);
  });

  it('merges queued activity logs without duplicating matching UUIDs', () => {
    const serverLogs: ActivityLog[] = [
      {
        id: 'log-existing',
        field_id: 'fld1',
        crop_cycle_id: null,
        task_id: null,
        user_id: 'u1',
        type: 'note',
        note: 'Already synced',
        happened_at: '2026-06-01T08:00:00Z',
        created_at: '2026-06-01T08:00:00Z',
        updated_at: '2026-06-01T08:00:00Z',
      },
    ];

    const outbox: OutboxItem[] = [
      {
        id: 'log:log-existing',
        userId: 'u1',
        kind: 'activity_log',
        queuedAt: '2026-06-01T08:00:00Z',
        payload: {
          id: 'log-existing',
          field_id: 'fld1',
          crop_cycle_id: null,
          task_id: null,
          user_id: 'u1',
          type: 'note',
          note: 'Already synced',
          happened_at: '2026-06-01T08:00:00Z',
        },
      },
      {
        id: 'log:log-new',
        userId: 'u1',
        kind: 'activity_log',
        queuedAt: '2026-06-01T09:30:00Z',
        payload: {
          id: 'log-new',
          field_id: 'fld1',
          crop_cycle_id: null,
          task_id: null,
          user_id: 'u1',
          type: 'irrigation',
          note: 'Watered seedlings',
          happened_at: '2026-06-01T09:30:00Z',
        },
      },
    ];

    const merged = applyOutboxToLogs(serverLogs, outbox, { fieldId: 'fld1' }, 'Musa');
    expect(merged).toHaveLength(2);
    expect(merged[0].id).toBe('log-new');
    expect(merged[0].pendingSync).toBe(true);
    expect(merged[1].id).toBe('log-existing');
  });
});
