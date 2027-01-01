import emblem from '../../assets/tc-emblem.png';

export default function BrandMark({
  size = 34,
  showText = true,
  subtitle,
  animated = false,
}: {
  size?: number;
  showText?: boolean;
  subtitle?: string;
  animated?: boolean;
}) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <div
        className={animated ? 'tc-logo-animated' : undefined}
        style={{
          width: size,
          height: size,
          borderRadius: Math.max(8, Math.round(size * 0.24)),
          background: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: Math.max(2, Math.round(size * 0.08)),
          boxShadow: '0 2px 10px rgba(7, 20, 38, 0.2)',
          flexShrink: 0,
        }}
      >
        <img
          src={emblem}
          alt="Tumkur Connect gear emblem"
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
      {showText && (
        <div style={{ lineHeight: 1.15 }}>
          <div style={{ fontWeight: 800, fontSize: size >= 44 ? '1.25rem' : '1rem', letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
            Tumkur Connect
          </div>
          {subtitle && (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontWeight: 500 }}>{subtitle}</div>
          )}
        </div>
      )}
    </div>
  );
}
