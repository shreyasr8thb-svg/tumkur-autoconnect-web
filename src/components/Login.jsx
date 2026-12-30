import { useState, useRef } from 'react';
import {
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  sendPasswordResetEmail,
  RecaptchaVerifier,
  signInWithPhoneNumber,
} from 'firebase/auth';
import { Eye, EyeOff, Phone, Smartphone, PlayCircle } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { auth } from '../firebase';
import { useUser } from '../context/UserContext';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useDemo } from '../context/DemoContext.tsx';
import { sendSecurityEmail } from '../utils/email';
import { getCanonicalOrigin, getGoogleWebClientId, isDemoModeAllowed, isNativePlatform } from '../domain/runtimeConfig.ts';
import BrandMark from './common/BrandMark.tsx';
import LanguageSwitcher from './common/LanguageSwitcher.tsx';
import ThemeToggle from './ThemeToggle.jsx';

function ShiftRouteIllustration() {
  return (
    <svg viewBox="0 0 420 260" role="img" aria-label="Tumakuru shift route ending at a factory gate" style={{ width: '100%', maxWidth: 420, height: 'auto' }}>
      <defs>
        <linearGradient id="routeGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      {/* Subtle coordinate grid */}
      <g stroke="rgba(255,255,255,0.06)" strokeWidth="1">
        {[40, 80, 120, 160, 200].map((y) => <line key={y} x1="20" y1={y} x2="400" y2={y} />)}
        {[60, 120, 180, 240, 300, 360].map((x) => <line key={x} x1={x} y1="20" x2={x} y2="230" />)}
      </g>
      {/* Shift route path */}
      <path d="M 48 196 C 110 196, 130 120, 205 128 C 275 136, 285 76, 348 82" fill="none" stroke="url(#routeGrad)" strokeWidth="4" strokeDasharray="8 6" strokeLinecap="round" />
      {/* Pickup stop */}
      <circle cx="48" cy="196" r="10" fill="#00796B" stroke="#F5F7FA" strokeWidth="3" />
      <text x="48" y="224" textAnchor="middle" fill="#b8c5d6" fontSize="11" fontWeight="600">Tumakuru · 05:15 AM</text>
      {/* Corridor waypoint */}
      <circle cx="205" cy="128" r="7" fill="#10243E" stroke="#14b8a6" strokeWidth="3" />
      <text x="205" y="152" textAnchor="middle" fill="#b8c5d6" fontSize="11">Sira Rd · NH-48</text>
      {/* Factory Gate */}
      <rect x="330" y="54" width="60" height="52" rx="10" fill="#152b4a" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <path d="M 342 94 V 74 L 355 82 V 74 L 368 82 V 74 H 378 V 94 Z" fill="#D92D20" />
      <text x="360" y="128" textAnchor="middle" fill="#F5F7FA" fontSize="11" fontWeight="700">Gate 2 · 05:50 AM</text>
      <text x="360" y="144" textAnchor="middle" fill="#14b8a6" fontSize="10">06:00 AM CNC Shift</text>
    </svg>
  );
}

