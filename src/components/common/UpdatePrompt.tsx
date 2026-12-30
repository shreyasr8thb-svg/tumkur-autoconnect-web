import { useState, useEffect } from 'react';
import { Download, Sparkles, Clock, X, ShieldCheck } from 'lucide-react';
import { APP_VERSION, getCanonicalOrigin, isNativePlatform } from '../../domain/runtimeConfig.ts';
import {
  isUpdateAvailable,
  shouldDeferUpdatePrompt,
  resolvePreferredUpdateChannel,
  type VersionManifest,
} from '../../domain/updates.ts';

const REMIND_STORAGE_KEY = 'tc-update-remind-until';

export default function UpdatePrompt({
  hasActiveTrip = false,
  hasPendingPayment = false,
}: {
  hasActiveTrip?: boolean;
  hasPendingPayment?: boolean;
}) {
  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [swWaiting, setSwWaiting] = useState<ServiceWorker | null>(null);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    const base = isNativePlatform() ? getCanonicalOrigin() : '';
    fetch(`${base}/version.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: VersionManifest | null) => {
        if (active && data) setManifest(data);
      })
      .catch(() => {});

    // Detect waiting PWA service worker update cleanly without force-reloading
    if (!isNativePlatform() && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration('/').then((reg) => {
        if (!reg) return;
        if (reg.waiting && active) setSwWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller && active) {
              setSwWaiting(nw);
            }
          });
        });
      }).catch(() => {});
    }

    return () => { active = false; };
  }, []);

  const remindUntilMs = (() => {
    try {
      const v = localStorage.getItem(REMIND_STORAGE_KEY);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  })();

  const remoteUpdate = isUpdateAvailable(APP_VERSION, manifest);
  const hasUpdate = remoteUpdate || Boolean(swWaiting);
  const deferCheck = shouldDeferUpdatePrompt({
    hasActiveTrip,
    hasPendingPayment,
    remindUntilMs,
  });

  if (!hasUpdate || deferCheck.defer || dismissed) return null;

  const channel = resolvePreferredUpdateChannel({
    isNativeAndroid: isNativePlatform(),
    manifest: manifest || { version: APP_VERSION },
  });

  const handleUpdateNow = () => {
    if (swWaiting && !isNativePlatform()) {
      swWaiting.postMessage({ type: 'SKIP_WAITING' });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        window.location.reload();
      }, { once: true });
      return;
    }
    if (channel.url) {
      window.open(channel.url, isNativePlatform() ? '_system' : '_blank');
    }
  };

  const handleRemindLater = () => {
    try {
      localStorage.setItem(REMIND_STORAGE_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    } catch {
      // ignore storage failure
    }
    setDismissed(true);
  };

  return (
    <aside
      aria-label="Application update available"
      className="liquid-glass"
      style={{
        position: 'fixed',
        top: 68,
        right: 16,
        zIndex: 450,
        width: 'min(calc(100vw - 32px), 380px)',
        borderRadius: 18,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div className="flex justify-between items-start gap-2">
        <div>
          <span className="badge-active">Update Ready</span>
          <h3 style={{ margin: '6px 0 2px', fontSize: '1rem' }}>
            v{APP_VERSION} → v{manifest?.version || APP_VERSION}
          </h3>
          {manifest?.downloadSize && (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
              Size: {manifest.downloadSize}
            </div>
          )}
        </div>
        <button type="button" onClick={handleRemindLater} aria-label="Dismiss update" className="btn-ghost" style={{ minWidth: 36, minHeight: 36, padding: 4 }}>
          <X size={16} />
        </button>
      </div>

      {manifest?.message && (
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-main)' }}>{manifest.message}</p>
      )}

      {showWhatsNew && (
        <div style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 10, fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong>What’s new</strong>
          <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {(manifest?.whatsNew || []).map((item, i) => <li key={i}>{item}</li>)}
          </ul>
          {(manifest?.releaseNotes || []).map((note, i) => (
            <div key={i} style={{ color: 'var(--text-dim)', display: 'flex', gap: 6, marginTop: 4 }}>
              <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-primary" style={{ flex: 1, minHeight: 40, fontSize: '0.85rem' }} onClick={handleUpdateNow}>
          <Download size={15} /> {channel.actionLabel}
        </button>
        <button type="button" className="btn btn-outline" style={{ minHeight: 40, fontSize: '0.82rem' }} onClick={() => setShowWhatsNew((s) => !s)}>
          <Sparkles size={14} /> What’s new
        </button>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 40, fontSize: '0.82rem' }} onClick={handleRemindLater}>
          <Clock size={14} /> Remind me later
        </button>
      </div>
    </aside>
  );
}
