import { useSaveStatus } from '../store/pageRegistry';

/**
 * Honest ink save state. "Saved" only after the IndexedDB transaction for the latest edit
 * completed; errors keep the ink on screen and offer Retry.
 */
export function SaveStatusIndicator({ compact = false }: { compact?: boolean }) {
  const s = useSaveStatus();
  if (s.status === 'error') {
    return (
      <div className="ink-save ink-save--error" role="alert">
        <span className="ink-save-text">{compact ? 'Not saved' : s.message}</span>
        <button type="button" className="ink-btn ink-btn--text" onClick={s.retry}>
          Retry
        </button>
      </div>
    );
  }
  const label = s.status === 'saving' ? 'Saving…' : s.status === 'saved' ? 'Saved' : '';
  return (
    <div className={`ink-save ink-save--${s.status}`} role="status" aria-live="polite">
      <span className="ink-save-text">{label}</span>
    </div>
  );
}
