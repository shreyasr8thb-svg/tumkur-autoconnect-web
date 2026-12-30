/**
 * Commute pricing, dispatch eligibility, trip state machine, shuttle capacity,
 * and payment ledger rules. All money is represented in integer paise.
 */
import { VEHICLE_CATALOG, type TripStatus, type VehicleClassId } from '../types/contracts.ts';

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Haversine straight-line distance in km — strictly for vehicle shortlisting,
 * NEVER presented as a routed road fare!
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * sinLon * sinLon;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export interface QuoteBreakdown {
  quoteId: string;
  vehicleClass: VehicleClassId;
  routeSource: 'provider' | 'estimate';
  distanceKm: number;
  durationMinutes: number;
  baseFarePaise: number;
  distanceChargePaise: number;
  timeChargePaise: number;
  totalFarePaise: number;
  employerSubsidyPaise: number;
  passengerPayablePaise: number;
  estimatedDriverNetPaise: number;
  platformFeePaise: number;
  expiresAtMs: number;
  cancellationTerms: string;
}

export function buildServerQuote(input: {
  quoteId: string;
  vehicleClass: VehicleClassId;
  distanceKm: number;
  durationMinutes: number;
  routeSource: 'provider' | 'estimate';
  employerSubsidyPaise?: number;
  platformFeeBps?: number; // basis points, e.g., 500 = 5%
  motoAuthorized?: boolean;
  nowMs?: number;
  ttlMs?: number;
}): { ok: true; quote: QuoteBreakdown } | { ok: false; reason: string } {
  const spec = VEHICLE_CATALOG.find((v) => v.id === input.vehicleClass);
  if (!spec) return { ok: false, reason: 'unknown_vehicle_class' };
  if (spec.requiresAreaAuth && !input.motoAuthorized) {
    return { ok: false, reason: 'moto_not_authorized_in_area' };
  }
  if (!Number.isFinite(input.distanceKm) || input.distanceKm < 0) {
    return { ok: false, reason: 'invalid_distance' };
  }
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes < 0) {
    return { ok: false, reason: 'invalid_duration' };
  }

  const baseFarePaise = spec.baseFarePaise;
  const distanceChargePaise = Math.round(input.distanceKm * spec.perKmPaise);
  const timeChargePaise = Math.round(input.durationMinutes * spec.perMinPaise);
  const rawTotal = baseFarePaise + distanceChargePaise + timeChargePaise;
  const totalFarePaise = spec.id === 'company_bus' ? 0 : Math.max(spec.minFarePaise, rawTotal);

  const employerSubsidyPaise = Math.min(
    totalFarePaise,
    Math.max(0, Math.round(input.employerSubsidyPaise ?? 0)),
  );
  const passengerPayablePaise = totalFarePaise - employerSubsidyPaise;

  const feeBps = Math.max(0, Math.min(2500, input.platformFeeBps ?? 500));
  const platformFeePaise = Math.round((totalFarePaise * feeBps) / 10_000);
  const estimatedDriverNetPaise = Math.max(0, totalFarePaise - platformFeePaise);

  const nowMs = input.nowMs ?? Date.now();
  const ttlMs = input.ttlMs ?? 5 * 60_000;

  return {
    ok: true,
    quote: {
      quoteId: input.quoteId,
      vehicleClass: input.vehicleClass,
      routeSource: input.routeSource,
      distanceKm: Math.round(input.distanceKm * 100) / 100,
      durationMinutes: Math.max(1, Math.round(input.durationMinutes)),
      baseFarePaise,
      distanceChargePaise,
      timeChargePaise,
      totalFarePaise,
      employerSubsidyPaise,
      passengerPayablePaise,
      estimatedDriverNetPaise,
      platformFeePaise,
      expiresAtMs: nowMs + ttlMs,
      cancellationTerms: 'Free cancellation until driver arrives. Late-shift safety cancellations carry no fee.',
    },
  };
}

