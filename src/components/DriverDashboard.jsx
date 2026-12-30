import { useState } from 'react';
import {
  Navigation, ClipboardList, IndianRupee, Car, User, CheckCircle2,
  AlertTriangle, Shield, Bus, Truck,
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

function VehicleIllustration({ id }) {
  // Distinct crisp line-art SVG silhouettes for each vehicle class
  if (id === 'auto') {
    return (
      <svg width="40" height="28" viewBox="0 0 40 28" aria-hidden="true">
        <path d="M5 19V11l6-5h17l7 6v7H5z" fill="#d97706" opacity="0.22" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="11" cy="21" r="3.5" fill="currentColor" />
        <circle cx="29" cy="21" r="3.5" fill="currentColor" />
      </svg>
    );
  }
  if (id === 'company_bus' || id === 'minibus') {
    return <Bus size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
  }
  if (id === 'van') {
    return <Truck size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
  }
  return <Car size={26} color="var(--tc-teal-bright)" aria-hidden="true" />;
}

export default function DriverDashboard({ onSOS }) {
  const { location } = useUser();
  const { active: demoActive, demoBooking, assignDemoRide, verifyDemoBoarding } = useDemo();
  const { t } = useI18n();
  const [tab, setTab] = useHashTab('drive');

  const [vehicles, setVehicles] = useState([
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
            insurance: '2027-08-15',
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
  const [msg, setMsg] = useState('');

  const handleToggleOnline = () => {
    if (!isOnline && !eligibility.eligible) {
      setMsg(`Cannot go online yet (${eligibility.reasons.join(', ')}). Complete the Vehicles wizard first.`);
      return;
    }
    setMsg('');
    setIsOnline((prev) => !prev);
  };

  return (
    <div className="flex-col gap-3">
      <div className="surface-card flex justify-between items-center flex-wrap gap-3">
        <div>
          <span className={isOnline ? 'badge-green' : 'badge-gray'}>
            {isOnline ? 'ONLINE · ELIGIBLE' : 'OFFLINE'}
          </span>
          <h2 style={{ margin: '6px 0 2px' }}>
            {activeVehicle ? `${activeVehicle.registration} (${activeVehicle.vehicleClass})` : 'No active vehicle selected'}
          </h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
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

      {!activeVehicle && (
        <div className="info-box">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Register and approve your vehicle before going online. Private auto drivers can register directly!
            <button type="button" className="btn-link" style={{ marginLeft: 8 }} onClick={onGoVehicles}>Open Vehicle Wizard →</button>
          </div>
        </div>
      )}

      {msg && <div className="error-box" role="alert">{msg}</div>}

      <LiveMap height="240px" userLocation={location} />

      {/* Incoming dispatch card (Demo 5:15 AM pickup) */}
      {demoActive && demoBooking && isOnline && (
        <div className="surface-card flex-col gap-2" style={{ borderColor: 'var(--primary)' }}>
          <div className="flex justify-between items-start gap-2">
            <div>
              <span className="badge-active">{demoBooking.status.replace(/_/g, ' ').toUpperCase()}</span>
              <h3 style={{ margin: '6px 0 2px' }}>{demoBooking.pickupLabel} → {demoBooking.dropoffLabel}</h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Arrive by pickup: <strong>{demoBooking.pickupAtIST}</strong> · Expected net: {formatPaise(Math.round(demoBooking.farePaise * 0.95))}
              </div>
            </div>
          </div>

          {demoBooking.status === 'searching' && (
            <button type="button" className="btn btn-primary" onClick={assignDemoRide}>
              Accept Dispatch Atomically (Demo)
            </button>
          )}

          {demoBooking.status === 'assigned' && (
            <div className="flex gap-2 flex-wrap">
              <input
                className="input-field"
                style={{ flex: 1, minWidth: 160 }}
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
    <div className="flex-col gap-3">
      <h2 style={{ margin: 0 }}>Scheduled Rides &amp; Shuttle Roster</h2>
      {!demoActive ? (
        <div className="surface-card text-center" style={{ padding: 28 }}>No assigned scheduled departures yet.</div>
      ) : (
        world.shuttles.map((sh) => (
          <div key={sh.id} className="surface-card flex justify-between items-center flex-wrap gap-2">
            <div>
              <strong>{sh.routeCode} · {sh.departureIST}</strong>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{sh.routeName}</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>Minimal driver roster: seat counts only (no private HR data)</div>
            </div>
            <span className="badge-green">{sh.reservedSeats}/{sh.capacity} seated</span>
          </div>
        ))
      )}
    </div>
  );
}

function DriverEarnings({ demoActive }) {
  return (
    <div className="flex-col gap-3">
      <h2 style={{ margin: 0 }}>Earnings &amp; Payout Ledger</h2>
      <div className="grid-2">
        <div className="surface-card">
          <div className="text-xs" style={{ color: 'var(--text-dim)' }}>GROSS FARES (RECONCILED)</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{formatPaise(demoActive ? 24500 : 0)}</div>
        </div>
        <div className="surface-card">
          <div className="text-xs" style={{ color: 'var(--text-dim)' }}>NET PAYABLE (AFTER 5% FEE)</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#4ade80' }}>{formatPaise(demoActive ? 23275 : 0)}</div>
        </div>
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
    <div className="flex-col gap-3">
      <h2 style={{ margin: 0 }}>{t('driverVehicleQuestion')}</h2>

      {/* Registered vehicles */}
      {vehicles.length > 0 && (
        <div className="flex-col gap-2">
          {vehicles.map((v) => (
            <div key={v.id} className="surface-card flex justify-between items-center flex-wrap gap-2" style={{ borderColor: activeVehicleId === v.id ? 'var(--primary)' : 'var(--border)' }}>
              <div>
                <strong>{v.registration} — {v.makeModel}</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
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
                  minHeight: 82,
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
            <label className="input-label">Ownership / affiliation</label>
            <select className="input-field" value={affiliation} onChange={(e) => setAffiliation(e.target.value)}>
              <option value="owned">Owned (private)</option>
              <option value="rented">Rented</option>
              <option value="fleet">Fleet partner</option>
              <option value="employer">Employer / Company shuttle</option>
            </select>
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Payout preference</label>
            <select className="input-field" value={payoutPref} onChange={(e) => setPayoutPref(e.target.value)}>
              <option value="upi">UPI / Bank transfer</option>
              <option value="cash">Cash direct</option>
              <option value="company_billing">Company billing</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label">Make &amp; model *</label>
            <input className="input-field" placeholder="e.g. Bajaj RE / Maruti WagonR" value={makeModel} onChange={(e) => setMakeModel(e.target.value)} required />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Registration number *</label>
            <input className="input-field" placeholder="KA-06-A-1234" value={registration} onChange={(e) => setRegistration(e.target.value.toUpperCase())} required />
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label">Colour</label>
            <input className="input-field" placeholder="Yellow / White" value={colour} onChange={(e) => setColour(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Service area</label>
            <input className="input-field" value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} />
          </div>
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label">Driving licence expiry</label>
            <input type="date" className="input-field" value={licenceExpiry} onChange={(e) => setLicenceExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">RC expiry</label>
            <input type="date" className="input-field" value={rcExpiry} onChange={(e) => setRcExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Insurance expiry</label>
            <input type="date" className="input-field" value={insuranceExpiry} onChange={(e) => setInsuranceExpiry(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label">Permit expiry</label>
            <input type="date" className="input-field" value={permitExpiry} onChange={(e) => setPermitExpiry(e.target.value)} />
          </div>
        </div>

        <button type="submit" className="btn btn-primary w-100">Submit Vehicle for Review</button>
      </form>
    </div>
  );
}
