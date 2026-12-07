import { HARVEST_REMINDER_DAYS } from './cropCalendar';
import { daysBetween, formatLagosDate } from './format';
import type { FarmInput, InputMovement } from '../types/database';

/** Badge text + tone for a vaccination due date. */
export function vaccinationStatus(due: string | null, today: string): { label: string; tone: string } | null {
  if (!due) return null;
  const days = daysBetween(today, due);
  if (days < 0) return { label: `Overdue ${-days}d`, tone: 'badge-danger' };
  if (days === 0) return { label: 'Due today', tone: 'badge-danger' };
  if (days <= 7) return { label: `Due in ${days}d`, tone: 'badge-warning' };
  return { label: formatLagosDate(due), tone: 'badge-neutral' };
}

/** Stock left per input = everything added minus everything used. */
export function stockByInput(movements: InputMovement[]): Map<string, number> {
  const stock = new Map<string, number>();
  for (const m of movements) stock.set(m.input_id, (stock.get(m.input_id) || 0) + Number(m.quantity));
  return stock;
}

export function isLowStock(input: FarmInput, left: number): boolean {
  return left <= Number(input.low_stock_level);
}

export function harvestCountdown(expected: string | null, today: string): { label: string; tone: string } {
  if (!expected) return { label: 'No harvest date', tone: 'badge-neutral' };
  const days = daysBetween(today, expected);
  if (days < 0) return { label: `Harvest ${-days}d late`, tone: 'badge-danger' };
  if (days === 0) return { label: 'Harvest today', tone: 'badge-warning' };
  if (days <= HARVEST_REMINDER_DAYS) return { label: `Harvest in ${days}d`, tone: 'badge-warning' };
  return { label: `Harvest in ${days}d`, tone: 'badge-success' };
}