export const TRIP_TRANSITIONS: Readonly<Record<TripStatus, readonly TripStatus[]>> = {
  quoted: ['searching', 'cancelled', 'timeout'],
  searching: ['assigned', 'cancelled', 'timeout'],
  assigned: ['approaching', 'cancelled', 'reassigned', 'no_show'],
  approaching: ['arrived', 'cancelled', 'reassigned', 'no_show'],
  arrived: ['pickup_verified', 'cancelled', 'reassigned', 'no_show'],
  pickup_verified: ['in_trip', 'cancelled', 'disputed'],
  in_trip: ['completed', 'disputed'],
  completed: ['disputed'],
  cancelled: [],
  timeout: ['searching'],
  reassigned: ['searching', 'assigned', 'cancelled'],
  no_show: ['disputed'],
  disputed: ['completed', 'cancelled'],
};

export function canTransitionTrip(from: TripStatus, to: TripStatus): boolean {
  return TRIP_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface DriverEligibilityInput {
  driverReviewStatus: string;
  vehicleReviewStatus: string;
  vehicleClass: VehicleClassId;
  docExpiriesISO: {
    licence?: string;
    rc?: string;
    insurance?: string;
    permit?: string;
  };
  affiliationStatus?: string;
  motoAuthorized?: boolean;
  nowISO?: string;
}

export function isDriverVehicleEligible(input: DriverEligibilityInput): {
  eligible: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  const todayISO = (input.nowISO ?? new Date().toISOString()).slice(0, 10);

  if (input.driverReviewStatus !== 'approved') reasons.push('driver_not_approved');
  if (input.vehicleReviewStatus !== 'approved') reasons.push('vehicle_not_approved');
  if (input.affiliationStatus && input.affiliationStatus !== 'approved') {
    reasons.push('affiliation_not_approved');
  }
  if (input.vehicleClass === 'moto' && !input.motoAuthorized) {
    reasons.push('moto_area_not_authorized');
  }
  for (const [docName, exp] of Object.entries(input.docExpiriesISO)) {
    if (!exp) {
      reasons.push(`missing_${docName}_expiry`);
    } else if (exp < todayISO) {
      reasons.push(`expired_${docName}`);
    }
  }
  return { eligible: reasons.length === 0, reasons };
}

export const MAX_BOARDING_OTP_ATTEMPTS = 5;

export function verifyBoardingAttempt(input: {
  expectedCode: string;
  submittedCode: string;
  attemptsSoFar: number;
  expiresAtMs: number;
  alreadyVerified: boolean;
  nowMs?: number;
}): {
  ok: boolean;
  attemptsNext: number;
  reason: 'ok' | 'locked' | 'expired' | 'already_verified' | 'mismatch';
} {
  const nowMs = input.nowMs ?? Date.now();
  if (input.alreadyVerified) {
    return { ok: false, attemptsNext: input.attemptsSoFar, reason: 'already_verified' };
  }
  if (input.attemptsSoFar >= MAX_BOARDING_OTP_ATTEMPTS) {
    return { ok: false, attemptsNext: input.attemptsSoFar, reason: 'locked' };
  }
  if (nowMs > input.expiresAtMs) {
    return { ok: false, attemptsNext: input.attemptsSoFar, reason: 'expired' };
  }
  if (input.expectedCode !== input.submittedCode.trim()) {
    return { ok: false, attemptsNext: input.attemptsSoFar + 1, reason: 'mismatch' };
  }
  return { ok: true, attemptsNext: input.attemptsSoFar + 1, reason: 'ok' };
}

export interface LedgerEntry {
  id: string;
  eventId: string; // replay-safe key
  accountId: string;
  category:
    | 'ride_fare'
    | 'employer_subsidy'
    | 'platform_fee'
    | 'refund'
    | 'canteen_topup'
    | 'canteen_debit'
    | 'payroll_adjustment'
    | 'driver_payout';
  direction: 'credit' | 'debit';
  amountPaise: number;
  method: 'cash' | 'upi' | 'company_billing' | 'payroll_deduction' | 'adjustment';
  status: 'pending' | 'confirmed' | 'failed';
  createdAtMs: number;
  note?: string;
}

export function reconcileAccountBalancePaise(entries: readonly LedgerEntry[]): number {
  const seenEvents = new Set<string>();
  let balance = 0;
  for (const e of entries) {
    if (e.status !== 'confirmed') continue;
    const dedupeKey = `${e.eventId}:${e.accountId}:${e.category}:${e.direction}`;
    if (seenEvents.has(dedupeKey)) continue;
    seenEvents.add(dedupeKey);
    balance += e.direction === 'credit' ? e.amountPaise : -e.amountPaise;
  }
  return balance;
}
