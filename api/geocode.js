/**
 * Server-side geocoding & routing proxy.
 * Replaces direct client Nominatim keystroke autocomplete with a configurable backend
 * provider plus verified Tumakuru industrial corridor anchors.
 */
import { applyCors, checkRateLimit } from './_lib/http.js';

const LOCAL_LANDMARKS = [
  { id: 'lm-vasanthanarasapura', name: 'Vasanthanarasapura Industrial Area (KIADB)', area: 'NH-48 Corridor, Tumakuru', lat: 13.4315, lng: 77.0432 },
  { id: 'lm-antharasanahalli', name: 'Antharasanahalli Industrial Area', area: 'Tumakuru North', lat: 13.3688, lng: 77.1219 },
  { id: 'lm-sira-gate', name: 'Sira Road Junction', area: 'Tumakuru', lat: 13.3604, lng: 77.1198 },
  { id: 'lm-bus-stand', name: 'Tumakuru KSRTC Bus Stand', area: 'City Centre, Tumakuru', lat: 13.3418, lng: 77.1015 },
  { id: 'lm-railway', name: 'Tumakuru Railway Station', area: 'Station Road, Tumakuru', lat: 13.3264, lng: 77.1086 },
  { id: 'lm-kyathasandra', name: 'Kyathasandra Industrial Belt', area: 'NH-48 East, Tumakuru', lat: 13.3119, lng: 77.1526 },
];

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

  const ip = req.headers?.['x-forwarded-for'] || 'local';
  const rate = checkRateLimit(`geo:${ip}`, 30, 60_000);
  if (!rate.allowed) return res.status(429).json({ error: 'rate_limited' });

  const q = String(req.query?.q || '').trim().toLowerCase();
  if (!q || q.length < 2) return res.status(200).json({ source: 'local_verified', results: LOCAL_LANDMARKS });

  const localMatches = LOCAL_LANDMARKS.filter(
    (l) => l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q),
  );

  // Optional external licensed/self-hosted autocomplete provider (never public Nominatim!)
  if (process.env.GEOCODE_PROVIDER && process.env.GEOCODE_PROVIDER !== 'local' && process.env.GEOCODE_API_URL) {
    try {
      const url = `${process.env.GEOCODE_API_URL}?q=${encodeURIComponent(q)}&limit=5`;
      const headers = process.env.GEOCODE_API_KEY ? { Authorization: `Bearer ${process.env.GEOCODE_API_KEY}` } : {};
      const resp = await fetch(url, { headers });
      if (resp.ok) {
        const data = await resp.json();
        return res.status(200).json({ source: process.env.GEOCODE_PROVIDER, results: data.results || localMatches });
      }
    } catch {
      // Fallback honestly to local verified landmarks
    }
  }

  return res.status(200).json({
    source: 'local_verified',
    results: localMatches,
    note: process.env.GEOCODE_PROVIDER === 'local' ? 'Configure GEOCODE_PROVIDER for full address autocomplete.' : undefined,
  });
}
