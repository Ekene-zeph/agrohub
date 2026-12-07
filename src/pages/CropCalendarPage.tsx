import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { harvestCountdown } from '../lib/alerts';
import { CROP_GUIDES, HARVEST_REMINDER_DAYS, findCropGuide, harvestDateFor } from '../lib/cropCalendar';
import { daysBetween, formatLagosDate, todayLagosDate } from '../lib/format';
import { applyOutboxToRows, getOutbox, readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import { saveRowWithOfflineSupport } from '../lib/syncEngine';
import type { CropCycle, Field } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

type Cycle = CropCycle & { pendingSync?: boolean };

export function CropCalendarPage() {
  const { user, profile, syncVersion, isOnline, refreshPendingCount } = useAuth();
  const today = todayLagosDate();
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [cropChoice, setCropChoice] = useState(CROP_GUIDES[0].name);
  const [otherCrop, setOtherCrop] = useState('');
  const [variety, setVariety] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [plantedOn, setPlantedOn] = useState(today);
  const [harvestOn, setHarvestOn] = useState(harvestDateFor(CROP_GUIDES[0], today));
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const outbox = await getOutbox(user.id);
    const fromCache = async () => {
      const [f, c] = await Promise.all([
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
      ]);
      return { f: f || [], c: c || [] };
    };
    try {
      let f: Field[];
      let c: CropCycle[];
      if (!navigator.onLine) {
        ({ f, c } = await fromCache());
      } else {
        const [fRes, cRes] = await Promise.all([
          supabase.from('fields').select('*').order('name', { ascending: true }),
          supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
        ]);
        if (fRes.error) throw fRes.error;
        if (cRes.error) throw cRes.error;
        f = (fRes.data || []) as Field[];
        c = (cRes.data || []) as CropCycle[];
        await Promise.all([writeCache(user.id, 'fields', f), writeCache(user.id, 'crop_cycles', c)]);
      }
      setFields(f);
      setCycles(applyOutboxToRows(c, outbox, 'crop_cycles'));
      setFieldId((prev) => prev || f[0]?.id || '');
    } catch (err) {
      if (isNetworkError(err)) {
        const { f, c } = await fromCache();
        setFields(f);
        setCycles(applyOutboxToRows(c, outbox, 'crop_cycles'));
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load the crop calendar.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  if (loading) return <LoadingState message="Loading crop calendar..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!user || !profile?.farm_id) return null;

  const guide = findCropGuide(cropChoice);
  const updateDates = (choice: string, planted: string) => {
    const g = findCropGuide(choice);
    if (g && planted) setHarvestOn(harvestDateFor(g, planted));
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const base = cropChoice === 'other' ? otherCrop.trim() : cropChoice;
    if (!base) {
      setFormErr('Enter the crop name.');
      return;
    }
    if (!fieldId) {
      setFormErr('Choose a field.');
      return;
    }
    if (!plantedOn) {
      setFormErr('Enter the planting date.');
      return;
    }
    if (harvestOn && harvestOn < plantedOn) {
      setFormErr('The harvest date cannot be before the planting date.');
      return;
    }
    setSaving(true);
    const cropName = variety.trim() ? `${base} (${variety.trim()})` : base;
    const res = await saveRowWithOfflineSupport({
      userId: user.id,
      table: 'crop_cycles',
      row: {
        field_id: fieldId,
        crop_name: cropName,
        planted_on: plantedOn,
        expected_harvest_on: harvestOn || null,
        status: plantedOn > today ? 'planned' : 'growing',
      },
    });
    setSaving(false);
    if (res.error) {
      setFormErr(res.error);
      return;
    }
    const now = new Date().toISOString();
    setCycles((prev) => [
      {
        ...(res.row as unknown as CropCycle),
        harvested_on: null,
        yield_kg: null,
        created_at: now,
        updated_at: now,
        pendingSync: res.queued,
      },
      ...prev,
    ]);
    setNotice(
      `${cropName} added.${harvestOn ? ` Harvest expected ${formatLagosDate(harvestOn)}; you'll get a reminder on Home ${HARVEST_REMINDER_DAYS} days before.` : ''}${res.queued ? ' Saved on this phone; it will sync when online.' : ''}`
    );
    void refreshPendingCount();
    setVariety('');
    setOtherCrop('');
    setShowForm(false);
  };

  const fieldName = new Map(fields.map((f) => [f.id, f.name]));
  const active = cycles
    .filter((c) => c.status !== 'harvested')
    .sort((a, b) => (a.expected_harvest_on || '9999').localeCompare(b.expected_harvest_on || '9999'));
  const harvested = cycles
    .filter((c) => c.status === 'harvested')
    .sort((a, b) => (b.harvested_on || '').localeCompare(a.harvested_on || ''));

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0 }}>Crop calendar</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Pick a crop and planting date to get the harvest date and a reminder.
          </p>
        </div>
        <div className="row-wrap">
          <Link to="/fields" className="btn btn-secondary btn-sm">
            Fields
          </Link>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowForm((s) => !s)}
            aria-expanded={showForm}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{showForm ? 'Close' : 'Plant a crop'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Plant a crop</h2>
          {fields.length === 0 ? (
            <div className="alert alert-info">
              Add a field first. <Link to="/fields">Go to fields</Link>
            </div>
          ) : (
            <form className="form-stack" onSubmit={handleAdd} noValidate>
              {formErr && (
                <div className="alert alert-error" role="alert">
                  {formErr}
                </div>
              )}
              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="cal-crop">Crop</label>
                  <select
                    id="cal-crop"
                    value={cropChoice}
                    onChange={(e) => {
                      setCropChoice(e.target.value);
                      updateDates(e.target.value, plantedOn);
                    }}
                  >
                    {CROP_GUIDES.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                    <option value="other">Other crop</option>
                  </select>
                </div>
                {cropChoice === 'other' ? (
                  <div className="form-group">
                    <label htmlFor="cal-other">Crop name</label>
                    <input id="cal-other" type="text" value={otherCrop} onChange={(e) => setOtherCrop(e.target.value)} />
                  </div>
                ) : (
                  <div className="form-group">
                    <label htmlFor="cal-variety">Variety (optional)</label>
                    <input
                      id="cal-variety"
                      type="text"
                      placeholder="Oba Super 6"
                      value={variety}
                      onChange={(e) => setVariety(e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="cal-field">Field</label>
                <select id="cal-field" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="cal-planted">Planting date</label>
                  <input
                    id="cal-planted"
                    type="date"
                    value={plantedOn}
                    onChange={(e) => {
                      setPlantedOn(e.target.value);
                      updateDates(cropChoice, e.target.value);
                    }}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="cal-harvest">Expected harvest</label>
                  <input
                    id="cal-harvest"
                    type="date"
                    min={plantedOn}
                    value={harvestOn}
                    onChange={(e) => setHarvestOn(e.target.value)}
                  />
                  <span className="form-hint">
                    {guide
                      ? `About ${guide.daysToHarvest} days ${guide.basis}. Change it if your variety differs.`
                      : 'Enter the date you expect to harvest.'}
                  </span>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
                {saving ? 'Saving...' : 'Add to calendar'}
              </button>
            </form>
          )}
        </div>
      )}

      <section className="stack-sm" aria-labelledby="growing-heading">
        <h2 id="growing-heading" className="section-label">
          Growing ({active.length})
        </h2>
        {active.length === 0 ? (
          <EmptyState title="Nothing planted yet" description="Plant a crop to see its harvest date and get a reminder." />
        ) : (
          <div className="list-card">
            {active.map((c) => {
              const cd = harvestCountdown(c.expected_harvest_on, today);
              const total = c.expected_harvest_on ? daysBetween(c.planted_on, c.expected_harvest_on) : 0;
              const done = Math.min(Math.max(daysBetween(c.planted_on, today), 0), total);
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <Link key={c.id} to={`/fields/${c.field_id}`} className="list-row list-row-stack">
                  <div className="list-row-main">
                    <span className="list-row-body">
                      <span className="list-row-title">{c.crop_name}</span>
                      <span className="list-row-meta">
                        {fieldName.get(c.field_id) || 'Field'} · Planted {formatLagosDate(c.planted_on)}
                        {c.expected_harvest_on ? ` · Harvest ${formatLagosDate(c.expected_harvest_on)}` : ''}
                      </span>
                    </span>
                    <span className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                      {c.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                      <span className={`badge badge-plain ${cd.tone}`}>{cd.label}</span>
                    </span>
                  </div>
                  {total > 0 && (
                    <div
                      className="progress"
                      role="progressbar"
                      aria-label={`${c.crop_name} growing progress`}
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {harvested.length > 0 && (
        <section className="stack-sm" aria-labelledby="harvested-heading">
          <h2 id="harvested-heading" className="section-label">
            Harvested ({harvested.length})
          </h2>
          <div className="list-card">
            {harvested.slice(0, 6).map((c) => (
              <Link key={c.id} to={`/fields/${c.field_id}`} className="list-row">
                <span className="list-row-body">
                  <span className="list-row-title">{c.crop_name}</span>
                  <span className="list-row-meta">
                    {fieldName.get(c.field_id) || 'Field'}
                    {c.harvested_on ? ` · Harvested ${formatLagosDate(c.harvested_on)}` : ''}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
