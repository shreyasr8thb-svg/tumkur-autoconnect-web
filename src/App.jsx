import React, { Suspense, lazy, useState, useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { auth } from './firebase';
import { ThemeProvider } from './context/ThemeContext';
import { UserProvider, useUser } from './context/UserContext';
import { DemoProvider, useDemo } from './context/DemoContext.tsx';
import { useI18n } from './i18n/I18nContext.tsx';
import { APP_VERSION, getCanonicalOrigin, isNativePlatform } from './domain/runtimeConfig.ts';
import Splash from './components/Splash';
import Login from './components/Login';
import ProfileCreation from './components/ProfileCreation';
import NativeLoginFallback from './components/NativeLoginFallback';
import DownloadPage from './components/DownloadPage';

// Lazy-loaded portals for fast initial load & clean code splitting
const WorkerDashboard = lazy(() => import('./components/WorkerDashboard'));
const JobFinderDashboard = lazy(() => import('./components/JobFinderDashboard'));
const DriverDashboard = lazy(() => import('./components/DriverDashboard'));
const HRDashboard = lazy(() => import('./components/HRDashboard'));
const SOSAlert = lazy(() => import('./components/SOSAlert'));

function AppContent() {
  const {
    user,
    profile,
    activeRole,
    loading,
    profileError,
    needsProfileCreation,
    roleRecoveryNeeded,
    retryProfileLoad,
    updateProfile,
    toast,
    signOut,
  } = useUser();
  const { active: demoActive, demoRole } = useDemo();
  const { t } = useI18n();

  const [showCreate, setShowCreate] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [recoveryRole, setRecoveryRole] = useState('worker');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  // Clean stray hash fragments without disrupting history state
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, []);

  // Native back button & OAuth deep-link return handling
  useEffect(() => {
    let backListener;
    if (isNativePlatform()) {
      backListener = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
        if (sosOpen) {
          setSosOpen(false);
          return;
        }
        if (showCreate) {
          setShowCreate(false);
          return;
        }
        if (canGoBack) {
          window.history.back();
        } else {
          CapacitorApp.exitApp();
        }
      });
    }

    const linkListener = CapacitorApp.addListener('appUrlOpen', async (data) => {
      if (data?.url?.includes('tumkuruconnect://login')) {
        try {
          const url = new URL(data.url);
          const idToken = url.searchParams.get('idToken');
          if (idToken) {
            await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
          }
        } catch {
          // Deep link auth failed; user remains on login screen
        }
      }
    });

    return () => {
      linkListener.then((l) => l.remove()).catch(() => {});
      if (backListener) backListener.then((l) => l.remove()).catch(() => {});
    };
  }, [showCreate, sosOpen]);

  // Native update check (uses canonical origin & real version; never forces reload)
  useEffect(() => {
    if (!isNativePlatform()) return undefined;
    const checkUpdate = async () => {
      try {
        const res = await fetch(`${getCanonicalOrigin()}/version.json?t=${Date.now()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.version && data.version !== APP_VERSION) {
          try {
            await LocalNotifications.requestPermissions();
            await LocalNotifications.schedule({
              notifications: [
                {
                  id: 1001,
                  title: 'Tumkur Connect update available',
                  body: `Version ${data.version} is ready on the download page.`,
                  schedule: { at: new Date(Date.now() + 2000) },
                },
              ],
            });
          } catch {
            // notification permission declined
          }
        }
      } catch {
        // offline or unreachable
      }
    };
    checkUpdate();
    return undefined;
  }, []);

  // Dedicated standalone routes preserved for SPA & Android fallback
  if (pathname === '/native-login') return <NativeLoginFallback />;
  if (pathname === '/download' || pathname === '/download/') return <DownloadPage />;

  // Isolated resettable demo mode (no Firebase auth required, explicitly flagged DEMO MODE)
  if (demoActive) {
    return (
      <div className="app-shell">
        <Suspense fallback={<Splash message="Opening isolated demo workspace…" />}>
          {demoRole === 'hr' && <HRDashboard onSOS={() => setSosOpen(true)} />}
          {demoRole === 'worker' && <WorkerDashboard onSOS={() => setSosOpen(true)} />}
          {demoRole === 'driver' && <DriverDashboard onSOS={() => setSosOpen(true)} />}
          {demoRole === 'jobfinder' && <JobFinderDashboard onSOS={() => setSosOpen(true)} />}
          {sosOpen && <SOSAlert onCancel={() => setSosOpen(false)} />}
        </Suspense>
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    );
  }

  // Readiness-driven startup (no fixed artificial splash delay!)
  if (loading) {
    return (
      <div className="app-shell">
        <Splash message={t('loadingAccount')} />
      </div>
    );
  }

  // Retryable profile load failure — NEVER synthesizes a replacement profile
  if (user && profileError) {
    return (
      <div className="app-shell">
        <div className="screen items-center justify-center" style={{ textAlign: 'center', gap: 16 }}>
          <div className="surface-card flex-col items-center gap-3" style={{ maxWidth: 420 }}>
            <AlertTriangle size={36} color="var(--danger)" />
            <h2 style={{ margin: 0 }}>{t('accountLoadError')}</h2>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>{profileError}</p>
            <div className="flex gap-2 w-100 mt-2">
              <button type="button" className="btn btn-primary flex-1" onClick={retryProfileLoad}>
                <RefreshCw size={16} /> {t('retry')}
              </button>
              <button type="button" className="btn btn-outline flex-1" onClick={signOut}>
                {t('signOut')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="app-shell">
        {showCreate ? (
          <ProfileCreation onCancel={() => setShowCreate(false)} />
        ) : (
          <Login onCreateProfile={() => setShowCreate(true)} />
        )}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    );
  }

  if (needsProfileCreation || (profile && !profile.profileComplete)) {
    return (
      <div className="app-shell">
        <ProfileCreation isCompleting onCancel={signOut} />
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    );
  }

  if (roleRecoveryNeeded || !activeRole) {
    const confirmRecovery = async () => {
      setRecoveryBusy(true);
      try {
        await updateProfile({ role: recoveryRole });
      } finally {
        setRecoveryBusy(false);
      }
    };
    return (
      <div className="app-shell">
        <div className="screen items-center justify-center">
          <div className="surface-card flex-col gap-3" style={{ maxWidth: 420, width: '100%' }}>
            <h2 style={{ margin: 0 }}>{t('unknownRoleTitle')}</h2>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>{t('unknownRoleBody')}</p>
            <select className="input-field" value={recoveryRole} onChange={(e) => setRecoveryRole(e.target.value)}>
              <option value="worker">Worker</option>
              <option value="jobfinder">Job Seeker</option>
              <option value="driver">Cab / Auto Driver</option>
              <option value="hr">HR / Employer</option>
            </select>
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary flex-1" onClick={confirmRecovery} disabled={recoveryBusy}>
                {recoveryBusy ? 'Saving…' : 'Confirm Portal'}
              </button>
              <button type="button" className="btn btn-outline flex-1" onClick={signOut}>
                {t('signOut')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Suspense fallback={<Splash message="Loading portal…" />}>
        {activeRole === 'jobfinder' && <JobFinderDashboard onSOS={() => setSosOpen(true)} />}
        {activeRole === 'driver' && <DriverDashboard onSOS={() => setSosOpen(true)} />}
        {activeRole === 'hr' && <HRDashboard onSOS={() => setSosOpen(true)} />}
        {activeRole === 'worker' && <WorkerDashboard onSOS={() => setSosOpen(true)} />}
        {sosOpen && <SOSAlert onCancel={() => setSosOpen(false)} />}
      </Suspense>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Intentionally omit raw error/stack dumps from UI & public logs
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100dvh', background: '#0a1628', color: '#f5f7fa', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', gap: 16 }}>
          <h2 style={{ color: '#f87171', margin: 0 }}>Tumkur Connect could not load this view</h2>
          <p style={{ color: '#b8c5d6', maxWidth: 380, margin: 0 }}>
            Something unexpected happened. Reload the app to resume safely — your server records are untouched.
          </p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: '10px 24px', background: '#00796B', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 700, cursor: 'pointer' }}>
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <DemoProvider>
          <UserProvider>
            <AppContent />
          </UserProvider>
        </DemoProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
