/**
 * Isolated, resettable Demo Fixture dataset (NEVER loaded automatically in production!).
 * Uses ONLY fictional companies — never references real interviewed firms as customers.
 * Supports the complete 6:00 AM CNC shift story end-to-end.
 */
import type { ClaimVerificationSummary } from './verification.ts';
import type { EmploymentRecord, ReleaseRecord } from './transfers.ts';
import type { ShiftDemand, WorkerAvailability } from './workforce.ts';
import type { PayslipBreakdown } from './compensation.ts';

export const DEMO_FLAG = 'DEMO_FIXTURE_ONLY' as const;

export interface DemoCompany {
  id: string;
  name: string;
  industry: string;
  verificationStatus: 'verified' | 'pending';
  location: string;
  sites: Array<{ id: string; name: string; gateName: string; lat: number; lng: number }>;
  isFictionalDemo: true;
}

export interface DemoJob {
  id: string;
  companyId: string;
  companyName: string;
  verified: boolean;
  title: string;
  trade: string;
  siteName: string;
  gateName: string;
  shiftLabel: string;
  reportingTime: string;
  wageMinMonthly: number;
  wageMaxMonthly: number;
  wagePeriod: 'monthly';
  deductionsNote: string;
  contractType: 'permanent' | 'fixed_term';
  vacancies: number;
  closingDate: string;
  transportIncluded: boolean;
  distanceKmFromCity: number;
  benefits: string[];
  status: 'published';
  isFictionalDemo: true;
}

export interface DemoShuttleDeparture {
  id: string;
  routeCode: string;
  routeName: string;
  companyIds: string[];
  stops: string[];
  departureIST: string;
  vehicleLabel: string;
  capacity: number;
  reservedSeats: number;
  waitlistCount: number;
  guestPassAllowed: boolean;
  isFictionalDemo: true;
}

export interface WelfareResource {
  id: string;
  title: string;
  category: 'housing' | 'childcare' | 'health' | 'transit' | 'training';
  officialSummary: string;
  officialUrl: string;
  checklist: string[];
  eligibilityNote: string;
}

export const WELFARE_RESOURCES: readonly WelfareResource[] = [
  {
    id: 'w-pmay',
    title: 'PMAY Urban / Industrial Rental Housing',
    category: 'housing',
    officialSummary: 'Government affordable housing & rental complexes information portal.',
    officialUrl: 'https://pmay-urban.gov.in/',
    checklist: ['Income / employment proof', 'Residence declaration', 'Bank account details (for DBT)'],
    eligibilityNote: 'Self-reported checklist only. A Tumkur Connect company badge does not establish government eligibility.',
  },
  {
    id: 'w-esic',
    title: 'ESIC Medical & Social Security Care',
    category: 'health',
    officialSummary: 'Employee State Insurance Corporation dispensary and hospital entitlement information.',
    officialUrl: 'https://www.esic.gov.in/',
    checklist: ['Employer-registered Insurance Number (IP)', 'Family nominee details', 'Check active contribution status on ESIC portal'],
    eligibilityNote: 'Verify active coverage directly on the official ESIC portal.',
  },
  {
    id: 'w-shakti',
    title: 'Karnataka Shakti Scheme (Women Bus Travel)',
    category: 'transit',
    officialSummary: 'State government free non-luxury bus travel scheme for eligible women residents of Karnataka.',
    officialUrl: 'https://sevasindhu.karnataka.gov.in/',
    checklist: ['Karnataka residence proof', 'Shakti smart card or accepted ID during transition'],
    eligibilityNote: 'Official rules are governed by KSRTC / Government of Karnataka.',
  },
  {
    id: 'w-creche',
    title: 'Palna / Workplace Crèche Support',
    category: 'childcare',
    officialSummary: 'Childcare standards under the Maternity Benefit Act and state Palna crèche guidelines.',
    officialUrl: 'https://wcd.nic.in/',
    checklist: ['Check employer facility availability', 'Emergency contact card', 'Vaccination schedule copy'],
    eligibilityNote: 'Availability varies by plant headcount and state centre.',
  },
  {
    id: 'w-gttc',
    title: 'GTTC / ITI CNC Upskilling Workshops',
    category: 'training',
    officialSummary: 'Government Tool Room & Training Centre courses in CNC Turning, Milling, and Metrology.',
    officialUrl: 'https://gttc.karnataka.gov.in/',
    checklist: ['Prior qualification certificate (if any)', 'Choose practical batch schedule', 'Confirm assessment fee'],
    eligibilityNote: 'Check official seat schedules directly with GTTC Tumakuru.',
  },
];

