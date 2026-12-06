import React from 'react';
import { AlertTriangle, CloudOff, Inbox, Loader2, ShieldAlert } from 'lucide-react';

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <Loader2 size={28} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
      <p style={{ margin: 0, fontWeight: 600 }}>{message}</p>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="state-box">
      <Inbox size={30} aria-hidden="true" color="#49594b" />
      <h3 style={{ margin: 0 }}>{title}</h3>
      <p className="text-muted" style={{ margin: 0, maxWidth: '34ch' }}>
        {description}
      </p>
      {action}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="state-box" role="alert" style={{ borderColor: '#ef4444' }}>
      <AlertTriangle size={30} aria-hidden="true" color="#b91c1c" />
      <h3 style={{ margin: 0 }}>Could not load data</h3>
      <p className="text-muted" style={{ margin: 0 }}>
        {message}
      </p>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function OfflineNotice({
  message = 'You are offline. Showing saved farm records.',
}: {
  message?: string;
}) {
  return (
    <div className="status-strip offline" role="status">
      <span className="row-wrap">
        <CloudOff size={18} aria-hidden="true" />
        <span>{message}</span>
      </span>
    </div>
  );
}

export function ForbiddenState({
  title = 'Access restricted',
  description = 'Your account role does not have permission to view this screen.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="state-box" role="alert">
      <ShieldAlert size={32} aria-hidden="true" color="#b91c1c" />
      <h2 style={{ margin: 0 }}>{title}</h2>
      <p className="text-muted" style={{ margin: 0 }}>
        {description}
      </p>
    </div>
  );
}

export function ConfigWarning() {
  return (
    <div className="auth-page">
      <div className="card stack">
        <h1>FarmWise setup needed</h1>
        <p>
          Add your Supabase project credentials to a <code>.env</code> file in the project root:
        </p>
        <pre
          style={{
            background: '#edf1e6',
            padding: '0.75rem',
            borderRadius: '8px',
            overflowX: 'auto',
            fontSize: '0.85rem',
          }}
        >
          {`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co\nVITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY`}
        </pre>
        <p className="text-muted" style={{ margin: 0 }}>
          Then run the SQL migration in <code>supabase/migrations/0001_initial_schema.sql</code> and deploy{' '}
          <code>supabase/functions/manage-users</code>.
        </p>
      </div>
    </div>
  );
}
