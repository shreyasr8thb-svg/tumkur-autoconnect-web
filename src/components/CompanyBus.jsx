import { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Bus, ArrowLeft, Users, CheckCircle2, Clock } from 'lucide-react';
import { db } from '../firebase';
import { useUser } from '../context/UserContext';
import { useDemo } from '../context/DemoContext.tsx';
import LiveMap from './LiveMap';

export default function CompanyBus({ onBack }) {
  const { profile } = useUser();
  const { active: demoActive, world, reserveShuttleSeat } = useDemo();
  const [liveDepartures, setLiveDepartures] = useState([]);
  const [feedback, setFeedback] = useState('');
  const [reservedIds, setReservedIds] = useState([]);

  useEffect(() => {
    if (demoActive || !profile?.companyId) return undefined;
    const q = query(
      collection(db, 'shuttle_departures'),
      where('companyIds', 'array-contains', profile.companyId),
    );
    return onSnapshot(
      q,
      (snap) => setLiveDepartures(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setLiveDepartures([]),
    );
  }, [demoActive, profile?.companyId]);

  const departures = demoActive ? world.shuttles : (profile?.companyId ? liveDepartures : []);

  const handleReserve = (dep) => {
    if (demoActive) {
      const res = reserveShuttleSeat(dep.id);
      setReservedIds((prev) => Array.from(new Set([...prev, dep.id])));
      setFeedback(
        res.status === 'confirmed'
          ? `Seat confirmed on ${dep.routeCode} (${dep.departureIST}).`
          : `Bus is full — added to waitlist for ${dep.routeCode}.`,
      );
      return;
    }
    setFeedback('Live seat reservation requires the configured server command backend (/api/commands/transport.reserveShuttleSeat). No fake seat was confirmed.');
  };

  const markers = demoActive
    ? world.companies.flatMap((c) =>
        c.sites.map((s) => ({
          id: s.id,
          lat: s.lat,
          lng: s.lng,
          label: `${s.gateName} (Demo)`,
          kind: 'gate',
          popup: `<strong>${c.name}</strong><br/>${s.name} · ${s.gateName}`,
        })),
      )
    : [];

  return (
    <div className="flex-col gap-3">
      <div className="flex items-center gap-2">
        {onBack && (
          <button type="button" onClick={onBack} className="btn-outline-sm" aria-label="Back">
            <ArrowLeft size={16} /> Back
          </button>
        )}
        <h3 style={{ margin: 0 }}>Pooled Shuttles &amp; Company Buses</h3>
      </div>

      <LiveMap height="220px" markers={markers} />

      {feedback && (
        <div className="info-box" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{feedback}</span>
        </div>
      )}

      {departures.length === 0 ? (
        <div className="surface-card text-center flex-col items-center gap-2" style={{ padding: 28 }}>
          <Bus size={32} color="var(--text-dim)" />
          <strong>No verified shuttle departures yet</strong>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>
            {profile?.companyId
              ? 'Your company transport coordinator has not published any departures.'
              : 'Link with a verified company or obtain a guest pass to reserve restricted shuttle seats.'}
          </p>
        </div>
      ) : (
        departures.map((dep) => {
          const seatsLeft = Math.max(0, dep.capacity - dep.reservedSeats);
          const already = reservedIds.includes(dep.id);
          return (
            <div key={dep.id} className="surface-card flex-col gap-2">
              <div className="flex justify-between items-start gap-2 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="badge-gray">{dep.routeCode}</span>
                    {dep.guestPassAllowed && <span className="badge-outline">Guest pass eligible</span>}
                    {dep.isFictionalDemo && <span className="badge-warning">DEMO</span>}
                  </div>
                  <div style={{ fontWeight: 700, marginTop: 4 }}>{dep.routeName}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{dep.vehicleLabel}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{dep.departureIST}</div>
                  <div className={seatsLeft <= 2 ? 'badge-warning' : 'badge-green'} style={{ marginTop: 4 }}>
                    <Users size={12} /> {dep.reservedSeats}/{dep.capacity} reserved
                  </div>
                </div>
              </div>
              {Array.isArray(dep.stops) && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                  Stops: {dep.stops.join(' → ')}
                </div>
              )}
              <div className="flex justify-between items-center gap-2 flex-wrap mt-1">
                <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={12} /> Waitlist: {dep.waitlistCount || 0}
                </span>
                <button
                  type="button"
                  className={seatsLeft === 0 ? 'btn btn-outline' : 'btn btn-primary'}
                  disabled={already}
                  onClick={() => handleReserve(dep)}
                >
                  {already ? 'Reserved' : seatsLeft === 0 ? 'Join Waitlist' : 'Reserve 1 Seat'}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
