import { describe, expect, it } from 'vitest';
import { harvestCountdown, isLowStock, stockByInput, vaccinationStatus } from '../alerts';
import { findCropGuide, harvestDateFor } from '../cropCalendar';
import { searchCropCare } from '../cropCareLibrary';
import { addDaysToDate, daysBetween } from '../format';
import { applyOutboxToRows, type OutboxItem } from '../offlineDb';
import type { FarmInput, InputMovement } from '../../types/database';

describe('dates', () => {
  it('adds days across month and year ends', () => {
    expect(addDaysToDate('2026-12-07', 75)).toBe('2027-02-20');
    expect(addDaysToDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-07', '2026-12-19')).toBe(12);
    expect(daysBetween('2026-12-07', '2026-12-06')).toBe(-1);
  });
});

describe('crop calendar', () => {
  it('works out the harvest date from the crop', () => {
    const cowpea = findCropGuide('Cowpea (beans)')!;
    expect(harvestDateFor(cowpea, '2026-12-07')).toBe('2027-02-20');
  });

  it('labels the harvest countdown', () => {
    expect(harvestCountdown('2026-12-19', '2026-12-07')).toEqual({ label: 'Harvest in 12d', tone: 'badge-warning' });
    expect(harvestCountdown('2027-02-20', '2026-12-07').tone).toBe('badge-success');
    expect(harvestCountdown('2026-12-05', '2026-12-07').label).toBe('Harvest 2d late');
  });
});

describe('livestock', () => {
  it('flags vaccinations that are overdue or due within a week', () => {
    expect(vaccinationStatus('2026-12-06', '2026-12-07')?.label).toBe('Overdue 1d');
    expect(vaccinationStatus('2026-12-07', '2026-12-07')?.label).toBe('Due today');
    expect(vaccinationStatus('2026-12-10', '2026-12-07')?.tone).toBe('badge-warning');
    expect(vaccinationStatus('2027-01-30', '2026-12-07')?.tone).toBe('badge-neutral');
    expect(vaccinationStatus(null, '2026-12-07')).toBeNull();
  });
});

describe('inputs', () => {
  const move = (input_id: string, quantity: number) => ({ input_id, quantity }) as InputMovement;
  it('adds purchases and subtracts use to get stock left', () => {
    const stock = stockByInput([move('npk', 5), move('npk', -1), move('npk', -3), move('feed', 6)]);
    expect(stock.get('npk')).toBe(1);
    expect(stock.get('feed')).toBe(6);
  });

  it('alerts at or below the low-stock level', () => {
    const npk = { low_stock_level: 2 } as FarmInput;
    expect(isLowStock(npk, 2)).toBe(true);
    expect(isLowStock(npk, 2.5)).toBe(false);
  });
});

describe('crop care library', () => {
  it('finds entries by symptom and by crop', () => {
    expect(searchCropCare('sawdust', '').map((e) => e.id)).toContain('fall-armyworm');
    const tomato = searchCropCare('', 'Tomato');
    expect(tomato.length).toBeGreaterThan(2);
    expect(tomato.every((e) => e.crops.includes('Tomato'))).toBe(true);
  });
});

describe('offline rows', () => {
  it('shows rows created offline next to cached rows', () => {
    const outbox: OutboxItem[] = [
      {
        id: 'q1',
        userId: 'u1',
        kind: 'row_upsert',
        queuedAt: '2026-12-07T10:00:00Z',
        payload: { table: 'animals', row: { id: 'a2', tag: 'G-015' } },
      },
      {
        id: 'q2',
        userId: 'u1',
        kind: 'row_upsert',
        queuedAt: '2026-12-07T10:01:00Z',
        payload: { table: 'inputs', row: { id: 'i9', name: 'Urea' } },
      },
    ];
    const rows = applyOutboxToRows([{ id: 'a1', tag: 'G-014' }], outbox, 'animals');
    expect(rows.map((r) => r.id)).toEqual(['a1', 'a2']);
    expect(rows[1].pendingSync).toBe(true);
  });
});
