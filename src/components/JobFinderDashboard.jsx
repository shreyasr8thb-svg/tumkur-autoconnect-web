import { useState, useEffect, useMemo } from 'react';
import {
  Search, Bookmark, Briefcase, Car, User, MapPin, ShieldCheck,
  CheckCircle2, SlidersHorizontal, Map as MapIcon, List,
} from 'lucide-react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useHashTab } from '../hooks/useHashTab';
import { compareOpportunity } from '../domain/compensation.ts';
import { formatINR } from '../types/contracts.ts';
import DashboardShell from './DashboardShell';
import LiveMap from './LiveMap';
import RideHailing from './RideHailing';
import CompanyBus from './CompanyBus';
import ProfileView from './ProfileView';
import VerifyDocumentsModal from './common/VerifyDocumentsModal.tsx';

export default function JobFinderDashboard({ onSOS }) {
  const { active: demoActive, world } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('jobs');
  const [commuteMode, setCommuteMode] = useState('ride');
  const [savedIds, setSavedIds] = useState([]);
  const [applications, setApplications] = useState([]);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [liveJobs, setLiveJobs] = useState([]);

  useEffect(() => {
    if (demoActive) return undefined;
    const q = query(collection(db, 'jobs'), where('active', '==', true));
    return onSnapshot(
      q,
      (s) =>
        setLiveJobs(
          s.docs.map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              companyId: raw.companyId,
              companyName: raw.companyName || 'Employer',
              verified: Boolean(raw.verified),
              title: raw.title || 'Role',
              trade: raw.trade || (raw.tags?.[0] || 'General'),
              siteName: raw.siteName || 'Tumakuru',
              gateName: raw.gateName || 'Main Gate',
              shiftLabel: raw.shiftLabel || 'General',
              reportingTime: raw.reportingTime || '—',
              wageMinMonthly: Number(raw.wageMinMonthly || raw.wage) || 0,
              wageMaxMonthly: Number(raw.wageMaxMonthly || raw.wage) || 0,
              contractType: raw.contractType || 'permanent',
              vacancies: Number(raw.vacancies) || 1,
              transportIncluded: Boolean(raw.transportIncluded),
              distanceKmFromCity: Number(raw.distanceKmFromCity) || 8,
              benefits: Array.isArray(raw.benefits) ? raw.benefits : [],
            };
          }),
        ),
      () => setLiveJobs([]),
    );
  }, [demoActive]);

  const allJobs = demoActive ? world.jobs : liveJobs;

  const toggleSave = (id) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const applyForJob = (job, withoutResume = false) => {
    setApplications((prev) => {
      if (prev.some((a) => a.jobId === job.id)) return prev;
      return [
        {
          id: `app_${Date.now()}`,
          jobId: job.id,
          jobTitle: job.title,
          companyName: job.companyName,
          stage: 'applied',
          withoutResume,
          appliedAt: new Date().toLocaleDateString('en-IN'),
        },
        ...prev,
      ];
    });
  };

  // Exactly 5 mobile capsule destinations for Job Seeker
  const tabs = [
    { id: 'jobs', label: t('navJobs'), shortLabel: t('navJobs'), icon: <Search size={18} /> },
    { id: 'saved', label: t('navSaved'), shortLabel: t('navSaved'), icon: <Bookmark size={18} /> },
    { id: 'applications', label: t('navApplications'), shortLabel: 'Applied', icon: <Briefcase size={18} /> },
    { id: 'commute', label: t('navCommute'), shortLabel: t('navCommute'), icon: <Car size={18} /> },
    { id: 'profile', label: t('navProfile'), shortLabel: t('navProfile'), icon: <User size={18} /> },
  ];

  return (
    <DashboardShell role="Job Seeker" tabs={tabs} activeTab={tab} setActiveTab={setTab}>
      {tab === 'jobs' && (
        <JobsAndComparison
          jobs={allJobs}
          savedIds={savedIds}
          onToggleSave={toggleSave}
          onApply={applyForJob}
          appliedIds={applications.map((a) => a.jobId)}
          demoActive={demoActive}
          demoCompanies={demoActive ? world.companies : []}
        />
      )}
      {tab === 'saved' && (
        <div className="flex-col gap-3">
          <h2 style={{ margin: 0 }}>Saved Jobs</h2>
          {savedIds.length === 0 ? (
            <div className="surface-card text-center" style={{ padding: 28 }}>No saved jobs yet. Tap Save on any listing.</div>
          ) : (
            allJobs.filter((j) => savedIds.includes(j.id)).map((j) => (
              <div key={j.id} className="surface-card flex justify-between items-center flex-wrap gap-2">
                <div>
                  <strong>{j.title}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{j.companyName}</div>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => applyForJob(j, true)}>
                  Apply (No Résumé Needed)
                </button>
              </div>
            ))
          )}
        </div>
      )}
      {tab === 'applications' && (
        <div className="flex-col gap-3">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 style={{ margin: 0 }}>My Applications</h2>
            <button type="button" className="btn btn-outline" onClick={() => setVerifyOpen(true)}>
              <ShieldCheck size={16} /> Verify documents
            </button>
          </div>
          <div className="info-box">
            Private applications are strictly separate from membership requests and are never disclosed to a current employer.
          </div>
          {applications.length === 0 ? (
            <div className="surface-card text-center" style={{ padding: 28 }}>No applications submitted yet.</div>
          ) : (
            applications.map((a) => (
              <div key={a.id} className="surface-card flex justify-between items-center flex-wrap gap-2">
                <div>
                  <strong>{a.jobTitle}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{a.companyName} · Applied {a.appliedAt}</div>
                  {a.withoutResume && <span className="badge-outline" style={{ marginTop: 4 }}>Practical assessment opt-in</span>}
                </div>
                <span className="badge-warning">{a.stage.toUpperCase()}</span>
              </div>
            ))
          )}
        </div>
      )}
      {tab === 'commute' && (
        commuteMode === 'shuttle' ? (
          <CompanyBus onBack={() => setCommuteMode('ride')} />
        ) : (
          <RideHailing onOpenShuttle={() => setCommuteMode('shuttle')} onSOS={onSOS} />
        )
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

function JobsAndComparison({ jobs, savedIds, onToggleSave, onApply, appliedIds, demoActive, demoCompanies }) {
  const [textQuery, setTextQuery] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [transportOnly, setTransportOnly] = useState(false);
  const [minWage, setMinWage] = useState(0);
  const [viewMode, setViewMode] = useState('list'); // list | map
  const [showFilters, setShowFilters] = useState(false);

  // Editable Tumakuru vs Bengaluru comparison inputs
  const [localWage, setLocalWage] = useState(22000);
  const [localRent, setLocalRent] = useState(3500);
  const [localTravelDay, setLocalTravelDay] = useState(60);
  const [blrWage, setBlrWage] = useState(29000);
  const [blrRent, setBlrRent] = useState(9500);
  const [blrTravelDay, setBlrTravelDay] = useState(110);

  const filtered = useMemo(() => {
    const q = textQuery.trim().toLowerCase();
    return jobs.filter((j) => {
      if (q && !`${j.title} ${j.companyName} ${j.trade} ${j.siteName}`.toLowerCase().includes(q)) return false;
      if (tradeFilter !== 'all' && j.trade !== tradeFilter) return false;
      if (transportOnly && !j.transportIncluded) return false;
      if (minWage > 0 && j.wageMaxMonthly < minWage) return false;
      return true;
    });
  }, [jobs, textQuery, tradeFilter, transportOnly, minWage]);

  const trades = Array.from(new Set(jobs.map((j) => j.trade)));

  const localComp = compareOpportunity({
    label: 'Tumakuru',
    wageAmount: localWage,
    wagePeriod: 'monthly',
    monthlyRent: localRent,
    dailyCommuteCost: localTravelDay,
    dailyCommuteMinutesRoundTrip: 55,
    workingDaysPerMonth: 26,
    hoursPerDay: 8,
    nonCashBenefitsValue: 2160,
  });

  const blrComp = compareOpportunity({
    label: 'Bengaluru',
    wageAmount: blrWage,
    wagePeriod: 'monthly',
    monthlyRent: blrRent,
    dailyCommuteCost: blrTravelDay,
    dailyCommuteMinutesRoundTrip: 120,
    workingDaysPerMonth: 26,
    hoursPerDay: 8,
    nonCashBenefitsValue: 2160,
  });

  const mapMarkers = demoCompanies.flatMap((c) =>
    c.sites.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: c.name.split(' ')[0], kind: 'gate', popup: `<strong>${c.name}</strong><br/>${s.siteName || s.name}` })),
  );

  return (
    <div className="flex-col gap-3">
      {/* Real bound search & filter bar */}
      <div className="surface-card flex-col gap-2" style={{ padding: 12 }}>
        <div className="flex items-center gap-2">
          <Search size={18} color="var(--text-dim)" />
          <input
            className="search-input"
            placeholder="Search CNC, welding, quality, factory…"
            value={textQuery}
            onChange={(e) => setTextQuery(e.target.value)}
            aria-label="Search jobs"
          />
          <button type="button" className="btn-outline-sm" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            <SlidersHorizontal size={15} /> Filters
          </button>
          <button type="button" className="btn-outline-sm" onClick={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}>
            {viewMode === 'list' ? <MapIcon size={15} /> : <List size={15} />}
          </button>
        </div>

        {showFilters && (
          <div className="grid-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <label className="input-group mb-0">
              <span className="input-label">Trade</span>
              <select className="input-field" value={tradeFilter} onChange={(e) => setTradeFilter(e.target.value)}>
                <option value="all">All trades</option>
                {trades.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
              </select>
            </label>
            <label className="input-group mb-0">
              <span className="input-label">Minimum monthly pay (₹)</span>
              <input type="number" className="input-field" value={minWage} onChange={(e) => setMinWage(Number(e.target.value) || 0)} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={transportOnly} onChange={(e) => setTransportOnly(e.target.checked)} />
              Transport included only
            </label>
          </div>
        )}
      </div>

      {viewMode === 'map' && <LiveMap height="280px" markers={mapMarkers} />}

      {/* Job results */}
      <div className="flex justify-between items-center">
        <h3 style={{ margin: 0 }}>{filtered.length} opening{filtered.length === 1 ? '' : 's'}</h3>
        <span className="text-xs" style={{ color: 'var(--text-dim)' }}>No Aadhaar or résumé required to apply</span>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card text-center" style={{ padding: 28 }}>
          <strong>No jobs match your filters</strong>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            {demoActive ? 'Clear your search text or filter chips.' : 'Check back soon or try the Isolated Demo from the login page.'}
          </p>
        </div>
      ) : (
        filtered.map((j) => {
          const saved = savedIds.includes(j.id);
          const applied = appliedIds.includes(j.id);
          return (
            <div key={j.id} className="surface-card flex-col gap-2">
              <div className="flex justify-between items-start gap-2 flex-wrap">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong style={{ fontSize: '1.02rem' }}>{j.title}</strong>
                    {j.verified && <span className="badge-green"><CheckCircle2 size={12} /> Verified</span>}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{j.companyName}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: 2 }}>
                    <MapPin size={12} style={{ verticalAlign: 'middle' }} /> {j.siteName} · {j.gateName} · {j.shiftLabel}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong style={{ color: '#4ade80', fontSize: '1.05rem' }}>
                    {formatINR(j.wageMinMonthly)}–{formatINR(j.wageMaxMonthly)}/mo
                  </strong>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{j.contractType} · {j.transportIncluded ? 'Shuttle available' : 'Self commute'}</div>
                </div>
              </div>
              {j.benefits?.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                  {j.benefits.map((b) => <span key={b} className="badge-gray">{b}</span>)}
                </div>
              )}
              <div className="flex gap-2 flex-wrap mt-1">
                <button type="button" className="btn btn-primary" disabled={applied} onClick={() => onApply(j, true)}>
                  {applied ? 'Applied' : 'Apply (Practical Assessment OK)'}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => onToggleSave(j.id)}>
                  <Bookmark size={15} /> {saved ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>
          );
        })
      )}

      {/* Tumakuru vs Bengaluru Take-Home Comparison Calculator */}
      <div className="surface-card flex-col gap-3">
        <div>
          <h3 style={{ margin: 0 }}>Tumakuru vs Bengaluru — Cash After Costs</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
            Editable monthly comparison (26 working days, 8 hrs/day). Non-cash benefits (PF/ESIC) are separated from cash wages.
          </p>
        </div>

        <div className="grid-2">
          <div style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12 }} className="flex-col gap-2">
            <strong>Tumakuru (Local)</strong>
            <label className="text-xs">Monthly wage ₹ <input type="number" className="input-field" value={localWage} onChange={(e) => setLocalWage(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Rent ₹/mo <input type="number" className="input-field" value={localRent} onChange={(e) => setLocalRent(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Travel ₹/day <input type="number" className="input-field" value={localTravelDay} onChange={(e) => setLocalTravelDay(Number(e.target.value) || 0)} /></label>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>MONTHLY CASH AFTER COSTS</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#4ade80' }}>{formatINR(localComp.monthlyCashAfterCosts)}</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>
                {localComp.monthlyCommuteHours}h commute/mo · Eff. {formatINR(localComp.effectiveHourlyAfterCosts)}/hr · Non-cash separate: {formatINR(localComp.nonCashBenefitsSeparate)}
              </div>
            </div>
          </div>

          <div style={{ background: 'var(--bg-dark)', borderRadius: 12, padding: 12 }} className="flex-col gap-2">
            <strong>Bengaluru (Outstation)</strong>
            <label className="text-xs">Monthly wage ₹ <input type="number" className="input-field" value={blrWage} onChange={(e) => setBlrWage(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Rent ₹/mo <input type="number" className="input-field" value={blrRent} onChange={(e) => setBlrRent(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Travel ₹/day <input type="number" className="input-field" value={blrTravelDay} onChange={(e) => setBlrTravelDay(Number(e.target.value) || 0)} /></label>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>MONTHLY CASH AFTER COSTS</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{formatINR(blrComp.monthlyCashAfterCosts)}</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>
                {blrComp.monthlyCommuteHours}h commute/mo · Eff. {formatINR(blrComp.effectiveHourlyAfterCosts)}/hr · Non-cash separate: {formatINR(blrComp.nonCashBenefitsSeparate)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
