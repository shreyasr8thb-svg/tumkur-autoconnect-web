import {
  AlertTriangle, Inbox, WifiOff, Lock, Clock, RefreshCw, ShieldAlert,
} from 'lucide-react';
import { SkeletonCard } from './Skeleton.tsx';

export type StateKind =
  | 'loading'
  | 'empty'
  | 'offline'
  | 'error'
  | 'permission_denied'
  | 'session_expired'
  | 'stale';

interface StateViewProps {
  kind: StateKind;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

const DEFAULTS: Record<StateKind, { title: string; description: string }> = {
  loading: {
    title: 'Loading…',
    description: 'Fetching verified records.',
  },
  empty: {
    title: 'No records yet',
    description: 'Records will appear here once created or confirmed.',
  },
  offline: {
    title: 'You are offline',
    description: 'Reconnect to refresh live records or submit changes safely.',
  },
  error: {
    title: 'Could not load this view',
    description: 'Please retry. Existing server records remain untouched.',
  },
  permission_denied: {
    title: 'Access restricted',
    description: 'Your current portal role or company scope does not authorize this action.',
  },
  session_expired: {
    title: 'Session expired',
    description: 'Please sign in again to continue securely.',
  },
  stale: {
    title: 'Showing cached information',
    description: 'Data may be outdated — refresh when connected.',
  },
};

export default function StateView({
  kind,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: StateViewProps) {
  if (kind === 'loading') {
    return <SkeletonCard lines={compact ? 2 : 3} />;
  }

  const meta = DEFAULTS[kind];
  const Icon =
    kind === 'offline' ? WifiOff :
    kind === 'error' ? AlertTriangle :
    kind === 'permission_denied' ? Lock :
    kind === 'session_expired' ? ShieldAlert :
    kind === 'stale' ? Clock :
    Inbox;

  const iconColor =
    kind === 'error' || kind === 'session_expired' ? 'var(--tc-red)' :
    kind === 'offline' || kind === 'stale' || kind === 'permission_denied' ? 'var(--tc-amber)' :
    'var(--tc-teal-bright)';

  return (
    <div
      className="surface-card flex-col items-center text-center gap-2"
      role={kind === 'error' ? 'alert' : 'status'}
      style={{ padding: compact ? '18px 14px' : '28px 20px' }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 14,
          background: 'var(--bg-dark)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: iconColor,
        }}
      >
        <Icon size={22} />
      </div>
      <strong style={{ fontSize: compact ? '0.95rem' : '1.05rem', color: 'var(--text-main)' }}>
        {title || meta.title}
      </strong>
      <p style={{ margin: 0, fontSize: '0.86rem', maxWidth: 420 }}>
        {description || meta.description}
      </p>
      {actionLabel && onAction && (
        <button type="button" className="btn btn-outline mt-1" onClick={onAction}>
          <RefreshCw size={15} /> {actionLabel}
        </button>
      )}
    </div>
  );
}

export function DataSourceBadge({
  source,
}: {
  source: 'verified' | 'pending' | 'estimated' | 'unavailable' | 'demo';
}) {
  const map: Record<typeof source, { cls: string; label: string }> = {
    verified: { cls: 'badge-green', label: 'Verified' },
    pending: { cls: 'badge-warning', label: 'Pending' },
    estimated: { cls: 'badge-blue', label: 'Estimated' },
    unavailable: { cls: 'badge-gray', label: 'Unavailable' },
    demo: { cls: 'badge-warning', label: 'Demo Fixture' },
  };
  const info = map[source];
  return <span className={info.cls}>{info.label}</span>;
}