export const SKILL_LADDER = [
  {
    level: 'Trainee',
    trades: ['Workshop Safety', 'Blueprint Basics', 'Vernier & Micrometer'],
    nextRole: 'Operator',
  },
  {
    level: 'Operator',
    trades: ['CNC Turning Level 1', 'Tool Offset Setup', 'Shift Log Discipline'],
    nextRole: 'Senior Operator',
  },
  {
    level: 'Senior Operator',
    trades: ['CNC Turning Level 2', 'CNC Milling Setup', 'SPC Quality Inspection'],
    nextRole: 'Shift Supervisor',
  },
  {
    level: 'Shift Supervisor',
    trades: ['Line Balancing', 'Preventive Maintenance', '5S & Safety Escalation'],
    nextRole: 'Master Technician',
  },
  {
    level: 'Master Technician',
    trades: ['Multi-Axis Programming', 'Process Troubleshooting', 'Trainer Assessment'],
    nextRole: null,
  },
] as const;

export function createDemoWorld(todayIST = '2026-12-25') {
  const companies: DemoCompany[] = [
    {
      id: 'demo-nandi',
      name: 'Nandi Precision Components Pvt. Ltd. (Demo)',
      industry: 'Auto-Components · CNC Machining',
      verificationStatus: 'verified',
      location: 'Vasanthanarasapura Industrial Area, Tumakuru',
      sites: [
        {
          id: 'site-vnp-1',
          name: 'VNP Plant 1 — CNC Hall',
          gateName: 'Gate 2 (North)',
          lat: 13.4315,
          lng: 77.0432,
        },
      ],
      isFictionalDemo: true,
    },
    {
      id: 'demo-kalpataru',
      name: 'Kalpataru Auto Forgings LLP (Demo)',
      industry: 'Auto-Components · Forging & Welding',
      verificationStatus: 'verified',
      location: 'Antharasanahalli Industrial Area, Tumakuru',
      sites: [
        {
          id: 'site-ah-1',
          name: 'Antharasanahalli Unit A',
          gateName: 'Main Gate',
          lat: 13.3688,
          lng: 77.1219,
        },
      ],
      isFictionalDemo: true,
    },
  ];

  // Shift window: 06:00 AM IST -> 14:00 PM IST (UTC+05:30)
  const [y, m, d] = todayIST.split('-').map(Number);
  const shiftStartMs = Date.UTC(y, m - 1, d, 0, 30); // 06:00 IST
  const shiftEndMs = Date.UTC(y, m - 1, d, 8, 30); // 14:00 IST

  const shifts: ShiftDemand[] = [
    {
      id: 'shift-cnc-0600',
      plantId: 'site-vnp-1',
      lineId: 'Line A — Axle Shaft',
      machineId: 'CNC-T04 / CNC-T05',
      trade: 'CNC Turning',
      dateIST: todayIST,
      startMs: shiftStartMs,
      endMs: shiftEndMs,
      requiredCount: 10,
      assignedUids: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8'],
      confirmedUids: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8'],
      checkedInUids: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'],
      onLeaveUids: ['w9'],
      transportExceptionsCount: 0,
    },
    {
      id: 'shift-cnc-1400',
      plantId: 'site-vnp-1',
      lineId: 'Line B — Hub Turning',
      machineId: 'CNC-M02',
      trade: 'CNC Turning',
      dateIST: todayIST,
      startMs: Date.UTC(y, m - 1, d, 8, 30), // 14:00 IST
      endMs: Date.UTC(y, m - 1, d, 16, 30), // 22:00 IST
      requiredCount: 6,
      assignedUids: ['w10', 'w11', 'w12', 'w13', 'w14', 'w15'],
      confirmedUids: ['w10', 'w11', 'w12', 'w13', 'w14', 'w15'],
      checkedInUids: [],
      onLeaveUids: [],
      transportExceptionsCount: 0,
    },
    {
      id: 'shift-weld-2200',
      plantId: 'site-vnp-1',
      lineId: 'Line C — Bracket Weld',
      machineId: 'WLD-01',
      trade: 'Welding',
      dateIST: todayIST,
      startMs: Date.UTC(y, m - 1, d, 16, 30), // 22:00 IST (crosses midnight!)
      endMs: Date.UTC(y, m - 1, d + 1, 0, 30), // 06:00 IST next day
      requiredCount: 6,
      assignedUids: ['w16', 'w17', 'w18', 'w19', 'w20'],
      confirmedUids: ['w16', 'w17', 'w18', 'w19', 'w20'],
      checkedInUids: [],
      onLeaveUids: [],
      transportExceptionsCount: 1,
    },
  ];

  const workers: WorkerAvailability[] = [
    ...['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9'].map((uid) => ({
      uid,
      trades: ['CNC Turning', 'Quality Inspection'],
      confirmedShiftIds: uid === 'w9' ? [] : ['shift-cnc-0600'],
      onLeaveDates: uid === 'w9' ? [todayIST] : [],
      inTrainingShiftIds: [],
      assignedWindows: uid === 'w9' ? [] : [{ shiftId: 'shift-cnc-0600', startMs: shiftStartMs, endMs: shiftEndMs }],
    })),
    {
      uid: 'w-swap-1',
      trades: ['CNC Turning', 'CNC Milling'],
      confirmedShiftIds: [],
      onLeaveDates: [],
      inTrainingShiftIds: [],
      assignedWindows: [],
    },
    ...['w10', 'w11', 'w12', 'w13', 'w14', 'w15'].map((uid) => ({
      uid,
      trades: ['CNC Turning'],
      confirmedShiftIds: ['shift-cnc-1400'],
      onLeaveDates: [],
      inTrainingShiftIds: [],
      assignedWindows: [{ shiftId: 'shift-cnc-1400', startMs: Date.UTC(y, m - 1, d, 8, 30), endMs: Date.UTC(y, m - 1, d, 16, 30) }],
    })),
  ];

  const jobs: DemoJob[] = [
    {
      id: 'job-cnc-morning',
      companyId: 'demo-nandi',
      companyName: 'Nandi Precision Components Pvt. Ltd. (Demo)',
      verified: true,
      title: 'CNC Turning Operator — 6:00 AM Shift',
      trade: 'CNC Turning',
      siteName: 'VNP Plant 1 — CNC Hall',
      gateName: 'Gate 2 (North)',
      shiftLabel: 'Morning (06:00–14:00)',
      reportingTime: '05:50 AM',
      wageMinMonthly: 20500,
      wageMaxMonthly: 23500,
      wagePeriod: 'monthly',
      deductionsNote: 'Statutory PF/ESIC only. Zero hidden agency fees.',
      contractType: 'fixed_term',
      vacancies: 1,
      closingDate: todayIST,
      transportIncluded: true,
      distanceKmFromCity: 14.5,
      benefits: ['Subsidized canteen', 'Shift shuttle subsidy', 'ESIC'],
      status: 'published',
      isFictionalDemo: true,
    },
    {
      id: 'job-qc-general',
      companyId: 'demo-kalpataru',
      companyName: 'Kalpataru Auto Forgings LLP (Demo)',
      verified: true,
      title: 'Quality Inspector (Vernier / CMM)',
      trade: 'Quality Inspection',
      siteName: 'Antharasanahalli Unit A',
      gateName: 'Main Gate',
      shiftLabel: 'General (08:30–17:00)',
      reportingTime: '08:20 AM',
      wageMinMonthly: 22000,
      wageMaxMonthly: 26000,
      wagePeriod: 'monthly',
      deductionsNote: 'PF employee share ₹1,800/mo shown separately on payslip.',
      contractType: 'permanent',
      vacancies: 2,
      closingDate: '2027-01-10',
      transportIncluded: true,
      distanceKmFromCity: 4.8,
      benefits: ['Canteen', 'Overtime 2× statutory', 'Internal promotion review'],
      status: 'published',
      isFictionalDemo: true,
    },
    {
      id: 'job-weld-night',
      companyId: 'demo-nandi',
      companyName: 'Nandi Precision Components Pvt. Ltd. (Demo)',
      verified: true,
      title: 'MIG Welder — Night Shift (Safe Return)',
      trade: 'Welding',
      siteName: 'VNP Plant 1 — Line C',
      gateName: 'Gate 2 (North)',
      shiftLabel: 'Night (22:00–06:00)',
      reportingTime: '21:50 PM',
      wageMinMonthly: 23000,
      wageMaxMonthly: 27000,
      wagePeriod: 'monthly',
      deductionsNote: 'Night-shift allowance ₹150/shift included in cash pay.',
      contractType: 'permanent',
      vacancies: 1,
      closingDate: '2027-01-05',
      transportIncluded: true,
      distanceKmFromCity: 14.5,
      benefits: ['Door-to-gate late-shift shuttle', 'Live trip sharing', 'ESIC'],
      status: 'published',
      isFictionalDemo: true,
    },
  ];

  const shuttles: DemoShuttleDeparture[] = [
    {
      id: 'dep-vnp-0515',
      routeCode: 'VNP-M1',
      routeName: 'Tumakuru City → Sira Rd → Vasanthanarasapura Gate 2',
      companyIds: ['demo-nandi', 'demo-kalpataru'],
      stops: ['Tumakuru Bus Stand', 'Sira Road Junction', 'Antharasanahalli Turn', 'VNP Gate 2'],
      departureIST: '05:15 AM',
      vehicleLabel: 'KA-06-F-4402 (Demo 40-seat Pooled Bus)',
      capacity: 40,
      reservedSeats: 39, // Nearly full bus!
      waitlistCount: 0,
      guestPassAllowed: true,
      isFictionalDemo: true,
    },
    {
      id: 'dep-vnp-1410',
      routeCode: 'VNP-R1',
      routeName: 'Vasanthanarasapura Gate 2 → Tumakuru City',
      companyIds: ['demo-nandi'],
      stops: ['VNP Gate 2', 'Sira Road Junction', 'Tumakuru Bus Stand', 'Railway Station'],
      departureIST: '02:10 PM',
      vehicleLabel: 'KA-06-F-4402 (Demo 40-seat Return Bus)',
      capacity: 40,
      reservedSeats: 24,
      waitlistCount: 0,
      guestPassAllowed: false,
      isFictionalDemo: true,
    },
  ];

  const employments: EmploymentRecord[] = [
    {
      id: 'emp-old-kalpataru',
      workerUid: 'demo-worker-1',
      companyId: 'demo-kalpataru',
      companyName: 'Kalpataru Auto Forgings LLP (Demo)',
      siteId: 'site-ah-1',
      trade: 'CNC Turning',
      badgeId: 'TC-W-7K4M-92QF',
      status: 'active',
      version: 1,
      startDate: '2025-06-01',
      exitRequestedDate: null,
      exitEffectiveDate: null,
      releaseId: null,
      badgeRevokedAtMs: null,
      updatedAtMs: Date.now() - 86_400_000,
    },
  ];

  const releases: ReleaseRecord[] = [];

  const samplePayslips: PayslipBreakdown[] = [
    {
      id: 'slip-nov-2026',
      monthLabel: 'November 2026',
      source: 'employer_issued',
      basePaise: 1_950_000,
      overtimePaise: 240_000,
      incentivesPaise: 150_000,
      deductionsPaise: 30_000,
      pfEmployeePaise: 180_000,
      pfEmployerSeparatePaise: 180_000,
      takeHomeCashPaise: 2_130_000,
      issuedAtISO: '2026-12-03T06:00:00Z',
    },
  ];

  const sampleVerificationClaims: ClaimVerificationSummary[] = [
    {
      claimId: 'claim-cnc-l2',
      originalClaim: 'CNC Turning Level 2 (GTTC Tumakuru, 2025)',
      label: 'Verified by issuer',
      expiryStatus: 'valid',
      discrepancies: [],
      nextAction: 'No action required. Shareable via expiring link.',
      canAutoReject: false,
      findings: [
        {
          claimId: 'claim-cnc-l2',
          claimText: 'CNC Turning Level 2',
          documentLocation: 'Certificate PDF, page 1',
          provider: 'issuer_registry',
          publicFact: 'Demo issuer signature matched holder, course, and date.',
          retrievedAtISO: new Date().toISOString(),
          stance: 'supports',
          limitations: 'Demo fixture record — replace with live registry integration.',
        },
      ],
    },
    {
      claimId: 'claim-emp-start',
      originalClaim: 'Employment start date: June 2025',
      label: 'Needs clarification',
      expiryStatus: 'not_applicable',
      discrepancies: ['Résumé says June 2025; employer record says July 2025.'],
      nextAction: 'Clarification requested from applicant (never treated as fraud).',
      canAutoReject: false,
      findings: [
        {
          claimId: 'claim-emp-start',
          claimText: 'Employment start date',
          documentLocation: 'Résumé DOCX, page 1',
          provider: 'manual_review',
          publicFact: 'Date mismatch between uploaded résumé and prior employment record.',
          retrievedAtISO: new Date().toISOString(),
          stance: 'conflicts',
          limitations: 'Missing public evidence or date discrepancy cannot establish fraud.',
        },
      ],
    },
    {
      claimId: 'claim-welding',
      originalClaim: 'Welding — workshop experience (no public record)',
      label: 'Unverified',
      expiryStatus: 'not_applicable',
      discrepancies: [],
      nextAction: 'Practical assessment available at Plant 1.',
      canAutoReject: false,
      findings: [
        {
          claimId: 'claim-welding',
          claimText: 'Welding workshop experience',
          documentLocation: 'Self-reported skill card',
          provider: 'gemini',
          publicFact: 'No public course record returned for generic workshop experience.',
          retrievedAtISO: new Date().toISOString(),
          stance: 'inconclusive',
          limitations: 'Public web search cannot confirm private shop-floor experience.',
        },
      ],
    },
  ];

  const drivers = [
    { id: 'drv-auto-1', name: 'Basavaraj (Demo Auto)', vehicleClass: 'auto', plate: 'KA-06-A-8821', distanceKm: 1.4, etaMin: 4, seats: 3 },
    { id: 'drv-mini-2', name: 'Manjunath (Demo Cab)', vehicleClass: 'mini', plate: 'KA-06-C-1940', distanceKm: 2.1, etaMin: 6, seats: 4 },
  ];

  return {
    flag: DEMO_FLAG,
    todayIST,
    shiftStartMs,
    companies,
    shifts,
    workers,
    jobs,
    shuttles,
    employments,
    releases,
    samplePayslips,
    sampleVerificationClaims,
    drivers,
  };
}
