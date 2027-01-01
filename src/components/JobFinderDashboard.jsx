import { useState, useEffect, useMemo } from 'react';
import {
  Search, Bookmark, Briefcase, Car, User, MapPin, ShieldCheck,
  CheckCircle2, SlidersHorizontal, Map as MapIcon, List, Sparkles, Calendar, FileText,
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
import StateView from './common/StateView.tsx';

export default function JobFinderDashboard({ onSOS }) {
  const { active: demoActive, world } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('jobs');
  const [commuteMode, setCommuteMode] = useState('ride');
  const [savedIds, setSavedIds] = useState([]);
  const [applications, setApplications] = useState([]);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [liveJobs, setLiveJobs] = useState([]);
  const [offerPreview, setOfferPreview] = useState(null);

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
          wageMinMonthly: job.wageMinMonthly,
          wageMaxMonthly: job.wageMaxMonthly,
          siteName: job.siteName,
          gateName: job.gateName,
          stage: 'applied',
          interviewSlot: '',
          withoutResume,
          appliedAt: new Date().toLocaleDateString('en-IN'),
        },
        ...prev,
      ];
    });
  };

  const bookInterviewSlot = (appId, slot) => {
    setApplications((prev) =>
      prev.map((a) => (a.id === appId ? { ...a, interviewSlot: slot, stage: slot ? 'interview' : 'applied' } : a)),
    );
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
        <div className="portal-page">
          <h2 style={{ margin: 0 }}>Saved Jobs</h2>
          {savedIds.length === 0 ? (
            <StateView kind="empty" title="No saved jobs yet" description="Tap Save on any listing to shortlist roles and compare pay later." />
          ) : (
            allJobs.filter((j) => savedIds.includes(j.id)).map((j) => (
              <div key={j.id} className="surface-card flex justify-between items-center flex-wrap gap-2">
                <div>
                  <strong>{j.title}</strong>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{j.companyName}</div>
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
        <div className="portal-page">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 style={{ margin: 0 }}>My Applications</h2>
            <button type="button" className="btn btn-outline" onClick={() => setVerifyOpen(true)}>
              <ShieldCheck size={16} /> {t('verifyDocuments')}
            </button>
          </div>
          <div className="info-box">
            Private applications are strictly separate from membership requests and are never disclosed to a current employer. Accepting an offer never issues a badge until prior release &amp; HR confirmation.
          </div>
          {applications.length === 0 ? (
            <StateView kind="empty" title="No applications submitted yet" description="Apply from the Jobs tab with or without a résumé." />
          ) : (
            applications.map((a) => (
              <div key={a.id} className="surface-card flex-col gap-3">
                <div className="flex justify-between items-start flex-wrap gap-2">
                  <div>
                    <strong>{a.jobTitle}</strong>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{a.companyName} · Applied {a.appliedAt}</div>
                    {a.withoutResume && <span className="badge-outline" style={{ marginTop: 6, minHeight: 28 }}>Practical assessment opt-in</span>}
                  </div>
                  <span className={a.stage === 'interview' ? 'badge-blue' : 'badge-warning'}>{a.stage.toUpperCase()}</span>
                </div>

                {/* Interview Slot Scheduler */}
                <div className="flex gap-2 items-center flex-wrap" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <span className="text-xs" style={{ color: 'var(--text-dim)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Calendar size={14} /> Practical / Interview Slot:
                  </span>
                  {['Tomorrow 10:00 AM', 'Tomorrow 02:30 PM', 'Sat 11:00 AM'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`badge-outline ${a.interviewSlot === slot ? 'active' : ''}`}
                      onClick={() => bookInterviewSlot(a.id, slot)}
                    >
                      {slot}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn-outline-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setOfferPreview(a)}
                  >
                    <FileText size={14} /> Preview Offer Template
                  </button>
                </div>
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

      {offerPreview && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Offer letter preview">
          <div className="modal-sheet flex-col gap-3">
            <h3 style={{ margin: 0 }}>Conditional Offer Preview</h3>
            <div className="info-box">
              This is a transparent preview of required offer terms — not an active employment badge. Joining activates only after previous HR release (if applicable), worker acceptance, and verified new HR confirmation.
            </div>
            <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 14, fontSize: '0.88rem' }} className="flex-col gap-1">
              <div><strong>Employer:</strong> {offerPreview.companyName}</div>
              <div><strong>Role:</strong> {offerPreview.jobTitle}</div>
              <div><strong>Site &amp; Gate:</strong> {offerPreview.siteName || 'Tumakuru'} · {offerPreview.gateName || 'Gate 2'}</div>
              <div><strong>Compensation Range:</strong> {formatINR(offerPreview.wageMinMonthly || 18000)}–{formatINR(offerPreview.wageMaxMonthly || 24000)}/mo</div>
              <div><strong>PF / ESIC:</strong> Disclosed separately from take-home cash</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setOfferPreview(null)}>Close Preview</button>
          </div>
        </div>
      )}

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

  // Editable Tumakuru vs Bengaluru comparison inputs with wage period selector
  const [wagePeriod, setWagePeriod] = useState('monthly'); // hourly | daily | weekly | monthly
  const [localWage, setLocalWage] = useState(22000);
  const [localRent, setLocalRent] = useState(3500);
  const [localTravelDay, setLocalTravelDay] = useState(60);
  const [blrWage, setBlrWage] = useState(29000);
  const [blrRent, setBlrRent] = useState(9500);
  const [blrTravelDay, setBlrTravelDay] = useState(110);

  const handlePeriodChange = (nextPeriod) => {
    const defaults = {
      hourly: { local: 105, blr: 140 },
      daily: { local: 850, blr: 1120 },
      weekly: { local: 5100, blr: 6700 },
      monthly: { local: 22000, blr: 29000 },
    };
    setWagePeriod(nextPeriod);
    setLocalWage(defaults[nextPeriod].local);
    setBlrWage(defaults[nextPeriod].blr);
  };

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
    wagePeriod,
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
    wagePeriod,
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

  const topRecommended = jobs.find((j) => j.transportIncluded) || jobs[0];

  return (
    <div className="portal-page">
      {/* Real bound search & filter bar */}
      <div className="surface-card flex-col gap-2" style={{ padding: 12 }}>
        <div className="flex items-center gap-2">
          <Search size={18} color="var(--text-dim)" style={{ flexShrink: 0 }} />
          <input
            className="search-input"
            placeholder="Search CNC, welding, factory…"
            value={textQuery}
            onChange={(e) => setTextQuery(e.target.value)}
            aria-label="Search jobs"
          />
          <button type="button" className="btn-outline-sm" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            <SlidersHorizontal size={15} /> <span className="desktop-only">Filters</span>
          </button>
          <button type="button" className="btn-outline-sm" aria-label={viewMode === 'list' ? 'Show map view' : 'Show list view'} onClick={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={transportOnly} onChange={(e) => setTransportOnly(e.target.checked)} style={{ width: 17, height: 17 }} />
              Transport included only
            </label>
          </div>
        )}
      </div>

      {/* Personalized Transparent Recommendation */}
      {topRecommended && (
        <div className="surface-card flex justify-between items-center flex-wrap gap-2" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div>
            <span className="badge-blue"><Sparkles size={12} /> Matched Criteria</span>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', marginTop: 4 }}>{topRecommended.title}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {topRecommended.companyName} · Matched on {topRecommended.trade}{topRecommended.transportIncluded ? ' + Shuttle route' : ''}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={appliedIds.includes(topRecommended.id)}
            onClick={() => onApply(topRecommended, true)}
          >
            {appliedIds.includes(topRecommended.id) ? 'Applied' : 'Quick Apply'}
          </button>
        </div>
      )}

      {viewMode === 'map' && <LiveMap height="300px" markers={mapMarkers} />}

      {/* Job results */}
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h3 style={{ margin: 0 }}>{filtered.length} opening{filtered.length === 1 ? '' : 's'}</h3>
        <span className="text-xs" style={{ color: 'var(--text-dim)' }}>No Aadhaar or résumé required to apply</span>
      </div>

      {filtered.length === 0 ? (
        <StateView
          kind="empty"
          title="No jobs match your filters"
          description={demoActive ? 'Clear your search text or filter chips.' : 'Check back soon or try the Isolated Demo from the login page.'}
        />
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
                  <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>{j.companyName}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: 2 }}>
                    <MapPin size={12} style={{ verticalAlign: 'middle' }} /> {j.siteName} · {j.gateName} · {j.shiftLabel}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong style={{ color: '#4ade80', fontSize: '1.05rem' }}>
                    {formatINR(j.wageMinMonthly)}–{formatINR(j.wageMaxMonthly)}/mo
                  </strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{j.contractType} · {j.transportIncluded ? 'Shuttle available' : 'Self commute'}</div>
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
        <div className="flex justify-between items-start flex-wrap gap-2">
          <div>
            <h3 style={{ margin: 0 }}>Tumakuru vs Bengaluru — Cash After Costs</h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
              Editable comparison (26 working days, 8 hrs/day). Non-cash benefits (PF/ESIC) are separated from cash wages.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            Wage period
            <select
              className="input-field"
              style={{ width: 'auto', minHeight: 40, padding: '4px 10px' }}
              value={wagePeriod}
              onChange={(e) => handlePeriodChange(e.target.value)}
            >
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
        </div>

        <div className="grid-2">
          <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 14 }} className="flex-col gap-2">
            <strong>Tumakuru (Local)</strong>
            <label className="text-xs">{wagePeriod.charAt(0).toUpperCase() + wagePeriod.slice(1)} wage ₹ <input type="number" className="input-field" value={localWage} onChange={(e) => setLocalWage(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Rent ₹/mo <input type="number" className="input-field" value={localRent} onChange={(e) => setLocalRent(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Travel ₹/day <input type="number" className="input-field" value={localTravelDay} onChange={(e) => setLocalTravelDay(Number(e.target.value) || 0)} /></label>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="kpi-label">MONTHLY CASH AFTER COSTS</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#4ade80' }}>{formatINR(localComp.monthlyCashAfterCosts)}</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>
                {localComp.monthlyCommuteHours}h commute/mo · Eff. {formatINR(localComp.effectiveHourlyAfterCosts)}/hr · Non-cash separate: {formatINR(localComp.nonCashBenefitsSeparate)}
              </div>
            </div>
          </div>

          <div style={{ background: 'var(--bg-dark)', borderRadius: 14, padding: 14 }} className="flex-col gap-2">
            <strong>Bengaluru (Outstation)</strong>
            <label className="text-xs">{wagePeriod.charAt(0).toUpperCase() + wagePeriod.slice(1)} wage ₹ <input type="number" className="input-field" value={blrWage} onChange={(e) => setBlrWage(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Rent ₹/mo <input type="number" className="input-field" value={blrRent} onChange={(e) => setBlrRent(Number(e.target.value) || 0)} /></label>
            <label className="text-xs">Travel ₹/day <input type="number" className="input-field" value={blrTravelDay} onChange={(e) => setBlrTravelDay(Number(e.target.value) || 0)} /></label>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="kpi-label">MONTHLY CASH AFTER COSTS</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{formatINR(blrComp.monthlyCashAfterCosts)}</div>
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
