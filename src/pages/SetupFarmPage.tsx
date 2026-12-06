import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

export function SetupFarmPage() {
  const { profile, refreshProfile, isOnline } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isOnline) {
      setError('Connect to the internet to set up your farm.');
      return;
    }
    if (!name.trim() || !location.trim()) {
      setError('Enter both your farm name and location.');
      return;
    }

    setSubmitting(true);
    const { error: rpcErr } = await supabase.rpc('create_farm_for_owner', {
      p_name: name.trim(),
      p_location: location.trim(),
    });
    if (rpcErr) {
      setSubmitting(false);
      setError(rpcErr.message);
      return;
    }

    await refreshProfile();
    setSubmitting(false);
    navigate('/', { replace: true });
  };

  if (profile?.role === 'worker') {
    return (
      <div className="card stack">
        <h1>Waiting for farm setup</h1>
        <p className="text-muted">Your account is not linked to a farm yet. Ask your farm owner for help.</p>
      </div>
    );
  }

  return (
    <div className="stack" style={{ maxWidth: '480px', marginInline: 'auto' }}>
      <div className="card stack">
        <h1>Set up your farm</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          Tell us your farm name and town or state. You can add fields next.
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

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Creating farm...' : 'Create farm'}
          </button>
        </form>
      </div>
    </div>
  );
}
