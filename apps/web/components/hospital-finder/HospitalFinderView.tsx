'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { io, Socket } from 'socket.io-client';
import { NearbyHospitalDto } from '@medinexa/types';
import { getApiBaseUrl } from '@/lib/api-config';
import {
  MapPin,
  Navigation,
  Phone,
  Bed,
  Activity,
  Wind,
  Cpu,
  Star,
  Compass,
  AlertCircle,
  Search,
  Crosshair,
  ExternalLink,
  Car,
  Stethoscope,
  Route,
  RefreshCw,
} from 'lucide-react';
import { HospitalServicesModal } from './HospitalServicesModal';
import { EmergencyDispatchModal } from '@/components/emergency/EmergencyDispatchModal';

const InteractiveHospitalMap = dynamic(
  () => import('./InteractiveHospitalMap').then((mod) => mod.InteractiveHospitalMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-72 rounded-2xl bg-slate-950/70 border border-slate-800 flex items-center justify-center text-xs text-slate-400">
        Loading interactive map...
      </div>
    ),
  },
);

export interface ExtendedHospitalDto extends NearbyHospitalDto {
  isNetworkHospital?: boolean;
  sourceType?: 'MEDINEXA_NETWORK' | 'EXTERNAL_HOSPITAL';
  availabilitySource?: string;
  availabilityStatus?: string;
  reservationSupported?: boolean;
  lastCheckedAt?: string;
  distanceType?: string;
}

interface DirectionsRouteState {
  hospitalId: string;
  hospitalName: string;
  profile: 'driving' | 'walking';
  distanceKm: number;
  durationMinutes: number;
  geometry: { type: string; coordinates: number[][] } | null;
  steps: Array<{ instruction: string; distanceMeters: number; durationSeconds: number }>;
  externalMapsUrl: string;
}

interface HospitalFinderViewProps {
  isPublic?: boolean;
}

