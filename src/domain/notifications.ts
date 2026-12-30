/**
 * Notification domain rules: categories, quiet hours (IST), privacy redaction,
 * deduplication, and deep-link routing on tap.
 */
import type { PortalRole } from '../types/contracts.ts';

export type NotificationCategory =
  | 'shift'
  | 'pay'
  | 'job'
  | 'transfer'
  | 'ride'
  | 'arrival'
  | 'message'
  | 'safety'
  | 'release'
  | 'system';

export interface NotificationItem {
  id: string;
  userId?: string;
  type: string;
  category?: NotificationCategory;
  title: string;
  body?: string;
  dedupeKey?: string;
  recordId?: string;
  targetRole?: PortalRole;
  targetTab?: string;
  timestampMs: number;
  read: boolean;
  sensitive?: boolean;
}

export interface QuietHoursPrefs {
  enabled: boolean;
  startHourIST: number; // e.g., 22
  endHourIST: number; // e.g., 6
  allowSafetyOverride: boolean;
  allowActiveTripOverride: boolean;
}

export const DEFAULT_QUIET_HOURS: QuietHoursPrefs = {
  enabled: true,
  startHourIST: 22,
  endHourIST: 6,
  allowSafetyOverride: true,
  allowActiveTripOverride: true,
};

export function normalizeNotificationCategory(typeOrCat: string): NotificationCategory {
  const k = String(typeOrCat || '').toLowerCase();
  if (k.includes('safety') || k.includes('sos')) return 'safety';
  if (k.includes('release')) return 'release';
  if (k.includes('transfer') || k.includes('join')) return 'transfer';
  if (k.includes('shift') || k.includes('attendance') || k.includes('swap')) return 'shift';
  if (k.includes('pay') || k.includes('salary') || k.includes('canteen') || k.includes('ledger')) return 'pay';
  if (k.includes('job') || k.includes('application') || k.includes('offer') || k.includes('interview')) return 'job';
  if (k.includes('arrival') || k.includes('boarding')) return 'arrival';
  if (k.includes('ride') || k.includes('dispatch') || k.includes('shuttle')) return 'ride';
  if (k.includes('message') || k.includes('chat')) return 'message';
  return 'system';
}

export function getISTHour(nowMs = Date.now()): number {
  const str = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(new Date(nowMs));
  const h = Number(str);
  return Number.isFinite(h) ? h % 24 : 12;
}

export function isWithinQuietHours(prefs: QuietHoursPrefs, nowMs = Date.now()): boolean {
  if (!prefs.enabled) return false;
  const h = getISTHour(nowMs);
  if (prefs.startHourIST === prefs.endHourIST) return false;
  if (prefs.startHourIST < prefs.endHourIST) {
    return h >= prefs.startHourIST && h < prefs.endHourIST;
  }
  // Overnight window e.g. 22:00 -> 06:00
  return h >= prefs.startHourIST || h < prefs.endHourIST;
}

export function shouldDeliverForegroundBanner(
  notif: NotificationItem,
  prefs: QuietHoursPrefs,
  opts?: { hasActiveTrip?: boolean; nowMs?: number },
): boolean {
  const cat = notif.category ?? normalizeNotificationCategory(notif.type);
  if (!isWithinQuietHours(prefs, opts?.nowMs)) return true;
  if (cat === 'safety' && prefs.allowSafetyOverride) return true;
  if ((cat === 'ride' || cat === 'arrival') && opts?.hasActiveTrip && prefs.allowActiveTripOverride) {
    return true;
  }
  return false;
}

/**
 * Strip PII, raw amounts, Aadhaar/ID fragments, or private application details from
 * background/lock-screen push payloads.
 */
export function buildSafeLockScreenPayload(notif: NotificationItem): {
  title: string;
  body: string;
  category: NotificationCategory;
  tag: string;
} {
  const cat = notif.category ?? normalizeNotificationCategory(notif.type);
  const safeTitles: Record<NotificationCategory, string> = {
    shift: 'Shift update',
    pay: 'Pay & ledger update',
    job: 'Job application update',
    transfer: 'Employment transfer update',
    ride: 'Ride & shuttle update',
    arrival: 'Driver / pickup arrival update',
    message: 'New message',
    safety: 'Safety alert notice',
    release: 'Release status update',
    system: 'Tumkur Connect',
  };
  return {
    title: safeTitles[cat],
    body: notif.sensitive
      ? 'Open Tumkur Connect to view private details.'
      : 'Open Tumkur Connect to view this update.',
    category: cat,
    tag: notif.dedupeKey || `${cat}:${notif.recordId || notif.id}`,
  };
}

export function deduplicateNotifications(list: readonly NotificationItem[]): NotificationItem[] {
  const byKey = new Map<string, NotificationItem>();
  for (const item of list) {
    const cat = item.category ?? normalizeNotificationCategory(item.type);
    const key = item.dedupeKey || `${cat}:${item.recordId || item.id}`;
    const prev = byKey.get(key);
    if (!prev || item.timestampMs >= prev.timestampMs) {
      byKey.set(key, {
        ...item,
        category: cat,
        dedupeKey: key,
        read: prev ? prev.read && item.read : item.read,
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => b.timestampMs - a.timestampMs);
}

export function resolveNotificationTarget(
  notif: NotificationItem,
  currentRole: PortalRole,
): { role: PortalRole; tab: string; recordId?: string } {
  if (notif.targetRole && notif.targetTab) {
    return { role: notif.targetRole, tab: notif.targetTab, recordId: notif.recordId };
  }
  const cat = notif.category ?? normalizeNotificationCategory(notif.type);
  switch (cat) {
    case 'shift':
      return { role: currentRole === 'hr' ? 'hr' : 'worker', tab: currentRole === 'hr' ? 'shifts' : 'today', recordId: notif.recordId };
    case 'pay':
      return { role: currentRole === 'driver' ? 'driver' : 'worker', tab: currentRole === 'driver' ? 'earnings' : 'pay', recordId: notif.recordId };
    case 'job':
      return { role: currentRole === 'hr' ? 'hr' : 'jobfinder', tab: currentRole === 'hr' ? 'hiring' : 'applications', recordId: notif.recordId };
    case 'transfer':
    case 'release':
      return { role: currentRole === 'hr' ? 'hr' : 'worker', tab: currentRole === 'hr' ? 'workforce' : 'myid', recordId: notif.recordId };
    case 'ride':
    case 'arrival':
      return {
        role: currentRole,
        tab: currentRole === 'hr' ? 'transport' : currentRole === 'driver' ? 'drive' : 'commute',
        recordId: notif.recordId,
      };
    case 'message':
      return { role: currentRole, tab: 'chat', recordId: notif.recordId };
    case 'safety':
      return { role: currentRole, tab: currentRole === 'hr' ? 'transport' : currentRole === 'driver' ? 'drive' : 'today', recordId: notif.recordId };
    default:
      return { role: currentRole, tab: currentRole === 'hr' ? 'overview' : currentRole === 'driver' ? 'drive' : currentRole === 'jobfinder' ? 'jobs' : 'today' };
  }
}
