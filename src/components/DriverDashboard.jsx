import { useState, useMemo } from 'react';
import {
  Navigation, ClipboardList, IndianRupee, Car, User, CheckCircle2,
  AlertTriangle, Shield, Bus, Truck, Star, CalendarClock, XCircle,
} from 'lucide-react';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { useHashTab } from '../hooks/useHashTab';
import { VEHICLE_CATALOG, formatPaise } from '../types/contracts.ts';
import { isDriverVehicleEligible } from '../domain/commute.ts';
import { isMotoAuthorized } from '../domain/runtimeConfig.ts';
import { describeLocationAge } from '../domain/safety.ts';
import DashboardShell from './DashboardShell';
import ProfileView from './ProfileView';
import LiveMap from './LiveMap';
import StateView, { DataSourceBadge } from './common/StateView.tsx';

function VehicleIllustration({ id }) {
  if (id === 'auto') {
    return (
      <svg width="42" height="28" viewBox="0 0 42 28" aria-hidden="true">
        <path d="M5 19V11l6-5h18l8 6v7H5z" fill="#d97706" opacity="0.24" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="11" cy="21" r="3.5" fill="currentColor" />
        <circle cx="30" cy="21" r="3.5" fill="currentColor" />
      </svg>
    );
  }
  if (id === 'company_bus' || id === 'minibus') {
    return <Bus size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
  }
  if (id === 'van' || id === 'tempo_traveller') {
    return <Truck size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
  }
  return <Car size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
}

export default function DriverDashboard({ onSOS }) {
  const { location } = useUser();
  const { active: demoActive, demoBooking, assignDemoRide, verifyDemoBoarding } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('drive');

  const [vehicles, setVehicles] = useState(() => [
    ...(demoActive
      ? [{
          id: 'veh-demo-auto',
          vehicleClass: 'auto',
          affiliation: 'owned',
          makeModel: 'Bajaj RE Compact',
          colour: 'Yellow / Black',
          registration: 'KA-06-A-8821',
          seats: 3,
          serviceArea: 'Tumakuru & Vasanthanarasapura',
          driverReviewStatus: 'approved',
          vehicleReviewStatus: 'approved',
          docExpiriesISO: {
            licence: '2029-12-31',
            rc: '2030-05-01',
            insurance: '2027-01-20',
            permit: '2028-04-01',
          },
        }]
      : []),
  ]);
  const [activeVehicleId, setActiveVehicleId] = useState(demoActive ? 'veh-demo-auto' : null);
  const [isOnline, setIsOnline] = useState(false);

  const activeVehicle = vehicles.find((v) => v.id === activeVehicleId) || null;
  const eligibility = activeVehicle
    ? isDriverVehicleEligible({
        driverReviewStatus: activeVehicle.driverReviewStatus,
        vehicleReviewStatus: activeVehicle.vehicleReviewStatus,
        vehicleClass: activeVehicle.vehicleClass,
        docExpiriesISO: activeVehicle.docExpiriesISO,
        motoAuthorized: isMotoAuthorized(),
      })
    : { eligible: false, reasons: ['no_active_vehicle'] };

  // Exactly 5 mobile capsule destinations for Cab / Auto Driver
  const tabs = [
    { id: 'drive', label: t('navDrive'), shortLabel: t('navDrive'), icon: <Navigation size={18} /> },
    { id: 'bookings', label: t('navBookings'), shortLabel: t('navBookings'), icon: <ClipboardList size={18} /> },
    { id: 'earnings', label: t('navEarnings'), shortLabel: t('navEarnings'), icon: <IndianRupee size={18} /> },
    { id: 'vehicles', label: t('navVehicles'), shortLabel: t('navVehicles'), icon: <Car size={18} /> },
    { id: 'profile', label: t('navProfile'), shortLabel: t('navProfile'), icon: <User size={18} /> },
  ];

  return (
    <DashboardShell role="Cab / Auto Driver" tabs={tabs} activeTab={tab} setActiveTab={setTab}>
      {tab === 'drive' && (
        <DriverHome
          isOnline={isOnline}
          setIsOnline={setIsOnline}
          activeVehicle={activeVehicle}
          eligibility={eligibility}
          location={location}
          onGoVehicles={() => setTab('vehicles')}
          onSOS={onSOS}
          demoActive={demoActive}
          demoBooking={demoBooking}
          assignDemoRide={assignDemoRide}
          verifyDemoBoarding={verifyDemoBoarding}
        />
      )}
      {tab === 'bookings' && <DriverBookings demoActive={demoActive} />}
      {tab === 'earnings' && <DriverEarnings demoActive={demoActive} />}
      {tab === 'vehicles' && (
        <VehicleWizard
          vehicles={vehicles}
          setVehicles={setVehicles}
          activeVehicleId={activeVehicleId}
          setActiveVehicleId={setActiveVehicleId}
        />
      )}
      {tab === 'profile' && <ProfileView onNavigate={setTab} />}
    </DashboardShell>
  );
}

