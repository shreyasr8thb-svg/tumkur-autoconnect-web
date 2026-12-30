import { useState, useEffect } from 'react';
import {
  Clock, CreditCard, Car, IndianRupee, Award, CheckCircle2,
  ShieldCheck, ExternalLink, RefreshCw, AlertTriangle,
} from 'lucide-react';
import QRCode from 'react-qr-code';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useHashTab } from '../hooks/useHashTab';
import { WELFARE_RESOURCES, SKILL_LADDER } from '../domain/demoFixtures.ts';
import { formatLegacyAlias } from '../domain/ids.ts';
import { formatPaise, formatINR } from '../types/contracts.ts';
import { calculateTakeHomeCashPaise } from '../domain/compensation.ts';
import DashboardShell from './DashboardShell';
import RideHailing from './RideHailing';
import CompanyBus from './CompanyBus';
import ProfileView from './ProfileView';
import VerifyDocumentsModal from './common/VerifyDocumentsModal.tsx';

export default function WorkerDashboard({ onSOS }) {
  const { user, profile } = useUser();
  const { active: demoActive, world } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('today');
  const [commuteView, setCommuteView] = useState('ride'); // ride | shuttle
  const [verifyOpen, setVerifyOpen] = useState(false);

  // Exactly 5 mobile capsule destinations for Worker
  const tabs = [
    { id: 'today', label: t('navToday'), shortLabel: t('navToday'), icon: <Clock size={18} /> },
    { id: 'myid', label: t('navMyId'), shortLabel: t('navMyId'), icon: <CreditCard size={18} /> },
    { id: 'commute', label: t('navCommute'), shortLabel: t('navCommute'), icon: <Car size={18} /> },
    { id: 'pay', label: t('navPay'), shortLabel: t('navPay'), icon: <IndianRupee size={18} /> },
    { id: 'growth', label: t('navGrowth'), shortLabel: t('navGrowth'), icon: <Award size={18} /> },
  ];

  return (
    <DashboardShell role="Worker" tabs={tabs} activeTab={tab} setActiveTab={setTab}>
      {tab === 'today' && <WorkerToday onSOS={onSOS} go={setTab} />}
      {tab === 'myid' && <WorkerIdPass user={user} profile={profile} />}
      {tab === 'commute' && (
        commuteView === 'shuttle' ? (
          <CompanyBus onBack={() => setCommuteView('ride')} />
        ) : (
          <RideHailing onOpenShuttle={() => setCommuteView('shuttle')} onSOS={onSOS} />
        )
      )}
      {tab === 'pay' && <WorkerPayAndLedger profile={profile} />}
      {tab === 'growth' && (
        <WorkerGrowthAndWelfare
          user={user}
          profile={profile}
          onOpenVerify={() => setVerifyOpen(true)}
        />
      )}
      {tab === 'profile' && <ProfileView onNavigate={setTab} />}

      <VerifyDocumentsModal
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        demoClaims={demoActive ? world.sampleVerificationClaims : []}
        candidateName={profile?.fullName || ''}
      />
    </DashboardShell>
  );
}

