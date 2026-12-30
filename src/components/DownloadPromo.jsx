import { Download, Smartphone, CheckCircle2 } from 'lucide-react';
import { APP_VERSION } from '../domain/runtimeConfig.ts';

export default function DownloadPromo() {
  return (
    <div className="surface-card flex-col gap-3">
      <div className="flex justify-between items-center">
        <strong style={{ fontSize: '1rem' }}>Tumkur Connect Mobile</strong>
        <span className="badge-gray">v{APP_VERSION}</span>
      </div>
      <p style={{ margin: 0, fontSize: '0.85rem' }}>
        View Android release status, package compatibility, and iPhone Safari PWA installation instructions.
      </p>
      <a href="/download" className="btn btn-primary w-100">
        <Download size={16} /> View Download Page
      </a>
      <div className="flex justify-between text-xs" style={{ color: 'var(--text-dim)' }}>
        <span className="flex items-center gap-1"><CheckCircle2 size={12} color="#4ade80" /> Same account</span>
        <span className="flex items-center gap-1"><Smartphone size={12} color="#4ade80" /> Android 7+ / PWA</span>
      </div>
    </div>
  );
}
