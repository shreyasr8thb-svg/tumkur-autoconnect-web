import BrandMark from './common/BrandMark.tsx';

export default function Splash({ message = 'Checking your account and portal access…' }) {
  return (
    <div
      className="screen flex-col items-center justify-center"
      style={{ background: 'var(--bg-dark)', gap: 20, textAlign: 'center' }}
      role="status"
      aria-live="polite"
    >
      <BrandMark size={64} subtitle="Tumakuru Workforce & Commute" />
      <div className="spinner" aria-hidden="true" />
      <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)', maxWidth: 320 }}>
        {message}
      </p>
    </div>
  );
}
