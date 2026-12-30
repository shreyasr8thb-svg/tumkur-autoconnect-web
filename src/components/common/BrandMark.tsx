import emblem from '../../assets/tc-emblem.png';

export default function BrandMark({ size = 34, showText = true, subtitle }: { size?: number; showText?: boolean; subtitle?: string }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: Math.max(8, Math.round(size * 0.24)),
          background: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: Math.max(2, Math.round(size * 0.08)),
          boxShadow: '0 2px 8px rgba(16, 36, 62, 0.18)',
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
