import { useState } from 'react';
import { AlertOctagon, PhoneCall, MapPin, X, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { useUser } from '../context/UserContext';
import { describeLocationAge, describeSosStatus, isLocationFresh } from '../domain/safety.ts';
import { auth } from '../firebase';
import { getCanonicalOrigin } from '../domain/runtimeConfig.ts';
import { useDemo } from '../context/DemoContext.tsx';

/**
 * Honest SOS Alert Overlay.
 * - Keeps `tel:112` dialler action strictly DISTINCT from server alert delivery.
 * - Never claims "Location Shared" or "Connection Established" without real acknowledgement.
 * - Never substitutes Tumakuru city centre as someone's emergency location.
 * - Respects test mode so automated/demo checks never send real emergency dispatches.
 */
export default function SOSAlert({ onCancel, rideId = null }) {
  const { location, requestLocation, locationStatus } = useUser();
  const { active: demoActive } = useDemo();
  const [sosStatus, setSosStatus] = useState('confirming');
  const [serverNote, setServerNote] = useState('');
  const [busy, setBusy] = useState(false);

  const info = describeSosStatus(sosStatus);
  const fresh = isLocationFresh(location);

  const handleOpenDialer = () => {
    setSosStatus('dialer_opened');
    setServerNote('Phone dialler launch attempted for 112. No server alert was confirmed by opening the dialler.');
    window.location.href = 'tel:112';
  };

  const handleSendServerAlert = async () => {
    setBusy(true);
    setSosStatus('pending');
    try {
      const gps = fresh ? location : await requestLocation();
      if (demoActive) {
        setSosStatus('test_mode_recorded');
        setServerNote(gps ? 'Demo/test mode recorded with verified GPS fix. No real alert was dispatched.' : 'Demo/test mode recorded — GPS unavailable (Tumakuru centre was NOT sent).');
        return;
      }
      const user = auth.currentUser;
      if (!user) {
        setSosStatus('failed');
        setServerNote('Sign-in token unavailable. Use Call 112 immediately.');
        return;
      }
      const idToken = await user.getIdToken();
      const resp = await fetch(`${getCanonicalOrigin()}/api/commands/sos.createAlert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          testMode: false,
          rideId,
          location: gps?.isRealFix ? gps : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSosStatus('failed');
        setServerNote(data?.message || 'Safety backend is not configured yet. Use Call 112 directly.');
        return;
      }
      setSosStatus(data?.alert?.status || 'failed');
      setServerNote(data?.alert?.locationNote || 'Alert state returned by server.');
    } catch {
      setSosStatus('failed');
      setServerNote('Network unavailable. Opening Call 112 works offline via cellular network.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="sos-title" style={{ zIndex: 9999 }}>
      <div className="modal-sheet flex-col gap-3" style={{ borderColor: '#d92d20', borderWidth: 2, maxWidth: 440 }}>
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2" style={{ color: '#ef4444' }}>
            <AlertOctagon size={24} />
            <h2 id="sos-title" style={{ margin: 0, color: '#ef4444' }}>Emergency SOS</h2>
          </div>
          <button type="button" onClick={onCancel} className="btn-ghost" aria-label="Close SOS panel" style={{ minWidth: 44, minHeight: 44 }}>
            <X size={22} />
          </button>
        </div>

        <div className="surface-card" style={{ background: 'var(--bg-dark)', borderColor: info.isConfirmedDelivered ? '#16a34a' : 'var(--border)' }}>
          <div className="flex items-center gap-2 mb-2">
            {info.isConfirmedDelivered ? <CheckCircle2 size={18} color="#4ade80" /> : <ShieldAlert size={18} color="#fbbf24" />}
            <strong>{info.title}</strong>
          </div>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>{serverNote || info.detail}</p>
        </div>

        <div className="surface-card flex items-center justify-between gap-2" style={{ background: 'var(--bg-dark)', padding: 12 }}>
          <div className="flex items-center gap-2">
            <MapPin size={18} color={fresh ? '#4ade80' : '#fbbf24'} />
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{describeLocationAge(location)}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                {fresh ? `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : 'Default map centre is never used as SOS location'}
              </div>
            </div>
          </div>
          {!fresh && (
            <button type="button" className="btn-outline-sm" onClick={requestLocation} disabled={locationStatus === 'requesting'}>
              {locationStatus === 'requesting' ? 'Checking…' : 'Get GPS'}
            </button>
          )}
        </div>

        <button type="button" className="btn btn-danger w-100" style={{ minHeight: 52, fontSize: '1.05rem' }} onClick={handleOpenDialer}>
          <PhoneCall size={20} /> Call 112 (Emergency Dialler)
        </button>

        <button type="button" className="btn btn-outline w-100" onClick={handleSendServerAlert} disabled={busy}>
          {busy ? 'Sending alert…' : (demoActive ? 'Record Test-Mode Alert (No SMS Sent)' : 'Send App Safety Alert')}
        </button>

        <button type="button" className="btn btn-ghost w-100" onClick={onCancel}>
          Cancel &amp; Return
        </button>
      </div>
    </div>
  );
}
