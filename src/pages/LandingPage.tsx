import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';

// Until Supabase is connected there is no login page: the buttons sign straight
// into the demo accounts. With a .env, they go to the real login/register pages.
const DEMO_OWNER = { phone: '08012345678', password: 'password123' };

export function LandingPage() {
  const { signIn } = useAuth();
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enter = async (account: { phone: string; password: string }) => {
    setEntering(true);
    setError(null);
    const res = await signIn(account.phone, account.password);
    // On success "/" re-renders as the dashboard, so there is nothing to navigate to.
    if (res.error) {
      setError(res.error);
      setEntering(false);
    }
  };

  return (
    <div className="landing">
      <header className="landing-bar">
        <Link to="/" className="landing-brand" aria-label="Agrohub home">
          <img src="/icon-192.svg" alt="" width={32} height={32} />
          <span>Agrohub</span>
        </Link>
        {isSupabaseConfigured ? (
          <Link to="/login" className="landing-login">
            Log in
          </Link>
        ) : (
          <button
            type="button"
            className="landing-login"
            onClick={() => void enter(DEMO_OWNER)}
            disabled={entering}
          >
            Open app
          </button>
        )}
      </header>

      <main className="landing-center">
        <h1 className="landing-wordmark">Agrohub</h1>
        <p className="landing-line">
          Crop calendar, livestock, inputs, money, and worker tasks in one place. Works offline.
        </p>

        {isSupabaseConfigured ? (
          <div className="landing-actions">
            <Link to="/register" className="btn landing-btn-primary">
              Create farm account
            </Link>
            <Link to="/login" className="btn landing-btn-ghost">
              Log in
            </Link>
          </div>
        ) : (
          <div className="landing-actions">
            <button
              type="button"
              className="btn landing-btn-primary"
              onClick={() => void enter(DEMO_OWNER)}
              disabled={entering}
            >
              {entering ? 'Opening...' : 'Open Agrohub'}
            </button>
          </div>
        )}

        {error && (
          <p className="landing-error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
