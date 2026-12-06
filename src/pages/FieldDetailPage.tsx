import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  formatHectares,
  formatKg,
  formatLagosDate,
  formatLagosDateTime,
  isDateOnOrAfter,
  todayLagosDate,
  validatePositiveNumber,
} from '../lib/format';
import {
  applyOutboxToLogs,
  getOutbox,
  readCache,
  writeCache,
} from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import { saveActivityLogWithOfflineSupport } from '../lib/syncEngine';
import type { ActivityLog, ActivityType, CropCycle, CropStatus, Field } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const ACTIVITY_TYPES: { value: ActivityType; label: string }[] = [
  { value: 'planting', label: 'Planting' },
  { value: 'treatment', label: 'Treatment' },
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'harvest', label: 'Harvest' },
  { value: 'note', label: 'Note' },
  { value: 'problem', label: 'Problem' },
];

export function FieldDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, profile, isOnline, syncVersion, refreshPendingCount } = useAuth();

  const [field, setField] = useState<Field | null>(null);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit field state
  const [editingField, setEditingField] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSize, setEditSize] = useState('');
  const [fieldActionErr, setFieldActionErr] = useState<string | null>(null);
  const [savingField, setSavingField] = useState(false);

  // New crop cycle state
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [cropName, setCropName] = useState('');
  const [plantedOn, setPlantedOn] = useState(todayLagosDate());
  const [expectedHarvestOn, setExpectedHarvestOn] = useState('');
  const [cycleStatus, setCycleStatus] = useState<CropStatus>('growing');
  const [cycleErr, setCycleErr] = useState<string | null>(null);
  const [savingCycle, setSavingCycle] = useState(false);

  // Harvest modal/inline form for a cycle
  const [harvestCycleId, setHarvestCycleId] = useState<string | null>(null);
  const [harvestedOn, setHarvestedOn] = useState(todayLagosDate());
  const [yieldKg, setYieldKg] = useState('');
  const [harvestErr, setHarvestErr] = useState<string | null>(null);

  // Activity log form (works offline!)
  const [logType, setLogType] = useState<ActivityType>('note');
  const [logCycleId, setLogCycleId] = useState('');
  const [logNote, setLogNote] = useState('');
  const [logMessage, setLogMessage] = useState<string | null>(null);
  const [logErr, setLogErr] = useState<string | null>(null);
  const [savingLog, setSavingLog] = useState(false);

  const loadData = useCallback(async () => {
    if (!id || !user) return;
    setLoading(true);
    setError(null);
    const outbox = await getOutbox(user.id);

    if (!navigator.onLine) {
      const [cFields, cCycles, cLogs] = await Promise.all([
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
        readCache<ActivityLog[]>(user.id, 'activity_logs'),
      ]);
      const found = (cFields || []).find((f) => f.id === id) || null;
      setField(found);
      if (found) {
        setEditName(found.name);
        setEditSize(String(found.size_hectares));
      }
      setCycles((cCycles || []).filter((c) => c.field_id === id));
      setLogs(
        applyOutboxToLogs(
          (cLogs || []).filter((l) => l.field_id === id),
          outbox,
          { fieldId: id },
          profile?.name
        )
      );
      setLoading(false);
      return;
    }

    try {
      const [fieldRes, cyclesRes, logsRes] = await Promise.all([
        supabase.from('fields').select('*').eq('id', id).maybeSingle(),
        supabase.from('crop_cycles').select('*').eq('field_id', id).order('planted_on', { ascending: false }),
        supabase.from('activity_logs').select('*').eq('field_id', id).order('happened_at', { ascending: false }),
      ]);
      if (fieldRes.error) throw fieldRes.error;
      if (cyclesRes.error) throw cyclesRes.error;
      if (logsRes.error) throw logsRes.error;

      const loadedField = fieldRes.data as Field | null;
      setField(loadedField);
      if (loadedField) {
        setEditName(loadedField.name);
        setEditSize(String(loadedField.size_hectares));
      }
      setCycles((cyclesRes.data || []) as CropCycle[]);
      const serverLogs = (logsRes.data || []) as ActivityLog[];
      setLogs(applyOutboxToLogs(serverLogs, outbox, { fieldId: id }, profile?.name));

      // Update cached logs slice
      const prevLogs = (await readCache<ActivityLog[]>(user.id, 'activity_logs')) || [];
      const otherLogs = prevLogs.filter((l) => l.field_id !== id);
      await writeCache(user.id, 'activity_logs', [...serverLogs, ...otherLogs]);
    } catch (err) {
      if (isNetworkError(err)) {
        const [cFields, cCycles, cLogs] = await Promise.all([
          readCache<Field[]>(user.id, 'fields'),
          readCache<CropCycle[]>(user.id, 'crop_cycles'),
          readCache<ActivityLog[]>(user.id, 'activity_logs'),
        ]);
        const found = (cFields || []).find((f) => f.id === id) || null;
        setField(found);
        setCycles((cCycles || []).filter((c) => c.field_id === id));
        setLogs(
          applyOutboxToLogs(
            (cLogs || []).filter((l) => l.field_id === id),
            outbox,
            { fieldId: id },
            profile?.name
          )
        );
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load field.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, user, profile?.name]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  const handleSaveField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!field || !isOnline) return;
    setFieldActionErr(null);
    const parsedSize = validatePositiveNumber(editSize);
    if (!editName.trim() || parsedSize === null) {
      setFieldActionErr('Provide a valid name and size above zero hectares.');
      return;
    }

    setSavingField(true);
    const { data, error: updErr } = await supabase
      .from('fields')
      .update({ name: editName.trim(), size_hectares: parsedSize })
      .eq('id', field.id)
      .select('*')
      .single();
    setSavingField(false);
    if (updErr) {
      setFieldActionErr(updErr.message);
      return;
    }
    setField(data as Field);
    setEditingField(false);
  };

  const handleDeleteField = async () => {
    if (!field || !isOnline) return;
    setFieldActionErr(null);
    const { error: delErr } = await supabase.from('fields').delete().eq('id', field.id);
    if (delErr) {
      if (delErr.code === '23503') {
        setFieldActionErr('A field with crop cycles, tasks, logs, or transactions cannot be deleted.');
      } else {
        setFieldActionErr(delErr.message);
      }
      return;
    }
    navigate('/fields', { replace: true });
  };

  const handleAddCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!field || !isOnline) return;
    setCycleErr(null);

    if (!cropName.trim() || !plantedOn) {
      setCycleErr('Crop name and planting date are required.');
      return;
    }
    if (expectedHarvestOn && !isDateOnOrAfter(expectedHarvestOn, plantedOn)) {
      setCycleErr('Expected harvest date cannot be before planting date.');
      return;
    }

    setSavingCycle(true);
    const { data, error: insErr } = await supabase
      .from('crop_cycles')
      .insert({
        field_id: field.id,
        crop_name: cropName.trim(),
        planted_on: plantedOn,
        expected_harvest_on: expectedHarvestOn || null,
        status: cycleStatus,
      })
      .select('*')
      .single();
    setSavingCycle(false);

    if (insErr) {
      setCycleErr(insErr.message);
      return;
    }
    setCycles((prev) => [data as CropCycle, ...prev]);
    setCropName('');
    setExpectedHarvestOn('');
    setShowCycleForm(false);
  };

  const handleRecordHarvest = async (cycle: CropCycle) => {
    if (!isOnline) return;
    setHarvestErr(null);
    if (!harvestedOn || !isDateOnOrAfter(harvestedOn, cycle.planted_on)) {
      setHarvestErr('Harvest date cannot be before planting date.');
      return;
    }
    const parsedYield = validatePositiveNumber(yieldKg);
    if (parsedYield === null) {
      setHarvestErr('Yield must be greater than 0 kg.');
      return;
    }

    const { data, error: updErr } = await supabase
      .from('crop_cycles')
      .update({
        harvested_on: harvestedOn,
        yield_kg: parsedYield,
        status: 'harvested',
      })
      .eq('id', cycle.id)
      .select('*')
      .single();

    if (updErr) {
      setHarvestErr(updErr.message);
      return;
    }
    setCycles((prev) => prev.map((c) => (c.id === cycle.id ? (data as CropCycle) : c)));
    setHarvestCycleId(null);
    setYieldKg('');
  };

  const handleAddLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !field) return;
    setLogErr(null);
    setLogMessage(null);

    if (!logNote.trim() && logType === 'note') {
      setLogErr('Write a short note before saving.');
      return;
    }

    setSavingLog(true);
    const happenedAt = new Date().toISOString();
    const res = await saveActivityLogWithOfflineSupport({
      userId: user.id,
      fieldId: field.id,
      cropCycleId: logCycleId || null,
      type: logType,
      note: logNote,
      happenedAt,
    });
    setSavingLog(false);

    if (res.error) {
      setLogErr(res.error);
      return;
    }

    const optimistic: ActivityLog = {
      id: res.id,
      field_id: field.id,
      crop_cycle_id: logCycleId || null,
      task_id: null,
      user_id: user.id,
      type: logType,
      note: logNote.trim(),
      happened_at: happenedAt,
      created_at: happenedAt,
      updated_at: happenedAt,
      pendingSync: res.queued,
      author_name: profile?.name,
    };

    setLogs((prev) => [optimistic, ...prev]);
    setLogNote('');
    setLogMessage(res.queued ? 'Saved on phone — waiting to sync.' : 'Activity logged.');
    await refreshPendingCount();
  };

  if (loading) return <LoadingState message="Loading field details..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!field) {
    return (
      <EmptyState
        title="Field not found"
        description="This field may have been removed or belongs to another farm."
        action={
          <Link to="/fields" className="btn btn-secondary">
            Back to fields
          </Link>
        }
      />
    );
  }

  const isOwner = profile?.role === 'owner';

  return (
    <div className="stack">
      <div>
        <Link to="/fields" className="row-wrap" style={{ textDecoration: 'none', fontWeight: 700, marginBottom: '0.5rem' }}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>All fields</span>
        </Link>

        <div className="row-between">
          <div>
            <h1 style={{ margin: 0 }}>{field.name}</h1>
            <p className="text-muted" style={{ margin: 0 }}>
              {formatHectares(field.size_hectares)}
            </p>
          </div>
          {isOwner && (
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEditingField((s) => !s)}
                disabled={!isOnline}
              >
                <Pencil size={16} aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => void handleDeleteField()}
                disabled={!isOnline}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {fieldActionErr && (
        <div className="alert alert-error" role="alert">
          {fieldActionErr}
        </div>
      )}

      {isOwner && editingField && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Edit field</h2>
          <form className="form-stack" onSubmit={handleSaveField}>
            <div className="form-group">
              <label htmlFor="edit-field-name">Field name</label>
              <input
                id="edit-field-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="edit-field-size">Size (hectares)</label>
              <input
                id="edit-field-size"
                type="number"
                step="0.01"
                min="0.01"
                value={editSize}
                onChange={(e) => setEditSize(e.target.value)}
                required
              />
            </div>
            <div className="row-wrap">
              <button type="submit" className="btn btn-primary" disabled={savingField}>
                {savingField ? 'Saving...' : 'Save changes'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingField(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Crop cycles */}
      <section className="stack-sm" aria-labelledby="cycles-heading">
        <div className="row-between">
          <h2 id="cycles-heading" style={{ margin: 0 }}>
            Crop cycles
          </h2>
          {isOwner && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowCycleForm((s) => !s)}
              disabled={!isOnline}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{showCycleForm ? 'Close' : 'Add crop'}</span>
            </button>
          )}
        </div>

        {isOwner && showCycleForm && (
          <div className="card stack">
            {cycleErr && (
              <div className="alert alert-error" role="alert">
                {cycleErr}
              </div>
            )}
            <form className="form-stack" onSubmit={handleAddCycle} noValidate>
              <div className="form-group">
                <label htmlFor="crop-name">Crop name</label>
                <input
                  id="crop-name"
                  type="text"
                  placeholder="Maize (Oba Super)"
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="planted-on">Planting date</label>
                <input
                  id="planted-on"
                  type="date"
                  value={plantedOn}
                  onChange={(e) => setPlantedOn(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="expected-harvest">Expected harvest date</label>
                <input
                  id="expected-harvest"
                  type="date"
                  value={expectedHarvestOn}
                  onChange={(e) => setExpectedHarvestOn(e.target.value)}
                />
              </div>
              <fieldset className="radio-pills">
                <legend>Status</legend>
                {(['planned', 'growing'] as CropStatus[]).map((st) => (
                  <div className="radio-pill" key={st}>
                    <input
                      type="radio"
                      id={`cycle-status-${st}`}
                      name="cycleStatus"
                      value={st}
                      checked={cycleStatus === st}
                      onChange={() => setCycleStatus(st)}
                    />
                    <label htmlFor={`cycle-status-${st}`}>{st === 'planned' ? 'Planned' : 'Growing'}</label>
                  </div>
                ))}
              </fieldset>
              <button type="submit" className="btn btn-primary btn-block" disabled={savingCycle}>
                {savingCycle ? 'Saving...' : 'Save crop cycle'}
              </button>
            </form>
          </div>
        )}

        {cycles.length === 0 ? (
          <EmptyState
            title="No crops recorded on this field"
            description="Add a crop cycle to record planting dates, expected harvest, and yield."
          />
        ) : (
          cycles.map((cycle) => (
            <div key={cycle.id} className="card stack-sm">
              <div className="row-between">
                <strong>{cycle.crop_name}</strong>
                <span className={`badge ${cycle.status === 'harvested' ? 'badge-success' : 'badge-neutral'}`}>
                  {cycle.status}
                </span>
              </div>
              <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                Planted: {formatLagosDate(cycle.planted_on)}
                {cycle.expected_harvest_on && ` · Expected: ${formatLagosDate(cycle.expected_harvest_on)}`}
                {cycle.harvested_on && ` · Harvested: ${formatLagosDate(cycle.harvested_on)}`}
                {cycle.yield_kg !== null && ` · Yield: ${formatKg(cycle.yield_kg)}`}
              </div>

              {isOwner && cycle.status !== 'harvested' && (
                <div>
                  {harvestCycleId === cycle.id ? (
                    <div className="stack-sm" style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                      {harvestErr && (
                        <div className="alert alert-error" role="alert">
                          {harvestErr}
                        </div>
                      )}
                      <div className="form-group">
                        <label htmlFor={`harvest-date-${cycle.id}`}>Harvest date</label>
                        <input
                          id={`harvest-date-${cycle.id}`}
                          type="date"
                          value={harvestedOn}
                          onChange={(e) => setHarvestedOn(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor={`harvest-yield-${cycle.id}`}>Yield (kg)</label>
                        <input
                          id={`harvest-yield-${cycle.id}`}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min="0.1"
                          placeholder="1250"
                          value={yieldKg}
                          onChange={(e) => setYieldKg(e.target.value)}
                        />
                      </div>
                      <div className="row-wrap">
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={!isOnline}
                          onClick={() => void handleRecordHarvest(cycle)}
                        >
                          Save harvest
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setHarvestCycleId(null);
                            setHarvestErr(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!isOnline}
                      onClick={() => {
                        setHarvestCycleId(cycle.id);
                        setHarvestedOn(todayLagosDate());
                        setHarvestErr(null);
                      }}
                    >
                      Record harvest
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </section>

      {/* Activity logging (works offline!) */}
      <section className="card stack" aria-labelledby="log-form-heading">
        <h2 id="log-form-heading" style={{ margin: 0 }}>
          Log field activity
        </h2>
        {logErr && (
          <div className="alert alert-error" role="alert">
            {logErr}
          </div>
        )}
        {logMessage && (
          <div className="alert alert-success" role="status">
            {logMessage}
          </div>
        )}
        <form className="form-stack" onSubmit={handleAddLog}>
          <div className="form-group">
            <label htmlFor="activity-type">Activity type</label>
            <select
              id="activity-type"
              value={logType}
              onChange={(e) => setLogType(e.target.value as ActivityType)}
            >
              {ACTIVITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          {cycles.length > 0 && (
            <div className="form-group">
              <label htmlFor="activity-cycle">Crop cycle (optional)</label>
              <select
                id="activity-cycle"
                value={logCycleId}
                onChange={(e) => setLogCycleId(e.target.value)}
              >
                <option value="">General field log</option>
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.crop_name} ({formatLagosDate(c.planted_on)})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="form-group">
            <label htmlFor="activity-note">Note</label>
            <textarea
              id="activity-note"
              placeholder="Applied NPK fertilizer, noticed aphids on east row..."
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={savingLog}>
            {savingLog ? 'Saving...' : isOnline ? 'Save activity log' : 'Save offline (will sync)'}
          </button>
        </form>
      </section>

      <section className="stack-sm" aria-labelledby="history-heading">
        <h2 id="history-heading" style={{ margin: 0 }}>
          Field history
        </h2>
        {logs.length === 0 ? (
          <EmptyState
            title="No activity history yet"
            description="Logs from planting, treatments, irrigation, harvest, or problems appear here."
          />
        ) : (
          logs.map((log) => (
            <article key={log.id} className="card stack-sm">
              <div className="row-between">
                <span className={`badge ${log.type === 'problem' ? 'badge-danger' : 'badge-neutral'}`}>
                  {log.type}
                </span>
                <div className="row-wrap">
                  {log.pendingSync && <span className="badge badge-warning">Waiting to sync</span>}
                  <span className="text-muted" style={{ fontSize: '0.8125rem' }}>
                    {formatLagosDateTime(log.happened_at)}
                  </span>
                </div>
              </div>
              {log.note && <p style={{ margin: 0 }}>{log.note}</p>}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
