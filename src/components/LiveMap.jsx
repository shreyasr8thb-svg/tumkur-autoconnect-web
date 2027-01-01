import { useEffect, useRef } from 'react';
import { Navigation } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TUMAKURU_BROWSING_CENTER } from '../types/contracts.ts';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '../domain/runtimeConfig.ts';

/**
 * Clean Leaflet map component.
 * - NO fabricated sample buses or hardcoded customer factory pins in production!
 * - Renders only caller-provided verified markers (real DB or clearly labelled demo fixtures).
 * - Uses Tumakuru centre ONLY as an explicit browsing viewport when GPS is not granted.
 */
export default function LiveMap({
  height = '300px',
  fullScreen = false,
  userLocation = null, // { lat, lng, isRealFix } or null
  markers = [], // [{ id, lat, lng, label, kind: 'gate'|'driver'|'bus'|'stop', popup }]
  routePoints = [], // [[lat, lng], ...]
  onMapClick = null,
}) {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const layersRef = useRef(null);
  const clickRef = useRef(onMapClick);

  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return undefined;
    const center = userLocation?.isRealFix
      ? [userLocation.lat, userLocation.lng]
      : [TUMAKURU_BROWSING_CENTER.lat, TUMAKURU_BROWSING_CENTER.lng];

    const map = L.map(mapRef.current, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: true,
    }).setView(center, 12);

    L.tileLayer(MAP_TILE_URL, {
      maxZoom: 19,
      attribution: MAP_TILE_ATTRIBUTION,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    layersRef.current = L.featureGroup().addTo(map);

    map.on('click', (e) => {
      if (clickRef.current) clickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    mapInstance.current = map;
    const timer = window.setTimeout(() => map.invalidateSize(), 250);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapInstance.current = null;
      layersRef.current = null;
    };
    // Initial center comes from mount props; marker/center updates synchronize in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const group = layersRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (userLocation?.isRealFix) {
      const userIcon = L.divIcon({
        html: `<div style="width:18px;height:18px;border-radius:50%;background:#00796B;border:3px solid #fff;box-shadow:0 0 10px rgba(0,121,107,0.7)"></div>`,
        iconSize: [18, 18],
        className: '',
      });
      L.marker([userLocation.lat, userLocation.lng], { icon: userIcon })
        .addTo(group)
        .bindPopup('<strong>Your GPS location</strong>');
    }

    markers.forEach((m) => {
      const color = m.kind === 'gate' ? '#D92D20' : m.kind === 'bus' ? '#D97706' : m.kind === 'driver' ? '#00796B' : '#10243E';
      const icon = L.divIcon({
        html: `<div style="background:${color};color:#fff;padding:3px 8px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;border:1.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35)">${m.label}</div>`,
        className: '',
      });
      const mk = L.marker([m.lat, m.lng], { icon }).addTo(group);
      if (m.popup) mk.bindPopup(m.popup);
    });

    if (routePoints.length >= 2) {
      L.polyline(routePoints, { color: '#00796B', weight: 4, opacity: 0.9 }).addTo(group);
      map.fitBounds(L.latLngBounds(routePoints), { padding: [48, 48], maxZoom: 15 });
    }
  }, [userLocation, markers, routePoints]);

  const recenter = () => {
    if (!mapInstance.current) return;
    const target = userLocation?.isRealFix
      ? [userLocation.lat, userLocation.lng]
      : [TUMAKURU_BROWSING_CENTER.lat, TUMAKURU_BROWSING_CENTER.lng];
    mapInstance.current.setView(target, userLocation?.isRealFix ? 15 : 12, { animate: true });
  };

  return (
    <div style={{ position: 'relative', height, width: '100%', borderRadius: fullScreen ? 0 : 18, overflow: 'hidden', border: fullScreen ? 'none' : '1px solid var(--border)' }}>
      <div ref={mapRef} style={{ height: '100%', width: '100%' }} />
      {!userLocation?.isRealFix && (
        <div
          className="map-viewport-pill"
          style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', padding: '5px 12px', borderRadius: 9999, fontSize: '0.72rem', fontWeight: 600, zIndex: 400, whiteSpace: 'nowrap', maxWidth: 'calc(100% - 20px)', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          Browsing view: Tumakuru centre (not your GPS)
        </div>
      )}
      <button
        type="button"
        onClick={recenter}
        aria-label="Center map"
        className="liquid-glass"
        style={{ position: 'absolute', bottom: 28, right: 62, zIndex: 400, width: 44, height: 44, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-main)' }}
      >
        <Navigation size={18} />
      </button>
    </div>
  );
}
