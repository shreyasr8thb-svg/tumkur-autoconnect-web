import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { createDemoWorld } from '../domain/demoFixtures.ts';
import { generateWorkerBadgeId, generateBoardingCode, createPassTokenRecord, type PassTokenRecord } from '../domain/ids.ts';
import { calculateArriveByPickupTime } from '../domain/workforce.ts';
import type { PortalRole } from '../types/contracts.ts';

interface DemoBooking {
  id: string;
  pickupLabel: string;
  dropoffLabel: string;
  pickupAtIST: string;
  status: 'searching' | 'assigned' | 'pickup_verified' | 'in_trip' | 'completed';
  driverName: string | null;
  vehicleLabel: string | null;
  boardingCode: string;
  boardingAttempts: number;
  farePaise: number;
  subsidyPaise: number;
}

interface DemoContextValue {
  active: boolean;
  demoRole: PortalRole;
  setDemoRole: (r: PortalRole) => void;
  enterDemo: (role?: PortalRole) => void;
  exitDemo: () => void;
  resetDemo: () => void;
  world: ReturnType<typeof createDemoWorld>;
  // Interactive 6 AM CNC shift story actions
  performVoluntarySwap: () => void;
  publishAndHireGap: () => void;
  assignDemoRide: () => void;
  verifyDemoBoarding: (code: string) => { ok: boolean; message: string };
  workerGateCheckIn: () => void;
  reserveShuttleSeat: (departureId: string) => { ok: boolean; status: string };
  requestExitOldCompany: () => void;
  markLeftOldCompany: () => void;
  approveReleaseOldCompany: () => void;
  issueFreshPass: () => PassTokenRecord | null;
  demoBooking: DemoBooking | null;
  demoPass: PassTokenRecord | null;
  storyEvents: string[];
}

const DemoContext = createContext<DemoContextValue | null>(null);