function WorkerToday({ onSOS, go }) {
  const { active: demoActive, workerGateCheckIn, demoBooking } = useDemo();
  const { t } = useI18n();
  const [checkedInLocal, setCheckedInLocal] = useState(false);

  return (
    <div className="flex-col gap-3">
      <div className="surface-card flex-col gap-2" style={{ borderLeft: '4px solid var(--primary)' }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--tc-teal-bright)' }}>{t('workerNextShift').toUpperCase()}</div>
        <h2 style={{ margin: 0 }}>{demoActive ? '06:00 AM — CNC Turning (VNP Plant 1)' : 'No confirmed shift assigned yet'}</h2>
        <p style={{ margin: 0, fontSize: '0.86rem' }}>
          {demoActive
            ? 'Gate 2 (North) · Report by 05:50 AM · Pickup 05:15 AM (35 min drive + 10 min gate buffer)'
            : 'Status: Pending verification until your employer activates your shift assignment.'}
        </p>

        <div className="flex gap-2 flex-wrap mt-2">
          <button type="button" className="btn btn-primary" onClick={() => go('commute')}>
            <Car size={16} /> Book / View Return Ride
          </button>
          <button type="button" className="btn btn-outline" onClick={() => go('myid')}>
            <CreditCard size={16} /> Show Gate QR
          </button>
          {demoActive && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                workerGateCheckIn();
                setCheckedInLocal(true);
              }}
              disabled={checkedInLocal}
            >
              <CheckCircle2 size={16} /> {checkedInLocal ? 'Checked In at Gate 2' : 'Check In at Gate 2 (Demo)'}
            </button>
          )}
        </div>

        <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)', marginTop: 4 }}>
          A delayed ride alone never triggers absence or a pay deduction.
          {demoActive && demoBooking && ` · Ride status: ${demoBooking.status.replace(/_/g, ' ')}`}
        </div>
      </div>

      <button type="button" onClick={onSOS} className="btn btn-danger w-100">
        <AlertTriangle size={18} /> {t('emergencySos')} — {t('call112')} / Safety Panel
      </button>

      <div className="grid-2">
        <button type="button" className="surface-card action-card flex-col gap-1" style={{ textAlign: 'left' }} onClick={() => go('pay')}>
          <IndianRupee size={22} color="var(--tc-teal-bright)" />
          <strong>Payslips &amp; Canteen</strong>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Reconciled records separated from estimates</span>
        </button>
        <button type="button" className="surface-card action-card flex-col gap-1" style={{ textAlign: 'left' }} onClick={() => go('growth')}>
          <Award size={22} color="var(--tc-teal-bright)" />
          <strong>Skill Passport &amp; Welfare</strong>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Persisted certificates, PMAY, ESIC, Shakti</span>
        </button>
      </div>
    </div>
  );
}

function WorkerIdPass({ user, profile }) {
  const { active: demoActive, world, demoPass, issueFreshPass } = useDemo();
  const [secondsLeft, setSecondsLeft] = useState(0);

  const emp = demoActive
    ? world.employments.find((e) => e.status === 'active' || e.status === 'exit_requested') || world.employments[0]
    : null;

  const activeBadge = demoActive ? emp?.badgeId : profile?.badgeId || null;
  const legacyAlias = formatLegacyAlias(profile?.legacyEmployeeIdAlias || profile?.employeeId);
  const isRevoked = demoActive && emp?.status !== 'active' && emp?.status !== 'exit_requested';

  useEffect(() => {
    if (!demoPass || demoPass.revokedAtMs) return undefined;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((demoPass.expiresAtMs - Date.now()) / 1000)));
    const init = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(id);
    };
  }, [demoPass]);

  return (
    <div className="flex-col gap-3">
      <div className="digital-id-card flex-col gap-3">
        <div className="flex justify-between items-center">
          <span style={{ fontWeight: 800, letterSpacing: '0.06em', fontSize: '0.8rem' }}>TUMKUR CONNECT</span>
          <span className={isRevoked ? 'badge-red' : activeBadge ? 'badge-active' : 'badge-warning'}>
            {isRevoked ? 'REVOKED' : activeBadge ? 'ACTIVE' : 'PENDING VERIFICATION'}
          </span>
        </div>

        <div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{demoActive ? 'Demo Worker' : (profile?.fullName || user?.displayName || 'Worker')}</div>
          <div style={{ color: '#b8c5d6', fontSize: '0.84rem' }}>
            {demoActive ? `${emp?.companyName || '—'} · ${emp?.trade || '—'}` : (profile?.companyName || 'No active company yet')}
          </div>
          <div style={{ fontFamily: 'monospace', fontSize: '0.95rem', marginTop: 8, color: '#14b8a6', fontWeight: 700 }}>
            {activeBadge || 'TC-W-XXXX-XXXX (issued on confirmed hiring)'}
          </div>
          {legacyAlias && (
            <div style={{ fontSize: '0.72rem', color: '#8a9cb3' }}>Historical alias: {legacyAlias}</div>
          )}
        </div>
      </div>

      {/* Short-lived opaque revocable QR pass */}
      <div className="surface-card flex-col items-center gap-3 text-center">
        <h3 style={{ margin: 0 }}>Short-Lived Gate QR Pass</h3>
        {demoPass && !demoPass.revokedAtMs && secondsLeft > 0 ? (
          <>
            <div style={{ background: '#ffffff', padding: 14, borderRadius: 12 }}>
              <QRCode value={demoPass.token} size={160} />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Expires in <strong>{secondsLeft}s</strong> · Purpose: <code>{demoPass.purpose}</code> · Single-use opaque token
            </div>
            <code style={{ fontSize: '0.72rem', color: 'var(--text-dim)', wordBreak: 'break-all' }}>{demoPass.token}</code>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: '0.86rem' }}>
            {isRevoked
              ? 'Your previous badge is revoked (Left · Release pending). Personal payslips, skill passport, and applications remain active.'
              : 'Generate a fresh 2-minute single-use opaque pass. Expired screenshots fail server verification.'}
          </p>
        )}

        {demoActive && !isRevoked && (
          <button type="button" className="btn btn-primary" onClick={issueFreshPass}>
            <RefreshCw size={16} /> Issue Fresh 2-Minute QR Pass
          </button>
        )}
      </div>
    </div>
  );
}

