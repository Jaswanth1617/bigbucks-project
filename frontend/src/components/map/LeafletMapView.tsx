import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { TransitMapProps } from './types';
import { formatSpeedKmh, formatRelativeTime } from '../../lib/format';

const DEFAULT_CENTER: [number, number] = [12.87020, 80.22642];

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function busStatusStyle(status: string | undefined, color: string | undefined) {
  switch (status) {
    case 'FIRST':
      return {
        bg: '#7C3AED',
        border: '#FFFFFF',
        text: '#FFFFFF',
        dot: '#34D399',
        pulse: true,
        opacity: 1,
        badge: 'FIRST',
      };
    case 'APPROACHING':
      return {
        bg: '#FFFFFF',
        border: '#DDD6FE',
        text: '#1E1B4B',
        dot: '#10B981',
        pulse: false,
        opacity: 1,
        badge: '',
      };
    case 'PASSED':
      return {
        bg: '#F8FAFC',
        border: '#CBD5E1',
        text: '#64748B',
        dot: '#94A3B8',
        pulse: false,
        opacity: 0.72,
        badge: 'PASSED',
      };
    case 'WRONG_DIRECTION':
      return {
        bg: '#FFFFFF',
        border: '#F59E0B',
        text: '#92400E',
        dot: '#F59E0B',
        pulse: false,
        opacity: 0.9,
        badge: 'OPP',
      };
    case 'STALE':
    case 'PAUSED':
      return {
        bg: '#FFFBEB',
        border: '#FCD34D',
        text: '#92400E',
        dot: '#F59E0B',
        pulse: false,
        opacity: 0.9,
        badge: status === 'PAUSED' ? 'PAUSED' : 'STALE',
      };
    default:
      return {
        bg: '#FFFFFF',
        border: '#DDD6FE',
        text: '#1E1B4B',
        dot: color || '#7C3AED',
        pulse: false,
        opacity: 0.95,
        badge: '',
      };
  }
}

