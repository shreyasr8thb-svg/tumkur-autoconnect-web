/**
 * Versioned in-app update metadata, semver checks, snooze state ("Remind me later"),
 * and strict protection against interrupting active trips or payments.
 */

export interface VersionManifest {
  version: string;
  minSupportedVersion?: string;
  releaseDate?: string;
  downloadSize?: string;
  signingStatus?: string;
  releaseNotes?: string[];
  whatsNew?: string[];
  improvements?: string[];
  bugFixes?: string[];
  url?: string;
  channels?: {
    pwa?: boolean;
    apkUrl?: string;
    playUrl?: string;
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isUpdateAvailable(currentVersion: string, remote: VersionManifest | null | undefined): boolean {
  if (!remote?.version) return false;
  return compareSemver(remote.version, currentVersion) > 0;
}

export function isBelowMinimumSupported(currentVersion: string, remote: VersionManifest | null | undefined): boolean {
  if (!remote?.minSupportedVersion) return false;
  return compareSemver(currentVersion, remote.minSupportedVersion) < 0;
}

export function shouldDeferUpdatePrompt(input: {
  hasActiveTrip: boolean;
  hasPendingPayment: boolean;
  remindUntilMs?: number | null;
  nowMs?: number;
}): { defer: boolean; reason?: 'active_trip' | 'pending_payment' | 'snoozed' } {
  const nowMs = input.nowMs ?? Date.now();
  if (input.hasActiveTrip) return { defer: true, reason: 'active_trip' };
  if (input.hasPendingPayment) return { defer: true, reason: 'pending_payment' };
  if (input.remindUntilMs && nowMs < input.remindUntilMs) {
    return { defer: true, reason: 'snoozed' };
  }
  return { defer: false };
}

export function resolvePreferredUpdateChannel(opts: {
  isNativeAndroid: boolean;
  installedFromPlay?: boolean;
  manifest: VersionManifest;
}): { kind: 'play' | 'apk' | 'pwa'; actionLabel: string; url?: string } {
  if (opts.isNativeAndroid) {
    if (opts.installedFromPlay && opts.manifest.channels?.playUrl) {
      return { kind: 'play', actionLabel: 'Update on Google Play', url: opts.manifest.channels.playUrl };
    }
    return {
      kind: 'apk',
      actionLabel: 'Update now (Android)',
      url: opts.manifest.channels?.apkUrl || opts.manifest.url || '/download',
    };
  }
  return { kind: 'pwa', actionLabel: 'Update now' };
}
