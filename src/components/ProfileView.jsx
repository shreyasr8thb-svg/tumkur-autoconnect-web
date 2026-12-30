import { useState } from 'react';
import { ArrowLeft, Save, LogOut, Trash2, ShieldCheck } from 'lucide-react';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { formatLegacyAlias, maskAadhaarForLegacyDisplay } from '../domain/ids.ts';
import LanguageSwitcher from './common/LanguageSwitcher.tsx';
import ThemeToggle from './ThemeToggle';

/**
 * Profile & Settings view.
 * - Never shows raw Aadhaar in badges/general views (shows masked retention note only)
 * - Keeps entered values when save fails (honest error banner!)
 * - Supports language, theme, sign out, and account deletion confirmation
 */
export default function ProfileView({ onNavigate }) {
  const { user, profile, updateProfile, signOut, deleteProfile } = useUser();
  const { active: demoActive, exitDemo } = useDemo();
  const { t } = useI18n();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [trade, setTrade] = useState(profile?.trade || '');
  const [pickupArea, setPickupArea] = useState(profile?.pickupArea || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const legacyAlias = formatLegacyAlias(profile?.legacyEmployeeIdAlias || profile?.employeeId);
  const maskedLegacyAadhaar = maskAadhaarForLegacyDisplay(profile?.aadhar);

  const handleSave = async (e) => {
    e.preventDefault();
    if (demoActive) {
      setSavedMsg('Demo mode changes stay local only.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      await updateProfile({ fullName: fullName.trim(), trade: trade.trim(), pickupArea: pickupArea.trim() });
      setSavedMsg('Profile saved.');
    } catch (err) {
      // Preserve form values on failure!
      setError(`Could not save changes: ${err?.message || 'Check connection and retry.'}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => (onNavigate ? onNavigate('today') : window.history.back())} className="btn-outline-sm">
          <ArrowLeft size={16} /> Back
        </button>
        <h2 style={{ margin: 0 }}>Profile &amp; Settings</h2>
      </div>

      <div className="surface-card flex items-center gap-3">
        <div className="avatar-md">{(profile?.fullName || user?.displayName || 'U').charAt(0).toUpperCase()}</div>
        <div>
          <strong style={{ fontSize: '1.1rem' }}>{demoActive ? 'Demo User' : (profile?.fullName || user?.displayName || 'User')}</strong>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{profile?.email || user?.email || 'No email'}</div>
          {legacyAlias && <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>Legacy alias: {legacyAlias}</div>}
        </div>
      </div>

      <div className="surface-card flex-col gap-3">
        <h3 style={{ margin: 0 }}>Language &amp; Appearance</h3>
        <LanguageSwitcher />
        <ThemeToggle />
      </div>

      <form onSubmit={handleSave} className="surface-card flex-col gap-3">
        <h3 style={{ margin: 0 }}>Personal Preferences</h3>
        {error && <div className="error-box" role="alert">{error}</div>}
        {savedMsg && <div className="info-box" role="status">{savedMsg}</div>}
        <div className="input-group mb-0">
          <label className="input-label">Full name</label>
          <input className="input-field" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label">Primary trade</label>
            <input className="input-field" value={trade} onChange={(e) => setTrade(e.target.value)} placeholder="CNC Turning" />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Pickup area (optional)</label>
            <input className="input-field" value={pickupArea} onChange={(e) => setPickupArea(e.target.value)} placeholder="Sira Road" />
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={16} /> {saving ? 'Saving…' : t('save')}
        </button>
      </form>

      <div className="info-box">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Data privacy:</strong> Aadhaar and blood group are no longer required in Tumkur Connect.
          {maskedLegacyAadhaar && (
            <span> A legacy identity record (masked: {maskedLegacyAadhaar}) is flagged for restricted migration retention review and is never exposed in badges or job cards.</span>
          )}
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-outline flex-1" onClick={demoActive ? exitDemo : signOut}>
          <LogOut size={16} /> {demoActive ? t('exitDemo') : t('signOut')}
        </button>
        {!demoActive && (
          <button
            type="button"
            className="btn btn-outline-red flex-1"
            onClick={() => {
              if (window.confirm('Delete your Tumkur Connect account? This action is permanent.')) {
                deleteProfile();
              }
            }}
          >
            <Trash2 size={16} /> Delete Account
          </button>
        )}
      </div>
    </div>
  );
}
