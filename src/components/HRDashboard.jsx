import { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard, Users, Briefcase, CalendarClock, Bus, Building2,
  CheckCircle2, AlertTriangle, ShieldCheck, ArrowRightLeft, QrCode,
} from 'lucide-react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useHashTab } from '../hooks/useHashTab';
import { evaluateShiftCoverage, buildForecast } from '../domain/workforce.ts';
import { formatINR } from '../types/contracts.ts';
import DashboardShell from './DashboardShell';
import ProfileView from './ProfileView';
import CompanyBus from './CompanyBus';
import VerifyDocumentsModal from './common/VerifyDocumentsModal.tsx';

export default function HRDashboard() {
  const { user } = useUser();
  const { active: demoActive, world } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('overview');
  const [liveCompany, setLiveCompany] = useState(null);
  const [verifyOpen, setVerifyOpen] = useState(false);

  useEffect(() => {
    if (demoActive || !user) return undefined;
    const q = query(collection(db, 'companies'), where('legacyOwnerUid', '==', user.uid));
    return onSnapshot(
      q,
      (snap) => setLiveCompany(snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() }),
      () => setLiveCompany(null),
    );
  }, [demoActive, user]);

  const company = demoActive ? world.companies[0] : liveCompany;

  // Exactly 5 mobile capsule destinations for HR / Employer
  const tabs = [
    { id: 'overview', label: t('navOverview'), shortLabel: t('navOverview'), icon: <LayoutDashboard size={18} /> },
    { id: 'workforce', label: t('navWorkforce'), shortLabel: t('navWorkforce'), icon: <Users size={18} /> },
    { id: 'hiring', label: t('navHiring'), shortLabel: t('navHiring'), icon: <Briefcase size={18} /> },
    { id: 'shifts', label: t('navShifts'), shortLabel: t('navShifts'), icon: <CalendarClock size={18} /> },
    { id: 'transport', label: t('navTransport'), shortLabel: t('navTransport'), icon: <Bus size={18} /> },
  ];

  const extraLinks = [
    { icon: <ShieldCheck size={18} />, label: t('verifyDocuments'), onClick: () => setVerifyOpen(true) },
    { icon: <Building2 size={18} />, label: 'Profile & Settings', onClick: () => setTab('profile') },
  ];

  return (
    <DashboardShell role="HR / Employer" tabs={tabs} activeTab={tab} setActiveTab={setTab} extraMenuLinks={extraLinks}>
      {tab === 'overview' && <HROverview company={company} onGo={setTab} />}
      {tab === 'workforce' && <WorkforceAndReleases company={company} />}
      {tab === 'hiring' && <HiringPipeline company={company} onOpenVerify={() => setVerifyOpen(true)} />}
      {tab === 'shifts' && <ShiftsAndQrScanner company={company} />}
      {tab === 'transport' && (
        <div className="flex-col gap-3">
          <div className="info-box">
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Telemetry honesty: Simulated drowsiness alerts, harsh-braking events, and sample driver compliance rows have been removed. Only verified telematics integrations appear in live mode.
            </span>
          </div>
          <CompanyBus />
        </div>
      )}
      {tab === 'profile' && <ProfileView onNavigate={setTab} />}

      <VerifyDocumentsModal
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        demoClaims={demoActive ? world.sampleVerificationClaims : []}
      />
    </DashboardShell>
  );
}

