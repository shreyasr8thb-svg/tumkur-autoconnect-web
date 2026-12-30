/**
 * Workforce shift coverage & 7/30/60-day forecasting engine.
 * Formula: confirmedGap = max(0, requiredPositions - distinctQualifiedConfirmedAvailable)
 * Handles cross-midnight shifts, rest intervals, travel buffers, approved leave,
 * training, multi-skill de-duplication, and cascade gap checks.
 * Never predicts individual worker behavior.
 */

export interface WorkerAvailability {
  uid: string;
  trades: string[];
  confirmedShiftIds: string[];
  onLeaveDates: string[]; // YYYY-MM-DD (IST)
  inTrainingShiftIds: string[];
  assignedWindows: Array<{ shiftId: string; startMs: number; endMs: number }>;
}

export interface ShiftDemand {
  id: string;
  plantId: string;
  lineId: string;
  machineId: string;
  trade: string;
  dateIST: string; // YYYY-MM-DD
  startMs: number;
  endMs: number; // > startMs even when crossing midnight
  requiredCount: number;
  assignedUids: string[];
  confirmedUids: string[];
  checkedInUids: string[];
  onLeaveUids: string[];
  transportExceptionsCount: number;
}

export interface ShiftCoverageSummary {
  shiftId: string;
  required: number;
  assigned: number;
  confirmed: number;
  onLeave: number;
  checkedIn: number;
  confirmedAvailable: number;
  uncovered: number;
  transportExceptions: number;
}

export interface ForecastHorizonPoint {
  dateIST: string;
  required: number;
  distinctQualifiedAvailable: number;
  confirmedGap: number;
  seasonalRiskDelta: number;
  assumptions: string[];
}

export interface SeasonalScenario {
  name: string;
  startDateIST: string;
  endDateIST: string;
  aggregateAbsenceRate: number; // e.g., 0.12 for 12% festival/harvest aggregate buffer
}

export const DEFAULT_MIN_REST_MS = 10 * 60 * 60 * 1000; // 10 hours between shifts

export function computeShiftWindowMs(
  dateIST: string,
  startHHMM: string,
  durationMinutes: number,
): { startMs: number; endMs: number; crossesMidnight: boolean } {
  const [y, m, d] = dateIST.split('-').map(Number);
  const [sh, sm] = startHHMM.split(':').map(Number);
  // IST is UTC+05:30 (no DST)
  const utcMs = Date.UTC(y, (m || 1) - 1, d || 1, (sh || 0) - 5, (sm || 0) - 30);
  const endMs = utcMs + durationMinutes * 60_000;
  const startDay = new Date(utcMs + 330 * 60_000).toISOString().slice(0, 10);
  const endDay = new Date(endMs + 330 * 60_000).toISOString().slice(0, 10);
  return { startMs: utcMs, endMs, crossesMidnight: startDay !== endDay };
}

export function windowsConflict(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  minRestMs = DEFAULT_MIN_REST_MS,
  travelBufferMs = 0,
): boolean {
  const gap = minRestMs + travelBufferMs;
  return aStart < bEnd + gap && bStart < aEnd + gap;
}

export function isWorkerEligibleForShift(
  worker: WorkerAvailability,
  shift: ShiftDemand,
  opts?: { minRestMs?: number; travelBufferMs?: number; excludeShiftId?: string },
): { eligible: boolean; reason?: string } {
  if (!worker.trades.map((t) => t.toLowerCase()).includes(shift.trade.toLowerCase())) {
    return { eligible: false, reason: 'missing_trade_qualification' };
  }
  if (worker.onLeaveDates.includes(shift.dateIST)) {
    return { eligible: false, reason: 'approved_leave' };
  }
  if (worker.inTrainingShiftIds.includes(shift.id)) {
    return { eligible: false, reason: 'assigned_to_training' };
  }
  const minRestMs = opts?.minRestMs ?? DEFAULT_MIN_REST_MS;
  const travelBufferMs = opts?.travelBufferMs ?? 0;
  for (const w of worker.assignedWindows) {
    if (opts?.excludeShiftId && w.shiftId === opts.excludeShiftId) continue;
    if (w.shiftId === shift.id) continue;
    if (windowsConflict(w.startMs, w.endMs, shift.startMs, shift.endMs, minRestMs, travelBufferMs)) {
      return { eligible: false, reason: 'overlap_or_rest_violation' };
    }
  }
  return { eligible: true };
}

