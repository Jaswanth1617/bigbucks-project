import { useEffect, useRef, useState } from 'react';
import type { TransitMapProps } from './types';
import { LeafletMapView } from './LeafletMapView';

declare global {
  interface Window {
    google?: {
      maps?: any;
    };
  }
}

const DEFAULT_CENTER = { lat: 12.87020, lng: 80.22642 };

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-campusride-gmaps]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Google Maps failed to load')));
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry`;
    script.async = true;
    script.defer = true;
    script.dataset.campusrideGmaps = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google Maps failed to load'));
    document.head.appendChild(script);
  });
}

export function GoogleMapView(props: TransitMapProps & { apiKey: string }) {
  const { apiKey, polylines = [], stops = [], buses = [], userLocation, focusPoint, onMapClick, onStopClick, onBusClick, heightClass = 'h-[420px]' } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadGoogleMapsScript(apiKey)
      .then(() => {
        if (!active || !containerRef.current || mapRef.current) return;
        const g = window.google!.maps;
        const map = new g.Map(containerRef.current, {
          center: props.center ? { lat: props.center[0], lng: props.center[1] } : DEFAULT_CENTER,
          zoom: props.zoom ?? 12,
          mapTypeControl: false,
          streetViewControl: false,
        });
        map.addListener('click', (e: any) => {
          onMapClick?.(e.latLng.lat(), e.latLng.lng());
        });
        mapRef.current = map;
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [apiKey]);

  useEffect(() => {
    const map = mapRef.current;
    const g = window.google?.maps;
    if (!map || !g) return;

    for (const o of overlaysRef.current) o.setMap(null);
    overlaysRef.current = [];

    for (const pl of polylines) {
      if (pl.points.length < 2) continue;
      const line = new g.Polyline({
        path: pl.points.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: pl.color,
        strokeOpacity: pl.opacity ?? 0.85,
        strokeWeight: pl.weight ?? 4,
        map,
      });
      overlaysRef.current.push(line);
    }

    for (const stop of stops) {
      const marker = new g.Marker({
        position: { lat: stop.lat, lng: stop.lng },
        map,
        label: { text: String(stop.sequenceOrder), color: stop.isSelected ? '#FFFFFF' : '#0D3B2E', fontSize: '11px', fontWeight: '700' },
        title: stop.stopName,
      });
      marker.addListener('click', () => onStopClick?.(stop));
      overlaysRef.current.push(marker);
    }

    for (const bus of buses) {
      const marker = new g.Marker({
        position: { lat: bus.lat, lng: bus.lng },
        map,
        label: { text: bus.busNumber, color: '#FFFFFF', fontSize: '10px', fontWeight: '700' },
        title: `${bus.busNumber} · ${bus.busName}`,
      });
      marker.addListener('click', () => onBusClick?.(bus));
      overlaysRef.current.push(marker);
    }

    if (userLocation) {
      const accuracyCircle = new g.Circle({
        center: { lat: userLocation.lat, lng: userLocation.lng },
        radius: userLocation.accuracyMeters ? Math.min(250, Math.max(25, userLocation.accuracyMeters)) : 45,
        fillColor: '#10B981',
        fillOpacity: 0.16,
        strokeColor: '#10B981',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        map,
      });
      const marker = new g.Marker({
        position: { lat: userLocation.lat, lng: userLocation.lng },
        map,
        title: 'Your Current Location',
        icon: {
          path: g.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#10B981',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 3,
        },
        zIndex: 999,
      });
      overlaysRef.current.push(accuracyCircle, marker);
    }
  }, [polylines, stops, buses, userLocation]);

  useEffect(() => {
    if (!mapRef.current || !focusPoint) return;
    mapRef.current.panTo({ lat: focusPoint.lat, lng: focusPoint.lng });
    if (focusPoint.zoom) mapRef.current.setZoom(focusPoint.zoom);
  }, [focusPoint?.lat, focusPoint?.lng, focusPoint?.zoom]);

  if (failed) {
    return <LeafletMapView {...props} />;
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#DCE6E1] bg-[#E0F5EC]">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="pointer-events-none absolute right-3 top-3 z-10 rounded-full border border-[#DCE6E1] bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-[#0D3B2E] shadow-sm">
        Google Maps
      </div>
    </div>
  );
}
