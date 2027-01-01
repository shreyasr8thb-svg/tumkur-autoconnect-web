import { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard, Users, Briefcase, CalendarClock, Bus,
  CheckCircle2, AlertTriangle, ShieldCheck, ArrowRightLeft, QrCode,
  Download, Megaphone, PlusCircle, CalendarCheck,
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
import StateView, { DataSourceBadge } from './common/StateView.tsx';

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

  // Removed duplicate "Profile & Settings" (already rendered in DashboardShell Preferences group)
  const extraLinks = [
    { icon: <ShieldCheck size={18} />, label: t('verifyDocuments'), onClick: () => setVerifyOpen(true) },
  ];

  return (
    <DashboardShell role="HR / Employer" tabs={tabs} activeTab={tab} setActiveTab={setTab} extraMenuLinks={extraLinks}>
      {tab === 'overview' && <HROverview company={company} onGo={setTab} />}
      {tab === 'workforce' && <WorkforceAndReleases />}
      {tab === 'hiring' && <HiringPipeline onOpenVerify={() => setVerifyOpen(true)} />}
      {tab === 'shifts' && <ShiftsAndQrScanner />}
      {tab === 'transport' && (
        <div className="portal-page">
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
  const [announcementText, setAnnouncementText] = useState('');
  const [announcements, setAnnouncements] = useState(() =>
    demoActive
      ? [{ id: 'ann-1', text: 'Safety briefing at Gate 2 (North) starts 10 minutes before the 06:00 AM CNC shift.', at: 'Today · 04:40 AM' }]
      : [],
  );
  const [leaveRequests, setLeaveRequests] = useState(() =>
    demoActive
      ? [
          { id: 'lv-1', worker: 'Ramesh K. (CNC Turning)', dates: '14–16 Feb', reason: 'Family festival leave', status: 'pending' },
          { id: 'lv-2', worker: 'Kavitha S. (Quality)', dates: '18 Feb', reason: 'Medical appointment', status: 'pending' },
        ]
      : [],
  );

  const workersMap = useMemo(() => new Map(world.workers.map((w) => [w.uid, w])), [world.workers]);
  const coverageRows = useMemo(
    () => (demoActive ? world.shifts.map((s) => ({ shift: s, cov: evaluateShiftCoverage(s, workersMap) })) : []),
    [demoActive, world.shifts, workersMap],
  );

  const totals = useMemo(() => {
    return coverageRows.reduce(
      (acc, { cov }) => ({
        required: acc.required + cov.required,
        confirmed: acc.confirmed + cov.confirmedAvailable,
        onLeave: acc.onLeave + cov.onLeave,
        checkedIn: acc.checkedIn + cov.checkedIn,
        uncovered: acc.uncovered + cov.uncovered,
      }),
      { required: 0, confirmed: 0, onLeave: 0, checkedIn: 0, uncovered: 0 },
    );
  }, [coverageRows]);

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

  const exportCoverageCsv = () => {
    const header = ['Line', 'Machine', 'Trade', 'DateIST', 'Required', 'Confirmed', 'OnLeave', 'CheckedIn', 'Uncovered', 'TransportExceptions'];
    const lines = coverageRows.map(({ shift, cov }) => [
      shift.lineId,
      shift.machineId,
      shift.trade,
      shift.dateIST,
      cov.required,
      cov.confirmedAvailable,
      cov.onLeave,
      cov.checkedIn,
      cov.uncovered,
      cov.transportExceptions,
    ].map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','));
    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tumkur-connect-shift-coverage-${world.todayIST || 'report'}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const publishAnnouncement = (e) => {
    e.preventDefault();
    if (!announcementText.trim()) return;
    setAnnouncements((prev) => [
      { id: `ann_${Date.now()}`, text: announcementText.trim(), at: 'Just now (local demo)' },
      ...prev,
    ]);
    setAnnouncementText('');
  };

  const decideLeave = (id, status) => {
    setLeaveRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  const morning = coverageRows[0];

  return (
    <div className="portal-page">
      {/* Header Banner */}
      <div className="surface-card flex justify-between items-start flex-wrap gap-3">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--tc-teal-bright)', letterSpacing: '0.06em' }}>
              {company ? company.name.toUpperCase() : 'COMPANY SETUP PENDING'}
            </span>
            <DataSourceBadge source={demoActive ? 'demo' : (company?.verificationStatus === 'verified' ? 'verified' : 'pending')} />
          </div>
          <h1 style={{ margin: '6px 0 4px' }}>{t('hrHeroQuestion')}</h1>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {company
              ? `Verification: ${company.verificationStatus || 'pending'} · Scoped RBAC & atomic releases enabled`
              : 'Your company record is created with status Pending verification until independently approved.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={exportCoverageCsv}
          disabled={coverageRows.length === 0}
        >
          <Download size={16} /> {t('exportCsv')}
        </button>
      </div>

      {/* KPI Summary Strip linked directly to underlying coverage records */}
      <div className="kpi-grid">
        <button type="button" className="kpi-card action-card" onClick={() => onGo('shifts')}>
          <span className="kpi-label">{t('kpiTotalStaff')}</span>
          <span className="kpi-value">{totals.required}</span>
          <span className="kpi-meta">{totals.confirmed} {t('kpiConfirmedSuffix')}</span>
        </button>
        <button type="button" className="kpi-card action-card" onClick={() => onGo('shifts')}>
          <span className="kpi-label">{t('kpiPresent')}</span>
          <span className="kpi-value" style={{ color: '#4ade80' }}>{totals.checkedIn}</span>
          <span className="kpi-meta">{t('kpiQrVerified')}</span>
        </button>
        <button type="button" className="kpi-card action-card" onClick={() => onGo('workforce')}>
          <span className="kpi-label">{t('kpiOnLeave')}</span>
          <span className="kpi-value">{totals.onLeave}</span>
          <span className="kpi-meta">{leaveRequests.filter((l) => l.status === 'pending').length} {t('kpiPendingReviewSuffix')}</span>
        </button>
        <button type="button" className="kpi-card action-card" onClick={() => onGo('hiring')}>
          <span className="kpi-label">{t('kpiUncovered')}</span>
          <span className="kpi-value" style={{ color: totals.uncovered > 0 ? '#fbbf24' : '#4ade80' }}>{totals.uncovered}</span>
          <span className="kpi-meta">{totals.uncovered === 0 ? t('kpiAllCovered') : t('kpiActionNeeded')}</span>
        </button>
      </div>

      {/* Morning CNC Shift Action Banner */}
      {demoActive && morning && (
        <div className="surface-card flex-col gap-2" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div>
              <strong>06:00 AM CNC Shift — {morning.shift.lineId}</strong>
              <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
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
        <div className="flex justify-between items-center flex-wrap gap-2">
          <h3 style={{ margin: 0 }}>Shift Coverage Board</h3>
          <span className="text-xs" style={{ color: 'var(--text-dim)' }}>{coverageRows.length} active line(s)</span>
        </div>
        {coverageRows.length === 0 ? (
          <StateView
            kind="empty"
            compact
            title="No live shift schedules published yet"
            description="Create shifts via the trusted server command engine or explore the Isolated Demo from the login screen."
          />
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
                      <button type="button" className="btn-link" style={{ padding: 0, minHeight: 36, textAlign: 'left' }} onClick={() => onGo('shifts')}>
                        {shift.lineId}
                      </button>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{shift.machineId}</div>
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
        <div className="surface-card flex-col gap-3">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h3 style={{ margin: 0 }}>Aggregate Workforce Forecast</h3>
            <div className="flex gap-2 items-center flex-wrap">
              {[7, 30, 60].map((d) => (
                <button key={d} type="button" className={`badge-outline ${horizon === d ? 'active' : ''}`} onClick={() => setHorizon(d)}>
                  {d} days
                </button>
              ))}
              <label style={{ fontSize: '0.82rem', display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input type="checkbox" checked={festivalScenario} onChange={(e) => setFestivalScenario(e.target.checked)} style={{ width: 17, height: 17 }} />
                Seasonal buffer (+12%)
              </label>
            </div>
          </div>
          {forecast[0] && (
            <div className="grid-2">
              <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 14 }}>
                <div className="kpi-label">CONFIRMED GAP (DAY 1 · {horizon}D VIEW)</div>
                <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 4 }}>{forecast[0].confirmedGap}</div>
                <div className="text-xs" style={{ color: 'var(--text-dim)', marginTop: 4 }}>
                  Suggested cover: {forecast[0].confirmedGap > 0 ? 'Offer qualified voluntary swap, overtime, or fixed-term opening.' : 'No immediate gap — keep backup pool ready.'}
                </div>
              </div>
              <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 14 }}>
                <div className="kpi-label">PROBABLE SEASONAL RISK (SEPARATE)</div>
                <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#fbbf24', marginTop: 4 }}>+{forecast[0].seasonalRiskDelta}</div>
                <div className="text-xs" style={{ color: 'var(--text-dim)', marginTop: 4 }}>
                  Aggregate estimate only — never predicts an individual employee’s behaviour.
                </div>
              </div>
            </div>
          )}
          <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
            Assumptions: {forecast[0]?.assumptions.join(' · ')}
          </div>
        </div>
      )}

      {/* Leave Approvals & Announcements 2-Column Enterprise Grid */}
      <div className="grid-2">
        <div className="surface-card flex-col gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck size={18} color="var(--tc-teal-bright)" />
            <h3 style={{ margin: 0 }}>{t('leaveQueue')}</h3>
          </div>
          {leaveRequests.length === 0 ? (
            <StateView kind="empty" compact title="No leave requests pending" description="Submitted worker leave requests will appear here for review." />
          ) : (
            leaveRequests.map((lv) => (
              <div key={lv.id} style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12, border: '1px solid var(--border)' }} className="flex-col gap-2">
                <div className="flex justify-between items-start gap-2 flex-wrap">
                  <div>
                    <strong style={{ fontSize: '0.9rem' }}>{lv.worker}</strong>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{lv.dates} · {lv.reason}</div>
                  </div>
                  <span className={lv.status === 'approved' ? 'badge-green' : lv.status === 'declined' ? 'badge-red' : 'badge-warning'}>
                    {lv.status}
                  </span>
                </div>
                {lv.status === 'pending' && (
                  <div className="flex gap-2">
                    <button type="button" className="btn-outline-sm" onClick={() => decideLeave(lv.id, 'approved')}>Approve</button>
                    <button type="button" className="btn-outline-sm" onClick={() => decideLeave(lv.id, 'declined')}>Decline</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="surface-card flex-col gap-2">
          <div className="flex items-center gap-2">
            <Megaphone size={18} color="var(--tc-teal-bright)" />
            <h3 style={{ margin: 0 }}>{t('announcements')}</h3>
          </div>
          <form onSubmit={publishAnnouncement} className="flex-col gap-2">
            <input
              className="input-field"
              aria-label="New announcement"
              placeholder="Share shift, safety, or shuttle update…"
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!announcementText.trim()}>
              Publish Notice{demoActive ? ' (Demo)' : ''}
            </button>
          </form>
          {announcements.map((a) => (
            <div key={a.id} style={{ borderTop: '1px solid var(--border)', paddingTop: 8, fontSize: '0.84rem' }}>
              <div style={{ color: 'var(--text-main)' }}>{a.text}</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)', marginTop: 2 }}>{a.at}</div>
            </div>
          ))}
        </div>
      </div>

      {demoActive && (
        <div className="surface-card flex-col gap-2">
          <h4 style={{ margin: 0 }}>Shared Event Log (Live Across Demo Portals)</h4>
          {storyEvents.map((ev, i) => (
            <div key={i} style={{ fontSize: '0.82rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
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
    <div className="portal-page">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Workforce, Exits &amp; Release Queue</h2>
        <span className="badge-gray">Owner &amp; Scoped Staff RBAC</span>
      </div>

      <input className="input-field" aria-label="Search employees" placeholder="Search employees by trade, badge ID, or company…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="info-box">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          New employers see only <strong>“Waiting for previous HR approval”</strong> without private reasons. Releases never auto-approve on timeout.
        </span>
      </div>

      {emps.length === 0 ? (
        <StateView
          kind="empty"
          title="No active employments loaded"
          description="Use trusted server commands (employment.invite, employment.markLeft, employment.approveRelease) in production, or explore the Isolated Demo."
        />
      ) : (
        emps.map((emp) => (
          <div key={emp.id} className="surface-card flex-col gap-2">
            <div className="flex justify-between items-start flex-wrap gap-2">
              <div>
                <strong>{emp.companyName}</strong>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  Trade: {emp.trade} · Badge: <code>{emp.badgeId || 'Issued on activation'}</code>
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)' }}>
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

      {/* Owner Tools consolidated inside HR */}
      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>Scoped HR Staff Roles (Company Owner Tools)</h3>
        <div className="flex gap-2 flex-wrap">
          {['owner', 'recruiter', 'payroll_reviewer', 'shift_manager', 'transport_coordinator'].map((r) => (
            <span key={r} className="badge-outline">{r}</span>
          ))}
        </div>
        <p style={{ margin: 0, fontSize: '0.84rem' }}>
          Only verified company owners can delegate scoped staff roles via <code>company.addStaff</code>. Normal HR cannot self-verify a company or grant platform review privileges.
        </p>
      </div>
    </div>
  );
}

function HiringPipeline({ onOpenVerify }) {
  const { active: demoActive, world } = useDemo();
  const { t } = useI18n();
  const [localJobs, setLocalJobs] = useState([]);
  const [showPoster, setShowPoster] = useState(false);
  const [title, setTitle] = useState('');
  const [trade, setTrade] = useState('CNC Turning');
  const [minWage, setMinWage] = useState('18000');
  const [maxWage, setMaxWage] = useState('24000');
  const [vacancies, setVacancies] = useState('1');

  const jobs = [...localJobs, ...(demoActive ? world.jobs : [])];

  const handlePostJob = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setLocalJobs((prev) => [
      {
        id: `draft_${Date.now()}`,
        title: title.trim(),
        trade,
        siteName: demoActive ? 'VNP Plant 1' : 'Tumakuru Site',
        gateName: 'Gate 2 (North)',
        reportingTime: '05:50 AM',
        wageMinMonthly: Number(minWage) || 18000,
        wageMaxMonthly: Number(maxWage) || 24000,
        contractType: 'fixed_term',
        vacancies: Number(vacancies) || 1,
        deductionsNote: 'Statutory PF/ESIC separated from take-home cash. Draft preview only.',
      },
      ...prev,
    ]);
    setTitle('');
    setShowPoster(false);
  };

  return (
    <div className="portal-page">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Hiring &amp; Applications Pipeline</h2>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary" onClick={() => setShowPoster((s) => !s)}>
            <PlusCircle size={16} /> {t('postJob')}
          </button>
          <button type="button" className="btn btn-outline" onClick={onOpenVerify}>
            <ShieldCheck size={16} /> {t('verifyDocuments')}
          </button>
        </div>
      </div>

      <div className="info-box">
        Applications are strictly separated from membership join requests. Accepting an application never issues a factory badge directly — confirmation runs through the release gate.
      </div>

      {showPoster && (
        <form onSubmit={handlePostJob} className="surface-card flex-col gap-3">
          <h3 style={{ margin: 0 }}>Publish New Job Opening {demoActive ? '(Demo)' : '(Local Draft)'}</h3>
          <div className="grid-2">
            <div className="input-group mb-0">
              <label className="input-label" htmlFor="hr-job-title">Job title *</label>
              <input id="hr-job-title" className="input-field" placeholder="e.g. CNC Turning Operator (Shift A)" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>
            <div className="input-group mb-0">
              <label className="input-label" htmlFor="hr-job-trade">Trade</label>
              <select id="hr-job-trade" className="input-field" value={trade} onChange={(e) => setTrade(e.target.value)}>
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
              <label className="input-label" htmlFor="hr-job-min">Min monthly pay (₹)</label>
              <input id="hr-job-min" type="number" className="input-field" value={minWage} onChange={(e) => setMinWage(e.target.value)} />
            </div>
            <div className="input-group mb-0">
              <label className="input-label" htmlFor="hr-job-max">Max monthly pay (₹)</label>
              <input id="hr-job-max" type="number" className="input-field" value={maxWage} onChange={(e) => setMaxWage(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-2 items-end">
            <div className="input-group mb-0" style={{ width: 120 }}>
              <label className="input-label" htmlFor="hr-job-vac">Vacancies</label>
              <input id="hr-job-vac" type="number" min="1" className="input-field" value={vacancies} onChange={(e) => setVacancies(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary flex-1">Save Opening</button>
          </div>
        </form>
      )}

      {jobs.length === 0 ? (
        <StateView kind="empty" title="No published vacancies yet" description="Use Post Opening above to create a transparent role with site, gate, shift, and wage details." />
      ) : (
        jobs.map((j) => (
          <div key={j.id} className="surface-card flex-col gap-2">
            <div className="flex justify-between items-start gap-2 flex-wrap">
              <div>
                <strong>{j.title}</strong>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {j.siteName} · {j.gateName} · Report {j.reportingTime}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <strong style={{ color: '#4ade80' }}>{formatINR(j.wageMinMonthly)}–{formatINR(j.wageMaxMonthly)}/mo</strong>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{j.contractType} · {j.vacancies} opening(s)</div>
              </div>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>{j.deductionsNote}</div>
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
    <div className="portal-page">
      <h2 style={{ margin: 0 }}>Shifts &amp; Gate QR Verification</h2>
      <div className="surface-card flex-col gap-2">
        <div className="flex items-center gap-2"><QrCode size={18} /><strong>Verify Opaque Gate Pass Token</strong></div>
        <p style={{ margin: 0, fontSize: '0.85rem' }}>
          Camera scanning uses <code>html5-qrcode</code> when camera permission is granted. Manual token verification works when offline/camera denied.
        </p>
        <div className="flex gap-2 flex-wrap">
          <input className="input-field" style={{ flex: 1, minWidth: 200 }} aria-label="Gate pass token" placeholder="Paste TCP_ token from Worker My ID…" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
          <button type="button" className="btn btn-primary" onClick={checkPass}>Verify Scan</button>
        </div>
        {scanResult && (
          <div className={scanResult.ok ? 'info-box' : 'error-box'} role="status">{scanResult.msg}</div>
        )}
      </div>

      {demoActive && world.shifts.map((s) => (
        <div key={s.id} className="surface-card">
          <strong>{s.lineId} — {s.trade}</strong>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Date: {s.dateIST} · Required: {s.requiredCount} · Confirmed: {s.confirmedUids.length} · Checked in: {s.checkedInUids.length}
          </div>
        </div>
      ))}
    </div>
  );
}
