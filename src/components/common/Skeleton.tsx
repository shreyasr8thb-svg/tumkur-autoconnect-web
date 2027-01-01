export function SkeletonLine({ width = '100%', height = 14, radius = 8 }: { width?: string | number; height?: number; radius?: number }) {
  return <div className="skeleton" style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="surface-card flex-col gap-2" role="status" aria-label="Loading content">
      <SkeletonLine width="35%" height={12} />
      <SkeletonLine width="70%" height={20} />
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonLine key={i} width={i === lines - 1 ? '58%' : '96%'} height={13} />
      ))}
    </div>
  );
}

export function SkeletonKpiGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="kpi-grid" role="status" aria-label="Loading summary metrics">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="surface-card flex-col gap-2" style={{ padding: 14 }}>
          <SkeletonLine width="55%" height={11} />
          <SkeletonLine width="42%" height={26} />
          <SkeletonLine width="72%" height={11} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 4 }: { rows?: number }) {
  return (
    <div className="surface-card flex-col gap-3" role="status" aria-label="Loading table">
      <SkeletonLine width="40%" height={18} />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3 items-center">
          <SkeletonLine width="28%" height={14} />
          <SkeletonLine width="18%" height={14} />
          <SkeletonLine width="14%" height={14} />
          <SkeletonLine width="22%" height={14} />
        </div>
      ))}
    </div>
  );
}