function getRenewalReminders(docExpiriesISO) {
  if (!docExpiriesISO) return [];
  const nowMs = Date.now();
  const out = [];
  for (const [docKey, iso] of Object.entries(docExpiriesISO)) {
    if (!iso) continue;
    const ms = new Date(iso).getTime();
    if (Number.isNaN(ms)) continue;
    const daysLeft = Math.ceil((ms - nowMs) / (1000 * 60 * 60 * 24));
    if (daysLeft <= 45) {
      out.push({ docKey: docKey.toUpperCase(), iso, daysLeft, expired: daysLeft < 0 });
    }
  }
  return out;
}

function DriverHome({
  isOnline,
  setIsOnline,
  activeVehicle,
  eligibility,
  location,
  onGoVehicles,
  onSOS,
  demoActive,
  demoBooking,
  assignDemoRide,
  verifyDemoBoarding,
}) {
  const [otpInput, setOtpInput] = useState('');
  const [rejectedId, setRejectedId] = useState(null);
  const [msg, setMsg] = useState('');

  const reminders = useMemo(() => getRenewalReminders(activeVehicle?.docExpiriesISO), [activeVehicle]);

  const handleToggleOnline = () => {
    if (!isOnline && !eligibility.eligible) {
      setMsg(`Cannot go online yet (${eligibility.reasons.join(', ')}). Complete the Vehicles wizard first.`);
      return;
    }
    setMsg('');
    setIsOnline((prev) => !prev);
  };

  return (
    <div className="portal-page">
      {/* Status & Actions */}
      <div className="surface-card flex justify-between items-center flex-wrap gap-3">
        <div>
          <span className={isOnline ? 'badge-green' : 'badge-gray'}>
            {isOnline ? 'ONLINE · ELIGIBLE' : 'OFFLINE'}
          </span>
          <h2 style={{ margin: '6px 0 2px' }}>
            {activeVehicle ? `${activeVehicle.registration} (${activeVehicle.vehicleClass})` : 'No active vehicle selected'}
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-dim)' }}>
            GPS: {describeLocationAge(location)} · Verified telemetry only (no simulated drowsiness alerts)
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" className={isOnline ? 'btn btn-outline-red' : 'btn btn-primary'} onClick={handleToggleOnline}>
            {isOnline ? 'Go Offline' : 'Go Online'}
          </button>
          <button type="button" className="btn btn-danger" onClick={onSOS} aria-label="Emergency SOS">
            <Shield size={16} /> SOS
          </button>
        </div>
      </div>

      {/* Document Renewal Reminder Strip */}
      {reminders.length > 0 && (
        <div className="surface-card flex items-start gap-2" style={{ borderLeft: '4px solid var(--tc-amber)' }}>
          <CalendarClock size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: '0.84rem' }}>
            <strong>Document renewal reminder:</strong>{' '}
            {reminders.map((r) => (
              <span key={r.docKey} style={{ marginRight: 10 }}>
                {r.docKey} ({r.expired ? 'expired' : `${r.daysLeft}d left`})
              </span>
            ))}
          </div>
        </div>
      )}

      {!activeVehicle && (
        <div className="info-box">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Register and approve your vehicle before going online. Private auto drivers can register directly.
            <button type="button" className="btn-link" style={{ marginLeft: 8 }} onClick={onGoVehicles}>Open Vehicle Wizard →</button>
          </div>
        </div>
      )}

      {msg && <div className="error-box" role="alert">{msg}</div>}

      <LiveMap height="320px" userLocation={location} />

      {/* Driver Shift KPI Strip eliminating empty desktop canvas */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Today’s Trips</span>
          <span className="kpi-value">{demoActive ? '3' : '0'}</span>
          <span className="kpi-meta">{demoActive ? 'Shift pickups (demo)' : 'Go online for requests'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Today’s Net</span>
          <span className="kpi-value" style={{ color: '#4ade80' }}>{formatPaise(demoActive ? 46550 : 0)}</span>
          <span className="kpi-meta">After 5% platform fee</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Rating</span>
          <span className="kpi-value" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Star size={18} color="#fbbf24" fill="#fbbf24" /> {demoActive ? '4.8' : '—'}
          </span>
          <span className="kpi-meta">{demoActive ? '42 rider reviews (demo)' : 'No ratings yet'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Vehicle Status</span>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {activeVehicle ? activeVehicle.vehicleReviewStatus.toUpperCase() : 'UNREGISTERED'}
          </span>
          <span className="kpi-meta">{activeVehicle ? `${activeVehicle.seats} seats` : 'Add in Vehicles tab'}</span>
        </div>
      </div>

      {/* Incoming dispatch card (Demo 5:15 AM pickup) */}
      {demoActive && demoBooking && isOnline && rejectedId !== demoBooking.id && (
        <div className="surface-card flex-col gap-2" style={{ borderColor: 'var(--primary)' }}>
          <div className="flex justify-between items-start gap-2 flex-wrap">
            <div>
              <span className="badge-active">{demoBooking.status.replace(/_/g, ' ').toUpperCase()}</span>
              <h3 style={{ margin: '6px 0 2px' }}>{demoBooking.pickupLabel} → {demoBooking.dropoffLabel}</h3>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Arrive by pickup: <strong>{demoBooking.pickupAtIST}</strong> · Expected net: {formatPaise(Math.round(demoBooking.farePaise * 0.95))}
              </div>
            </div>
          </div>

          {demoBooking.status === 'searching' && (
            <div className="flex gap-2 flex-wrap">
              <button type="button" className="btn btn-primary flex-1" onClick={assignDemoRide}>
                Accept Dispatch Atomically (Demo)
              </button>
              <button
                type="button"
                className="btn btn-outline-red"
                onClick={() => {
                  setRejectedId(demoBooking.id);
                  setMsg('Ride request declined locally. You remain online for the next request.');
                }}
              >
                <XCircle size={16} /> Reject
              </button>
            </div>
          )}

          {demoBooking.status === 'assigned' && (
            <div className="flex gap-2 flex-wrap">
              <input
                className="input-field"
                aria-label="Passenger 6-digit boarding code"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Ask passenger for 6-digit boarding code"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const res = verifyDemoBoarding(otpInput);
                  setMsg(res.message);
                }}
              >
                Verify Boarding Code
              </button>
            </div>
          )}

          {demoBooking.status === 'in_trip' && (
            <div className="info-box"><CheckCircle2 size={16} /> Trip verified &amp; in progress to VNP Gate 2.</div>
          )}
        </div>
      )}
    </div>
  );
}

