import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isValidPhone } from '../lib/format';

export function RegisterPage() {
  const { signUpOwner, isOnline } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isOnline) {
      setError('You are offline. Connect to the internet to register.');
      return;
    }
    if (!name.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter a valid phone number (e.g. 08012345678).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    const res = await signUpOwner(name, phone, password);
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.needsEmailConfirm) {
      setInfo(
        'Account created. If your Supabase project has email confirmation turned on, disable "Confirm email" in Supabase Auth settings, then log in.'
      );
      return;
    }
    navigate('/setup', { replace: true });
  };

  return (
    <div className="auth-backdrop">
      <div className="auth-page">
        <div className="auth-brand">
          <img src="/icon-192.svg" alt="" className="brand-mark" width={34} height={34} />
          <span>Agrohub</span>
        </div>
        <div className="card stack auth-card">
          <h1 style={{ margin: 0 }}>Create owner account</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            For the person who runs the farm. After you set up your farm, you can add workers by name.
          </p>

          {error && (
            <div className="alert alert-error" role="alert" aria-live="polite">
              {error}
            </div>
          )}
          {info && (
            <div className="alert alert-info" role="status" aria-live="polite">
              {info}
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="reg-name">Full name</label>
              <input
                id="reg-name"
                name="name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Amina Bello"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="reg-phone">Phone number</label>
              <input
                id="reg-phone"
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
              <label htmlFor="reg-password">Password</label>
              <div className="password-wrap">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={6}
                  enterKeyHint="done"
                  aria-describedby="reg-pass-hint"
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
              <span id="reg-pass-hint" className="form-hint">
                At least 6 characters.
              </span>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Creating account...' : 'Sign up'}
            </button>
          </form>

          <p style={{ margin: 0, textAlign: 'center' }}>
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
