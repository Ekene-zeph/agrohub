import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  formatLagosDate,
  formatNairaFromKobo,
  koboToNairaString,
  nairaToKobo,
  todayLagosDate,
} from '../lib/format';
import { readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import type { CropCycle, Field, Transaction, TransactionType } from '../types/database';
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../components/StateViews';

const EXPENSE_CATEGORIES = [
  'Seeds',
  'Fertiliser',
  'Feed',
  'Fuel',
  'Vet & medicine',
  'Pesticide',
  'Labour',
  'Salaries',
  'Taxes',
  'Loan payment',
  'Transport',
  'Other',
];
const INCOME_CATEGORIES = ['Crop sale', 'Milk sale', 'Egg sale', 'Livestock sale', 'Other'];

/** "2026-12" -> "December 2026" */
function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-NG', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, 1))
  );
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function MoneyPage() {
  const { user, profile, isOnline } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [fieldId, setFieldId] = useState('');
  const [cropCycleId, setCropCycleId] = useState('');
  const [category, setCategory] = useState('');
  const [amountNaira, setAmountNaira] = useState('');
  const [happenedOn, setHappenedOn] = useState(todayLagosDate());
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const thisMonth = todayLagosDate().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id || profile.role !== 'owner') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    if (!navigator.onLine) {
      const [cTx, cFields, cCycles] = await Promise.all([
        readCache<Transaction[]>(user.id, 'transactions'),
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
      ]);
      setTransactions(cTx || []);
      setFields(cFields || []);
      setCycles(cCycles || []);
      setLoading(false);
      return;
    }

    try {
      const [txRes, fieldsRes, cyclesRes] = await Promise.all([
        supabase.from('transactions').select('*').order('happened_on', { ascending: false }),
        supabase.from('fields').select('*').order('name', { ascending: true }),
        supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
      ]);
      if (txRes.error) throw txRes.error;
      if (fieldsRes.error) throw fieldsRes.error;
      if (cyclesRes.error) throw cyclesRes.error;

      const nextTx = (txRes.data || []) as Transaction[];
      const nextFields = (fieldsRes.data || []) as Field[];
      const nextCycles = (cyclesRes.data || []) as CropCycle[];
      await Promise.all([
        writeCache(user.id, 'transactions', nextTx),
        writeCache(user.id, 'fields', nextFields),
        writeCache(user.id, 'crop_cycles', nextCycles),
      ]);
      setTransactions(nextTx);
      setFields(nextFields);
      setCycles(nextCycles);
    } catch (err) {
      if (isNetworkError(err)) {
        const [cTx, cFields, cCycles] = await Promise.all([
          readCache<Transaction[]>(user.id, 'transactions'),
          readCache<Field[]>(user.id, 'fields'),
          readCache<CropCycle[]>(user.id, 'crop_cycles'),
        ]);
        setTransactions(cTx || []);
        setFields(cFields || []);
        setCycles(cCycles || []);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load transactions.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id, profile?.role]);

  useEffect(() => {
    void loadData();
  }, [loadData, isOnline]);

  if (profile?.role !== 'owner') {
    return (
      <ForbiddenState
        title="Money records are owner-only"
        description="Only the farm owner can view or record farm income and expenses."
      />
    );
  }

  const resetForm = () => {
    setEditingId(null);
    setTxType('expense');
    setFieldId('');
    setCropCycleId('');
    setCategory('');
    setAmountNaira('');
    setHappenedOn(todayLagosDate());
    setNote('');
    setFormError(null);
    setShowForm(false);
  };

  const startEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setTxType(tx.type);
    setFieldId(tx.field_id || '');
    setCropCycleId(tx.crop_cycle_id || '');
    setCategory(tx.category);
    setAmountNaira(koboToNairaString(tx.amount_kobo));
    setHappenedOn(tx.happened_on);
    setNote(tx.note || '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.farm_id || !user) return;
    setFormError(null);

    if (!isOnline) {
      setFormError('Connect to the internet to save money records.');
      return;
    }
    if (!category.trim()) {
      setFormError('Enter a category (for example Fertilizer or Harvest Sale).');
      return;
    }
    const amountKobo = nairaToKobo(amountNaira);
    if (amountKobo === null) {
      setFormError('Amount must be greater than zero naira.');
      return;
    }
    if (!happenedOn) {
      setFormError('Choose a date.');
      return;
    }

    setSaving(true);
    const payload = {
      farm_id: profile.farm_id,
      field_id: fieldId || null,
      crop_cycle_id: cropCycleId || null,
      type: txType,
      category: category.trim(),
      amount_kobo: amountKobo,
      happened_on: happenedOn,
      note: note.trim(),
    };

    if (editingId) {
      const { data, error: updErr } = await supabase
        .from('transactions')
        .update(payload)
        .eq('id', editingId)
        .select('*')
        .single();
      setSaving(false);
      if (updErr) {
        setFormError(updErr.message);
        return;
      }
      const next = transactions.map((t) => (t.id === editingId ? (data as Transaction) : t));
      setTransactions(next);
      await writeCache(user.id, 'transactions', next);
      resetForm();
      return;
    }

    const { data, error: insErr } = await supabase
      .from('transactions')
      .insert(payload)
      .select('*')
      .single();
    setSaving(false);
    if (insErr) {
      setFormError(insErr.message);
      return;
    }
    const next = [data as Transaction, ...transactions].sort((a, b) =>
      b.happened_on.localeCompare(a.happened_on)
    );
    setTransactions(next);
    await writeCache(user.id, 'transactions', next);
    resetForm();
  };

  const handleDelete = async (tx: Transaction) => {
    if (!isOnline || !user) return;
    const ok = window.confirm(
      `Delete ${tx.category} of ${formatNairaFromKobo(tx.amount_kobo)} on ${formatLagosDate(tx.happened_on)}? This cannot be undone.`
    );
    if (!ok) return;
    const txId = tx.id;
    const { error: delErr } = await supabase.from('transactions').delete().eq('id', txId);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    const next = transactions.filter((t) => t.id !== txId);
    setTransactions(next);
    await writeCache(user.id, 'transactions', next);
  };

  if (loading) return <LoadingState message="Loading money records..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const fieldMap = new Map(fields.map((f) => [f.id, f.name]));
  const fieldCycles = fieldId ? cycles.filter((c) => c.field_id === fieldId) : [];

  const monthTx = transactions.filter((t) => t.happened_on.startsWith(month));
  const totalIncome = monthTx
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + Number(t.amount_kobo), 0);
  const totalExpense = monthTx
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + Number(t.amount_kobo), 0);
  const netProfit = totalIncome - totalExpense;

  const suggestions = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>Money</h1>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            if (showForm) resetForm();
            else setShowForm(true);
          }}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{showForm ? 'Close' : 'Add entry'}</span>
        </button>
      </div>

      <div className="month-nav" role="group" aria-label="Choose month">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label="Previous month"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="month-label">{monthLabel(month)}</h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          disabled={month >= thisMonth}
          aria-label="Next month"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        {month !== thisMonth && (
          <button type="button" className="view-link" onClick={() => setMonth(thisMonth)}>
            This month
          </button>
        )}
      </div>

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-label">Income</div>
          <div className="stat-value tabular text-positive">{formatNairaFromKobo(totalIncome)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Expenses</div>
          <div className="stat-value tabular text-negative">{formatNairaFromKobo(totalExpense)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Profit this month</div>
          <div className={`stat-value tabular ${netProfit >= 0 ? 'text-positive' : 'text-negative'}`}>
            {formatNairaFromKobo(netProfit)}
          </div>
        </div>
      </div>

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>{editingId ? 'Edit entry' : 'Record income or expense'}</h2>
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}
          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <fieldset className="radio-pills">
              <legend>Type</legend>
              {(['expense', 'income'] as TransactionType[]).map((t) => (
                <div className="radio-pill" key={t}>
                  <input
                    type="radio"
                    id={`tx-type-${t}`}
                    name="txType"
                    value={t}
                    checked={txType === t}
                    onChange={() => setTxType(t)}
                  />
                  <label htmlFor={`tx-type-${t}`}>{t === 'expense' ? 'Expense' : 'Income'}</label>
                </div>
              ))}
            </fieldset>

            <div className="form-group">
              <label htmlFor="tx-field">Field</label>
              <select
                id="tx-field"
                value={fieldId}
                onChange={(e) => {
                  setFieldId(e.target.value);
                  setCropCycleId('');
                }}
              >
                <option value="">General (not tied to one field)</option>
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            {fieldCycles.length > 0 && (
              <div className="form-group">
                <label htmlFor="tx-cycle">Crop cycle (optional)</label>
                <select
                  id="tx-cycle"
                  value={cropCycleId}
                  onChange={(e) => setCropCycleId(e.target.value)}
                >
                  <option value="">None</option>
                  {fieldCycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.crop_name} ({formatLagosDate(c.planted_on)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group">
              <label htmlFor="tx-category">Category</label>
              <input
                id="tx-category"
                type="text"
                list="tx-category-list"
                placeholder={txType === 'income' ? 'Harvest Sale' : 'Fertilizer'}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              />
              <datalist id="tx-category-list">
                {suggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="form-group">
              <label htmlFor="tx-amount">Amount (₦ Naira)</label>
              <input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="15000"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tx-date">Date</label>
              <input
                id="tx-date"
                type="date"
                value={happenedOn}
                onChange={(e) => setHappenedOn(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tx-note">Note (optional)</label>
              <input
                id="tx-note"
                type="text"
                placeholder="2 bags NPK 15-15-15"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="row-wrap">
              <button type="submit" className="btn btn-primary" disabled={saving || !isOnline}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Save entry'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={resetForm}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {monthTx.length === 0 ? (
        <EmptyState
          title={transactions.length === 0 ? 'No money recorded yet' : `Nothing recorded in ${monthLabel(month)}`}
          description="Record sales, costs, salaries, taxes, and loan payments to see your monthly profit."
          action={
            !showForm ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
                Record first entry
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="stack-sm">
          {monthTx.map((tx) => (
            <article key={tx.id} className="card stack-sm">
              <div className="row-between">
                <div>
                  <strong>{tx.category}</strong>
                  <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                    {tx.field_id ? fieldMap.get(tx.field_id) || 'Field' : 'General'} ·{' '}
                    {formatLagosDate(tx.happened_on)}
                  </div>
                </div>
                <strong
                  className={`tabular ${tx.type === 'income' ? 'text-positive' : 'text-negative'}`}
                  style={{ fontSize: '1.0625rem' }}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatNairaFromKobo(tx.amount_kobo)}
                </strong>
              </div>
              {tx.note && <p style={{ margin: 0, fontSize: '0.9375rem' }}>{tx.note}</p>}
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!isOnline}
                  onClick={() => startEdit(tx)}
                >
                  <Pencil size={15} aria-hidden="true" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!isOnline}
                  onClick={() => void handleDelete(tx)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