export function evaluateShiftCoverage(
  shift: ShiftDemand,
  workersByUid: ReadonlyMap<string, WorkerAvailability>,
): ShiftCoverageSummary {
  const distinctConfirmedAvailable = new Set<string>();
  const distinctAssigned = new Set(shift.assignedUids);
  const distinctConfirmed = new Set(shift.confirmedUids);
  const distinctLeave = new Set(shift.onLeaveUids);
  const distinctCheckedIn = new Set(shift.checkedInUids);

  for (const uid of distinctConfirmed) {
    if (distinctLeave.has(uid)) continue;
    const w = workersByUid.get(uid);
    if (!w) {
      distinctConfirmedAvailable.add(uid);
      continue;
    }
    const check = isWorkerEligibleForShift(w, shift);
    if (check.eligible) {
      distinctConfirmedAvailable.add(uid);
    }
  }

  const confirmedAvailable = distinctConfirmedAvailable.size;
  return {
    shiftId: shift.id,
    required: Math.max(0, shift.requiredCount),
    assigned: distinctAssigned.size,
    confirmed: distinctConfirmed.size,
    onLeave: distinctLeave.size,
    checkedIn: distinctCheckedIn.size,
    confirmedAvailable,
    uncovered: Math.max(0, shift.requiredCount - confirmedAvailable),
    transportExceptions: Math.max(0, shift.transportExceptionsCount),
  };
}

/**
 * Multi-skill deduplication across shifts on the same date: a worker assigned to
 * multiple overlapping trades can only satisfy ONE slot.
 */
export function buildForecast(input: {
  shifts: ShiftDemand[];
  workers: WorkerAvailability[];
  horizonDays: 7 | 30 | 60;
  startDateIST: string;
  scenarios?: SeasonalScenario[];
  minRestMs?: number;
}): ForecastHorizonPoint[] {
  const workersByUid = new Map(input.workers.map((w) => [w.uid, w]));
  const start = new Date(`${input.startDateIST}T00:00:00Z`);
  const points: ForecastHorizonPoint[] = [];

  for (let i = 0; i < input.horizonDays; i += 1) {
    const dt = new Date(start.getTime() + i * 86_400_000);
    const dateIST = dt.toISOString().slice(0, 10);
    const dayShifts = input.shifts.filter((s) => s.dateIST === dateIST);

    const usedWorkers = new Set<string>();
    let required = 0;
    let distinctQualifiedAvailable = 0;

    for (const shift of dayShifts) {
      required += Math.max(0, shift.requiredCount);
      let shiftCount = 0;
      for (const uid of new Set(shift.confirmedUids)) {
        if (usedWorkers.has(uid)) continue; // prevent double-counting multi-skilled worker
        if (shift.onLeaveUids.includes(uid)) continue;
        const w = workersByUid.get(uid);
        if (!w || isWorkerEligibleForShift(w, shift, { minRestMs: input.minRestMs }).eligible) {
          usedWorkers.add(uid);
          shiftCount += 1;
        }
      }
      distinctQualifiedAvailable += Math.min(shift.requiredCount, shiftCount);
    }

    const confirmedGap = Math.max(0, required - distinctQualifiedAvailable);
    const activeScenarios = (input.scenarios ?? []).filter(
      (sc) => dateIST >= sc.startDateIST && dateIST <= sc.endDateIST,
    );
    const combinedRate = activeScenarios.reduce((sum, sc) => sum + sc.aggregateAbsenceRate, 0);
    const seasonalRiskDelta = Math.ceil(required * Math.min(0.6, Math.max(0, combinedRate)));

    const assumptions = [
      'Aggregate plant-level forecast; never predicts individual worker behavior.',
      `Minimum rest buffer: ${Math.round((input.minRestMs ?? DEFAULT_MIN_REST_MS) / 3_600_000)}h between shifts.`,
      'Multi-skilled workers counted once per overlapping window.',
    ];
    for (const sc of activeScenarios) {
      assumptions.push(`Seasonal scenario "${sc.name}": +${Math.round(sc.aggregateAbsenceRate * 100)}% probable risk buffer.`);
    }

    points.push({
      dateIST,
      required,
      distinctQualifiedAvailable,
      confirmedGap,
      seasonalRiskDelta,
      assumptions,
    });
  }

  return points;
}

