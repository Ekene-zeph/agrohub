import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { reportTaskProblem } from '../lib/syncEngine';

interface ProblemReportFormProps {
  userId: string;
  task: { id: string; title: string; field_id: string; crop_cycle_id: string | null };
  onCancel: () => void;
  onReported: (result: { queued: boolean; logId: string; note: string; happenedAt: string }) => void;
}

/**
 * Inline "What's wrong?" form shown when a worker reports a problem on a task,
 * so the owner always gets a reason, not just a red badge.
 */
export function ProblemReportForm({ userId, task, onCancel, onReported }: ProblemReportFormProps) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = `problem-note-${task.id}`;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) {
      setError('Describe the problem so the owner knows what to do.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await reportTaskProblem({ userId, task, note });
    setSaving(false);
    if (res.error || !res.logId) {
      setError(res.error ?? 'Could not send the problem report.');
      return;
    }
    onReported({ queued: res.queued, logId: res.logId, note: note.trim(), happenedAt: res.happenedAt });
  };

  return (
    <form className="form-stack problem-form" onSubmit={handleSubmit} aria-label={`Report a problem with ${task.title}`}>
      <div className="form-group">
        <label htmlFor={inputId}>What&apos;s wrong?</label>
        <textarea
          id={inputId}
          ref={inputRef}
          rows={3}
          placeholder="e.g. Drip line broken on row 3, no water reaching plants"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onCancel();
          }}
        />
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="row-wrap">
        <button type="submit" className="btn btn-warning btn-sm" disabled={saving}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{saving ? 'Sending…' : 'Send problem'}</span>
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}