export default function Login({ onCreateProfile }) {
  const { showToast } = useUser();
  const { t } = useI18n();
  const { enterDemo } = useDemo();

  const [mode, setMode] = useState('email'); // email | phone
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('+91');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [gLoading, setGLoading] = useState(false);
  const recaptchaRef = useRef(null);

  const handleEmailSignIn = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      sendSecurityEmail('signin', { name: cred.user.displayName }).catch(() => {});
      showToast('Signed in');
    } catch (err) {
      const c = err?.code || '';
      if (c === 'auth/user-not-found' || c === 'auth/invalid-credential') {
        setError('Email or password did not match an account. Try Create Profile or Forgot password.');
      } else if (c === 'auth/too-many-requests') {
        setError('Too many attempts. Please wait a minute and retry.');
      } else {
        setError(err?.message || 'Sign in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Enter your email address first, then click Forgot password.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo(t('resetSent'));
    } catch (err) {
      setError(err?.message || 'Could not send reset email.');
    }
  };

  const handleGoogleSignIn = async () => {
    setGLoading(true);
    setError('');
    setInfo('');

    if (isNativePlatform()) {
      try {
        const plugin = Capacitor.Plugins?.FirebaseAuthentication;
        if (!plugin) throw new Error('Native Google Sign-In plugin is unavailable.');
        const result = await plugin.signInWithGoogle({ clientId: getGoogleWebClientId() });
        const idToken = result?.credential?.idToken;
        if (!idToken) throw new Error('Google did not return an ID token.');
        const cred = await signInWithCredential(
          auth,
          GoogleAuthProvider.credential(idToken, result?.credential?.accessToken ?? null),
        );
        sendSecurityEmail('signin', { name: cred.user.displayName }).catch(() => {});
        showToast('Signed in');
      } catch (err) {
        const msg = String(err?.message || err);
        if (msg.includes('12501') || msg.toLowerCase().includes('cancel')) {
          // User dismissed sheet
        } else if (msg.includes('10:') || msg.includes('error code: 10')) {
          setInfo('Opening secure browser fallback for Google sign-in…');
          try {
            const { Browser } = await import('@capacitor/browser');
            await Browser.open({ url: `${getCanonicalOrigin()}/native-login` });
          } catch {
            setError('Could not open browser fallback. Please use Email or Phone OTP.');
          }
        } else {
          setError(`Google sign-in unavailable (${msg}). Check signing SHA-1 or use Email login.`);
        }
      } finally {
        setGLoading(false);
      }
      return;
    }

    const provider = new GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      sendSecurityEmail('signin', { name: cred.user.displayName }).catch(() => {});
      showToast('Signed in');
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        if (err?.code === 'auth/unauthorized-domain') {
          setError(`Authorize ${window.location.hostname} under Firebase Authentication > Settings > Authorized domains.`);
        } else {
          setError(err?.message || 'Google sign-in failed.');
        }
      }
    } finally {
      setGLoading(false);
    }
  };

  const handleSendPhoneOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const normalized = phone.trim().replace(/\s+/g, '');
    if (!/^\+[1-9]\d{8,14}$/.test(normalized)) {
      setError('Enter a valid mobile number with country code (e.g. +919876543210).');
      return;
    }
    setLoading(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'tc-recaptcha-container', { size: 'invisible' });
      }
      const conf = await signInWithPhoneNumber(auth, normalized, recaptchaRef.current);
      setConfirmation(conf);
      setInfo(`Verification code sent to ${normalized}.`);
    } catch (err) {
      setError(err?.message || 'Phone OTP is unavailable until Firebase Phone Auth is enabled for this domain.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPhoneOtp = async (e) => {
    e.preventDefault();
    if (!confirmation || otp.length < 6) return;
    setLoading(true);
    setError('');
    try {
      await confirmation.confirm(otp.trim());
      showToast('Phone verified & signed in');
    } catch {
      setError('Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      {/* Desktop understated illustration panel */}
      <aside className="login-illustration-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <BrandMark size={40} subtitle="Tumakuru Industrial Network" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h1 style={{ fontSize: '2.2rem', lineHeight: 1.15, color: '#F5F7FA', maxWidth: 440 }}>
            From morning pickup to factory gate — one Tumakuru platform.
          </h1>
          <p style={{ color: '#b8c5d6', maxWidth: 420, fontSize: '0.98rem' }}>
            Four dedicated portals for HR / Employer, Worker, Cab / Auto Driver, and Job Seeker. One identity, multilingual access, and transparent shift transport.
          </p>
          <ShiftRouteIllustration />
        </div>
        <div style={{ fontSize: '0.78rem', color: '#8a9cb3' }}>
          Tumkur Connect · Built for Tumakuru auto-component factories &amp; MSMEs
        </div>
      </aside>

      {/* Compact ~420px sign-in form panel */}
      <main className="login-form-panel">
        <div style={{ width: '100%', maxWidth: 420, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div className="mobile-only"><BrandMark size={34} /></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            <LanguageSwitcher compact />
            <ThemeToggle compact />
          </div>
        </div>

        <div className="login-card">
          <div style={{ marginBottom: 18 }}>
            <h2 style={{ fontSize: '1.4rem', marginBottom: 4 }}>{t('welcomeBack')}</h2>
            <p style={{ fontSize: '0.88rem', margin: 0 }}>{t('signInSubtitle')}</p>
          </div>

          {error && <div className="error-box mb-3" role="alert">{error}</div>}
          {info && <div className="info-box mb-3" role="status">{info}</div>}

          {/* Primary Google Sign-in */}
          <button type="button" onClick={handleGoogleSignIn} disabled={gLoading} className="btn btn-google w-100 mb-3">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            {gLoading ? 'Opening Google…' : t('signInWithGoogle')}
          </button>

          <div className="divider-line mb-3"><span>OR</span></div>

          {/* Switch Email / Phone OTP */}
          <div className="tab-bar mb-3">
            <button type="button" className={`tab-btn ${mode === 'email' ? 'active' : ''}`} onClick={() => setMode('email')}>
              Email
            </button>
            <button type="button" className={`tab-btn ${mode === 'phone' ? 'active' : ''}`} onClick={() => setMode('phone')}>
              <Phone size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} /> Phone OTP
            </button>
          </div>

          {mode === 'email' ? (
            <form onSubmit={handleEmailSignIn} className="flex-col gap-2">
              <div className="input-group mb-0">
                <label className="input-label" htmlFor="tc-email">{t('emailLabel')}</label>
                <input
                  id="tc-email"
                  type="email"
                  autoComplete="email"
                  className="input-field"
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="input-group mb-0">
                <div className="flex justify-between items-center">
                  <label className="input-label" htmlFor="tc-password">{t('passwordLabel')}</label>
                  <button type="button" className="btn-link" style={{ fontSize: '0.78rem' }} onClick={handlePasswordReset}>
                    {t('forgotPassword')}
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <input
                    id="tc-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="input-field"
                    style={{ paddingRight: 48 }}
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                    onClick={() => setShowPassword((s) => !s)}
                    style={{ position: 'absolute', right: 6, top: 4, width: 38, height: 38, border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary w-100 mt-2" disabled={loading}>
                {loading ? 'Signing in…' : t('signInWithEmail')}
              </button>
            </form>
          ) : (
            <form onSubmit={confirmation ? handleVerifyPhoneOtp : handleSendPhoneOtp} className="flex-col gap-2">
              <div className="input-group mb-0">
                <label className="input-label" htmlFor="tc-phone">Mobile number (E.164)</label>
                <input
                  id="tc-phone"
                  type="tel"
                  autoComplete="tel"
                  className="input-field"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={Boolean(confirmation)}
                  required
                />
              </div>
              {confirmation && (
                <div className="input-group mb-0">
                  <label className="input-label" htmlFor="tc-phone-otp">6-digit OTP</label>
                  <input
                    id="tc-phone-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="input-field"
                    placeholder="000000"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </div>
              )}
              <button type="submit" className="btn btn-primary w-100 mt-2" disabled={loading}>
                {loading ? 'Please wait…' : (confirmation ? t('verifyOtp') : t('sendOtp'))}
              </button>
              <div id="tc-recaptcha-container" />
            </form>
          )}

          <button type="button" onClick={onCreateProfile} className="btn btn-outline w-100 mt-3">
            {t('createProfile')}
          </button>

          <p style={{ fontSize: '0.75rem', color: 'var(--text-dim)', textAlign: 'center', marginTop: 12 }}>
            {t('privacyNote')}
          </p>

          <div className="flex justify-between items-center mt-3" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, gap: 8, flexWrap: 'wrap' }}>
            {!isNativePlatform() && (
              <a href="/download" className="btn-link" style={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Smartphone size={14} /> Android App
              </a>
            )}
            {isDemoModeAllowed() && (
              <button
                type="button"
                onClick={() => enterDemo('hr')}
                className="btn-link"
                style={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}
              >
                <PlayCircle size={14} /> {t('tryDemo')}
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