/**
 * Detect whether moving a worker from sourceShiftId to targetShiftId creates a gap on the source line.
 */
export function checkReplacementCascadeGap(input: {
  workerUid: string;
  sourceShift: ShiftDemand;
  targetShift: ShiftDemand;
  workersByUid: ReadonlyMap<string, WorkerAvailability>;
}): { createsGap: boolean; sourceBefore: number; sourceAfter: number; message: string } {
  const before = evaluateShiftCoverage(input.sourceShift, input.workersByUid).uncovered;
  const reducedShift: ShiftDemand = {
    ...input.sourceShift,
    assignedUids: input.sourceShift.assignedUids.filter((u) => u !== input.workerUid),
    confirmedUids: input.sourceShift.confirmedUids.filter((u) => u !== input.workerUid),
  };
  const after = evaluateShiftCoverage(reducedShift, input.workersByUid).uncovered;
  const createsGap = after > before;
  return {
    createsGap,
    sourceBefore: before,
    sourceAfter: after,
    message: createsGap
      ? `Moving this worker creates a ${after}-position gap on ${input.sourceShift.lineId} (${input.sourceShift.machineId}).`
      : `Source line ${input.sourceShift.lineId} stays covered (${after} uncovered).`,
  };
}

/**
 * Compute pickup time from shift start, routed drive minutes, and gate buffer minutes.
 * Example: 06:00 AM shift, 35 min drive, 10 min gate buffer => 05:15 AM pickup.
 */
export function calculateArriveByPickupTime(input: {
  shiftStartMs: number;
  travelMinutes: number;
  gateBufferMinutes?: number;
}): { pickupAtMs: number; gateBufferMinutes: number; travelMinutes: number } {
  const gateBufferMinutes = input.gateBufferMinutes ?? 10;
  const travelMinutes = Math.max(0, Math.round(input.travelMinutes));
  const pickupAtMs = input.shiftStartMs - (travelMinutes + gateBufferMinutes) * 60_000;
  return { pickupAtMs, gateBufferMinutes, travelMinutes };
}

/**
 * Fair-play invariant: a delayed ride alone MUST NEVER trigger absence or pay deduction.
 */
export function evaluateArrivalException(input: {
  checkedInAtMs: number | null;
  shiftStartMs: number;
  rideDelayed: boolean;
  delayMinutes?: number;
}): { status: 'on_time' | 'transport_exception_protected' | 'pending_review'; autoDeductPay: false; autoMarkAbsent: false } {
  if (input.checkedInAtMs != null && input.checkedInAtMs <= input.shiftStartMs) {
    return { status: 'on_time', autoDeductPay: false, autoMarkAbsent: false };
  }
  if (input.rideDelayed) {
    return { status: 'transport_exception_protected', autoDeductPay: false, autoMarkAbsent: false };
  }
  return { status: 'pending_review', autoDeductPay: false, autoMarkAbsent: false };
}
