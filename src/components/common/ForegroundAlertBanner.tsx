import { X, BellRing, ArrowRight } from 'lucide-react';
import type { NotificationItem } from '../../domain/notifications.ts';

export default function ForegroundAlertBanner({
  alert,
  onDismiss,
  onOpen,
}: {
  alert: NotificationItem | null;
  onDismiss: () => void;
  onOpen: (item: NotificationItem) => void;
}) {
  if (!alert) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="liquid-glass"
      style={{
        position: 'fixed',
        top: 68,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 480,
        width: 'min(calc(100vw - 24px), 440px)',
        borderRadius: 18,
        padding: '12px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <BellRing size={20} color="var(--tc-teal-bright)" style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>{alert.title}</div>
        {alert.body && (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {alert.sensitive ? 'Private update — tap Open to view securely.' : alert.body}
          </div>
        )}
      </div>
      <button
        type="button"
        className="btn btn-primary"
        style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
        onClick={() => onOpen(alert)}
      >
        Open <ArrowRight size={13} />
      </button>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="btn-ghost"
        style={{ minWidth: 34, minHeight: 34, padding: 4, flexShrink: 0 }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
