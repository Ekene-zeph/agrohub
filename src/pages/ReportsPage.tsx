import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatHectares, formatKg, formatNairaFromKobo } from '../lib/format';
import { readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import type { FieldReportRow } from '../types/database';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../components/StateViews';

export function ReportsPage() {
  const { user, profile, isOnline } = useAuth();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [rows, setRows] = useState<FieldReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(
    async (fromVal: string, toVal: string) => {
      if (!user || !profile?.farm_id || profile.role !== 'owner') {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);

      if (!navigator.onLine) {
        const cached = await readCache<FieldReportRow[]>(user.id, 'reports');
        setRows(cached || []);
        setLoading(false);
        return;
      }

      try {
        const { data, error: rpcErr } = await supabase.rpc('get_field_reports', {
          p_from: fromVal || null,
          p_to: toVal || null,
        });
        if (rpcErr) throw rpcErr;

        const parsed = ((data || []) as FieldReportRow[]).map((r) => ({
          ...r,
          yield_kg: Number(r.yield_kg || 0),
          income_kobo: Number(r.income_kobo || 0),
          expense_kobo: Number(r.expense_kobo || 0),
          profit_kobo: Number(r.profit_kobo || 0),
        }));
        setRows(parsed);
        if (!fromVal && !toVal) {
          await writeCache(user.id, 'reports', parsed);
        }
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await readCache<FieldReportRow[]>(user.id, 'reports');
          setRows(cached || []);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load reports.');
        }
      } finally {
        setLoading(false);
      }
    },
    [user, profile?.farm_id, profile?.role]
  );

  useEffect(() => {
    void loadReports('', '');
  }, [loadReports, isOnline]);

  if (profile?.role !== 'owner') {
    return (
      <ForbiddenState
        title="Reports are owner-only"
        description="Only the farm owner can view production and profit reports."
      />
    );
  }

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadReports(fromDate, toDate);
  };

  const handleClear = () => {
    setFromDate('');
    setToDate('');
    void loadReports('', '');
  };

  if (loading) return <LoadingState message="Calculating field reports..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadReports(fromDate, toDate)} />;

  const totalYield = rows.reduce((sum, r) => sum + r.yield_kg, 0);
  const totalIncome = rows.reduce((sum, r) => sum + r.income_kobo, 0);
  const totalExpense = rows.reduce((sum, r) => sum + r.expense_kobo, 0);
  const totalProfit = totalIncome - totalExpense;

  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Production &amp; profit reports</h1>

      <search>
        <form className="card form-stack" onSubmit={handleFilterSubmit}>
          <div className="grid-stats">
            <div className="form-group">
              <label htmlFor="report-from">From date</label>
              <input
                id="report-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="report-to">To date</label>
              <input
                id="report-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>
          <div className="row-wrap">
            <button type="submit" className="btn btn-primary btn-sm" disabled={!isOnline}>
              Apply dates
            </button>
            {(fromDate || toDate) && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleClear}>
                Clear
              </button>
            )}
          </div>
        </form>
      </search>

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-label">Total yield</div>
          <div className="stat-value tabular">{formatKg(totalYield)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total income</div>
          <div className="stat-value tabular text-positive">{formatNairaFromKobo(totalIncome)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total expenses</div>
          <div className="stat-value tabular text-negative">{formatNairaFromKobo(totalExpense)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Net profit</div>
          <div className={`stat-value tabular ${totalProfit >= 0 ? 'text-positive' : 'text-negative'}`}>
            {formatNairaFromKobo(totalProfit)}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No report data yet"
          description="Add fields, harvest yields, or income and expenses to see profit by field."
        />
      ) : (
        <div className="table-scroll">
          <table className="data-table report-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>Yield</th>
                <th>Income</th>
                <th>Expenses</th>
                <th>Profit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.field_id || 'general'}>
                  <td className="report-field">
                    <strong>{row.field_name}</strong>
                    {row.size_hectares !== null && (
                      <div className="text-muted" style={{ fontSize: '0.8125rem' }}>
                        {formatHectares(row.size_hectares)}
                      </div>
                    )}
                  </td>
                  <td className="tabular" data-label="Yield">{formatKg(row.yield_kg)}</td>
                  <td className="tabular text-positive" data-label="Income">{formatNairaFromKobo(row.income_kobo)}</td>
                  <td className="tabular text-negative" data-label="Expenses">{formatNairaFromKobo(row.expense_kobo)}</td>
                  <td
                    className={`tabular report-profit ${row.profit_kobo >= 0 ? 'text-positive' : 'text-negative'}`}
                    data-label="Profit"
                  >
                    <strong>{formatNairaFromKobo(row.profit_kobo)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
