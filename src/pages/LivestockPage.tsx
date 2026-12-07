import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { vaccinationStatus } from '../lib/alerts';
import { addDaysToDate, formatLagosDate, formatQuantity, todayLagosDate, validatePositiveNumber } from '../lib/format';
import { loadFarmRows, type WithSync } from '../lib/farmData';
import { saveRowWithOfflineSupport } from '../lib/syncEngine';
import type { Animal, AnimalKind, AnimalLog, AnimalProduct } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const KIND_LABEL: Record<AnimalKind, string> = {
  cattle: 'Cattle',
  goat: 'Goat',
  sheep: 'Sheep',
  pig: 'Pig',
  poultry: 'Poultry',
  other: 'Other',
};

const PRODUCT_UNIT: Record<AnimalProduct, string> = { milk: 'litres', eggs: 'eggs' };

export function LivestockPage() {
  const { user, profile, syncVersion, isOnline, refreshPendingCount } = useAuth();
  const today = todayLagosDate();
  const [animals, setAnimals] = useState<WithSync<Animal>[]>([]);
  const [logs, setLogs] = useState<WithSync<AnimalLog>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add animal
  const [showAnimalForm, setShowAnimalForm] = useState(false);
  const [tag, setTag] = useState('');
  const [kind, setKind] = useState<AnimalKind>('goat');
  const [animalName, setAnimalName] = useState('');
  const [vaccine, setVaccine] = useState('');
  const [nextVaccine, setNextVaccine] = useState('');
  const [animalErr, setAnimalErr] = useState<string | null>(null);

  // Daily log
  const [product, setProduct] = useState<AnimalProduct>('milk');
  const [quantity, setQuantity] = useState('');
  const [logAnimalId, setLogAnimalId] = useState('');
  const [logDate, setLogDate] = useState(today);
  const [logErr, setLogErr] = useState<string | null>(null);

  // Vaccination given
  const [vaccinatingId, setVaccinatingId] = useState<string | null>(null);
  const [nextDate, setNextDate] = useState('');

  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [a, l] = await Promise.all([
        loadFarmRows<Animal>(user.id, 'animals', { column: 'tag' }),
        loadFarmRows<AnimalLog>(user.id, 'animal_logs', { column: 'logged_on', ascending: false }),
      ]);
      setAnimals(a.filter((x) => x.active));
      setLogs(l.sort((x, y) => y.logged_on.localeCompare(x.logged_on)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load livestock.');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  if (loading) return <LoadingState message="Loading livestock..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!user || !profile?.farm_id) return null;
  const farmId = profile.farm_id;

  const savedMsg = (queued: boolean, what: string) =>
    setNotice(queued ? `${what} saved on this phone. It will sync when you are online.` : `${what} saved.`);

  const handleAddAnimal = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnimalErr(null);
    if (!tag.trim()) {
      setAnimalErr('Enter the animal ID or tag, e.g. G-015. For a flock, use a pen name.');
      return;
    }
    if (animals.some((a) => a.tag.toLowerCase() === tag.trim().toLowerCase())) {
      setAnimalErr('An animal with this ID already exists.');
      return;
    }
    setSaving(true);
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'animals',
      row: {
        farm_id: farmId,
        tag: tag.trim(),
        kind,
        name: animalName.trim(),
        vaccine_name: vaccine.trim(),
        next_vaccination_on: nextVaccine || null,
        notes: '',
        active: true,
      },
    });
    setSaving(false);
    if (res.error) {
      setAnimalErr(res.error);
      return;
    }
    const now = new Date().toISOString();
    setAnimals((prev) =>
      [...prev, { ...(res.row as unknown as Animal), created_at: now, updated_at: now, pendingSync: res.queued }].sort(
        (a, b) => a.tag.localeCompare(b.tag)
      )
    );
    savedMsg(res.queued, 'Animal');
    void refreshPendingCount();
    setTag('');
    setAnimalName('');
    setVaccine('');
    setNextVaccine('');
    setShowAnimalForm(false);
  };

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setLogErr(null);
    const qty = validatePositiveNumber(quantity);
    if (qty === null) {
      setLogErr(`Enter how many ${PRODUCT_UNIT[product]}.`);
      return;
    }
    if (!logDate || logDate > today) {
      setLogErr('Pick today or an earlier date.');
      return;
    }
    setSaving(true);
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'animal_logs',
      row: {
        farm_id: farmId,
        animal_id: logAnimalId || null,
        product,
        quantity: qty,
        logged_on: logDate,
        note: '',
      },
    });
    setSaving(false);
    if (res.error) {
      setLogErr(res.error);
      return;
    }
    const now = new Date().toISOString();
    setLogs((prev) =>
      [{ ...(res.row as unknown as AnimalLog), created_at: now, updated_at: now, pendingSync: res.queued }, ...prev].sort(
        (x, y) => y.logged_on.localeCompare(x.logged_on)
      )
    );
    savedMsg(res.queued, product === 'milk' ? 'Milk record' : 'Egg record');
    void refreshPendingCount();
    setQuantity('');
  };

  const handleVaccinated = async (animal: WithSync<Animal>) => {
    setSaving(true);
    const { pendingSync: _p, ...row } = animal;
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'animals',
      row: { ...row, next_vaccination_on: nextDate || null },
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setAnimals((prev) =>
      prev.map((a) => (a.id === animal.id ? { ...a, next_vaccination_on: nextDate || null, pendingSync: res.queued } : a))
    );
    savedMsg(res.queued, `Vaccination for ${animal.tag}`);
    void refreshPendingCount();
    setVaccinatingId(null);
  };

  const weekStart = addDaysToDate(today, -6);
  const totals = (p: AnimalProduct, from: string) =>
    logs.filter((l) => l.product === p && l.logged_on >= from && l.logged_on <= today).reduce((s, l) => s + Number(l.quantity), 0);
  const animalLabel = new Map(animals.map((a) => [a.id, a.name ? `${a.tag} · ${a.name}` : a.tag]));
  const byDue = [...animals].sort((a, b) =>
    (a.next_vaccination_on || '9999').localeCompare(b.next_vaccination_on || '9999')
  );

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0 }}>Livestock</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            {animals.length} {animals.length === 1 ? 'animal or flock' : 'animals and flocks'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowAnimalForm((s) => !s)}
          aria-expanded={showAnimalForm}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{showAnimalForm ? 'Close' : 'Add animal'}</span>
        </button>
      </div>

      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {showAnimalForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>New animal or flock</h2>
          {animalErr && (
            <div className="alert alert-error" role="alert">
              {animalErr}
            </div>
          )}
          <form className="form-stack" onSubmit={handleAddAnimal} noValidate>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="an-tag">ID or tag</label>
                <input id="an-tag" type="text" placeholder="G-015" value={tag} onChange={(e) => setTag(e.target.value)} />
              </div>
              <div className="form-group">
                <label htmlFor="an-kind">Type</label>
                <select id="an-kind" value={kind} onChange={(e) => setKind(e.target.value as AnimalKind)}>
                  {Object.entries(KIND_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="an-name">Name or description (optional)</label>
              <input
                id="an-name"
                type="text"
                placeholder="Red Sokoto doe, or 120 layers"
                value={animalName}
                onChange={(e) => setAnimalName(e.target.value)}
              />
            </div>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="an-vac">Vaccine (optional)</label>
                <input id="an-vac" type="text" placeholder="PPR" value={vaccine} onChange={(e) => setVaccine(e.target.value)} />
              </div>
              <div className="form-group">
                <label htmlFor="an-due">Next vaccination due</label>
                <input id="an-due" type="date" value={nextVaccine} onChange={(e) => setNextVaccine(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
              {saving ? 'Saving...' : 'Add animal'}
            </button>
          </form>
        </div>
      )}

      <div className="dash-columns">
        <section aria-labelledby="daily-log-heading" className="stack-sm">
          <h2 id="daily-log-heading" className="section-label">
            Daily log
          </h2>
          <div className="card stack-sm">
            <div className="totals-row">
              <div>
                <div className="stat-label">Milk today</div>
                <div className="totals-value tabular">{formatQuantity(totals('milk', today))} L</div>
              </div>
              <div>
                <div className="stat-label">Eggs today</div>
                <div className="totals-value tabular">{formatQuantity(totals('eggs', today))}</div>
              </div>
              <div>
                <div className="stat-label">Last 7 days</div>
                <div className="totals-sub tabular">
                  {formatQuantity(totals('milk', weekStart))} L · {formatQuantity(totals('eggs', weekStart))} eggs
                </div>
              </div>
            </div>
            {logErr && (
              <div className="alert alert-error" role="alert">
                {logErr}
              </div>
            )}
            <form className="form-stack" onSubmit={handleLog} noValidate>
              <fieldset className="radio-pills">
                <legend>Product</legend>
                {(['milk', 'eggs'] as AnimalProduct[]).map((p) => (
                  <div className="radio-pill" key={p}>
                    <input
                      type="radio"
                      id={`product-${p}`}
                      name="product"
                      checked={product === p}
                      onChange={() => setProduct(p)}
                    />
                    <label htmlFor={`product-${p}`}>{p === 'milk' ? 'Milk' : 'Eggs'}</label>
                  </div>
                ))}
              </fieldset>
              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="log-qty">{product === 'milk' ? 'Litres' : 'Number of eggs'}</label>
                  <input
                    id="log-qty"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step={product === 'milk' ? '0.1' : '1'}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="log-date">Date</label>
                  <input id="log-date" type="date" max={today} value={logDate} onChange={(e) => setLogDate(e.target.value)} />
                </div>
              </div>
              {animals.length > 0 && (
                <div className="form-group">
                  <label htmlFor="log-animal">Animal or flock (optional)</label>
                  <select id="log-animal" value={logAnimalId} onChange={(e) => setLogAnimalId(e.target.value)}>
                    <option value="">Whole farm</option>
                    {animals.map((a) => (
                      <option key={a.id} value={a.id}>
                        {animalLabel.get(a.id)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Save {product === 'milk' ? 'milk' : 'eggs'}
              </button>
            </form>
          </div>

          {logs.length > 0 && (
            <div className="list-card">
              {logs.slice(0, 8).map((l) => (
                <div key={l.id} className="list-row">
                  <span className="list-row-body">
                    <span className="list-row-title">
                      {formatQuantity(Number(l.quantity))} {l.product === 'milk' ? 'L milk' : 'eggs'}
                    </span>
                    <span className="list-row-meta">
                      {formatLagosDate(l.logged_on)}
                      {l.animal_id && animalLabel.get(l.animal_id) ? ` · ${animalLabel.get(l.animal_id)}` : ''}
                    </span>
                  </span>
                  {l.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="animals-heading" className="stack-sm">
          <h2 id="animals-heading" className="section-label">
            Animals and vaccinations
          </h2>
          {animals.length === 0 ? (
            <EmptyState
              title="No animals yet"
              description="Add each animal by its ID, or a whole flock by pen name, with its next vaccination date."
            />
          ) : (
            <div className="list-card">
              {byDue.map((a) => {
                const status = vaccinationStatus(a.next_vaccination_on, today);
                return (
                  <div key={a.id} className="list-row list-row-stack">
                    <div className="list-row-main">
                      <span className="list-row-body">
                        <span className="list-row-title">
                          {a.tag}
                          {a.name ? ` · ${a.name}` : ''}
                        </span>
                        <span className="list-row-meta">
                          {KIND_LABEL[a.kind]}
                          {a.vaccine_name ? ` · ${a.vaccine_name}` : ''}
                          {!a.next_vaccination_on ? ' · No vaccination date' : ''}
                        </span>
                      </span>
                      <span className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                        {a.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                        {status && <span className={`badge badge-plain ${status.tone}`}>{status.label}</span>}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          aria-expanded={vaccinatingId === a.id}
                          onClick={() => {
                            setVaccinatingId(vaccinatingId === a.id ? null : a.id);
                            setNextDate('');
                          }}
                        >
                          {a.next_vaccination_on ? 'Vaccinated' : 'Set date'}
                        </button>
                      </span>
                    </div>
                    {vaccinatingId === a.id && (
                      <div className="inline-form">
                        <label htmlFor={`next-${a.id}`}>
                          {a.next_vaccination_on ? 'Done. When is the next one due?' : 'When is the next vaccination due?'}
                        </label>
                        <div className="row-wrap">
                          <input
                            id={`next-${a.id}`}
                            type="date"
                            min={today}
                            value={nextDate}
                            onChange={(e) => setNextDate(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={saving}
                            onClick={() => void handleVaccinated(a)}
                          >
                            Save
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVaccinatingId(null)}>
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
        </section>
      </div>
    </div>
  );
}
