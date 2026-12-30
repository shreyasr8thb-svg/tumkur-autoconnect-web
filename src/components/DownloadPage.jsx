import { useEffect, useState } from 'react';
import { Download, Smartphone, ChevronLeft, ShieldAlert, CheckCircle2, Globe } from 'lucide-react';
import { ANDROID_PACKAGE_ID, APP_VERSION, getApkDownloadUrl } from '../domain/runtimeConfig.ts';
import BrandMark from './common/BrandMark.tsx';

export default function DownloadPage({ onBack }) {
  const [versionInfo, setVersionInfo] = useState(null);
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    fetch(`/version.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad_status'))))
      .then((data) => setVersionInfo(data))
      .catch(() => setFetchError(true));
  }, []);

  const downloadUrl = versionInfo?.downloadUrl || getApkDownloadUrl();
  const displayVersion = versionInfo?.version || APP_VERSION;
  const isDebugChannel = String(versionInfo?.signingStatus || '').includes('debug');

  const handleBack = () => {
    if (onBack) onBack();
    else window.location.href = '/';
  };

  return (
    <div className="screen" style={{ background: 'var(--bg-dark)', alignItems: 'center' }}>
      <div style={{ width: '100%', maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="flex items-center justify-between">
          <button type="button" onClick={handleBack} className="btn-outline-sm">
            <ChevronLeft size={18} /> Back
          </button>
          <BrandMark size={30} />
        </div>

        <div className="surface-card flex-col gap-3">
          <span className="badge-active" style={{ alignSelf: 'flex-start' }}>Version {displayVersion}</span>
          <h1 style={{ fontSize: 'clamp(1.6rem, 4vw, 2.3rem)', margin: 0 }}>
            Get Tumkur Connect on Mobile
          </h1>
          <p style={{ margin: 0, maxWidth: 620 }}>
            Install the Android package (<code>{ANDROID_PACKAGE_ID}</code>) or add the web app (PWA) to your home screen on Android and iPhone.
          </p>

          {isDebugChannel && (
            <div className="info-box" style={{ borderColor: 'rgba(217,119,6,0.5)', background: 'var(--tc-amber-soft)' }}>
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>Release signing status:</strong> Automated CI currently emits debug APK artifacts only. A production-signed APK / AAB requires protected release keystore secrets before public store distribution.
              </span>
            </div>
          )}

          {fetchError && (
            <div className="error-box">Could not load live <code>/version.json</code> metadata. Showing built-in version {APP_VERSION}.</div>
          )}

          <div className="flex gap-2 flex-wrap">
            <a href={downloadUrl} target="_blank" rel="noreferrer" className="btn btn-primary">
              <Download size={18} /> Open Android Releases
            </a>
            <a href="/" className="btn btn-outline">
              <Globe size={18} /> Continue in Web App (PWA)
            </a>
          </div>
        </div>

        <div className="grid-2">
          <div className="surface-card flex-col gap-2">
            <div className="flex items-center gap-2"><Smartphone size={20} color="var(--tc-teal-bright)" /><h3 style={{ margin: 0 }}>Android</h3></div>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              Keep package ID <code>{ANDROID_PACKAGE_ID}</code> intact for updates. Debug builds signed with a different key cannot overwrite a production-signed install — back up account sign-in credentials before switching signing channels.
            </p>
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <CheckCircle2 size={14} color="#4ade80" /> Android 7.0+ (minSdk 24)
            </div>
          </div>

          <div className="surface-card flex-col gap-2">
            <div className="flex items-center gap-2"><Globe size={20} color="var(--tc-teal-bright)" /><h3 style={{ margin: 0 }}>iPhone (Web / PWA)</h3></div>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              There is no native iOS App Store build yet. On iPhone Safari, tap <strong>Share → Add to Home Screen</strong> to install the full-screen Tumkur Connect web app with offline shell support.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
