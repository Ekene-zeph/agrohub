import { applyOutboxToRows, getOutbox, readCache, writeCache, type OfflineRowTable } from './offlineDb';
import { isNetworkError, supabase } from './supabase';

export type WithSync<T> = T & { pendingSync?: boolean };

/**
 * Load every row of one of the manager's tables for the signed-in farm.
 * Online: fetch, then cache on the phone. Offline (or on a network error):
 * use the cached copy. Rows queued offline are merged in either way.
 */
export async function loadFarmRows<T extends { id: string }>(
  userId: string,
  table: OfflineRowTable,
  orderBy: { column: string; ascending?: boolean }
): Promise<WithSync<T>[]> {
  const outbox = await getOutbox(userId);
  const cacheKey = `rows_${table}`;

  const fromCache = async () => applyOutboxToRows((await readCache<T[]>(userId, cacheKey)) || [], outbox, table);

  if (!navigator.onLine) return fromCache();

  const { data, error } = await supabase
    .from(table)
    .select('*')
    .order(orderBy.column, { ascending: orderBy.ascending !== false });
  if (error) {
    if (isNetworkError(error)) return fromCache();
    throw new Error(error.message);
  }
  const rows = (data || []) as T[];
  await writeCache(userId, cacheKey, rows);
  return applyOutboxToRows(rows, outbox, table);
}
