import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

/**
 * First-time setup (create the farm profile) and, once a farm exists, editing it.
 */
export function SetupFarmPage() {
  const { profile, farm, refreshProfile, isOnline } = useAuth();
  const navigate = useNavigate();
  const editing = Boolean(profile?.farm_id && farm);

  const [name, setName] = useState(farm?.name ?? '');
  const [location, setLocation] = useState(farm?.location ?? '');
  const [mainCrops, setMainCrops] = useState(farm?.main_crops ?? '');
  const [mainAnimals, setMainAnimals] = useState(farm?.main_animals ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isOnline) {
      setError('Connect to the internet to save your farm profile.');
      return;
    }
    if (!name.trim() || !location.trim()) {
      setError('Enter both your farm name and location.');
      return;
    }

    setSubmitting(true);
    let farmId = farm?.id;
    if (!editing) {
      const { data, error: rpcErr } = await supabase.rpc('create_farm_for_owner', {
        p_name: name.trim(),
        p_location: location.trim(),
      });
      if (rpcErr) {
        setSubmitting(false);
        setError(rpcErr.message);
        return;
      }
      farmId = (data as { id: string } | null)?.id;
    }

    if (farmId) {
      const { error: updErr } = await supabase
        .from('farms')
        .update({
          name: name.trim(),
          location: location.trim(),
          main_crops: mainCrops.trim(),
          main_animals: mainAnimals.trim(),
        })
        .eq('id', farmId);
      if (updErr) {
        setSubmitting(false);
        setError(updErr.message);
        return;
      }
    }

    await refreshProfile();
    setSubmitting(false);
    navigate(editing ? '/' : '/workers', { replace: true });
  };

  return (
    <div className="stack" style={{ maxWidth: '520px', marginInline: 'auto' }}>
      <div className="card stack">
        <h1>{editing ? 'Farm profile' : 'Set up your farm'}</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          {editing
            ? 'Update your farm details.'
            : 'Tell us about your farm. Next you can add your workers by name.'}
        </p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="farm-name">Farm name</label>
            <input
              id="farm-name"
              type="text"
              placeholder="Green Valley Farm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="farm-location">Location</label>
            <input
              id="farm-location"
              type="text"
              placeholder="Zaria, Kaduna"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="farm-crops">Main crops</label>
            <input
              id="farm-crops"
              type="text"
              placeholder="Maize, tomatoes"
              value={mainCrops}
              onChange={(e) => setMainCrops(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="farm-animals">Main animals</label>
            <input
              id="farm-animals"
              type="text"
              placeholder="Goats, layers"
              value={mainAnimals}
              onChange={(e) => setMainAnimals(e.target.value)}
            />
            <span className="form-hint">Leave empty if you only grow crops.</span>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Saving...' : editing ? 'Save farm profile' : 'Create farm'}
          </button>
        </form>
      </div>
    </div>
  );
}
