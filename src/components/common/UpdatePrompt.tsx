import { useState, useEffect } from 'react';
import { Download, Sparkles, Clock, X, ShieldCheck, Wrench, CheckCircle2 } from 'lucide-react';
import { APP_VERSION, getCanonicalOrigin, isNativePlatform } from '../../domain/runtimeConfig.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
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
  const { t } = useI18n();
  const [manifest, setManifest] = useState<VersionManifest | null>(null);
  const [swWaiting, setSwWaiting] = useState<ServiceWorker | null>(null);
  const [showChanges, setShowChanges] = useState(false);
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
      aria-label={t('updateTitle')}
      className="liquid-glass"
      style={{
        position: 'fixed',
        top: 68,
        right: 16,
        zIndex: 450,
        width: 'min(calc(100vw - 32px), 400px)',
        borderRadius: 20,
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div className="flex justify-between items-start gap-2">
        <div>
          <span className="badge-active">{channel.kind.toUpperCase()}</span>
          <h3 style={{ margin: '6px 0 4px', fontSize: '1.1rem' }}>
            {t('updateTitle')}
          </h3>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {t('currentVersion')}: <strong>v{APP_VERSION}</strong> · {t('latestVersion')}: <strong>v{manifest?.version || APP_VERSION}</strong>
          </div>
          {manifest?.downloadSize && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: 2 }}>
              {t('downloadSize')}: {manifest.downloadSize}
            </div>
          )}
        </div>
        <button type="button" onClick={handleRemindLater} aria-label="Dismiss update" className="btn-ghost" style={{ minWidth: 40, minHeight: 40, padding: 6, borderRadius: 12 }}>
          <X size={18} />
        </button>
      </div>

      {manifest?.message && (
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-main)' }}>{manifest.message}</p>
      )}

      {showChanges && (
        <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 12, fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 260, overflowY: 'auto' }}>
          {(manifest?.whatsNew || []).length > 0 && (
            <div>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                <Sparkles size={13} color="var(--tc-teal-bright)" /> {t('whatsNew')}
              </strong>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {(manifest?.whatsNew || []).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          )}
          {(manifest?.improvements || []).length > 0 && (
            <div>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                <CheckCircle2 size={13} color="#4ade80" /> {t('improvements')}
              </strong>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {(manifest?.improvements || []).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          )}
          {(manifest?.bugFixes || []).length > 0 && (
            <div>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                <Wrench size={13} color="#fbbf24" /> {t('bugFixes')}
              </strong>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {(manifest?.bugFixes || []).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          )}
          {(manifest?.releaseNotes || []).map((note, i) => (
            <div key={i} style={{ color: 'var(--text-dim)', display: 'flex', gap: 6, marginTop: 2 }}>
              <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-primary" style={{ flex: 1, minHeight: 44, fontSize: '0.88rem' }} onClick={handleUpdateNow}>
          <Download size={15} /> {t('updateNow')}
        </button>
        <button type="button" className="btn btn-outline" style={{ minHeight: 44, fontSize: '0.84rem' }} onClick={() => setShowChanges((s) => !s)}>
          <Sparkles size={14} /> {t('viewChanges')}
        </button>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 44, fontSize: '0.84rem' }} onClick={handleRemindLater}>
          <Clock size={14} /> {t('remindLater')}
        </button>
      </div>
    </aside>
  );
}