export function HospitalFinderView({ isPublic = false }: HospitalFinderViewProps) {
  const [userLat, setUserLat] = useState<number>(28.5398);
  const [userLon, setUserLon] = useState<number>(77.2882);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationName, setLocationName] = useState<string>('Knowledge Park II, Greater Noida (Default Center)');
  const [locationError, setLocationError] = useState<string | null>(null);

  // Manual location / city / PIN geocoding search
  const [manualLocationInput, setManualLocationInput] = useState<string>('');
  const [geoSuggestions, setGeoSuggestions] = useState<any[]>([]);
  const [isGeocoding, setIsGeocoding] = useState<boolean>(false);

  const [radiusKm, setRadiusKm] = useState<number>(20);
  const [selectedBedType, setSelectedBedType] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'NETWORK' | 'EXTERNAL'>('ALL');
  const [hospitals, setHospitals] = useState<ExtendedHospitalDto[]>([]);
  const [selectedHospital, setSelectedHospital] = useState<ExtendedHospitalDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [providerNotice, setProviderNotice] = useState<string | null>(null);
  const [coverageNote, setCoverageNote] = useState<string | null>(null);

  // Directions state
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking'>('driving');
  const [activeRoute, setActiveRoute] = useState<DirectionsRouteState | null>(null);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [selectedServicesHospital, setSelectedServicesHospital] = useState<ExtendedHospitalDto | null>(null);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState<boolean>(false);
  const [emergencyHospitalId, setEmergencyHospitalId] = useState<string | undefined>(undefined);

  const apiUrl = getApiBaseUrl();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchNearbyHospitals = useCallback(async () => {
    setLoading(true);
    setProviderNotice(null);
    try {
      const params = new URLSearchParams({
        lat: userLat.toString(),
        lon: userLon.toString(),
        radiusKm: radiusKm.toString(),
      });
      if (selectedBedType) params.append('bedType', selectedBedType);
      if (debouncedSearchQuery) params.append('search', debouncedSearchQuery);

      const endpoint = `${apiUrl}/locations/hospitals/nearby?${params.toString()}`;
      const res = await fetch(endpoint);
      const data = await res.json();

      if (data && Array.isArray(data.hospitals)) {
        setHospitals(data.hospitals);
        if (data.coverageNote) setCoverageNote(data.coverageNote);
        if (data.providerError) {
          setProviderNotice(data.providerError.message || 'External LocationIQ provider notice.');
        }
        setSelectedHospital((prev) => {
          if (data.hospitals.length === 0) return null;
          if (prev && data.hospitals.some((h: ExtendedHospitalDto) => h.id === prev.id)) return prev;
          return data.hospitals[0];
        });
      } else {
        // Fallback to existing public endpoint if /locations/hospitals/nearby unavailable
        const fallbackParams = new URLSearchParams({
          latitude: userLat.toString(),
          longitude: userLon.toString(),
          radiusKm: radiusKm.toString(),
        });
        if (selectedBedType) fallbackParams.append('bedType', selectedBedType);
        if (debouncedSearchQuery) fallbackParams.append('search', debouncedSearchQuery);
        const fallbackEndpoint = isPublic
          ? `${apiUrl}/public/nearby-hospitals?${fallbackParams.toString()}`
          : `${apiUrl}/facilities/nearby?${fallbackParams.toString()}`;
        const fRes = await fetch(fallbackEndpoint);
        const fData = await fRes.json();
        if (fData && Array.isArray(fData.hospitals)) {
          setHospitals(fData.hospitals);
        }
      }
    } catch (e) {
      console.error('Failed to fetch nearby hospitals:', e);
      setProviderNotice('Unable to reach hospital discovery backend. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, userLat, userLon, radiusKm, selectedBedType, debouncedSearchQuery, isPublic]);

  useEffect(() => {
    fetchNearbyHospitals();
  }, [fetchNearbyHospitals]);

  // Real-time synchronization: BroadcastChannel, window event, and WebSockets
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('medinexa_live_telemetry_channel');
        bc.onmessage = () => fetchNearbyHospitals();
      }
    } catch {}

    const handleTelemetryEvent = () => fetchNearbyHospitals();
    window.addEventListener('medinexa:telemetry:updated', handleTelemetryEvent);

    const wsUrl = apiUrl.replace(/\/api\/v1$/, '');
    let socket: Socket | null = null;
    try {
      socket = io(`${wsUrl}/events`, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 3,
      });
      socket.on('bed.status.changed', () => fetchNearbyHospitals());
      socket.on('bed.occupancy.updated', () => fetchNearbyHospitals());
      socket.on('bed.transfer.completed', () => fetchNearbyHospitals());
    } catch {}

    return () => {
      if (bc) bc.close();
      window.removeEventListener('medinexa:telemetry:updated', handleTelemetryEvent);
      if (socket) socket.disconnect();
    };
  }, [apiUrl, fetchNearbyHospitals]);

  // Explicit GPS button (never auto-prompts on homepage load)
  const handleLocateMe = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser. Please enter a city, locality, or PIN code below.');
      return;
    }
    setIsLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          setLocationError('Invalid GPS coordinates received.');
          setIsLocating(false);
          return;
        }
        setUserLat(lat);
        setUserLon(lon);
        setActiveRoute(null);
        setLocationName('Your Current GPS Location');

        try {
          const revRes = await fetch(`${apiUrl}/locations/reverse?lat=${lat}&lon=${lon}`);
          const revData = await revRes.json();
          if (revData?.success && revData.displayName) {
            setLocationName(revData.displayName);
          }
        } catch {}
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError('Location permission denied. You can retry or search manually by city, locality, or PIN code.');
        } else if (err.code === err.TIMEOUT) {
          setLocationError('GPS request timed out. Please retry or enter a location manually.');
        } else {
          setLocationError('Unable to retrieve device location. Please enter a location manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Manual City / PIN / Address Search via LocationIQ Forward Geocoding
  const handleManualLocationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualLocationInput.trim();
    if (!q) return;
    setIsGeocoding(true);
    setLocationError(null);
    try {
      const res = await fetch(`${apiUrl}/locations/search?q=${encodeURIComponent(q)}&limit=5`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.results) && data.results.length > 0) {
        setGeoSuggestions(data.results);
        const first = data.results[0];
        setUserLat(Number(first.latitude.toFixed(5)));
        setUserLon(Number(first.longitude.toFixed(5)));
        setLocationName(first.displayName);
        setActiveRoute(null);
      } else if (data?.error) {
        setLocationError(data.error.message || 'Location search unavailable.');
      } else {
        setLocationError(`No matching location found for "${q}".`);
      }
    } catch {
      setLocationError('Failed to geocode location. Please try again.');
    } finally {
      setIsGeocoding(false);
    }
  };

  // In-App Directions via LocationIQ Directions API (longitude,latitude handled by backend)
  const handleGetDirections = async (hospital: ExtendedHospitalDto, profileOverride?: 'driving' | 'walking') => {
    const profile = profileOverride || routeProfile;
    setSelectedHospital(hospital);
    setRouteLoading(true);
    setRouteError(null);
    try {
      const params = new URLSearchParams({
        originLat: userLat.toString(),
        originLon: userLon.toString(),
        destinationLat: hospital.latitude.toString(),
        destinationLon: hospital.longitude.toString(),
        profile,
      });
      const res = await fetch(`${apiUrl}/locations/directions?${params.toString()}`);
      const data = await res.json();
      if (data?.success && data.route) {
        setActiveRoute({
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          profile,
          distanceKm: data.route.distanceKm,
          durationMinutes: data.route.durationMinutes,
          geometry: data.route.geometry,
          steps: data.route.steps || [],
          externalMapsUrl: data.externalMapsUrl,
        });
      } else {
        setActiveRoute(null);
        setRouteError(data?.error?.message || 'In-app route unavailable; use external navigation below.');
      }
    } catch {
      setActiveRoute(null);
      setRouteError('Unable to fetch directions from backend.');
    } finally {
      setRouteLoading(false);
    }
  };

  const displayedHospitals = hospitals.filter((h) => {
    if (sourceFilter === 'NETWORK') return h.isNetworkHospital !== false;
    if (sourceFilter === 'EXTERNAL') return h.isNetworkHospital === false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Controls Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Location & Explicit GPS Button */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
              <Compass className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  Selected Search Origin
                </span>
                <span className="text-[11px] text-slate-400 font-mono">({userLat}, {userLon})</span>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate max-w-md">
                {locationName}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocating}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Crosshair className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
              {isLocating ? 'Finding your location...' : 'Find Hospitals Near Me'}
            </button>
          </div>

          {/* Manual City / PIN / Locality Geocoding + Hospital Name Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <form onSubmit={handleManualLocationSearch} className="flex items-center gap-1.5">
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="City, locality, or PIN code..."
                  value={manualLocationInput}
                  onChange={(e) => setManualLocationInput(e.target.value)}
                  className="pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={isGeocoding}
                className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 cursor-pointer"
              >
                {isGeocoding ? '...' : 'Set Area'}
              </button>
            </form>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter hospital name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Manual Geocoding Suggestions */}
        {geoSuggestions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-bold text-slate-500">Matched Locations:</span>
            {geoSuggestions.map((g, i) => (
              <button
                key={`${g.placeId}-${i}`}
                type="button"
                onClick={() => {
                  setUserLat(Number(g.latitude.toFixed(5)));
                  setUserLon(Number(g.longitude.toFixed(5)));
                  setLocationName(g.displayName);
                  setActiveRoute(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 truncate max-w-xs cursor-pointer"
              >
                {g.displayName}
              </button>
            ))}
          </div>
        )}

        {/* Errors / Provider Notices */}
        {locationError && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{locationError}</span>
            <button
              type="button"
              onClick={handleLocateMe}
              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Retry GPS
            </button>
          </div>
        )}

        {providerNotice && (
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between gap-2">
            <span>{providerNotice}</span>
            <button
              type="button"
              onClick={fetchNearbyHospitals}
              className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
          </div>
        )}

        {/* Filter Badges & Radius (5, 10, 20, 30, 60 km) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500">Radius:</span>
            {[5, 10, 20, 30, 60].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusKm(r)}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  radiusKm === r
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 mr-1">Source:</span>
            {[
              { label: 'All', value: 'ALL' },
              { label: 'MediNexa Network (Live Beds)', value: 'NETWORK' },
              { label: 'External Hospitals', value: 'EXTERNAL' },
            ].map((sf) => (
              <button
                key={sf.value}
                type="button"
                onClick={() => setSourceFilter(sf.value as any)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  sourceFilter === sf.value
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 mr-1">Bed Filter:</span>
            {[
              { label: 'All', value: '' },
              { label: 'ICU', value: 'ICU' },
              { label: 'Ventilator', value: 'VENTILATOR' },
              { label: 'Oxygen', value: 'OXYGEN' },
              { label: 'Emergency', value: 'EMERGENCY' },
            ].map((bt) => (
              <button
                key={bt.value}
                type="button"
                onClick={() => setSelectedBedType(bt.value)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedBedType === bt.value
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {bt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Two-Column Layout: Hospital List + Interactive Leaflet Map & Route Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Hospital Cards */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              Nearby Hospitals within {radiusKm} km ({displayedHospitals.length})
            </h3>
            <span className="text-xs text-slate-500">Sorted by straight-line distance</span>
          </div>

          {coverageNote && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">{coverageNote}</p>
          )}

          {loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center">
              <div className="w-8 h-8 border-2 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Searching nearby hospitals & live bed availability...
              </p>
            </div>
          ) : displayedHospitals.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center shadow-xs">
              <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                No hospitals found within {radiusKm} km
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Try expanding your radius to 60 km, clearing filters, or searching another city.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRadiusKm(60);
                  setSelectedBedType('');
                  setSourceFilter('ALL');
                }}
                className="mt-3 px-4 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                Expand Radius to 60 km
              </button>
            </div>
          ) : (
            displayedHospitals.map((hosp) => {
              const isSelected = selectedHospital?.id === hosp.id;
              const isNetwork = hosp.isNetworkHospital !== false;

              return (
                <div
                  key={hosp.id}
                  onClick={() => setSelectedHospital(hosp)}
                  className={`bg-white dark:bg-slate-900 border rounded-3xl p-5 cursor-pointer transition-all duration-200 ${
                    isSelected
                      ? 'border-sky-500 shadow-md ring-2 ring-sky-500/15'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isNetwork ? (
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-extrabold">
                            MEDINEXA NETWORK • LIVE BEDS
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 text-[10px] font-extrabold">
                            EXTERNAL HOSPITAL
                          </span>
                        )}
                        {hosp.rating ? (
                          <div className="flex items-center text-amber-500 text-xs font-bold gap-0.5">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{hosp.rating}</span>
                          </div>
                        ) : null}
                      </div>

                      <h4 className="text-base font-black text-slate-900 dark:text-white mt-1.5 tracking-tight">
                        {hosp.name}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{hosp.address || ''}{hosp.city && !(hosp.address || '').includes(hosp.city) ? `, ${hosp.city}` : ''}</span>
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-extrabold shadow-xs">
                        <Navigation className="w-3 h-3 text-sky-400" />
                        {hosp.distanceKm} km
                      </span>
                      <p className="text-[10px] text-slate-500 font-medium mt-1">
                        Straight-line distance
                      </p>
                    </div>
                  </div>

                  {/* Bed Capacity Section: Live verified for Network, honest status for External */}
                  {isNetwork ? (
                    hosp.totalBeds === 0 || hosp.availabilityStatus === 'BED_INVENTORY_NOT_REGISTERED' ? (
                      <div className="mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          Hospital bed inventory has not been registered yet — No wards or physical beds added.
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="p-2.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100/60 dark:border-emerald-900/50 text-center">
                          <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">Available</p>
                          <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">{hosp.availableBeds}</p>
                          <p className="text-[10px] text-emerald-600/70">of {hosp.totalBeds} total</p>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100/60 dark:border-rose-900/50 text-center">
                          <p className="text-[10px] font-bold text-rose-700 dark:text-rose-300 uppercase">ICU Beds</p>
                          <p className="text-lg font-black text-rose-700 dark:text-rose-300">{hosp.availableIcuBeds}</p>
                          <p className="text-[10px] text-rose-600/70">Ready</p>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-100/60 dark:border-cyan-900/50 text-center">
                          <p className="text-[10px] font-bold text-cyan-700 dark:text-cyan-300 uppercase">Oxygen</p>
                          <p className="text-lg font-black text-cyan-700 dark:text-cyan-300">{hosp.availableOxygenBeds}</p>
                          <p className="text-[10px] text-cyan-600/70">Ready</p>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100/60 dark:border-indigo-900/50 text-center">
                          <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">Ventilators</p>
                          <p className="text-lg font-black text-indigo-700 dark:text-indigo-300">{hosp.availableVentilatorBeds}</p>
                          <p className="text-[10px] text-indigo-600/70">Ready</p>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        Live bed availability not connected — Contact hospital directly to verify bed availability.
                      </span>
                    </div>
                  )}

                  {/* Actions Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {hosp.phone && (
                        <a
                          href={`tel:${hosp.phone}`}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-600" />
                          Call {hosp.phone}
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleGetDirections(hosp);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Route className="w-3.5 h-3.5" />
                        Get Directions
                      </button>

                      <a
                        href={`https://www.google.com/maps/dir/?api=1&origin=${userLat},${userLon}&destination=${hosp.latitude},${hosp.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        External Map
                      </a>
                    </div>

                    {isNetwork && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedServicesHospital(hosp);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-bold hover:bg-indigo-100 transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          <span>Explore Services & Beds</span>
                        </button>
                        <Link
                          href={`/bed-booking?facilityId=${hosp.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center gap-1"
                        >
                          <Bed className="w-3.5 h-3.5" />
                          Reserve Bed
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Column: Interactive Map & Directions Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-900 text-white rounded-3xl p-5 shadow-xl sticky top-24 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-black tracking-wider uppercase text-emerald-400">
                  Interactive Hospital Map
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">Radius: {radiusKm} km</span>
            </div>

            <InteractiveHospitalMap
              userLat={userLat}
              userLon={userLon}
              radiusKm={radiusKm}
              hospitals={displayedHospitals}
              selectedHospitalId={selectedHospital?.id}
              onSelectHospital={(pin) => {
                const found = displayedHospitals.find((h) => h.id === pin.id);
                if (found) setSelectedHospital(found);
              }}
              routeGeometry={activeRoute?.geometry}
            />

            <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> You
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" /> MediNexa Network
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 inline-block" /> External Hospital
              </span>
            </div>

            {/* Active Directions Route Card */}
            {routeLoading && (
              <div className="p-3 rounded-2xl bg-slate-800 text-xs text-sky-300 font-bold text-center">
                Calculating route via LocationIQ Directions...
              </div>
            )}

            {routeError && (
              <div className="p-3 rounded-2xl bg-amber-950/60 border border-amber-800 text-xs text-amber-200 space-y-2">
                <p>{routeError}</p>
                {selectedHospital && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${userLat},${userLon}&destination=${selectedHospital.latitude},${selectedHospital.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sky-300 underline font-bold"
                  >
                    <ExternalLink className="w-3 h-3" /> Open external navigation
                  </a>
                )}
              </div>
            )}

            {activeRoute && (
              <div className="p-4 rounded-2xl bg-slate-800/90 border border-sky-700/60 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sky-400 uppercase text-[10px]">
                    In-App Route ({activeRoute.profile})
                  </span>
                  <div className="flex items-center gap-1">
                    {(['driving', 'walking'] as const).map((prof) => (
                      <button
                        key={prof}
                        type="button"
                        onClick={() => {
                          setRouteProfile(prof);
                          if (selectedHospital) handleGetDirections(selectedHospital, prof);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                          activeRoute.profile === prof ? 'bg-sky-600 text-white' : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {prof}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="font-bold text-white">{activeRoute.hospitalName}</div>
                <div className="flex items-center gap-4 text-emerald-300 font-extrabold">
                  <span>Road Distance: {activeRoute.distanceKm} km</span>
                  <span>Est. Time: {activeRoute.durationMinutes} min</span>
                </div>
                {activeRoute.steps.length > 0 && (
                  <div className="max-h-28 overflow-y-auto space-y-1 pt-2 border-t border-slate-700 text-[11px] text-slate-300">
                    {activeRoute.steps.slice(0, 8).map((s, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span>{idx + 1}. {s.instruction}</span>
                        <span className="text-slate-400 shrink-0">{s.distanceMeters}m</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Selected Hospital Preview */}
            {selectedHospital && (
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 text-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase text-sky-400">
                      {selectedHospital.isNetworkHospital !== false ? 'MediNexa Network Hospital' : 'External Hospital'}
                    </span>
                    <h5 className="text-sm font-black text-white mt-0.5">{selectedHospital.name}</h5>
                    <p className="text-slate-400 text-[11px] mt-0.5">{selectedHospital.address}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-slate-700 text-white font-black text-xs shrink-0">
                    {selectedHospital.distanceKm} km
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {selectedHospital.isNetworkHospital !== false && (
                    <button
                      type="button"
                      onClick={() => setSelectedServicesHospital(selectedHospital)}
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-center text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>Explore Services & Live Beds</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleGetDirections(selectedHospital)}
                    className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-center text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>Show In-App Route ({routeProfile})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hospital Services & Detailed Beds Modal */}
      <HospitalServicesModal
        isOpen={!!selectedServicesHospital}
        onClose={() => setSelectedServicesHospital(null)}
        hospital={selectedServicesHospital}
        onEmergencyClick={() => {
          if (selectedServicesHospital) setEmergencyHospitalId(selectedServicesHospital.id);
          setEmergencyModalOpen(true);
        }}
      />

      {/* Quick Emergency Dispatch Modal */}
      <EmergencyDispatchModal
        isOpen={emergencyModalOpen}
        onClose={() => setEmergencyModalOpen(false)}
        initialHospitalId={emergencyHospitalId}
      />
    </div>
  );
}
