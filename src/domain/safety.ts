/**
 * Safety & location honesty helpers.
 * Guarantees default Tumakuru centre is NEVER treated as someone's pickup or SOS location,
 * and failed/unconfirmed alerts never show as "delivered".
 */
import type { SosDeliveryStatus } from '../types/contracts.ts';

export interface GeoFix {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  capturedAtMs: number;
  isRealFix: boolean;
}

export const STALE_GPS_THRESHOLD_MS = 60_000; // 1 minute

export function isLocationFresh(fix: GeoFix | null | undefined, nowMs = Date.now()): boolean {
  if (!fix || !fix.isRealFix) return false;
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
  return nowMs - fix.capturedAtMs <= STALE_GPS_THRESHOLD_MS;
}

export function describeLocationAge(fix: GeoFix | null | undefined, nowMs = Date.now()): string {
  if (!fix || !fix.isRealFix) return 'Location unavailable';
  const ageSec = Math.max(0, Math.round((nowMs - fix.capturedAtMs) / 1000));
  if (ageSec < 10) return 'Live GPS';
  if (ageSec < 60) return `Updated ${ageSec}s ago`;
  const min = Math.round(ageSec / 60);
  return `Stale GPS (${min}m ago)`;
}

export function describeSosStatus(status: SosDeliveryStatus): {
  title: string;
  detail: string;
  isConfirmedDelivered: boolean;
} {
  switch (status) {
    case 'dialer_opened':
      return {
        title: 'Phone dialler opened',
        detail: 'Complete the call to 112 in your phone dialler. Opening the dialler does not send a server alert.',
        isConfirmedDelivered: false,
      };
    case 'pending':
      return {
        title: 'Alert pending delivery',
        detail: 'Your request is queued. If you need immediate help, tap Call 112 now.',
        isConfirmedDelivered: false,
      };
    case 'acknowledged':
      return {
        title: 'Alert acknowledged by responder service',
        detail: 'The configured safety provider returned an acknowledgement ID.',
        isConfirmedDelivered: true,
      };
    case 'test_mode_recorded':
      return {
        title: 'Test mode alert recorded',
        detail: 'No real emergency SMS or call was placed (test mode active).',
        isConfirmedDelivered: false,
      };
    case 'failed':
      return {
        title: 'Server alert delivery failed',
        detail: 'No responder alert was confirmed. Use Call 112 or contact a trusted person directly.',
        isConfirmedDelivered: false,
      };
    case 'confirming':
      return {
        title: 'Confirm emergency action',
        detail: 'Choose to open the 112 dialler or send an alert if configured.',
        isConfirmedDelivered: false,
      };
    default:
      return {
        title: 'Safety controls ready',
        detail: 'Location is shared only when you trigger a safety action with real GPS access.',
        isConfirmedDelivered: false,
      };
  }
}