function WorkerPayAndLedger({ profile }) {
  const { active: demoActive, world } = useDemo();
  const slips = demoActive ? world.samplePayslips : [];
  const estBase = Number(profile?.baseSalary) || 0;
  const estPf = Number(profile?.pfDeduction) || 0;
  const estBonus = Number(profile?.welfareBonus) || 0;
  const estTakeHome = estBase - estPf + estBonus;

  return (
    <div className="flex-col gap-3">
      <h2 style={{ margin: 0 }}>Earnings, Payslips &amp; Canteen Ledger</h2>

      <div className="surface-card flex-col gap-2">
        <div className="flex justify-between items-center">
          <h3 style={{ margin: 0 }}>Employer-Issued Payslips</h3>
          <span className="badge-green">Verified Source</span>
        </div>
        {slips.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.85rem' }}>No employer-issued payslips available yet. Discrepancy reporting unlocks once payroll is published.</p>
        ) : (
          slips.map((s) => (
            <div key={s.id} style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 14 }}>
              <div className="flex justify-between mb-2">
                <strong>{s.monthLabel}</strong>
                <strong style={{ color: '#4ade80', fontSize: '1.15rem' }}>{formatPaise(calculateTakeHomeCashPaise(s))}</strong>
              </div>
              <PayRow label="Base pay" value={formatPaise(s.basePaise)} />
              <PayRow label="Overtime" value={`+${formatPaise(s.overtimePaise)}`} />
              <PayRow label="Incentives" value={`+${formatPaise(s.incentivesPaise)}`} />
              <PayRow label="Deductions" value={`-${formatPaise(s.deductionsPaise)}`} />
              <PayRow label="Employee PF" value={`-${formatPaise(s.pfEmployeePaise)}`} />
              <PayRow label="Employer PF (separate, non-cash)" value={formatPaise(s.pfEmployerSeparatePaise)} />
            </div>
          ))
        )}
      </div>

      {/* Clearly separated self-entered estimate */}
      <div className="surface-card flex-col gap-2">
        <div className="flex justify-between items-center">
          <h3 style={{ margin: 0 }}>Personal Pay Estimate</h3>
          <span className="badge-warning">Self-entered</span>
        </div>
        <p style={{ margin: 0, fontSize: '0.84rem' }}>
          Self-entered take-home estimate: <strong>{formatINR(estTakeHome)}</strong>/month (not an employer-issued payslip).
        </p>
      </div>

      {/* Reconciled Canteen Wallet (no direct local setState inflation!) */}
      <div className="surface-card flex-col gap-2">
        <div className="flex justify-between items-center">
          <h3 style={{ margin: 0 }}>Canteen Ledger</h3>
          <span className="badge-gray">Server-reconciled</span>
        </div>
        <p style={{ margin: 0, fontSize: '0.85rem' }}>
          Automatic ₹450/₹500 starting balances and client-side wallet top-ups have been retired. Spendable canteen credits require confirmed server ledger entries (<code>ledger.recordPaymentEvent</code>).
        </p>
      </div>
    </div>
  );
}

