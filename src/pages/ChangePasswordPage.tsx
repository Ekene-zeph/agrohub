import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

export function ChangePasswordPage() {
  const { profile, refreshProfile, isOnline } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isOnline) {
      setError('Connect to the internet to change your password.');
      return;
    }
    if (password.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const { error: authErr } = await supabase.auth.updateUser({ password });
    if (authErr) {
      setSubmitting(false);
      setError(authErr.message);
      return;
    }

    const { error: rpcErr } = await supabase.rpc('complete_password_change');
    if (rpcErr) {
      setSubmitting(false);
      setError(rpcErr.message);
      return;
    }

    await refreshProfile();
    setSubmitting(false);

    if (profile?.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (profile?.role === 'owner' && !profile.farm_id) {
      navigate('/setup', { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="stack" style={{ maxWidth: '460px', marginInline: 'auto' }}>
      <div className="card stack">
        <h1>Change password</h1>
        {profile?.must_change_password && (
          <div className="alert alert-info" role="status">
            You signed in with a temporary password. Choose a new password you can remember.
          </div>
        )}
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="new-password">New password</label>
            <div className="password-wrap">
              <input
                id="new-password"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-pressed={show}
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            <span className="form-hint">At least 6 characters.</span>
          </div>

          <div className="form-group">
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      </div>
    </div>
  );
}
