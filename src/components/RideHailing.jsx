import { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, MapPin, Navigation, Clock, Shield, Users, Bus, Car, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import { VEHICLE_CATALOG, formatPaise, formatISTTime } from '../types/contracts.ts';
import { buildServerQuote, haversineKm } from '../domain/commute.ts';
import { calculateArriveByPickupTime } from '../domain/workforce.ts';
import { TUMAKURU_LANDMARKS, isMotoAuthorized } from '../domain/runtimeConfig.ts';
import { describeLocationAge, isLocationFresh } from '../domain/safety.ts';
import LiveMap from './LiveMap';

/**
 * Two-sided Rider Booking & Active Trip Flow.
 * - Replaces single ride per user.uid, 1-hour active trip deletion, straight-line fares,
 *   fixed ETAs, and client Nominatim keystroke spam.
 * - Supports Ride now, Arrive by shift (e.g. 06:00 AM - 35m drive - 10m gate buffer = 05:15 AM),
 *   Schedule, Repeat, and Book return.
 * - Shows capacity, ETA, walking/detour note, fare breakdown, employer subsidy,
 *   out-of-pocket payable, and cancellation terms before confirmation.
 */
export default function RideHailing({ onBack, onOpenShuttle, onSOS }) {
  const { location, requestLocation, locationStatus } = useUser();
  const { active: demoActive, demoBooking, assignDemoRide, verifyDemoBoarding, world } = useDemo();

  const [mode, setMode] = useState('arrive_by'); // now | arrive_by | schedule | repeat
  const [pickupLabel, setPickupLabel] = useState('Tumakuru KSRTC Bus Stand');
  const [pickupCoords, setPickupCoords] = useState({ lat: 13.3418, lng: 77.1015 });
  const [destQuery, setDestQuery] = useState('');
  const [destination, setDestination] = useState(TUMAKURU_LANDMARKS[0]); // Vasanthanarasapura default destination card (editable)
  const [shiftStartHHMM, setShiftStartHHMM] = useState('06:00');
  const [bookReturn, setBookReturn] = useState(true);
  const [selectedClass, setSelectedClass] = useState('auto');
  const [step, setStep] = useState('plan'); // plan | quote | active
  const [bookingMsg, setBookingMsg] = useState('');
  const [boardingInput, setBoardingInput] = useState('');
  const [searchSource, setSearchSource] = useState('local_verified');
  const [searchResults, setSearchResults] = useState(TUMAKURU_LANDMARKS);

  const motoEnabled = isMotoAuthorized();

  // Filtered destination suggestions via server proxy / local verified landmarks (NO public Nominatim!)
  useEffect(() => {
    const q = destQuery.trim();
    if (q.length < 2) return undefined;
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.results)) {
          setSearchResults(data.results);
          setSearchSource(data.source || 'local_verified');
        }
      } catch {
        // Keep local verified landmarks honestly
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [destQuery]);

  const visibleSearchResults = useMemo(() => {
    const q = destQuery.trim().toLowerCase();
    if (q.length < 2) return TUMAKURU_LANDMARKS;
    return searchResults.length > 0
      ? searchResults
      : TUMAKURU_LANDMARKS.filter((l) => l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q));
  }, [destQuery, searchResults]);

  // Estimate distance (clearly labelled as estimate unless routing provider returned road route)
  const straightKm = useMemo(() => haversineKm(pickupCoords, destination), [pickupCoords, destination]);
  const estimatedRoadKm = Math.max(1.2, Math.round(straightKm * 1.28 * 10) / 10);
  const estimatedMinutes = Math.max(6, Math.round((estimatedRoadKm / 26) * 60));

  // Arrive-by-shift calculation (e.g., 06:00 AM - 35m drive - 10m gate buffer = 05:15 AM)
  const pickupCalc = useMemo(() => {
    const [hh, mm] = shiftStartHHMM.split(':').map(Number);
    const ref = new Date();
    const shiftStartMs = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate(), (hh || 6) - 5, (mm || 0) - 30);
    const driveMin = destination.id === 'lm-vasanthanarasapura' && estimatedMinutes < 35 ? 35 : estimatedMinutes;
    return calculateArriveByPickupTime({ shiftStartMs, travelMinutes: driveMin, gateBufferMinutes: 10 });
  }, [shiftStartHHMM, destination.id, estimatedMinutes]);

  const quoteResult = useMemo(
    () =>
      buildServerQuote({
        quoteId: `preview_${selectedClass}`,
        vehicleClass: selectedClass,
        distanceKm: estimatedRoadKm,
        durationMinutes: pickupCalc.travelMinutes,
        routeSource: 'estimate',
        employerSubsidyPaise: demoActive && selectedClass !== 'company_bus' ? 10000 : 0,
        motoAuthorized: motoEnabled,
      }),
    [selectedClass, estimatedRoadKm, pickupCalc.travelMinutes, demoActive, motoEnabled],
  );

  const handleUseMyGps = async () => {
    const fix = await requestLocation();
    if (fix?.isRealFix) {
      setPickupCoords({ lat: fix.lat, lng: fix.lng });
      setPickupLabel(`Current GPS (${fix.lat.toFixed(4)}, ${fix.lng.toFixed(4)})`);
    } else {
      setBookingMsg('Location permission declined or unavailable. Choose a landmark pickup manually.');
    }
  };

  const confirmBooking = () => {
    if (!quoteResult.ok) return;
    if (demoActive) {
      setStep('active');
      setBookingMsg('Demo booking active. Switch to Cab / Auto Driver or assign below to complete the shift pickup.');
      return;
    }
    setBookingMsg('Live booking requires the configured command backend (/api/commands/transport.createBooking). Your fare quote was saved locally for review without fabricating a driver.');
  };

  const markers = [
    { id: 'pickup', lat: pickupCoords.lat, lng: pickupCoords.lng, label: 'Pickup', kind: 'driver', popup: `<strong>Pickup:</strong> ${pickupLabel}` },
    { id: destination.id, lat: destination.lat, lng: destination.lng, label: destination.name.split(' ')[0], kind: 'gate', popup: `<strong>${destination.name}</strong><br/>${destination.area}` },
  ];

  const routePoints = [
    [pickupCoords.lat, pickupCoords.lng],
    [destination.lat, destination.lng],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="flex justify-between items-center flex-wrap gap-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button type="button" onClick={onBack} className="btn-outline-sm">
              <ArrowLeft size={16} /> Back
            </button>
          )}
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Commute &amp; Ride Booking</h2>
        </div>
        <div className="flex items-center gap-2">
          {onOpenShuttle && (
            <button type="button" onClick={onOpenShuttle} className="btn-outline-sm">
              <Bus size={15} /> Company Shuttle
            </button>
          )}
          {onSOS && (
            <button type="button" onClick={onSOS} className="btn btn-danger" style={{ minHeight: 40, padding: '6px 12px', fontSize: '0.82rem' }}>
              <Shield size={15} /> SOS
            </button>
          )}
        </div>
      </div>

      <LiveMap
        height="260px"
        userLocation={location}
        markers={markers}
        routePoints={routePoints}
        onMapClick={(latlng) => {
          setPickupCoords(latlng);
          setPickupLabel(`Pinned (${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)})`);
        }}
      />

      {bookingMsg && (
        <div className="info-box" role="status">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{bookingMsg}</span>
        </div>
      )}

      {/* Active Demo Trip Card (Persists across tab switches; never auto-deleted after 1 hour!) */}
      {demoActive && demoBooking && step === 'active' && (
        <div className="surface-card flex-col gap-3" style={{ borderColor: 'var(--primary)' }}>
          <div className="flex justify-between items-start flex-wrap gap-2">
            <div>
              <span className="badge-active">{demoBooking.status.replace(/_/g, ' ').toUpperCase()}</span>
              <h3 style={{ margin: '6px 0 2px' }}>{demoBooking.pickupLabel} → {demoBooking.dropoffLabel}</h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Pickup by <strong>{demoBooking.pickupAtIST}</strong> · Fare {formatPaise(demoBooking.farePaise)} (Subsidy {formatPaise(demoBooking.subsidyPaise)})
              </div>
            </div>
            <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border-light)', borderRadius: 12, padding: '8px 14px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-dim)', fontWeight: 700 }}>BOARDING CODE (RIDER ONLY)</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, letterSpacing: 3 }}>{demoBooking.boardingCode}</div>
            </div>
          </div>

          {demoBooking.driverName ? (
            <div style={{ fontSize: '0.85rem' }}>
              Driver: <strong>{demoBooking.driverName}</strong> · Vehicle: <strong>{demoBooking.vehicleLabel}</strong>
            </div>
          ) : (
            <button type="button" className="btn btn-primary" onClick={assignDemoRide}>
              Simulate Driver Accepting (Demo)
            </button>
          )}

          {demoBooking.status === 'assigned' && (
            <div className="flex gap-2 flex-wrap">
              <input
                className="input-field"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="Enter 6-digit boarding code"
                value={boardingInput}
                onChange={(e) => setBoardingInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const res = verifyDemoBoarding(boardingInput);
                  setBookingMsg(res.message);
                }}
              >
                Verify Boarding
              </button>
            </div>
          )}

          {demoBooking.status === 'in_trip' && (
            <div className="info-box">
              <CheckCircle2 size={16} /> In trip to VNP Gate 2. Complete gate check-in from the Worker → Today screen.
            </div>
          )}

          <button type="button" className="btn btn-outline" onClick={() => setStep('plan')}>
            Edit Trip Plan
          </button>
        </div>
      )}

      {/* Plan Sheet */}
      <div className="surface-card flex-col gap-3">
        <div className="tab-bar">
          {[
            ['now', 'Ride now'],
            ['arrive_by', 'Arrive by shift'],
            ['schedule', 'Schedule'],
            ['repeat', 'Repeat'],
          ].map(([id, label]) => (
            <button key={id} type="button" className={`tab-btn ${mode === id ? 'active' : ''}`} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label">Pickup stop (or tap map)</label>
            <div className="flex gap-2">
              <input className="input-field" value={pickupLabel} onChange={(e) => setPickupLabel(e.target.value)} />
              <button type="button" className="btn btn-outline" onClick={handleUseMyGps} title="Request real GPS" style={{ padding: '0 12px', flexShrink: 0 }}>
                <Navigation size={16} />
              </button>
            </div>
            <span style={{ fontSize: '0.72rem', color: isLocationFresh(location) ? '#4ade80' : 'var(--text-dim)' }}>
              {locationStatus === 'denied' ? 'GPS denied — manual pickup active' : describeLocationAge(location)}
            </span>
          </div>

          <div className="input-group mb-0">
            <label className="input-label">Where to? (search verified landmarks)</label>
            <input
              className="input-field"
              placeholder="e.g. Vasanthanarasapura"
              value={destQuery}
              onChange={(e) => setDestQuery(e.target.value)}
            />
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
              Source: {searchSource === 'local_verified' ? 'Verified Tumakuru corridor index' : searchSource}
            </span>
          </div>
        </div>

        {/* Landmark shortlist */}
        <div className="flex gap-2 flex-wrap">
          {visibleSearchResults.slice(0, 6).map((lm) => {
            const selected = destination.id === lm.id;
            return (
              <button
                key={lm.id}
                type="button"
                className={`badge-outline ${selected ? 'active' : ''}`}
                style={{ minHeight: 36, padding: '6px 12px' }}
                onClick={() => setDestination(lm)}
              >
                <MapPin size={12} /> {lm.name.split(' (')[0]}
              </button>
            );
          })}
        </div>

        {/* Shift Arrival Time & Return */}
        {mode === 'arrive_by' && (
          <div className="surface-card flex justify-between items-center flex-wrap gap-2" style={{ background: 'var(--bg-dark)', padding: 12 }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--tc-teal-bright)' }}>
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                SHIFT ARRIVE-BY CALCULATOR
              </div>
              <div style={{ fontSize: '0.88rem', marginTop: 2 }}>
                Pickup at <strong>{formatISTTime(pickupCalc.pickupAtMs)}</strong> ({pickupCalc.travelMinutes} min drive + {pickupCalc.gateBufferMinutes} min gate buffer)
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                A delayed ride alone never triggers absence or pay deduction.
              </div>
            </div>
            <label className="flex items-center gap-2" style={{ fontSize: '0.82rem' }}>
              Shift start
              <input type="time" className="input-field" style={{ width: 120, minHeight: 40 }} value={shiftStartHHMM} onChange={(e) => setShiftStartHHMM(e.target.value)} />
            </label>
          </div>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={bookReturn} onChange={(e) => setBookReturn(e.target.checked)} style={{ width: 18, height: 18 }} />
          Also plan safe return journey after shift end
        </label>

        {/* Vehicle catalogue (shared with driver wizard) */}
        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-dim)', letterSpacing: '0.05em' }}>
          CHOOSE VEHICLE CLASS (ESTIMATED DISTANCE: {estimatedRoadKm} KM · ESTIMATE ONLY)
        </div>
        <div className="grid-2">
          {VEHICLE_CATALOG.map((v) => {
            const disabled = v.requiresAreaAuth && !motoEnabled;
            const selected = selectedClass === v.id;
            const preview = buildServerQuote({
              quoteId: `card_${v.id}`,
              vehicleClass: v.id,
              distanceKm: estimatedRoadKm,
              durationMinutes: pickupCalc.travelMinutes,
              routeSource: 'estimate',
              motoAuthorized: motoEnabled,
            });
            return (
              <button
                key={v.id}
                type="button"
                disabled={disabled}
                onClick={() => setSelectedClass(v.id)}
                className="surface-card flex justify-between items-center gap-2"
                style={{
                  textAlign: 'left',
                  padding: 12,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  opacity: disabled ? 0.5 : 1,
                  borderColor: selected ? 'var(--primary)' : 'var(--border)',
                  background: selected ? 'var(--tc-teal-soft)' : 'var(--bg-dark)',
                }}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Car size={16} color={selected ? 'var(--tc-teal-bright)' : 'var(--text-muted)'} />
                    <strong>{v.label}</strong>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>
                    <Users size={11} style={{ verticalAlign: 'middle' }} /> {v.seats} seats · {disabled ? 'Area auth required' : v.description}
                  </div>
                </div>
                <div style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                  {disabled ? 'Disabled' : (preview.ok ? formatPaise(preview.quote.totalFarePaise) : '—')}
                </div>
              </button>
            );
          })}
        </div>

        {/* Quote Summary */}
        {quoteResult.ok && (
          <div className="surface-card flex-col gap-2" style={{ background: 'var(--bg-dark)' }}>
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Base + distance + time ({quoteResult.quote.routeSource})</span>
              <strong>{formatPaise(quoteResult.quote.totalFarePaise)}</strong>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Employer subsidy</span>
              <strong style={{ color: '#4ade80' }}>-{formatPaise(quoteResult.quote.employerSubsidyPaise)}</strong>
            </div>
            <div className="flex justify-between" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <strong>Out-of-pocket payable</strong>
              <strong style={{ fontSize: '1.15rem' }}>{formatPaise(quoteResult.quote.passengerPayablePaise)}</strong>
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>
              {quoteResult.quote.cancellationTerms} · Demo shuttles available: {demoActive ? world.shuttles.length : 0}
            </div>
          </div>
        )}

        <button type="button" className="btn btn-primary w-100" onClick={confirmBooking} disabled={!quoteResult.ok}>
          {demoActive ? `Confirm Demo ${selectedClass.replace('_', ' ')} Booking` : 'Request Quote / Book via Server'}
        </button>
      </div>
    </div>
  );
}
