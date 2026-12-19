import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  status?: string;
}

interface LocationMapProps {
  markers: MapMarkerItem[];
  center?: [number, number];
  zoom?: number;
  interactive?: boolean;
  onSelectCoordinates?: (lat: number, lng: number) => void;
  className?: string;
}

const DEFAULT_JAKARTA: [number, number] = [-6.2088, 106.8456];

const customMarkerIcon = L.divIcon({
  className: 'cleanhome-map-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#173C32;border:3px solid #A6E3C6;box-shadow:0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;">
    <div style="width:8px;height:8px;border-radius:9999px;background:#F6F2E9;"></div>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

export const LocationMap: React.FC<LocationMapProps> = ({
  markers,
  center,
  zoom = 13,
  interactive = false,
  onSelectCoordinates,
  className = 'h-64 w-full rounded-xl',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      center ||
      (markers.length > 0 ? [markers[0].lat, markers[0].lng] : DEFAULT_JAKARTA);

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; Kontributor OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (interactive && onSelectCoordinates) {
      map.on('click', (ev: L.LeafletMouseEvent) => {
        onSelectCoordinates(
          Number(ev.latlng.lat.toFixed(6)),
          Number(ev.latlng.lng.toFixed(6))
        );
      });
    }

    // Ensure tiles size correctly inside modals/tabs
    setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (markers.length === 0) {
      if (center) {
        map.setView(center, zoom);
      }
      return;
    }

    const bounds: L.LatLngExpression[] = [];
    markers.forEach((m) => {
      const marker = L.marker([m.lat, m.lng], { icon: customMarkerIcon });
      // Safe text binding without raw HTML injection
      const popupEl = document.createElement('div');
      popupEl.style.fontSize = '12px';
      popupEl.style.lineHeight = '1.4';
      const titleEl = document.createElement('strong');
      titleEl.style.color = '#173C32';
      titleEl.textContent = m.title;
      popupEl.appendChild(titleEl);
      if (m.subtitle) {
        const subEl = document.createElement('div');
        subEl.style.color = '#56665E';
        subEl.style.marginTop = '2px';
        subEl.textContent = m.subtitle;
        popupEl.appendChild(subEl);
      }
      if (m.status) {
        const stEl = document.createElement('div');
        stEl.style.marginTop = '4px';
        stEl.style.fontWeight = '600';
        stEl.style.color = '#245746';
        stEl.textContent = `Status: ${m.status}`;
        popupEl.appendChild(stEl);
      }
      marker.bindPopup(popupEl);
      marker.addTo(group);
      bounds.push([m.lat, m.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], zoom);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 15 });
    }
  }, [markers, center, zoom]);

  return (
    <div
      ref={containerRef}
      className={`border border-[#173C32]/15 overflow-hidden bg-[#F6F2E9] ${className}`}
      aria-label="Peta lokasi kunjungan OpenStreetMap"
    />
  );
};
