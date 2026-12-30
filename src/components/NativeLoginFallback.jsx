import { useEffect, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';
import BrandMark from './common/BrandMark.tsx';

export default function NativeLoginFallback() {
  const [status, setStatus] = useState('Preparing secure Google sign-in…');
  const [failed, setFailed] = useState(false);

  const triggerLogin = async () => {
    setFailed(false);
    setStatus('Waiting for Google authentication…');
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('profile');
      provider.addScope('email');
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const idToken = credential?.idToken;
      if (!idToken) {
        setFailed(true);
        setStatus('Google did not return an ID token.');
        return;
      }
      setStatus('Signed in! Returning to the Tumkur Connect app…');
      // Custom scheme preserved for Android Manifest compatibility
      window.location.href = `tumkuruconnect://login?idToken=${encodeURIComponent(idToken)}`;
      window.setTimeout(() => {
        setStatus('If Tumkur Connect does not reopen automatically, close this tab and return to the app.');
      }, 3000);
    } catch (err) {
      setFailed(true);
      setStatus(`Sign-in error: ${err?.message || 'Unable to complete authentication.'}`);
    }
  };

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        const provider = new GoogleAuthProvider();
        provider.addScope('profile');
        provider.addScope('email');
        const result = await signInWithPopup(auth, provider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        const idToken = credential?.idToken;
        if (!active) return;
        if (!idToken) {
          setFailed(true);
          setStatus('Google did not return an ID token.');
          return;
        }
        setStatus('Signed in! Returning to the Tumkur Connect app…');
        window.location.href = `tumkuruconnect://login?idToken=${encodeURIComponent(idToken)}`;
      } catch (err) {
        if (!active) return;
        setFailed(true);
        setStatus(`Sign-in error: ${err?.message || 'Unable to complete authentication.'}`);
      }
    };
    const timer = window.setTimeout(start, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-dark)', color: 'var(--text-main)', padding: 24, textAlign: 'center', gap: 16 }}>
      <BrandMark size={48} subtitle="Secure App Return" />
      <p style={{ maxWidth: 380, margin: 0 }}>{status}</p>
      {failed && (
        <button type="button" className="btn btn-primary" onClick={triggerLogin}>
          Try Again
        </button>
      )}
    </div>
  );
}
