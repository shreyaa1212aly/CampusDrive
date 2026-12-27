import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'Confirm action',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleCancel(event) {
    event.preventDefault();
    if (!loading) {
      onCancel?.();
    }
  }

  function handleClose() {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="glass-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <div className="glass-dialog-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '11px',
              display: 'grid',
              placeItems: 'center',
              background: tone === 'danger' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(56, 189, 248, 0.16)',
              border: `1px solid ${tone === 'danger' ? 'rgba(251, 113, 133, 0.42)' : 'rgba(56, 189, 248, 0.36)'}`,
              color: tone === 'danger' ? '#fda4af' : 'var(--accent-cyan)',
              flexShrink: 0
            }}
          >
            <AlertTriangle size={18} aria-hidden="true" />
          </div>
          <h1 id={titleId} style={{ fontSize: '1.125rem', fontWeight: 700 }}>
            {title}
          </h1>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onCancel}
          disabled={loading}
          aria-label="Close dialog"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {description && (
        <div className="glass-dialog-body">
          <p id={descId} style={{ color: 'var(--text-secondary)', fontSize: '0.925rem' }}>
            {description}
          </p>
        </div>
      )}

      <div className="glass-dialog-footer">
        <button
          type="button"
          className="btn btn-secondary"
          autoFocus
          disabled={loading}
          onClick={onCancel}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          disabled={loading}
          onClick={onConfirm}
        >
          {loading ? 'Processing…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