function PayRow({ label, value }) {
  return (
    <div className="flex justify-between" style={{ fontSize: '0.82rem', padding: '3px 0', borderBottom: '1px solid var(--border)' }}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function WorkerGrowthAndWelfare({ user, profile, onOpenVerify }) {
  const { active: demoActive } = useDemo();
  const [certTitle, setCertTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [certs, setCerts] = useState([]);
  const [saveErr, setSaveErr] = useState('');

  // Persist skill passport entries in Firestore so certificates survive a refresh!
  useEffect(() => {
    if (demoActive || !user) return;
    getDoc(doc(db, 'skill_passports', user.uid))
      .then((snap) => {
        if (snap.exists() && Array.isArray(snap.data().entries)) {
          setCerts(snap.data().entries);
        }
      })
      .catch(() => {});
  }, [demoActive, user]);

  const addCert = async (e) => {
    e.preventDefault();
    if (!certTitle.trim() || !issuer.trim()) return;
    setSaveErr('');
    const next = [
      ...certs,
      { id: `c_${Date.now()}`, title: certTitle.trim(), issuer: issuer.trim(), status: 'Unverified (self-reported)', addedAtISO: new Date().toISOString() },
    ];
    if (demoActive) {
      setCerts(next);
      setCertTitle('');
      setIssuer('');
      return;
    }
    try {
      await setDoc(doc(db, 'skill_passports', user.uid), { entries: next, updatedAtISO: new Date().toISOString() }, { merge: true });
      setCerts(next);
      setCertTitle('');
      setIssuer('');
    } catch (err) {
      setSaveErr(`Could not persist certificate: ${err?.message || 'Permission or network error'}`);
    }
  };

  return (
    <div className="flex-col gap-3">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Portable Skill Passport &amp; Welfare</h2>
        <button type="button" className="btn btn-primary" onClick={onOpenVerify}>
          <ShieldCheck size={16} /> Verify documents
        </button>
      </div>

      {/* Add persisted credential metadata */}
      <form onSubmit={addCert} className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Add Credential to Skill Passport</h3>
        {saveErr && <div className="error-box">{saveErr}</div>}
        <div className="grid-2">
          <input className="input-field" placeholder="Course / Skill (e.g. CNC Turning L2)" value={certTitle} onChange={(e) => setCertTitle(e.target.value)} required />
          <input className="input-field" placeholder="Issuer (e.g. GTTC Tumakuru)" value={issuer} onChange={(e) => setIssuer(e.target.value)} required />
        </div>
        <button type="submit" className="btn btn-outline">Save to Skill Passport</button>
        {certs.map((c) => (
          <div key={c.id} className="flex justify-between items-center" style={{ borderTop: '1px solid var(--border)', paddingTop: 8, fontSize: '0.84rem' }}>
            <div><strong>{c.title}</strong> · {c.issuer}</div>
            <span className="badge-gray">{c.status}</span>
          </div>
        ))}
        {profile?.trade && <div className="text-xs" style={{ color: 'var(--text-dim)' }}>Primary trade: {profile.trade}</div>}
      </form>

      {/* Career Ladder */}
      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Career Progression Ladder</h3>
        {SKILL_LADDER.map((step) => (
          <div key={step.level} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
            <strong>{step.level}</strong>{step.nextRole ? ` → ${step.nextRole}` : ' (Top tier)'}
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{step.trades.join(' · ')}</div>
          </div>
        ))}
      </div>

      {/* Official Welfare Resources */}
      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Official Welfare &amp; Training Directory</h3>
        {WELFARE_RESOURCES.map((w) => (
          <div key={w.id} style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12 }}>
            <div className="flex justify-between items-start gap-2">
              <strong>{w.title}</strong>
              <a href={w.officialUrl} target="_blank" rel="noreferrer" className="btn-link" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Official site <ExternalLink size={12} />
              </a>
            </div>
            <p style={{ margin: '4px 0', fontSize: '0.82rem' }}>{w.officialSummary}</p>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{w.eligibilityNote}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
