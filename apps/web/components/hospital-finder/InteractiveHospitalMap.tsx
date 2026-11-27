'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapHospitalPin {
  id: string;
  name: string;
  address?: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  isNetworkHospital?: boolean;
  availableBeds?: number;
  totalBeds?: number;
  phone?: string | null;
}

interface InteractiveHospitalMapProps {
  userLat: number;
  userLon: number;
  radiusKm: number;
  hospitals: MapHospitalPin[];
  selectedHospitalId?: string | null;
  onSelectHospital: (hospital: MapHospitalPin) => void;
  routeGeometry?: { type: string; coordinates: number[][] } | null;
}

export function InteractiveHospitalMap({
  userLat,
  userLon,
  radiusKm,
  hospitals,
  selectedHospitalId,
  onSelectHospital,
  routeGeometry,
}: InteractiveHospitalMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.GeoJSON | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [userLat, userLon],
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Update markers, user location, and radius circle
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // User location marker
    const userMarker = L.circleMarker([userLat, userLon], {
      radius: 9,
      color: '#0284c7',
      fillColor: '#38bdf8',
      fillOpacity: 0.95,
      weight: 3,
    }).bindPopup('<strong>Your Selected Location</strong>');
    userMarker.addTo(group);

    // Search radius circle
    L.circle([userLat, userLon], {
      radius: radiusKm * 1000,
      color: '#0ea5e9',
      fillColor: '#38bdf8',
      fillOpacity: 0.06,
      weight: 1.5,
      dashArray: '6 6',
    }).addTo(group);

    const bounds = L.latLngBounds([[userLat, userLon]]);

    hospitals.forEach((h) => {
      if (!Number.isFinite(h.latitude) || !Number.isFinite(h.longitude)) return;
      const isSelected = h.id === selectedHospitalId;
      const isNetwork = h.isNetworkHospital !== false;

      const marker = L.circleMarker([h.latitude, h.longitude], {
        radius: isSelected ? 10 : 7,
        color: isSelected ? '#f59e0b' : isNetwork ? '#059669' : '#6366f1',
        fillColor: isSelected ? '#fbbf24' : isNetwork ? '#10b981' : '#818cf8',
        fillOpacity: 0.95,
        weight: isSelected ? 3 : 2,
      });

      const hasInventory = (h.totalBeds ?? 0) > 0;
      const badgeText = isNetwork
        ? hasInventory
          ? `<span style="color:#059669;font-weight:700;">MediNexa Network • ${h.availableBeds ?? 0} / ${h.totalBeds} Beds Available</span>`
          : `<span style="color:#d97706;font-weight:700;">MediNexa Network • Bed inventory not registered</span>`
        : `<span style="color:#4f46e5;font-weight:700;">External Hospital (Live bed availability not connected)</span>`;

      marker.bindTooltip(h.name, { direction: 'top', offset: [0, -6] });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4;min-width:180px;">
          <div style="font-weight:800;margin-bottom:2px;">${h.name.replace(/</g, '&lt;')}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:4px;">${(h.address || '').replace(/</g, '&lt;')}</div>
          <div style="font-size:11px;margin-bottom:2px;">${badgeText}</div>
          <div style="font-size:11px;font-weight:700;">Straight-line: ${h.distanceKm} km</div>
        </div>`,
      );

      marker.on('click', () => {
        onSelectHospital(h);
      });

      marker.addTo(group);
      if (isSelected) {
        marker.openPopup();
      }
      bounds.extend([h.latitude, h.longitude]);
    });

    if (hospitals.length > 0) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
    } else {
      const zoomForRadius = radiusKm <= 10 ? 12 : radiusKm <= 20 ? 11 : radiusKm <= 30 ? 10 : 9;
      map.setView([userLat, userLon], zoomForRadius);
    }
  }, [userLat, userLon, radiusKm, hospitals, selectedHospitalId, onSelectHospital]);

  // Draw or clear GeoJSON route geometry
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeLayerRef.current) {
      routeLayerRef.current.remove();
      routeLayerRef.current = null;
    }

    if (routeGeometry && Array.isArray(routeGeometry.coordinates) && routeGeometry.coordinates.length > 1) {
      const geoLayer = L.geoJSON(
        {
          type: 'Feature',
          properties: {},
          geometry: routeGeometry as any,
        } as any,
        {
          style: {
            color: '#0284c7',
            weight: 4,
            opacity: 0.9,
          },
        },
      ).addTo(map);
      routeLayerRef.current = geoLayer;
      map.fitBounds(geoLayer.getBounds(), { padding: [36, 36] });
    }
  }, [routeGeometry]);

  return (
    <div
      ref={containerRef}
      className="w-full h-72 rounded-2xl overflow-hidden border border-slate-700/80 z-10"
      aria-label="Interactive Nearby Hospitals Map"
    />
  );
}

