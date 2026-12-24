import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { CoolingShelter } from '../shared/types';

interface ShelterMapProps {
  lat: number;
  lon: number;
  locationName: string;
  shelters: CoolingShelter[];
}

function buildSafePopupNode(title: string, subtitle: string, url?: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.minWidth = '150px';
  wrapper.style.fontSize = '12px';
  wrapper.style.lineHeight = '1.4';

  const heading = document.createElement('div');
  heading.style.fontWeight = '600';
  heading.textContent = title;
  wrapper.appendChild(heading);

  const sub = document.createElement('div');
  sub.style.opacity = '0.78';
  sub.style.marginTop = '2px';
  sub.textContent = subtitle;
  wrapper.appendChild(sub);

  if (url && url.startsWith('https://www.openstreetmap.org/')) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open walking route →';
    link.style.display = 'inline-block';
    link.style.marginTop = '6px';
    link.style.color = '#D97706';
    link.style.fontWeight = '500';
    wrapper.appendChild(link);
  }

  return wrapper;
}

export function ShelterMap({ lat, lon, locationName, shelters }: ShelterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const map = L.map(el, {
      center: [lat, lon],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    // Origin marker (amber)
    const originMarker = L.circleMarker([lat, lon], {
      radius: 8,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#D97706',
      fillOpacity: 1,
    }).addTo(map);
    originMarker.bindPopup(buildSafePopupNode(locationName, 'Shift / check location'));

    const bounds = L.latLngBounds([[lat, lon]]);

    // Cooling venue markers (emerald)
    shelters.forEach((shelter) => {
      if (!Number.isFinite(shelter.lat) || !Number.isFinite(shelter.lon)) return;
      const marker = L.circleMarker([shelter.lat, shelter.lon], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#059669',
        fillOpacity: 0.95,
      }).addTo(map);
      marker.bindPopup(
        buildSafePopupNode(
          shelter.name,
          `${shelter.category} · ${shelter.distanceKm.toFixed(2)} km`,
          shelter.osmUrl
        )
      );
      bounds.extend([shelter.lat, shelter.lon]);
    });

    if (shelters.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
    }

    // Prevent grey tiles when layout settles or sidebars resize
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    return () => {
      window.clearTimeout(timer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [lat, lon, locationName, shelters]);

  return (
    <div
      ref={containerRef}
      data-testid="shelter-map"
      aria-label={`Interactive cooling shelters map for ${locationName}`}
      className="h-[230px] w-full rounded-xl overflow-hidden border border-[#E5E7EB] dark:border-[#262A34] bg-[#F3F4F6] dark:bg-[#1B1F28]"
    />
  );
}
