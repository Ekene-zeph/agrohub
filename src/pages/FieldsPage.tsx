import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatHectares, validatePositiveNumber } from '../lib/format';
import { readCache, writeCache } from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import type { CropCycle, Field } from '../types/database';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

export function FieldsPage() {
  const { user, profile, isOnline, syncVersion } = useAuth();
  const [fields, setFields] = useState<Field[]>([]);
  const [cycles, setCycles] = useState<CropCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [sizeHa, setSizeHa] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || !profile?.farm_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    if (!navigator.onLine) {
      const [cFields, cCycles] = await Promise.all([
        readCache<Field[]>(user.id, 'fields'),
        readCache<CropCycle[]>(user.id, 'crop_cycles'),
      ]);
      setFields(cFields || []);
      setCycles(cCycles || []);
      setLoading(false);
      return;
    }

    try {
      const [fieldsRes, cyclesRes] = await Promise.all([
        supabase.from('fields').select('*').order('name', { ascending: true }),
        supabase.from('crop_cycles').select('*').order('planted_on', { ascending: false }),
      ]);
      if (fieldsRes.error) throw fieldsRes.error;
      if (cyclesRes.error) throw cyclesRes.error;

      const nextFields = (fieldsRes.data || []) as Field[];
      const nextCycles = (cyclesRes.data || []) as CropCycle[];
      await Promise.all([
        writeCache(user.id, 'fields', nextFields),
        writeCache(user.id, 'crop_cycles', nextCycles),
      ]);
      setFields(nextFields);
      setCycles(nextCycles);
    } catch (err) {
      if (isNetworkError(err)) {
        const [cFields, cCycles] = await Promise.all([
          readCache<Field[]>(user.id, 'fields'),
          readCache<CropCycle[]>(user.id, 'crop_cycles'),
        ]);
        setFields(cFields || []);
        setCycles(cCycles || []);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load fields.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile?.farm_id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncVersion, isOnline]);

  const handleAddField = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!profile?.farm_id) return;
    if (!isOnline) {
      setFormError('Connect to the internet to add a new field.');
      return;
    }
    const parsedSize = validatePositiveNumber(sizeHa);
    if (!name.trim()) {
      setFormError('Enter a field name.');
      return;
    }
    if (parsedSize === null) {
      setFormError('Field size must be greater than zero hectares.');
      return;
    }

    setSaving(true);
    const { data, error: insErr } = await supabase
      .from('fields')
      .insert({
        farm_id: profile.farm_id,
        name: name.trim(),
        size_hectares: parsedSize,
      })
      .select('*')
      .single();
    setSaving(false);

    if (insErr) {
      setFormError(insErr.message);
      return;
    }

    const updated = [...fields, data as Field].sort((a, b) => a.name.localeCompare(b.name));
    setFields(updated);
    if (user) await writeCache(user.id, 'fields', updated);
    setName('');
    setSizeHa('');
    setShowForm(false);
  };

  if (loading) return <LoadingState message="Loading fields..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  const isOwner = profile?.role === 'owner';

  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>Fields</h1>
        {isOwner && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowForm((s) => !s)}
            aria-expanded={showForm}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{showForm ? 'Close' : 'Add field'}</span>
          </button>
        )}
      </div>

      {isOwner && showForm && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>New field</h2>
          {formError && (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          )}
          <form className="form-stack" onSubmit={handleAddField} noValidate>
            <div className="form-group">
              <label htmlFor="field-name">Field name</label>
              <input
                id="field-name"
                type="text"
                placeholder="North Plot"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="field-size">Size (hectares)</label>
              <input
                id="field-size"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="2.5"
                value={sizeHa}
                onChange={(e) => setSizeHa(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={saving || !isOnline}>
              {saving ? 'Saving...' : 'Save field'}
            </button>
          </form>
        </div>
      )}

      {fields.length === 0 ? (
        <EmptyState
          title="No fields added yet"
          description={
            isOwner
              ? 'Add your first field so you can plan crops, assign tasks, and track profit.'
              : 'Your farm owner has not added any fields yet.'
          }
          action={
            isOwner && !showForm ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
                Add first field
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="stack-sm">
          {fields.map((field) => {
            const activeCycle = cycles.find(
              (c) => c.field_id === field.id && c.status !== 'harvested'
            );
            return (
              <Link
                key={field.id}
                to={`/fields/${field.id}`}
                className="card"
                style={{ textDecoration: 'none', color: 'inherit' }}
              >
                <div className="row-between">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1.0625rem' }}>{field.name}</div>
                    <div className="text-muted" style={{ fontSize: '0.875rem' }}>
                      {formatHectares(field.size_hectares)}
                      {activeCycle ? ` · ${activeCycle.crop_name} (${activeCycle.status})` : ' · No active crop'}
                    </div>
                  </div>
                  <ChevronRight size={20} aria-hidden="true" color="#49594b" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