function HROverview({ company, onGo }) {
  const { active: demoActive, world, performVoluntarySwap, publishAndHireGap, storyEvents } = useDemo();
  const { t } = useI18n();
  const [horizon, setHorizon] = useState(7);
  const [festivalScenario, setFestivalScenario] = useState(true);

  const workersMap = useMemo(() => new Map(world.workers.map((w) => [w.uid, w])), [world.workers]);
  const coverageRows = useMemo(
    () => (demoActive ? world.shifts.map((s) => ({ shift: s, cov: evaluateShiftCoverage(s, workersMap) })) : []),
    [demoActive, world.shifts, workersMap],
  );

  const forecast = useMemo(() => {
    if (!demoActive) return [];
    return buildForecast({
      shifts: world.shifts,
      workers: world.workers,
      horizonDays: horizon,
      startDateIST: world.todayIST,
      scenarios: festivalScenario
        ? [{ name: 'Seasonal festival / harvest buffer', startDateIST: world.todayIST, endDateIST: '2027-02-28', aggregateAbsenceRate: 0.12 }]
        : [],
    });
  }, [demoActive, world, horizon, festivalScenario]);

  const morning = coverageRows[0];

  return (
    <div className="flex-col gap-3">
      <div className="surface-card flex justify-between items-start flex-wrap gap-2">
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--tc-teal-bright)', letterSpacing: '0.06em' }}>
            {company ? company.name.toUpperCase() : 'COMPANY SETUP PENDING'}
          </div>
          <h1 style={{ margin: '4px 0 2px', fontSize: '1.45rem' }}>{t('hrHeroQuestion')}</h1>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>
            {company
              ? `Verification: ${company.verificationStatus || 'pending'} · Scoped RBAC & atomic releases enabled`
              : 'Your company record is created with status Pending verification until independently approved.'}
          </p>
        </div>
        {company?.verificationStatus === 'verified' ? (
          <span className="badge-green"><CheckCircle2 size={13} /> Verified Employer</span>
        ) : (
          <span className="badge-warning">Pending Verification</span>
        )}
      </div>

      {/* Morning CNC Shift Action Banner (Demo Story: 8/10 -> 9/10 -> 10/10) */}
      {demoActive && morning && (
        <div className="surface-card flex-col gap-2" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div>
              <strong>06:00 AM CNC Shift — {morning.shift.lineId}</strong>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                {morning.cov.confirmedAvailable} / {morning.cov.required} confirmed · {morning.cov.checkedIn} checked in · {morning.cov.uncovered} uncovered
              </div>
            </div>
            <span className={morning.cov.uncovered === 0 ? 'badge-green' : 'badge-warning'}>
              {morning.cov.uncovered === 0 ? 'Fully Covered (10/10)' : `${morning.cov.uncovered} gap(s) open`}
            </span>
          </div>
          <div className="flex gap-2 flex-wrap mt-1">
            <button type="button" className="btn btn-outline" onClick={performVoluntarySwap} disabled={morning.cov.confirmedAvailable >= 9}>
              <ArrowRightLeft size={16} /> Fill 1 via Voluntary Swap (→ 9/10)
            </button>
            <button type="button" className="btn btn-primary" onClick={publishAndHireGap} disabled={morning.cov.confirmedAvailable >= 10}>
              <CheckCircle2 size={16} /> Confirm Paid Opening Hire (→ 10/10)
            </button>
          </div>
        </div>
      )}

      {/* Coverage Table */}
      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Shift Coverage Board</h3>
        {coverageRows.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.86rem' }}>No live shift schedules published yet. Create shifts via the trusted server command engine or explore the Isolated Demo.</p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Line / Machine</th>
                  <th>Trade</th>
                  <th>Req</th>
                  <th>Conf</th>
                  <th>Leave</th>
                  <th>In</th>
                  <th>Uncovered</th>
                  <th>Transport Exc.</th>
                </tr>
              </thead>
              <tbody>
                {coverageRows.map(({ shift, cov }) => (
                  <tr key={shift.id}>
                    <td>
                      <button type="button" className="btn-link" style={{ padding: 0, textAlign: 'left' }} onClick={() => onGo('shifts')}>
                        {shift.lineId}
                      </button>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{shift.machineId}</div>
                    </td>
                    <td>{shift.trade}</td>
                    <td>{cov.required}</td>
                    <td>{cov.confirmedAvailable}</td>
                    <td>{cov.onLeave}</td>
                    <td>{cov.checkedIn}</td>
                    <td>
                      <span className={cov.uncovered > 0 ? 'badge-warning' : 'badge-green'}>{cov.uncovered}</span>
                    </td>
                    <td>{cov.transportExceptions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 7 / 30 / 60-day Aggregate Forecast */}
      {demoActive && (
        <div className="surface-card flex-col gap-2">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h3 style={{ margin: 0 }}>Aggregate Workforce Forecast</h3>
            <div className="flex gap-2 items-center flex-wrap">
              {[7, 30, 60].map((d) => (
                <button key={d} type="button" className={`badge-outline ${horizon === d ? 'active' : ''}`} onClick={() => setHorizon(d)}>
                  {d} days
                </button>
              ))}
              <label style={{ fontSize: '0.78rem', display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input type="checkbox" checked={festivalScenario} onChange={(e) => setFestivalScenario(e.target.checked)} />
                Seasonal buffer (+12%)
              </label>
            </div>
          </div>
          {forecast[0] && (
            <div className="grid-2">
              <div style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>CONFIRMED GAP (DAY 1)</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{forecast[0].confirmedGap}</div>
              </div>
              <div style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>PROBABLE SEASONAL RISK (SEPARATE)</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#fbbf24' }}>+{forecast[0].seasonalRiskDelta}</div>
              </div>
            </div>
          )}
          <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)' }}>
            Assumptions: {forecast[0]?.assumptions.join(' · ')}
          </div>
        </div>
      )}

      {demoActive && (
        <div className="surface-card flex-col gap-2">
          <h4 style={{ margin: 0 }}>Shared Event Log (Live Across Demo Portals)</h4>
          {storyEvents.map((ev, i) => (
            <div key={i} style={{ fontSize: '0.8rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
              {ev}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkforceAndReleases() {
  const { active: demoActive, world, requestExitOldCompany, markLeftOldCompany, approveReleaseOldCompany } = useDemo();
  const [search, setSearch] = useState('');

  const emps = demoActive
    ? world.employments.filter((e) => `${e.companyName} ${e.trade} ${e.badgeId || ''}`.toLowerCase().includes(search.toLowerCase()))
    : [];

  return (
    <div className="flex-col gap-3">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Workforce, Exits &amp; Release Queue</h2>
        <span className="badge-gray">Owner &amp; Scoped Staff RBAC</span>
      </div>

      <input className="input-field" placeholder="Search employees by trade, badge ID, or company…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="info-box">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          New employers see only <strong>“Waiting for previous HR approval”</strong> without private reasons. Releases never auto-approve on timeout.
        </span>
      </div>

      {emps.length === 0 ? (
        <div className="surface-card text-center" style={{ padding: 28 }}>
          <strong>No active employments loaded</strong>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            Use server commands (<code>employment.invite</code>, <code>employment.markLeft</code>, <code>employment.approveRelease</code>) in production, or explore the Isolated Demo.
          </p>
        </div>
      ) : (
        emps.map((emp) => (
          <div key={emp.id} className="surface-card flex-col gap-2">
            <div className="flex justify-between items-start flex-wrap gap-2">
              <div>
                <strong>{emp.companyName}</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Trade: {emp.trade} · Badge: <code>{emp.badgeId || 'Issued on activation'}</code>
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>
                  Start: {emp.startDate} · Version: v{emp.version}
                  {emp.releaseId && ` · Release Receipt: ${emp.releaseId}`}
                </div>
              </div>
              <span className={emp.status === 'active' ? 'badge-green' : emp.status === 'left_release_pending' ? 'badge-warning' : 'badge-gray'}>
                {emp.status === 'left_release_pending' ? 'Left · Release pending' : emp.status.replace(/_/g, ' ')}
              </span>
            </div>

            {demoActive && emp.id === 'emp-old-kalpataru' && (
              <div className="flex gap-2 flex-wrap mt-1">
                {emp.status === 'active' && (
                  <button type="button" className="btn btn-outline" onClick={requestExitOldCompany}>Request Exit</button>
                )}
                {(emp.status === 'active' || emp.status === 'exit_requested') && (
                  <button type="button" className="btn btn-danger" onClick={markLeftOldCompany}>Mark as Left &amp; Revoke Badge</button>
                )}
                {emp.status === 'left_release_pending' && !emp.releaseId && (
                  <button type="button" className="btn btn-primary" onClick={approveReleaseOldCompany}>Approve One-Use Release</button>
                )}
              </div>
            )}
          </div>
        ))
      )}

      {/* Owner Tools consolidated inside HR (replaces legacy OwnerDashboard mock table) */}
      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Scoped HR Staff Roles (Company Owner Tools)</h3>
        <div className="flex gap-2 flex-wrap">
          {['owner', 'recruiter', 'payroll_reviewer', 'shift_manager', 'transport_coordinator'].map((r) => (
            <span key={r} className="badge-outline">{r}</span>
          ))}
        </div>
        <p style={{ margin: 0, fontSize: '0.82rem' }}>
          Only verified company owners can delegate scoped staff roles via <code>company.addStaff</code>. Normal HR cannot self-verify a company or grant platform review privileges.
        </p>
      </div>
    </div>
  );
}

function HiringPipeline({ onOpenVerify }) {
  const { active: demoActive, world } = useDemo();
  const jobs = demoActive ? world.jobs : [];

  return (
    <div className="flex-col gap-3">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Hiring &amp; Applications Pipeline</h2>
        <button type="button" className="btn btn-outline" onClick={onOpenVerify}>
          <ShieldCheck size={16} /> Verify documents
        </button>
      </div>
      <div className="info-box">
        Applications are strictly separated from membership join requests. Accepting an application never issues a factory badge directly — confirmation runs through the release gate.
      </div>
      {jobs.length === 0 ? (
        <div className="surface-card text-center" style={{ padding: 28 }}>No published vacancies yet.</div>
      ) : (
        jobs.map((j) => (
          <div key={j.id} className="surface-card flex-col gap-2">
            <div className="flex justify-between items-start gap-2 flex-wrap">
              <div>
                <strong>{j.title}</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {j.siteName} · {j.gateName} · Report {j.reportingTime}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <strong style={{ color: '#4ade80' }}>{formatINR(j.wageMinMonthly)}–{formatINR(j.wageMaxMonthly)}/mo</strong>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{j.contractType} · {j.vacancies} opening(s)</div>
              </div>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>{j.deductionsNote}</div>
          </div>
        ))
      )}
    </div>
  );
}

function ShiftsAndQrScanner() {
  const { active: demoActive, demoPass, world } = useDemo();
  const [tokenInput, setTokenInput] = useState('');
  const [scanResult, setScanResult] = useState(null);

  const checkPass = () => {
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    if (demoActive && demoPass && trimmed === demoPass.token) {
      if (demoPass.revokedAtMs) {
        setScanResult({ ok: false, msg: 'DENIED — Badge pass has been revoked.' });
      } else if (Date.now() > demoPass.expiresAtMs) {
        setScanResult({ ok: false, msg: 'DENIED — Pass screenshot expired. Ask worker to refresh QR.' });
      } else {
        setScanResult({ ok: true, msg: `ACCEPTED — ${demoPass.badgeId} verified for ${demoPass.purpose}.` });
      }
      return;
    }
    setScanResult({ ok: false, msg: 'DENIED — Token not found, expired, or backend not connected. Use manual supervisor exception log without automatic entry.' });
  };

  return (
    <div className="flex-col gap-3">
      <h2 style={{ margin: 0 }}>Shifts &amp; Gate QR Verification</h2>
      <div className="surface-card flex-col gap-2">
        <div className="flex items-center gap-2"><QrCode size={18} /><strong>Verify Opaque Gate Pass Token</strong></div>
        <p style={{ margin: 0, fontSize: '0.82rem' }}>
          Camera scanning uses <code>html5-qrcode</code> when camera permission is granted. Manual token verification works when offline/camera denied.
        </p>
        <div className="flex gap-2 flex-wrap">
          <input className="input-field" style={{ flex: 1 }} placeholder="Paste TCP_ token from Worker My ID…" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
          <button type="button" className="btn btn-primary" onClick={checkPass}>Verify Scan</button>
        </div>
        {scanResult && (
          <div className={scanResult.ok ? 'info-box' : 'error-box'}>{scanResult.msg}</div>
        )}
      </div>

      {demoActive && world.shifts.map((s) => (
        <div key={s.id} className="surface-card">
          <strong>{s.lineId} — {s.trade}</strong>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Date: {s.dateIST} · Required: {s.requiredCount} · Confirmed: {s.confirmedUids.length} · Checked in: {s.checkedInUids.length}
          </div>
        </div>
      ))}
    </div>
  );
}