export function LeafletMapView({
  center = DEFAULT_CENTER,
  zoom = 12,
  polylines = [],
  stops = [],
  buses = [],
  userLocation = null,
  focusPoint = null,
  onStopClick,
  onBusClick,
  onMapClick,
  heightClass = 'h-[420px]',
  showLegend = true,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    polylines: L.LayerGroup;
    stops: L.LayerGroup;
    buses: L.LayerGroup;
    user: L.LayerGroup;
  } | null>(null);
  const hasFittedRef = useRef(false);
  const onMapClickRef = useRef(onMapClick);
  const onStopClickRef = useRef(onStopClick);
  const onBusClickRef = useRef(onBusClick);

  onMapClickRef.current = onMapClick;
  onStopClickRef.current = onStopClick;
  onBusClickRef.current = onBusClick;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layers = {
      polylines: L.layerGroup().addTo(map),
      stops: L.layerGroup().addTo(map),
      buses: L.layerGroup().addTo(map),
      user: L.layerGroup().addTo(map),
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    layersRef.current = layers;

    // Ensure proper tile sizing on layout settle, orientation changes, split-screen, and window resize
    const resizeTimer = setTimeout(() => map.invalidateSize(), 150);
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Render polylines
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    layers.polylines.clearLayers();

    for (const pl of polylines) {
      if (pl.points.length < 2) continue;
      L.polyline(pl.points, {
        color: pl.color,
        weight: pl.weight ?? 4.5,
        opacity: pl.opacity ?? 0.85,
        dashArray: pl.dashed ? '8 8' : undefined,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layers.polylines);
    }
  }, [polylines]);

  // Render stops
  useEffect(() => {
    const layers = layersRef.current;
    const map = mapRef.current;
    if (!layers || !map) return;
    layers.stops.clearLayers();

    for (const stop of stops) {
      const isCollegeDest = stop.stopName.toLowerCase().includes("st. joseph");
      const size = stop.isSelected ? 30 : isCollegeDest ? 28 : stop.isNext ? 26 : 22;
      const bg = stop.isSelected
        ? '#7C3AED'
        : isCollegeDest
          ? '#10B981'
          : stop.isNext
            ? '#4C1D95'
            : stop.isPassed
              ? '#94A3B8'
              : '#FFFFFF';
      const border = stop.isSelected || isCollegeDest ? '#FFFFFF' : stop.routeColor || '#7C3AED';
      const text = stop.isSelected || isCollegeDest || stop.isNext || stop.isPassed ? '#FFFFFF' : '#4C1D95';

      const icon = L.divIcon({
        className: '',
        html: `<div style="
          width:${size}px;height:${size}px;border-radius:9999px;
          background:${bg};border:2.5px solid ${border};color:${text};
          display:flex;align-items:center;justify-content:center;
          font-size:10px;font-weight:700;
          box-shadow:0 3px 10px rgba(109,40,217,0.22);
          ${stop.isSelected ? 'transform:scale(1.12);' : ''}
        ">${stop.sequenceOrder}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(layers.stops);
      marker.bindPopup(`
        <div style="min-width:150px">
          <div style="font-weight:700;color:#1E1B4B;font-size:13px">${stop.sequenceOrder}. ${escapeHtml(stop.stopName)}</div>
          ${stop.landmark ? `<div style="color:#64748B;font-size:11px;margin-top:2px">${escapeHtml(stop.landmark)}</div>` : ''}
          ${stop.routeCode ? `<div style="margin-top:4px;font-size:10px;font-weight:600;color:#7C3AED">${escapeHtml(stop.routeCode)}</div>` : ''}
        </div>
      `);
      marker.on('click', () => onStopClickRef.current?.(stop));
    }

    // Auto-fit bounds once when initial stops load
    if (!hasFittedRef.current && stops.length >= 2) {
      const bounds = L.latLngBounds(stops.map((s) => [s.lat, s.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14 });
      hasFittedRef.current = true;
    }
  }, [stops]);

  // Render live bus markers
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    layers.buses.clearLayers();

    for (const bus of buses) {
      const st = busStatusStyle(bus.status, bus.routeColor);
      const icon = L.divIcon({
        className: '',
        html: `<div style="position:relative;opacity:${st.opacity};transform:translate(-50%,-50%);">
          <div class="${st.pulse ? 'bus-marker-pulse' : ''}" style="
            background:${st.bg};color:${st.text};border:2px solid ${st.border};
            border-radius:9999px;padding:4px 10px;display:inline-flex;align-items:center;gap:6px;
            font-size:11px;font-weight:700;white-space:nowrap;
            box-shadow:0 6px 18px rgba(76,29,149,0.22);
          ">
            <span style="width:7px;height:7px;border-radius:9999px;background:${st.dot};flex-shrink:0;"></span>
            <span>${escapeHtml(bus.busNumber)}</span>
            ${bus.etaLabel ? `<span style="font-size:10px;font-weight:600;opacity:${bus.status === 'FIRST' ? '0.92' : '0.72'}">· ${escapeHtml(bus.etaLabel.replace(' away', ''))}</span>` : ''}
            ${bus.isSimulated ? `<span style="font-size:8px;background:rgba(245,158,11,0.22);color:${bus.status === 'FIRST' ? '#FEF3C7' : '#92400E'};padding:1px 4px;border-radius:4px;font-weight:800;">SIM</span>` : ''}
          </div>
          ${st.badge ? `<div style="position:absolute;top:-11px;left:50%;transform:translateX(-50%);background:#1E1B4B;color:#FFF;font-size:8px;font-weight:800;padding:1px 6px;border-radius:999px;letter-spacing:0.04em;white-space:nowrap;">${st.badge}</div>` : ''}
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([bus.lat, bus.lng], {
        icon,
        zIndexOffset: bus.status === 'FIRST' ? 500 : bus.status === 'APPROACHING' ? 300 : 100,
      }).addTo(layers.buses);

      marker.bindPopup(`
        <div style="min-width:190px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <strong style="color:#1E1B4B;font-size:13px">${escapeHtml(bus.busNumber)} · ${escapeHtml(bus.busName)}</strong>
            ${bus.isSimulated ? '<span style="background:#FEF3C7;color:#92400E;font-size:9px;font-weight:700;padding:1px 6px;border-radius:99px;">SIMULATED</span>' : '<span style="background:#DCFCE7;color:#166534;font-size:9px;font-weight:700;padding:1px 6px;border-radius:99px;">LIVE GPS</span>'}
          </div>
          ${bus.etaLabel ? `<div style="margin-top:4px;font-weight:700;color:#7C3AED;font-size:12px">${escapeHtml(bus.etaLabel)}</div>` : ''}
          <div style="margin-top:4px;color:#64748B;font-size:11px;line-height:1.5">
            ${bus.nextStopName ? `Next: <strong style="color:#1E1B4B">${escapeHtml(bus.nextStopName)}</strong><br/>` : ''}
            Speed: ${formatSpeedKmh(bus.speedMps)}<br/>
            Coords: <span style="font-family:monospace;color:#1E1B4B">${bus.lat.toFixed(5)}, ${bus.lng.toFixed(5)}</span><br/>
            Updated: ${formatRelativeTime(bus.lastLocationAt)}
          </div>
          <a href="https://www.google.com/maps?q=${encodeURIComponent(String(bus.lat))},${encodeURIComponent(String(bus.lng))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:700;color:#7C3AED;text-decoration:none;">Open live location in Google Maps ↗</a>
        </div>
      `);
      marker.on('click', () => onBusClickRef.current?.(bus));
    }
  }, [buses]);

  // Render user location dot (Google Maps-style pulsing green circle + accuracy halo)
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    layers.user.clearLayers();

    if (userLocation) {
      const radius = userLocation.accuracyMeters
        ? Math.min(250, Math.max(25, userLocation.accuracyMeters))
        : 45;

      // Outer accuracy circle (soft emerald tint, matching Google Maps style)
      L.circle([userLocation.lat, userLocation.lng], {
        radius,
        color: '#10B981',
        fillColor: '#10B981',
        fillOpacity: 0.16,
        opacity: 0.45,
        weight: 1.5,
      }).addTo(layers.user);

      // Pulsing emerald dot with crisp white border
      const icon = L.divIcon({
        className: '',
        html: `<div class="user-location-pulse" style="
          width:18px;height:18px;border-radius:9999px;
          background:#10B981;border:3px solid #FFFFFF;
          box-shadow:0 2px 12px rgba(16,185,129,0.55);
        "></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([userLocation.lat, userLocation.lng], { icon, zIndexOffset: 700 })
        .bindPopup(
          `<div style="min-width:150px">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="width:8px;height:8px;border-radius:9999px;background:#10B981;display:inline-block;"></span>
              <strong style="font-size:12px;color:#1E1B4B">Your Current Location</strong>
            </div>
            <div style="margin-top:4px;font-family:monospace;font-size:11px;color:#475569">${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}</div>
            ${userLocation.accuracyMeters ? `<div style="margin-top:2px;font-size:10px;color:#64748B">Accuracy: ±${Math.round(userLocation.accuracyMeters)} m</div>` : ''}
          </div>`,
        )
        .addTo(layers.user);
    }
  }, [userLocation]);

  // Focus specific coordinate when requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    map.flyTo([focusPoint.lat, focusPoint.lng], focusPoint.zoom ?? Math.max(map.getZoom(), 14), {
      duration: 0.7,
    });
  }, [focusPoint?.lat, focusPoint?.lng, focusPoint?.zoom]);

  return (
    <div className="relative w-full overflow-hidden rounded-[20px] border border-[#E6E1F5] bg-[#F3EEFF] shadow-[0_10px_34px_-14px_rgba(109,40,217,0.18)] sm:rounded-[24px]">
      <div ref={containerRef} className={`w-full min-h-[240px] ${heightClass}`} />
      <div className="glass-pill pointer-events-none absolute left-2.5 top-2.5 z-[400] flex max-w-[58%] items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold text-[#1E1B4B] sm:left-3.5 sm:top-3.5 sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-[11px]">
        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
        <span className="truncate">
          {stops.find((s) => s.isSelected)
            ? `GPS: ${stops.find((s) => s.isSelected)!.stopName}`
            : 'GPS: Live Map'}
        </span>
      </div>
      <div className="glass-pill pointer-events-none absolute right-2.5 top-2.5 z-[400] flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-semibold text-[#4C1D95] sm:right-3.5 sm:top-3.5 sm:px-2.5 sm:text-[10px]">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7C3AED]" />
        <span className="sm:hidden">OSM</span>
        <span className="hidden sm:inline">OpenStreetMap · Dev Fallback</span>
      </div>
      {showLegend && (
        <div className="glass-pill pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-[400] flex w-fit max-w-[calc(100%-20px)] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl px-3 py-1.5 text-[10px] font-semibold text-[#475569] sm:bottom-3.5 sm:left-3.5 sm:right-auto sm:rounded-full sm:px-3.5">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#10B981] ring-2 ring-[#10B981]/30 sm:h-2.5 sm:w-2.5" /> You
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#7C3AED] sm:h-2.5 sm:w-2.5" /> First
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500 sm:h-2.5 sm:w-2.5" /> Next
          </span>
          <span className="hidden items-center gap-1 xs:inline-flex sm:inline-flex">
            <span className="h-2 w-2 rounded-full bg-slate-400 sm:h-2.5 sm:w-2.5" /> Passed
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <span className="h-2.5 w-2.5 rounded-full border border-amber-500 bg-amber-50" /> Opposite
          </span>
        </div>
      )}
    </div>
  );
}