function makeInitialBooking(shiftStartMs: number): DemoBooking {
  const { pickupAtMs } = calculateArriveByPickupTime({
    shiftStartMs,
    travelMinutes: 35,
    gateBufferMinutes: 10,
  });
  const pickupAtIST = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(pickupAtMs));
  return {
    id: 'demo-ride-vnp-0515',
    pickupLabel: 'Tumakuru KSRTC Bus Stand',
    dropoffLabel: 'VNP Plant 1 — Gate 2 (North)',
    pickupAtIST,
    status: 'searching',
    driverName: null,
    vehicleLabel: null,
    boardingCode: generateBoardingCode(),
    boardingAttempts: 0,
    farePaise: 24500,
    subsidyPaise: 15000,
  };
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false);
  const [demoRole, setDemoRole] = useState<PortalRole>('hr');
  const [world, setWorld] = useState(() => createDemoWorld());
  const [demoBooking, setDemoBooking] = useState<DemoBooking | null>(() =>
    makeInitialBooking(createDemoWorld().shiftStartMs),
  );
  const [demoPass, setDemoPass] = useState<PassTokenRecord | null>(null);
  const [storyEvents, setStoryEvents] = useState<string[]>([
    'Morning CNC shift (06:00 AM) initialized: 8 / 10 operators confirmed.',
  ]);

  const logEvent = useCallback((msg: string) => {
    setStoryEvents((prev) => [`${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} — ${msg}`, ...prev].slice(0, 12));
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = createDemoWorld();
    setWorld(fresh);
    setDemoBooking(makeInitialBooking(fresh.shiftStartMs));
    setDemoPass(null);
    setStoryEvents(['Demo fixture reset: 6:00 AM CNC shift back at 8 / 10 confirmed.']);
  }, []);

  const enterDemo = useCallback((role: PortalRole = 'hr') => {
    setDemoRole(role);
    setActive(true);
  }, []);

  const exitDemo = useCallback(() => setActive(false), []);

  const performVoluntarySwap = useCallback(() => {
    setWorld((prev) => {
      const nextShifts = prev.shifts.map((s) => {
        if (s.id !== 'shift-cnc-0600') return s;
        if (s.confirmedUids.includes('w-swap-1')) return s;
        return {
          ...s,
          assignedUids: [...s.assignedUids, 'w-swap-1'],
          confirmedUids: [...s.confirmedUids, 'w-swap-1'],
        };
      });
      return { ...prev, shifts: nextShifts };
    });
    logEvent('Qualified voluntary swap confirmed: 06:00 AM CNC shift moved to 9 / 10.');
  }, [logEvent]);

  const publishAndHireGap = useCallback(() => {
    const newBadge = generateWorkerBadgeId();
    setWorld((prev) => {
      const nextShifts = prev.shifts.map((s) => {
        if (s.id !== 'shift-cnc-0600') return s;
        if (s.confirmedUids.includes('demo-worker-1')) return s;
        return {
          ...s,
          assignedUids: [...s.assignedUids, 'demo-worker-1'],
          confirmedUids: [...s.confirmedUids, 'demo-worker-1'],
        };
      });
      const nextEmps = [
        ...prev.employments.map((e) => ({ ...e, status: 'released' as const, badgeRevokedAtMs: Date.now() })),
        {
          id: 'emp-new-nandi',
          workerUid: 'demo-worker-1',
          companyId: 'demo-nandi',
          companyName: 'Nandi Precision Components Pvt. Ltd. (Demo)',
          siteId: 'site-vnp-1',
          trade: 'CNC Turning',
          badgeId: newBadge,
          status: 'active' as const,
          version: 1,
          startDate: prev.todayIST,
          exitRequestedDate: null,
          exitEffectiveDate: null,
          releaseId: null,
          badgeRevokedAtMs: null,
          updatedAtMs: Date.now(),
        },
      ];
      return { ...prev, shifts: nextShifts, employments: nextEmps };
    });
    logEvent(`Candidate hired & confirmed (${newBadge}). 06:00 AM CNC shift is now 10 / 10.`);
  }, [logEvent]);

  const assignDemoRide = useCallback(() => {
    setDemoBooking((prev) => {
      if (!prev || prev.status !== 'searching') return prev;
      return {
        ...prev,
        status: 'assigned',
        driverName: 'Basavaraj (Demo Auto)',
        vehicleLabel: 'KA-06-A-8821',
      };
    });
    logEvent('Driver Basavaraj accepted the 5:15 AM Vasanthanarasapura pickup.');
  }, [logEvent]);

  const verifyDemoBoarding = useCallback(
    (code: string) => {
      if (!demoBooking) return { ok: false, message: 'No active demo booking.' };
      if (demoBooking.boardingAttempts >= 5) {
        return { ok: false, message: 'Boarding code locked after 5 failed attempts.' };
      }
      if (code.trim() !== demoBooking.boardingCode) {
        setDemoBooking((prev) => (prev ? { ...prev, boardingAttempts: prev.boardingAttempts + 1 } : prev));
        return { ok: false, message: 'Incorrect boarding code.' };
      }
      setDemoBooking((prev) => (prev ? { ...prev, status: 'in_trip', boardingAttempts: prev.boardingAttempts + 1 } : prev));
      logEvent('Boarding code verified — trip to VNP Gate 2 started.');
      return { ok: true, message: 'Boarding verified — trip in progress.' };
    },
    [demoBooking, logEvent],
  );

  const workerGateCheckIn = useCallback(() => {
    setWorld((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) =>
        s.id === 'shift-cnc-0600'
          ? { ...s, checkedInUids: Array.from(new Set([...s.checkedInUids, 'demo-worker-1'])) }
          : s,
      ),
    }));
    setDemoBooking((prev) => (prev ? { ...prev, status: 'completed' } : prev));
    logEvent('Worker checked in at Gate 2 (North). Shared HR board updated live.');
  }, [logEvent]);

  const reserveShuttleSeat = useCallback(
    (departureId: string) => {
      let resultStatus = 'not_found';
      setWorld((prev) => ({
        ...prev,
        shuttles: prev.shuttles.map((sh) => {
          if (sh.id !== departureId) return sh;
          if (sh.reservedSeats < sh.capacity) {
            resultStatus = 'confirmed';
            return { ...sh, reservedSeats: sh.reservedSeats + 1 };
          }
          resultStatus = 'waitlisted';
          return { ...sh, waitlistCount: sh.waitlistCount + 1 };
        }),
      }));
      logEvent(`Shuttle seat request for ${departureId}: ${resultStatus}.`);
      return { ok: true, status: resultStatus };
    },
    [logEvent],
  );

  const requestExitOldCompany = useCallback(() => {
    setWorld((prev) => ({
      ...prev,
      employments: prev.employments.map((e) =>
        e.id === 'emp-old-kalpataru' && e.status === 'active'
          ? { ...e, status: 'exit_requested', exitRequestedDate: prev.todayIST, version: e.version + 1 }
          : e,
      ),
    }));
    logEvent('Exit requested at Kalpataru (badge stays active until effective exit).');
  }, [logEvent]);

  const markLeftOldCompany = useCallback(() => {
    setWorld((prev) => ({
      ...prev,
      employments: prev.employments.map((e) =>
        e.id === 'emp-old-kalpataru'
          ? { ...e, status: 'left_release_pending', badgeRevokedAtMs: Date.now(), exitEffectiveDate: prev.todayIST, version: e.version + 1 }
          : e,
      ),
    }));
    setDemoPass((p) => (p ? { ...p, revokedAtMs: Date.now() } : null));
    logEvent('Marked left: old badge immediately revoked. Status: Left · Release pending.');
  }, [logEvent]);

  const approveReleaseOldCompany = useCallback(() => {
    const relId = `rel_demo_${Date.now().toString(36)}`;
    setWorld((prev) => ({
      ...prev,
      releases: [
        ...prev.releases,
        {
          id: relId,
          employmentId: 'emp-old-kalpataru',
          workerUid: 'demo-worker-1',
          fromCompanyId: 'demo-kalpataru',
          approvedByUid: 'demo-hr-old',
          approvedAtMs: Date.now(),
          consumedByEmploymentId: null,
          consumedAtMs: null,
          status: 'issued',
        },
      ],
      employments: prev.employments.map((e) =>
        e.id === 'emp-old-kalpataru' ? { ...e, releaseId: relId, version: e.version + 1 } : e,
      ),
    }));
    logEvent(`One-use release receipt ${relId} approved by previous HR.`);
  }, [logEvent]);

  const issueFreshPass = useCallback(() => {
    const activeEmp = world.employments.find((e) => e.status === 'active' || e.status === 'exit_requested');
    if (!activeEmp || !activeEmp.badgeId) {
      setDemoPass(null);
      return null;
    }
    const pass = createPassTokenRecord({
      employmentId: activeEmp.id,
      workerUid: activeEmp.workerUid,
      companyId: activeEmp.companyId,
      badgeId: activeEmp.badgeId,
      purpose: 'gate_checkin',
      ttlMs: 120_000,
    });
    setDemoPass(pass);
    return pass;
  }, [world.employments]);

  return (
    <DemoContext.Provider
      value={{
        active,
        demoRole,
        setDemoRole,
        enterDemo,
        exitDemo,
        resetDemo,
        world,
        performVoluntarySwap,
        publishAndHireGap,
        assignDemoRide,
        verifyDemoBoarding,
        workerGateCheckIn,
        reserveShuttleSeat,
        requestExitOldCompany,
        markLeftOldCompany,
        approveReleaseOldCompany,
        issueFreshPass,
        demoBooking,
        demoPass,
        storyEvents,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be inside DemoProvider');
  return ctx;
}
