export type PortalRole = 'hr' | 'worker' | 'driver' | 'jobfinder';
export type Locale = 'en' | 'kn' | 'hi';

export type CompanyStaffRole =
  | 'owner'
  | 'recruiter'
  | 'payroll_reviewer'
  | 'shift_manager'
  | 'transport_coordinator';

export type VerificationStatus = 'pending' | 'verified' | 'needs_changes' | 'suspended' | 'expired';

export type EmploymentStatus =
  | 'invited'
  | 'accepted'
  | 'active'
  | 'exit_requested'
  | 'left_release_pending'
  | 'released'
  | 'disputed';

export type ApplicationStage =
  | 'applied'
  | 'shortlisted'
  | 'assessment'
  | 'interview'
  | 'offer'
  | 'accepted'
  | 'declined'
  | 'withdrawn'
  | 'joined';

export type JobStatus = 'draft' | 'published' | 'paused' | 'closed' | 'archived';

export type VehicleClassId =
  | 'auto'
  | 'mini'
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'van'
  | 'tempo_traveller'
  | 'minibus'
  | 'company_bus'
  | 'moto';

export type VehicleAffiliation = 'owned' | 'rented' | 'fleet' | 'employer';

export type TripStatus =
  | 'quoted'
  | 'searching'
  | 'assigned'
  | 'approaching'
  | 'arrived'
  | 'pickup_verified'
  | 'in_trip'
  | 'completed'
  | 'cancelled'
  | 'timeout'
  | 'reassigned'
  | 'no_show'
  | 'disputed';

export type ClaimLabel =
  | 'Verified by issuer'
  | 'Public information supported'
  | 'Needs clarification'
  | 'Unverified'
  | 'Issuer reports a mismatch';

export type SosDeliveryStatus =
  | 'idle'
  | 'confirming'
  | 'dialer_opened'
  | 'pending'
  | 'acknowledged'
  | 'failed'
  | 'test_mode_recorded';

export interface PortalMeta {
  id: PortalRole;
  displayName: string;
  shortLabel: string;
}

export const PORTAL_ROLES: readonly PortalMeta[] = [
  { id: 'hr', displayName: 'HR / Employer', shortLabel: 'HR' },
  { id: 'worker', displayName: 'Worker', shortLabel: 'Worker' },
  { id: 'driver', displayName: 'Cab / Auto Driver', shortLabel: 'Driver' },
  { id: 'jobfinder', displayName: 'Job Seeker', shortLabel: 'Seeker' },
] as const;

export const LEGACY_ROLE_MAP: Readonly<Record<string, PortalRole>> = {
  hr: 'hr',
  owner: 'hr',
  employer: 'hr',
  worker: 'worker',
  employee: 'worker',
  driver: 'driver',
  jobfinder: 'jobfinder',
  seeker: 'jobfinder',
  job_seeker: 'jobfinder',
};

export function normalizePortalRole(raw: unknown): PortalRole | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return LEGACY_ROLE_MAP[key] ?? null;
}

export interface VehicleCatalogEntry {
  id: VehicleClassId;
  label: string;
  seats: number;
  baseFarePaise: number;
  perKmPaise: number;
  perMinPaise: number;
  minFarePaise: number;
  requiresAreaAuth: boolean;
  defaultEnabled: boolean;
  description: string;
}

export const VEHICLE_CATALOG: readonly VehicleCatalogEntry[] = [
  {
    id: 'auto',
    label: 'Auto-rickshaw',
    seats: 3,
    baseFarePaise: 3000,
    perKmPaise: 1400,
    perMinPaise: 150,
    minFarePaise: 4000,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Everyday three-wheeler for Tumakuru last-mile rides',
  },
  {
    id: 'mini',
    label: 'Mini Cab',
    seats: 4,
    baseFarePaise: 4200,
    perKmPaise: 1700,
    perMinPaise: 190,
    minFarePaise: 5500,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Compact budget cab for solo & pair shifts',
  },
  {
    id: 'hatchback',
    label: 'Hatchback',
    seats: 4,
    baseFarePaise: 4800,
    perKmPaise: 1900,
    perMinPaise: 200,
    minFarePaise: 6500,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Comfortable AC hatchback for city & industrial estates',
  },
  {
    id: 'sedan',
    label: 'Sedan',
    seats: 4,
    baseFarePaise: 6000,
    perKmPaise: 2200,
    perMinPaise: 220,
    minFarePaise: 8500,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Comfortable inter-zone or interview travel',
  },
  {
    id: 'suv',
    label: 'SUV',
    seats: 6,
    baseFarePaise: 8500,
    perKmPaise: 2800,
    perMinPaise: 260,
    minFarePaise: 12000,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Shared shift group or family commute',
  },
  {
    id: 'van',
    label: 'Van',
    seats: 8,
    baseFarePaise: 11000,
    perKmPaise: 3000,
    perMinPaise: 280,
    minFarePaise: 17000,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Crew van for plant-to-town shift runs',
  },
  {
    id: 'tempo_traveller',
    label: 'Tempo Traveller',
    seats: 12,
    baseFarePaise: 14500,
    perKmPaise: 3300,
    perMinPaise: 300,
    minFarePaise: 23000,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Pooled shift crew transport for MSME teams',
  },
  {
    id: 'minibus',
    label: 'Mini Bus',
    seats: 24,
    baseFarePaise: 25000,
    perKmPaise: 4200,
    perMinPaise: 350,
    minFarePaise: 40000,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Multi-stop route shuttle for SME clusters',
  },
  {
    id: 'company_bus',
    label: 'Company Bus',
    seats: 40,
    baseFarePaise: 0,
    perKmPaise: 0,
    perMinPaise: 0,
    minFarePaise: 0,
    requiresAreaAuth: false,
    defaultEnabled: true,
    description: 'Scheduled employer/pooled factory shuttle',
  },
  {
    id: 'moto',
    label: 'Moto',
    seats: 1,
    baseFarePaise: 2000,
    perKmPaise: 900,
    perMinPaise: 100,
    minFarePaise: 2500,
    requiresAreaAuth: true,
    defaultEnabled: false,
    description: 'Disabled unless authorized for the operating area',
  },
] as const;

export const TUMAKURU_BROWSING_CENTER = {
  lat: 13.3379,
  lng: 77.1173,
  isFallbackViewport: true,
  label: 'Tumakuru city centre (browsing view only)',
} as const;

export function formatINR(amountRupees: number, options?: { decimals?: number }): string {
  const decimals = options?.decimals ?? 0;
  const safe = Number.isFinite(amountRupees) ? amountRupees : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatPaise(paise: number, options?: { decimals?: number }): string {
  const safePaise = Number.isFinite(paise) ? paise : 0;
  return formatINR(safePaise / 100, options);
}

export function formatIST(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatISTTime(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
