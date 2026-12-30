import { useState } from 'react';
import { Building2, HardHat, Car, Search, ArrowLeft, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { createUserWithEmailAndPassword, updateProfile as updateAuthProfile } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useI18n } from '../i18n/I18nContext.tsx';
import { sendSecurityEmail } from '../utils/email';
import BrandMark from './common/BrandMark.tsx';
import LanguageSwitcher from './common/LanguageSwitcher.tsx';

const DRAFT_KEY = 'tc-onboarding-draft-v2';

const ROLE_CARDS = [
  { id: 'hr', titleKey: 'roleHr', descKey: 'roleHrDesc', icon: Building2 },
  { id: 'worker', titleKey: 'roleWorker', descKey: 'roleWorkerDesc', icon: HardHat },
  { id: 'driver', titleKey: 'roleDriver', descKey: 'roleDriverDesc', icon: Car },
  { id: 'jobfinder', titleKey: 'roleJobfinder', descKey: 'roleJobfinderDesc', icon: Search },
];

export default function ProfileCreation({ onCancel, isCompleting = false }) {
  const { user, retryProfileLoad, showToast } = useUser();
  const { t, locale } = useI18n();

  const [role, setRole] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      return parsed?.role || null; // NOTHING preselected on first setup!
    } catch {
      return null;
    }
  });
  const [step, setStep] = useState(1); // 1 = role card choice, 2 = role-specific details
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState(() => {
    const base = {
      fullName: user?.displayName || '',
      email: user?.email || '',
      password: '',
      confirmPassword: '',
      phone: user?.phoneNumber || '',
      preferredLanguage: locale,
      // HR
      companyName: '',
      workContact: '',
      hrRole: 'owner',
      factorySite: '',
      department: '',
      gates: '',
      shifts: '06:00-14:00, 14:00-22:00',
      // Worker
      trade: 'CNC Turning',
      skills: '',
      preferredShift: 'Morning (06:00–14:00)',
      pickupArea: '',
      inviteCode: '',
      // Driver
      driverAffiliation: 'private',
      // Job Seeker
      experienceLevel: 'experienced',
      desiredTrade: 'CNC Turning',
      travelRadiusKm: '15',
      availability: 'Immediate',
      expectedWage: '18000-24000',
    };
    try {
      const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (parsed?.form) return { ...base, ...parsed.form, password: '', confirmPassword: '' };
    } catch {
      // ignore corrupted draft
    }
    return base;
  });

  const saveDraft = (nextRole, nextForm) => {
    try {
      const safe = { ...nextForm };
      delete safe.password;
      delete safe.confirmPassword;
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ role: nextRole, form: safe }));
    } catch {
      // ignore quota error
    }
  };

  const updateField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      saveDraft(role, next);
      return next;
    });
  };

  const handleSelectRole = (id) => {
    setRole(id);
    setError('');
    saveDraft(id, form);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!role) {
      setError('Please choose how you will use Tumkur Connect.');
      setStep(1);
      return;
    }
    if (!form.fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!isCompleting) {
      if (!form.email.trim()) {
        setError('Email address is required.');
        return;
      }
      if (form.password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (form.password !== form.confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      let activeUser = user;
      if (!isCompleting) {
        const cred = await createUserWithEmailAndPassword(auth, form.email.trim(), form.password);
        await updateAuthProfile(cred.user, { displayName: form.fullName.trim() });
        activeUser = cred.user;
      } else if (user) {
        await updateAuthProfile(user, { displayName: form.fullName.trim() });
      }

      // NO client-generated TMR ID, NO ₹500 balance, NO Aadhaar required, NO self-verification!
      const profilePayload = {
        uid: activeUser.uid,
        fullName: form.fullName.trim(),
        email: activeUser.email || form.email.trim(),
        preferredLanguage: form.preferredLanguage || locale,
        role,
        profileComplete: true,
        onboardingStatus: role === 'hr' ? 'pending_company_verification' : (role === 'worker' ? 'pending_verification' : 'ready'),
        createdAtISO: new Date().toISOString(),
        // Role-specific non-sensitive metadata
        ...(role === 'hr' && {
          pendingCompanyName: form.companyName.trim(),
          workContact: form.workContact.trim(),
          requestedHrRole: form.hrRole,
          factorySite: form.factorySite.trim(),
          department: form.department.trim(),
          gates: form.gates.trim(),
          shifts: form.shifts.trim(),
        }),
        ...(role === 'worker' && {
          trade: form.trade,
          skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
          preferredShift: form.preferredShift,
          pickupArea: form.pickupArea.trim(),
          inviteCodePending: form.inviteCode.trim() || null,
        }),
        ...(role === 'driver' && {
          driverAffiliation: form.driverAffiliation,
          driverReviewStatus: 'pending',
        }),
        ...(role === 'jobfinder' && {
          experienceLevel: form.experienceLevel,
          desiredTrade: form.desiredTrade,
          travelRadiusKm: Number(form.travelRadiusKm) || 15,
          availability: form.availability,
          expectedWageRange: form.expectedWage.trim(),
          preferredShift: form.preferredShift,
        }),
      };

      // Write NON-privileged profile (throws honestly on failure — never silent catch!)
      await setDoc(doc(db, 'users', activeUser.uid), profilePayload, { merge: true });

      // Write optional phone separately to users_private
      if (form.phone.trim()) {
        await setDoc(doc(db, 'users_private', activeUser.uid), {
          uid: activeUser.uid,
          phone: form.phone.trim(),
          updatedAtISO: new Date().toISOString(),
        }, { merge: true });
      }

      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      if (!isCompleting) sendSecurityEmail('welcome', { name: form.fullName.trim() }).catch(() => {});
      showToast('Profile created');
      if (isCompleting) await retryProfileLoad();
    } catch (err) {
      if (err?.code === 'auth/email-already-in-use') {
        setError('This email is already registered. Go back and sign in instead.');
      } else {
        setError(`Could not save profile: ${err?.message || 'Please check your connection and retry.'}`);
      }
      setLoading(false);
    }
  };

  return (
    <div className="screen" style={{ alignItems: 'center' }}>
      <div style={{ width: '100%', maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className="btn-outline-sm" aria-label={t('back')}>
              <ArrowLeft size={16} /> {isCompleting ? t('signOut') : t('back')}
            </button>
            <BrandMark size={30} showText={false} />
          </div>
          <LanguageSwitcher compact />
        </div>

        <div className="surface-card flex-col gap-3">
          <div className="steps-bar mb-2">
            <div className={`step ${step === 1 ? 'active' : 'done'}`}>
              <div className="step-num">{step > 1 ? <CheckCircle2 size={15} /> : '1'}</div>
              <span>Portal</span>
            </div>
            <div className={`step ${step === 2 ? 'active' : ''}`}>
              <div className="step-num">2</div>
              <span>Details</span>
            </div>
          </div>

          {error && <div className="error-box" role="alert">{error}</div>}

          {step === 1 ? (
            <div className="flex-col gap-3">
              <div>
                <h1 style={{ fontSize: '1.35rem', marginBottom: 4 }}>{t('howWillYouUse')}</h1>
                <p style={{ margin: 0, fontSize: '0.88rem' }}>{t('chooseOneRole')}</p>
              </div>

              <div className="role-grid">
                {ROLE_CARDS.map((card) => {
                  const Icon = card.icon;
                  const selected = role === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`role-card ${selected ? 'selected' : ''}`}
                      onClick={() => handleSelectRole(card.id)}
                      aria-pressed={selected}
                    >
                      <Icon size={24} color={selected ? 'var(--tc-teal-bright)' : 'var(--text-muted)'} />
                      <strong>{t(card.titleKey)}</strong>
                      <span>{t(card.descKey)}</span>
                    </button>
                  );
                })}
              </div>

              <div className="info-box">
                <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{t('privacyNote')} Server-approved permissions control all sensitive actions.</span>
              </div>

              <button
                type="button"
                className="btn btn-primary w-100"
                disabled={!role}
                onClick={() => setStep(2)}
              >
                {t('continueAction')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex-col gap-3">
              <div className="flex justify-between items-center">
                <h2 style={{ fontSize: '1.2rem', margin: 0 }}>
                  {t(ROLE_CARDS.find((r) => r.id === role)?.titleKey || 'roleWorker')} setup
                </h2>
                <button type="button" className="btn-link" onClick={() => setStep(1)}>Change role</button>
              </div>

              <div className="grid-2">
                <div className="input-group mb-0">
                  <label className="input-label">Full name *</label>
                  <input className="input-field" value={form.fullName} onChange={(e) => updateField('fullName', e.target.value)} required />
                </div>
                <div className="input-group mb-0">
                  <label className="input-label">Mobile (optional)</label>
                  <input className="input-field" type="tel" placeholder="+91" value={form.phone} onChange={(e) => updateField('phone', e.target.value)} />
                </div>
              </div>

              {!isCompleting && (
                <>
                  <div className="input-group mb-0">
                    <label className="input-label">Email address *</label>
                    <input className="input-field" type="email" value={form.email} onChange={(e) => updateField('email', e.target.value)} required />
                  </div>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Password *</label>
                      <input className="input-field" type="password" placeholder="Min 6 characters" value={form.password} onChange={(e) => updateField('password', e.target.value)} required />
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Confirm password *</label>
                      <input className="input-field" type="password" value={form.confirmPassword} onChange={(e) => updateField('confirmPassword', e.target.value)} required />
                    </div>
                  </div>
                </>
              )}

              {/* Role-specific fields */}
              {role === 'hr' && (
                <>
                  <div className="input-group mb-0">
                    <label className="input-label">Company / Factory name *</label>
                    <input className="input-field" placeholder="e.g. Nandi Precision Components Pvt. Ltd." value={form.companyName} onChange={(e) => updateField('companyName', e.target.value)} required />
                  </div>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Official work contact</label>
                      <input className="input-field" placeholder="hr@company.in" value={form.workContact} onChange={(e) => updateField('workContact', e.target.value)} />
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Factory site &amp; area</label>
                      <input className="input-field" placeholder="Vasanthanarasapura, Tumakuru" value={form.factorySite} onChange={(e) => updateField('factorySite', e.target.value)} />
                    </div>
                  </div>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Gates</label>
                      <input className="input-field" placeholder="Gate 1, Gate 2 (North)" value={form.gates} onChange={(e) => updateField('gates', e.target.value)} />
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Shift windows</label>
                      <input className="input-field" value={form.shifts} onChange={(e) => updateField('shifts', e.target.value)} />
                    </div>
                  </div>
                  <div className="info-box">Company verification happens independently before issuing badges or hiring.</div>
                </>
              )}

              {role === 'worker' && (
                <>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Primary trade</label>
                      <select className="input-field" value={form.trade} onChange={(e) => updateField('trade', e.target.value)}>
                        <option>CNC Turning</option>
                        <option>CNC Milling</option>
                        <option>Fabrication</option>
                        <option>Welding</option>
                        <option>Maintenance</option>
                        <option>Quality Inspection</option>
                      </select>
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Preferred shift</label>
                      <select className="input-field" value={form.preferredShift} onChange={(e) => updateField('preferredShift', e.target.value)}>
                        <option>Morning (06:00–14:00)</option>
                        <option>Afternoon (14:00–22:00)</option>
                        <option>Night (22:00–06:00)</option>
                        <option>General (08:30–17:00)</option>
                      </select>
                    </div>
                  </div>
                  <div className="input-group mb-0">
                    <label className="input-label">Skills (comma separated)</label>
                    <input className="input-field" placeholder="Fanuc offset, Vernier, 5S" value={form.skills} onChange={(e) => updateField('skills', e.target.value)} />
                  </div>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Pickup area (optional)</label>
                      <input className="input-field" placeholder="e.g. Sira Road, Tumakuru" value={form.pickupArea} onChange={(e) => updateField('pickupArea', e.target.value)} />
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Invite code (optional)</label>
                      <input className="input-field" placeholder="From HR invitation" value={form.inviteCode} onChange={(e) => updateField('inviteCode', e.target.value)} />
                    </div>
                  </div>
                  <div className="info-box">Status starts as <strong>Pending verification</strong>. A company Worker ID (<code>TC-W-XXXX-XXXX</code>) is issued only after confirmed hiring.</div>
                </>
              )}

              {role === 'driver' && (
                <>
                  <div className="input-group mb-0">
                    <label className="input-label">Driver affiliation</label>
                    <select className="input-field" value={form.driverAffiliation} onChange={(e) => updateField('driverAffiliation', e.target.value)}>
                      <option value="private">Private driver (own auto / cab)</option>
                      <option value="fleet">Fleet / rental partner driver</option>
                      <option value="company">Company shuttle / employer driver</option>
                    </select>
                  </div>
                  <div className="info-box">Complete the full Vehicle Wizard inside your Driver portal. Both driver and vehicle must be approved before going online.</div>
                </>
              )}

              {role === 'jobfinder' && (
                <>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Experience</label>
                      <select className="input-field" value={form.experienceLevel} onChange={(e) => updateField('experienceLevel', e.target.value)}>
                        <option value="fresher">Fresher / Trainee</option>
                        <option value="experienced">Experienced</option>
                      </select>
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Desired trade</label>
                      <select className="input-field" value={form.desiredTrade} onChange={(e) => updateField('desiredTrade', e.target.value)}>
                        <option>CNC Turning</option>
                        <option>CNC Milling</option>
                        <option>Fabrication</option>
                        <option>Welding</option>
                        <option>Maintenance</option>
                        <option>Quality Inspection</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid-2">
                    <div className="input-group mb-0">
                      <label className="input-label">Travel radius (km)</label>
                      <input className="input-field" type="number" min="1" max="100" value={form.travelRadiusKm} onChange={(e) => updateField('travelRadiusKm', e.target.value)} />
                    </div>
                    <div className="input-group mb-0">
                      <label className="input-label">Expected monthly pay (₹)</label>
                      <input className="input-field" placeholder="e.g. 18000-24000" value={form.expectedWage} onChange={(e) => updateField('expectedWage', e.target.value)} />
                    </div>
                  </div>
                  <div className="info-box">No résumé or Aadhaar is required to browse and apply — practical assessments are supported.</div>
                </>
              )}

              <div className="flex gap-2 mt-2">
                <button type="button" className="btn btn-outline" onClick={() => setStep(1)} style={{ flex: 1 }}>
                  {t('back')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading} style={{ flex: 2 }}>
                  {loading ? 'Saving…' : t('submitAction')}
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textAlign: 'center' }}>{t('savedDraft')}</div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
