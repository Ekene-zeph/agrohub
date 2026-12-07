import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isValidPhone } from '../lib/format';
import { isSupabaseConfigured } from '../lib/supabase';

export function LoginPage() {
  const { signIn, isOnline, authError } = useAuth();
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isOnline) {
      setError('You are offline. Connect to the internet to log in.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter a valid phone number (at least 7 digits).');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    const res = await signIn(phone, password);
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/', { replace: true });
  };

  return (
    <div className="auth-backdrop">
      <div className="auth-page">
        <div className="auth-brand">
          <img src="/icon-192.svg" alt="" className="brand-mark" width={34} height={34} />
          <span>Agrohub</span>
        </div>
        <div className="card stack auth-card">
          <h1 style={{ margin: 0 }}>Log in</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Use the phone number and password for your Agrohub account.
          </p>

          {(error || authError) && (
            <div className="alert alert-error" role="alert" aria-live="polite">
              {error || authError}
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="login-phone">Phone number</label>
              <input
                id="login-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="next"
                placeholder="08012345678"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (error) setError(null);
                }}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password">Password</label>
              <div className="password-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Log in'}
            </button>
          </form>

          <p style={{ margin: 0, textAlign: 'center' }}>
            New to Agrohub? <Link to="/register">Create a farm account</Link>
          </p>

          {!isSupabaseConfigured && (
            <div className="stack-sm" style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
              <strong style={{ fontSize: '0.875rem' }}>Local Preview — quick sign in:</strong>
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPhone('08012345678');
                    setPassword('password123');
                    void signIn('08012345678', 'password123').then(() => navigate('/', { replace: true }));
                  }}
                >
                  Farm manager (Amina)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPhone('08000000001');
                    setPassword('Admin123!');
                    void signIn('08000000001', 'Admin123!').then(() => navigate('/admin', { replace: true }));
                  }}
                >
                  Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
