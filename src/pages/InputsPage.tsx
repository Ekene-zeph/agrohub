import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatLagosDate, formatQuantity, todayLagosDate, validatePositiveNumber } from '../lib/format';
import { isLowStock, stockByInput } from '../lib/alerts';
import { loadFarmRows, type WithSync } from '../lib/farmData';
import { saveRowWithOfflineSupport } from '../lib/syncEngine';
import type { FarmInput, InputKind, InputMovement } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const KIND_LABEL: Record<InputKind, string> = {
  fertiliser: 'Fertiliser',
  feed: 'Feed',
  fuel: 'Fuel',
  seed: 'Seed',
  chemical: 'Chemical',
  other: 'Other',
};

const DEFAULT_UNIT: Record<InputKind, string> = {
  fertiliser: 'bags',
  feed: 'bags',
  fuel: 'litres',
  seed: 'kg',
  chemical: 'litres',
  other: 'units',
};

type Mode = 'use' | 'add';

export function InputsPage() {
  const { user, profile, syncVersion, isOnline, refreshPendingCount } = useAuth();
  const today = todayLagosDate();
  const [inputs, setInputs] = useState<WithSync<FarmInput>[]>([]);
  const [movements, setMovements] = useState<WithSync<InputMovement>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // New input
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<InputKind>('fertiliser');
  const [unit, setUnit] = useState(DEFAULT_UNIT.fertiliser);
  const [opening, setOpening] = useState('');
  const [lowLevel, setLowLevel] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  // Use / add stock on one input
  const [active, setActive] = useState<{ id: string; mode: Mode } | null>(null);
  const [qty, setQty] = useState('');
  const [moveDate, setMoveDate] = useState(today);
  const [moveNote, setMoveNote] = useState('');
  const [moveErr, setMoveErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [i, m] = await Promise.all([
        loadFarmRows<FarmInput>(user.id, 'inputs', { column: 'name' }),
        loadFarmRows<InputMovement>(user.id, 'input_movements', { column: 'happened_on', ascending: false }),
      ]);
      setInputs(i.sort((a, b) => a.name.localeCompare(b.name)));
      setMovements(m.sort((a, b) => b.happened_on.localeCompare(a.happened_on)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inputs.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  if (loading) return <LoadingState message="Loading inputs..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!user || !profile?.farm_id) return null;
  const farmId = profile.farm_id;

  const stock = stockByInput(movements);
  const inputName = new Map(inputs.map((i) => [i.id, i]));
  const lowCount = inputs.filter((i) => isLowStock(i, stock.get(i.id) || 0)).length;

  const savedMsg = (queued: boolean, what: string) =>
    setNotice(queued ? `${what} saved on this phone. It will sync when you are online.` : `${what} saved.`);

  const addMovement = async (inputId: string, quantity: number, date: string, note: string) => {
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'input_movements',
      row: { farm_id: farmId, input_id: inputId, quantity, happened_on: date, note },
    });
    if (!res.error) {
      const now = new Date().toISOString();
      setMovements((prev) =>
        [{ ...(res.row as unknown as InputMovement), created_at: now, updated_at: now, pendingSync: res.queued }, ...prev].sort(
          (a, b) => b.happened_on.localeCompare(a.happened_on)
        )
      );
    }
    return res;
  };

  const handleAddInput = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!name.trim() || !unit.trim()) {
      setFormErr('Enter a name and a unit, e.g. “NPK 15-15-15” in “bags”.');
      return;
    }
    const openingQty = opening.trim() ? validatePositiveNumber(opening) : 0;
    if (openingQty === null) {
      setFormErr('Stock in hand must be a number above zero, or leave it empty.');
      return;
    }
    const low = lowLevel.trim() ? Number(lowLevel) : 0;
    if (!Number.isFinite(low) || low < 0) {
      setFormErr('Low-stock alert must be zero or more.');
      return;
    }
    setSaving(true);
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'inputs',
      row: { farm_id: farmId, name: name.trim(), kind, unit: unit.trim(), low_stock_level: low },
    });
    if (res.error) {
      setSaving(false);
      setFormErr(res.error);
      return;
    }
    const now = new Date().toISOString();
    setInputs((prev) =>
      [...prev, { ...(res.row as unknown as FarmInput), created_at: now, updated_at: now, pendingSync: res.queued }].sort(
        (a, b) => a.name.localeCompare(b.name)
      )
    );
    if (openingQty > 0) await addMovement(res.row.id, openingQty, today, 'Stock in hand');
    setSaving(false);
    savedMsg(res.queued, name.trim());
    void refreshPendingCount();
    setName('');
    setOpening('');
    setLowLevel('');
    setShowForm(false);
  };

  const handleMove = async (input: FarmInput, mode: Mode) => {
    setMoveErr(null);
    const amount = validatePositiveNumber(qty);
    if (amount === null) {
      setMoveErr(`Enter how many ${input.unit}.`);
      return;
    }
    if (!moveDate || moveDate > today) {
      setMoveErr('Pick today or an earlier date.');
      return;
    }
    const left = stock.get(input.id) || 0;
    if (mode === 'use' && amount > left) {
      setMoveErr(`Only ${formatQuantity(left)} ${input.unit} left. Add stock first if you bought more.`);
      return;
    }
    setSaving(true);
    const res = await addMovement(input.id, mode === 'use' ? -amount : amount, moveDate, moveNote.trim());
    setSaving(false);
    if (res.error) {
      setMoveErr(res.error);
      return;
    }
    savedMsg(res.queued, mode === 'use' ? `Used ${formatQuantity(amount)} ${input.unit} of ${input.name}` : `Added ${formatQuantity(amount)} ${input.unit} of ${input.name}`);
    void refreshPendingCount();
    setActive(null);
    setQty('');
    setMoveNote('');
  };

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0 }}>Inputs</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Fertiliser, feed, fuel, and other stock.
            {lowCount > 0 ? ` ${lowCount} running low.` : ''}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowForm((s) => !s)}
          aria-expanded={showForm}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{showForm ? 'Close' : 'Add input'}</span>
        </button>
      </div>

      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>New input</h2>
          {formErr && (
            <div className="alert alert-error" role="alert">
              {formErr}
            </div>
          )}
          <form className="form-stack" onSubmit={handleAddInput} noValidate>
            <div className="form-group">
              <label htmlFor="in-name">Name</label>
              <input id="in-name" type="text" placeholder="NPK 15-15-15" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="in-kind">Type</label>
                <select
                  id="in-kind"
                  value={kind}
                  onChange={(e) => {
                    const k = e.target.value as InputKind;
                    setKind(k);
                    setUnit(DEFAULT_UNIT[k]);
                  }}
                >
                  {Object.entries(KIND_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="in-unit">Unit</label>
                <input id="in-unit" type="text" value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
            </div>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="in-open">Stock in hand now</label>
                <input
                  id="in-open"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  placeholder="0"
                  value={opening}
                  onChange={(e) => setOpening(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="in-low">Warn me at or below</label>
                <input
                  id="in-low"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  placeholder="2"
                  value={lowLevel}
                  onChange={(e) => setLowLevel(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
              {saving ? 'Saving...' : 'Add input'}
            </button>
          </form>
        </div>
      )}

      {inputs.length === 0 ? (
        <EmptyState
          title="No inputs yet"
          description="Add the fertiliser, feed, and fuel you keep, with how much you have now."
        />
      ) : (
        <div className="list-card">
          {inputs.map((input) => {
            const left = stock.get(input.id) || 0;
            const low = isLowStock(input, left);
            const open = active?.id === input.id ? active.mode : null;
            return (
              <div key={input.id} className="list-row list-row-stack">
                <div className="list-row-main">
                  <span className="list-row-body">
                    <span className="list-row-title">{input.name}</span>
                    <span className="list-row-meta">
                      {KIND_LABEL[input.kind]} · alert at {formatQuantity(Number(input.low_stock_level))} {input.unit}
                    </span>
                  </span>
                  <span className="stock-left">
                    <span className={`stock-qty tabular ${low ? 'text-negative' : ''}`}>
                      {formatQuantity(left)} {input.unit}
                    </span>
                    {low && <span className="badge badge-plain badge-danger">Low stock</span>}
                    {input.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  </span>
                </div>
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-expanded={open === 'use'}
                    onClick={() => {
                      setActive(open === 'use' ? null : { id: input.id, mode: 'use' });
                      setQty('');
                      setMoveErr(null);
                    }}
                  >
                    Log use
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-expanded={open === 'add'}
                    onClick={() => {
                      setActive(open === 'add' ? null : { id: input.id, mode: 'add' });
                      setQty('');
                      setMoveErr(null);
                    }}
                  >
                    Add stock
                  </button>
                </div>
                {open && (
                  <div className="inline-form">
                    {moveErr && (
                      <div className="alert alert-error" role="alert">
                        {moveErr}
                      </div>
                    )}
                    <div className="form-grid-2">
                      <div className="form-group">
                        <label htmlFor={`qty-${input.id}`}>
                          {open === 'use' ? `Amount used (${input.unit})` : `Amount bought (${input.unit})`}
                        </label>
                        <input
                          id={`qty-${input.id}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          value={qty}
                          onChange={(e) => setQty(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor={`date-${input.id}`}>Date</label>
                        <input
                          id={`date-${input.id}`}
                          type="date"
                          max={today}
                          value={moveDate}
                          onChange={(e) => setMoveDate(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor={`note-${input.id}`}>Note (optional)</label>
                      <input
                        id={`note-${input.id}`}
                        type="text"
                        placeholder={open === 'use' ? 'North Plot top-dress' : 'Bought at Zaria market'}
                        value={moveNote}
                        onChange={(e) => setMoveNote(e.target.value)}
                      />
                    </div>
                    <div className="row-wrap">
                      <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleMove(input, open)}>
                        Save
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActive(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {movements.length > 0 && (
        <section className="stack-sm" aria-labelledby="moves-heading">
          <h2 id="moves-heading" className="section-label">
            Recent stock changes
          </h2>
          <div className="list-card">
            {movements.slice(0, 10).map((m) => {
              const input = inputName.get(m.input_id);
              const q = Number(m.quantity);
              return (
                <div key={m.id} className="list-row">
                  <span className="list-row-body">
                    <span className="list-row-title">
                      {q < 0 ? 'Used' : 'Added'} {formatQuantity(Math.abs(q))} {input?.unit || ''} · {input?.name || 'Input'}
                    </span>
                    <span className="list-row-meta">
                      {formatLagosDate(m.happened_on)}
                      {m.note ? ` · ${m.note}` : ''}
                    </span>
                  </span>
                  {m.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