function DriverBookings({ demoActive }) {
  const { world } = useDemo();
  return (
    <div className="portal-page">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Scheduled Rides &amp; Shuttle Roster</h2>
        <DataSourceBadge source={demoActive ? 'demo' : 'verified'} />
      </div>
      {!demoActive ? (
        <StateView kind="empty" title="No assigned scheduled departures yet" description="Confirmed shuttle departures and recurring shift pickups will appear here." />
      ) : (
        world.shuttles.map((sh) => (
          <div key={sh.id} className="surface-card flex justify-between items-center flex-wrap gap-2">
            <div>
              <strong>{sh.routeCode} · {sh.departureIST}</strong>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{sh.routeName}</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)' }}>Minimal driver roster: seat counts only (no private HR data)</div>
            </div>
            <span className="badge-green">{sh.reservedSeats}/{sh.capacity} seated</span>
          </div>
        ))
      )}
    </div>
  );
}

function DriverEarnings({ demoActive }) {
  const { t } = useI18n();
  const [period, setPeriod] = useState('daily'); // daily | weekly | monthly

  const figures = useMemo(() => {
    if (!demoActive) return { trips: 0, grossPaise: 0, netPaise: 0, cashPaise: 0, upiPaise: 0 };
    if (period === 'weekly') return { trips: 16, grossPaise: 318500, netPaise: 302575, cashPaise: 120000, upiPaise: 198500 };
    if (period === 'monthly') return { trips: 64, grossPaise: 1294000, netPaise: 1229300, cashPaise: 480000, upiPaise: 814000 };
    return { trips: 3, grossPaise: 49000, netPaise: 46550, cashPaise: 18000, upiPaise: 31000 };
  }, [demoActive, period]);

  const demoTrips = demoActive
    ? [
        { id: 't1', route: 'KSRTC Stand → VNP Gate 2', time: '05:15 AM', farePaise: 24500, mode: 'UPI' },
        { id: 't2', route: 'Sira Gate → Antharasanahalli', time: '08:10 AM', farePaise: 14500, mode: 'Cash' },
        { id: 't3', route: 'Railway Stn → Kyathasandra', time: '01:40 PM', farePaise: 10000, mode: 'UPI' },
      ]
    : [];

  return (
    <div className="portal-page">
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 style={{ margin: 0 }}>Earnings &amp; Payout Ledger</h2>
        <div className="flex gap-1">
          {[
            ['daily', t('daily')],
            ['weekly', t('weekly')],
            ['monthly', t('monthly')],
          ].map(([id, label]) => (
            <button key={id} type="button" className={`badge-outline ${period === id ? 'active' : ''}`} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Gross Fares</span>
          <span className="kpi-value">{formatPaise(figures.grossPaise)}</span>
          <span className="kpi-meta">{figures.trips} completed trip(s)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Net Payable (-5%)</span>
          <span className="kpi-value" style={{ color: '#4ade80' }}>{formatPaise(figures.netPaise)}</span>
          <span className="kpi-meta">{demoActive ? 'Demo fixture' : 'Reconciled ledger'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Cash Direct</span>
          <span className="kpi-value">{formatPaise(figures.cashPaise)}</span>
          <span className="kpi-meta">Collected on board</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">UPI / Settlement</span>
          <span className="kpi-value">{formatPaise(figures.upiPaise)}</span>
          <span className="kpi-meta">Tracked server-side</span>
        </div>
      </div>

      <div className="surface-card flex-col gap-2">
        <h3 style={{ margin: 0 }}>{t('tripHistory')}</h3>
        {demoTrips.length === 0 ? (
          <StateView kind="empty" compact title="No completed trips recorded" description="Completed rides and settlement events will appear here automatically." />
        ) : (
          demoTrips.map((tr) => (
            <div key={tr.id} className="flex justify-between items-center flex-wrap gap-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div>
                <strong>{tr.route}</strong>
                <div className="text-xs" style={{ color: 'var(--text-dim)' }}>{tr.time} · {tr.mode}</div>
              </div>
              <strong>{formatPaise(tr.farePaise)}</strong>
            </div>
          ))
        )}
      </div>

      <div className="surface-card flex justify-between items-center flex-wrap gap-2">
        <div>
          <h3 style={{ margin: 0 }}>{t('ratingsSummary')}</h3>
          <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
            {demoActive ? '4.8 / 5.0 average across 42 verified demo trips' : 'Ratings appear once riders complete verified trips.'}
          </div>
        </div>
        <span className="badge-green"><Star size={13} fill="currentColor" /> {demoActive ? '4.8' : 'N/A'}</span>
      </div>

      <div className="info-box">
        Cash collections and online UPI payouts are tracked separately in the server ledger (<code>ledger_entries</code>). Duplicate payment events cannot double-credit.
      </div>
    </div>
  );
}

function VehicleWizard({ vehicles, setVehicles, activeVehicleId, setActiveVehicleId }) {
  const { t } = useI18n();
  const motoEnabled = isMotoAuthorized();
  const [selectedClass, setSelectedClass] = useState('auto');
  const [affiliation, setAffiliation] = useState('owned');
  const [makeModel, setMakeModel] = useState('');
  const [registration, setRegistration] = useState('');
  const [colour, setColour] = useState('');
  const [serviceArea, setServiceArea] = useState('Tumakuru city & Vasanthanarasapura');
  const [rcExpiry, setRcExpiry] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');
  const [licenceExpiry, setLicenceExpiry] = useState('');
  const [permitExpiry, setPermitExpiry] = useState('');
  const [payoutPref, setPayoutPref] = useState('upi');
  const [error, setError] = useState('');

  const submitVehicle = (e) => {
    e.preventDefault();
    if (!makeModel.trim() || !registration.trim()) {
      setError('Make/model and registration plate number are required.');
      return;
    }
    setError('');
    const cat = VEHICLE_CATALOG.find((v) => v.id === selectedClass);
    const id = `veh_${Date.now()}`;
    setVehicles((prev) => [
      ...prev,
      {
        id,
        vehicleClass: selectedClass,
        affiliation,
        makeModel: makeModel.trim(),
        colour: colour.trim(),
        registration: registration.trim().toUpperCase(),
        seats: cat?.seats || 3,
        serviceArea: serviceArea.trim(),
        payoutPref,
        driverReviewStatus: 'pending',
        vehicleReviewStatus: 'pending',
        docExpiriesISO: {
          licence: licenceExpiry || undefined,
          rc: rcExpiry || undefined,
          insurance: insuranceExpiry || undefined,
          permit: permitExpiry || undefined,
        },
      },
    ]);
    setActiveVehicleId(id);
    setMakeModel('');
    setRegistration('');
    setColour('');
  };

  return (
    <div className="portal-page">
      <h2 style={{ margin: 0 }}>{t('driverVehicleQuestion')}</h2>

      {/* Registered vehicles */}
      {vehicles.length > 0 && (
        <div className="flex-col gap-2">
          {vehicles.map((v) => (
            <div key={v.id} className="surface-card flex justify-between items-center flex-wrap gap-2" style={{ borderColor: activeVehicleId === v.id ? 'var(--primary)' : 'var(--border)' }}>
              <div>
                <strong>{v.registration} — {v.makeModel}</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Class: {v.vehicleClass} · Affiliation: {v.affiliation} · Seats: {v.seats}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={v.vehicleReviewStatus === 'approved' ? 'badge-green' : 'badge-warning'}>
                  {v.vehicleReviewStatus}
                </span>
                <button type="button" className="btn-outline-sm" onClick={() => setActiveVehicleId(v.id)}>
                  {activeVehicleId === v.id ? 'Active' : 'Set Active'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submitVehicle} className="surface-card flex-col gap-3">
        <h3 style={{ margin: 0 }}>Register a Vehicle</h3>
        {error && <div className="error-box">{error}</div>}

        <div className="grid-2">
          {VEHICLE_CATALOG.map((v) => {
            const disabled = v.requiresAreaAuth && !motoEnabled;
            const selected = selectedClass === v.id;
            return (
              <button
                key={v.id}
                type="button"
                disabled={disabled}
                onClick={() => setSelectedClass(v.id)}
                className="role-card"
                style={{
                  minHeight: 88,
                  padding: 12,
                  borderColor: selected ? 'var(--primary)' : 'var(--border)',
                  background: selected ? 'var(--tc-teal-soft)' : 'var(--bg-dark)',
                  opacity: disabled ? 0.5 : 1,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                <VehicleIllustration id={v.id} />
                <strong>{v.label}</strong>
                <span>{disabled ? 'Disabled (area authorization required)' : `${v.seats} usable seats`}</span>
              </button>
            );
          })}
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-affiliation">Ownership / affiliation</label>
            <select id="veh-affiliation" className="input-field" value={affiliation} onChange={(e) => setAffiliation(e.target.value)}>
              <option value="owned">Owned (private)</option>
              <option value="rented">Rented</option>
              <option value="fleet">Fleet partner</option>
              <option value="employer">Employer / Company shuttle</option>
            </select>
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-payout">Payout preference</label>
            <select id="veh-payout" className="input-field" value={payoutPref} onChange={(e) => setPayoutPref(e.target.value)}>
              <option value="upi">UPI / Bank transfer</option>
              <option value="cash">Cash direct</option>
              <option value="company_billing">Company billing</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-model">Make &amp; model *</label>
            <input id="veh-model" className="input-field" placeholder="e.g. Bajaj RE / Maruti WagonR" value={makeModel} onChange={(e) => setMakeModel(e.target.value)} required />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-reg">Registration number *</label>
            <input id="veh-reg" className="input-field" placeholder="KA-06-A-1234" value={registration} onChange={(e) => setRegistration(e.target.value.toUpperCase())} required />
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-colour">Colour</label>
            <input id="veh-colour" className="input-field" placeholder="Yellow / White" value={colour} onChange={(e) => setColour(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-area">Service area</label>
            <input id="veh-area" className="input-field" value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} />
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-lic-exp">Driving licence expiry</label>
            <input id="veh-lic-exp" type="date" className="input-field" value={licenceExpiry} onChange={(e) => setLicenceExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-rc-exp">RC expiry</label>
            <input id="veh-rc-exp" type="date" className="input-field" value={rcExpiry} onChange={(e) => setRcExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-ins-exp">Insurance expiry</label>
            <input id="veh-ins-exp" type="date" className="input-field" value={insuranceExpiry} onChange={(e) => setInsuranceExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="veh-perm-exp">Permit expiry</label>
            <input id="veh-perm-exp" type="date" className="input-field" value={permitExpiry} onChange={(e) => setPermitExpiry(e.target.value)} />
          </div>
        </div>

        <button type="submit" className="btn btn-primary w-100">Submit Vehicle for Review</button>
      </form>
    </div>
  );
}
