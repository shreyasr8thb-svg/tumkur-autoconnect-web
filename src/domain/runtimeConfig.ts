/**
 * Runtime environment helpers for Tumkur Connect.
 * Single canonical origin resolution for web, Vercel previews, and Capacitor native shell.
 */
export const APP_NAME = 'Tumkur Connect';
export const CITY_NAME = 'Tumakuru';
export const ANDROID_PACKAGE_ID = 'com.tumukuru.connect';
export const APP_VERSION = import.meta.env?.VITE_APP_VERSION || '2.0.0';

const DEFAULT_CANONICAL_ORIGIN = 'https://tumkur-autoconnect.vercel.app';

export function getCanonicalOrigin(): string {
  const configured = import.meta.env?.VITE_APP_ORIGIN;
  if (typeof configured === 'string' && configured.startsWith('http')) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const isNative = window.Capacitor?.isNativePlatform?.() === true;
    const origin = window.location?.origin;
    if (!isNative && origin && origin.startsWith('http') && !origin.includes('localhost')) {
      return origin.replace(/\/+$/, '');
    }
    if (!isNative && origin && origin.startsWith('http')) {
      return origin.replace(/\/+$/, '');
    }
  }
  return DEFAULT_CANONICAL_ORIGIN;
}

export function getApkDownloadUrl(): string {
  return (
    import.meta.env?.VITE_APK_DOWNLOAD_URL ||
    'https://github.com/shreyasr8thb-svg/tumkur-autoconnect-web/releases/tag/v3.0.0-rc-debug'
  );
}

export function isDemoModeAllowed(): boolean {
  return import.meta.env?.VITE_ENABLE_DEMO_MODE !== 'false';
}

export function isMotoAuthorized(): boolean {
  return import.meta.env?.VITE_ALLOW_MOTO === 'true';
}

export function isNativePlatform(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.Capacitor?.isNativePlatform?.())
  );
}

export function getGoogleWebClientId(): string {
  return (
    import.meta.env?.VITE_FIREBASE_GOOGLE_WEB_CLIENT_ID ||
    '726402748544-oofc0ql6fa05v4u7f210pbgis72u4mp2.apps.googleusercontent.com'
  );
}

export const MAP_TILE_URL =
  import.meta.env?.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const MAP_TILE_ATTRIBUTION =
  import.meta.env?.VITE_MAP_TILE_ATTRIBUTION || '© OpenStreetMap contributors';

/**
 * Verified public landmark anchors for Tumakuru industrial corridors (used ONLY
 * as explicit destination options / browsing directory — NEVER fabricated live buses).
 */
export interface IndustrialLandmark {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  kind: 'corridor' | 'transit' | 'gate';
}

export const TUMAKURU_LANDMARKS: readonly IndustrialLandmark[] = [
  { id: 'lm-vasanthanarasapura', name: 'Vasanthanarasapura Industrial Area (KIADB)', area: 'NH-48 Corridor, Tumakuru', lat: 13.4315, lng: 77.0432, kind: 'corridor' },
  { id: 'lm-antharasanahalli', name: 'Antharasanahalli Industrial Area', area: 'Tumakuru North', lat: 13.3688, lng: 77.1219, kind: 'corridor' },
  { id: 'lm-sira-gate', name: 'Sira Road Junction', area: 'Tumakuru', lat: 13.3604, lng: 77.1198, kind: 'transit' },
  { id: 'lm-bus-stand', name: 'Tumakuru KSRTC Bus Stand', area: 'City Centre, Tumakuru', lat: 13.3418, lng: 77.1015, kind: 'transit' },
  { id: 'lm-railway', name: 'Tumakuru Railway Station', area: 'Station Road, Tumakuru', lat: 13.3264, lng: 77.1086, kind: 'transit' },
  { id: 'lm-kyathasandra', name: 'Kyathasandra Industrial Belt', area: 'NH-48 East, Tumakuru', lat: 13.3119, lng: 77.1526, kind: 'corridor' },
] as const;
