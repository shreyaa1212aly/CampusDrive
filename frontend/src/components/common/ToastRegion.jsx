import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext.jsx';

function resolveToastFields(toast) {
  if (!toast) return { id: '', type: 'info', title: '', message: '' };
  const nested = toast.message && typeof toast.message === 'object' ? toast.message : null;
  const type = nested?.type || toast.type || toast.variant || 'info';
  const title = nested?.title || toast.title || '';
  const message =
    nested?.message ||
    nested?.description ||
    (typeof toast.message === 'string' ? toast.message : '') ||
    toast.description ||
    toast.text ||
    '';
  return { id: toast.id, type, title, message };
}

function ToastIcon({ type }) {
  switch (type) {
    case 'success':
      return <CheckCircle2 size={18} style={{ color: 'var(--accent-emerald)', flexShrink: 0 }} aria-hidden="true" />;
    case 'error':
      return <AlertCircle size={18} style={{ color: 'var(--accent-rose)', flexShrink: 0 }} aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={18} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} aria-hidden="true" />;
    default:
      return <Info size={18} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} aria-hidden="true" />;
  }
}

export default function ToastRegion() {
  const { toasts = [], dismissToast } = useToast();

  return (
    <div
      className="toast-region"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {toasts.map((rawToast) => {
        const { id, type, title, message } = resolveToastFields(rawToast);
        return (
          <div key={id} className={`toast-item toast-${type}`} role="status">
            <ToastIcon type={type} />
            <div style={{ flex: 1, minWidth: 0 }}>
              {title && (
                <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: message ? '0.15rem' : 0 }}>
                  {title}
                </div>
              )}
              {message && (
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.835rem', overflowWrap: 'anywhere' }}>
                  {message}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: '30px', padding: '0.25rem' }}
              onClick={() => dismissToast?.(id)}
              aria-label="Dismiss notification"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
