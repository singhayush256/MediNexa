import {
  Injectable,
  Logger,
  OnModuleInit,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BedStatus } from '@prisma/client';

export interface NormalizedHospitalResult {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email?: string | null;
  facilityType: string;
  rating?: number | null;
  latitude: number;
  longitude: number;
  distanceKm: number;
  distanceType: 'STRAIGHT_LINE';
  estimatedDriveMinutes: number;
  isNetworkHospital: boolean;
  sourceType: 'MEDINEXA_NETWORK' | 'EXTERNAL_HOSPITAL';
  sourceProvider: 'MEDINEXA_DATABASE' | 'LOCATIONIQ';
  availabilitySource: 'MEDINEXA_LIVE_DATABASE' | 'EXTERNAL_NOT_INTEGRATED';
  availabilityStatus: 'LIVE_VERIFIED' | 'BED_INVENTORY_NOT_REGISTERED' | 'LIVE_BED_DATA_NOT_CONNECTED';
  reservationSupported: boolean;
  lastCheckedAt: string;
  placeId?: string;
  osmType?: string;
  osmId?: string;
  totalBeds: number;
  availableBeds: number;
  availableIcuBeds: number;
  availableEmergencyBeds: number;
  availableOxygenBeds: number;
  availableVentilatorBeds: number;
  availableGeneralBeds: number;
  bedBreakdown: Record<string, { total: number; available: number }>;
  servicesOffered: string[];
}

export interface LocationProviderError {
  code:
  | 'MISSING_API_KEY'
  | 'INVALID_TOKEN'
  | 'FORBIDDEN_SCOPE'
  | 'RATE_LIMITED'
  | 'BAD_REQUEST'
  | 'PROVIDER_ERROR'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE';
  status?: number;
  message: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

@Injectable()
export class LocationIqService implements OnModuleInit {
  private readonly logger = new Logger(LocationIqService.name);
  private readonly cache = new Map<string, CacheEntry<any>>();
  private readonly inFlight = new Map<string, Promise<any>>();

  constructor(private readonly prisma: PrismaService) { }

  private get apiKey(): string {
    return (process.env.LOCATIONIQ_API_KEY || '').trim();
  }

  private get baseUrl(): string {
    return (process.env.LOCATIONIQ_BASE_URL || 'https://us1.locationiq.com/v1').replace(/\/+$/, '');
  }

  private get defaultCountry(): string {
    return (process.env.LOCATIONIQ_DEFAULT_COUNTRY || 'IN').toLowerCase();
  }

  private get maxNearbyMeters(): number {
    const val = Number(process.env.LOCATIONIQ_MAX_NEARBY_RADIUS_METERS || 30000);
    return Number.isFinite(val) && val > 0 ? Math.min(val, 30000) : 30000;
  }

  private get maxSearchMeters(): number {
    const val = Number(process.env.LOCATIONIQ_MAX_SEARCH_RADIUS_METERS || 60000);
    return Number.isFinite(val) && val > 0 ? Math.min(val, 60000) : 60000;
  }

  private get resultLimit(): number {
    const val = Number(process.env.LOCATIONIQ_RESULT_LIMIT || 50);
    return Number.isFinite(val) && val > 0 ? Math.min(val, 50) : 50;
  }

  private get timeoutMs(): number {
    const val = Number(process.env.LOCATIONIQ_TIMEOUT_MS || 12000);
    return Number.isFinite(val) && val >= 1000 ? val : 12000;
  }

  private get cacheTtlMs(): number {
    const val = Number(process.env.LOCATIONIQ_CACHE_TTL_SECONDS || 900);
    return (Number.isFinite(val) && val >= 0 ? val : 900) * 1000;
  }

  onModuleInit() {
    if (!this.apiKey || this.apiKey === 'YOUR_LOCATIONIQ_API_TOKEN') {
      this.logger.warn(
        '[LocationIQ] LOCATIONIQ_API_KEY is not configured. External hospital discovery, geocoding, and routing will report configuration status while MediNexa network discovery remains operational.',
      );
    } else {
      this.logger.log(`[LocationIQ] Service initialized (Base URL: ${this.baseUrl}, Token configured).`);
    }
  }

  getConfigStatus() {
    const configured = Boolean(this.apiKey && this.apiKey !== 'YOUR_LOCATIONIQ_API_TOKEN');
    return {
      configured,
      baseUrl: this.baseUrl,
      defaultCountry: this.defaultCountry.toUpperCase(),
      maxNearbyRadiusKm: this.maxNearbyMeters / 1000,
      maxSearchRadiusKm: this.maxSearchMeters / 1000,
      cacheTtlSeconds: this.cacheTtlMs / 1000,
      message: configured
        ? 'LocationIQ integration is configured.'
        : 'LOCATIONIQ_API_KEY is missing in backend environment.',
    };
  }

  validateCoordinates(lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new BadRequestException('Invalid coordinates. Latitude must be [-90, 90] and longitude [-180, 180].');
    }
  }

  calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(2));
  }

  private offsetCoordinate(lat: number, lon: number, distanceKm: number, bearingDeg: number): { lat: number; lon: number } {
    const R = 6371;
    const brng = (bearingDeg * Math.PI) / 180;
    const lat1 = (lat * Math.PI) / 180;
    const lon1 = (lon * Math.PI) / 180;
    const dR = distanceKm / R;

    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(dR) + Math.cos(lat1) * Math.sin(dR) * Math.cos(brng));
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(dR) * Math.cos(lat1),
        Math.cos(dR) - Math.sin(lat1) * Math.sin(lat2),
      );

    return {
      lat: Number(((lat2 * 180) / Math.PI).toFixed(6)),
      lon: Number(((lon2 * 180) / Math.PI).toFixed(6)),
    };
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T) {
    if (this.cacheTtlMs <= 0) return;
    if (this.cache.size > 500) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.cacheTtlMs });
  }

  private async fetchLocationIqJson(
    path: string,
    queryParams: Record<string, string | number | undefined>,
  ): Promise<{ ok: true; data: any } | { ok: false; error: LocationProviderError }> {
    const token = this.apiKey;
    if (!token || token === 'YOUR_LOCATIONIQ_API_TOKEN') {
      return {
        ok: false,
        error: {
          code: 'MISSING_API_KEY',
          message: 'LocationIQ API token (LOCATIONIQ_API_KEY) is not configured on the backend server.',
        },
      };
    }

    const params = new URLSearchParams();
    params.set('key', token);
    for (const [k, v] of Object.entries(queryParams)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v));
      }
    }

    const url = `${this.baseUrl}${path}?${params.toString()}`;
    const cacheKey = `${path}?${Array.from(params.entries())
      .filter(([k]) => k !== 'key')
      .map(([k, v]) => `${k}=${v}`)
      .sort()
      .join('&')}`;

    const cached = this.getCached<any>(cacheKey);
    if (cached !== null) {
      return { ok: true, data: cached };
    }

    const existingFlight = this.inFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const requestPromise = (async (): Promise<{ ok: true; data: any } | { ok: false; error: LocationProviderError }> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        const text = await res.text();
        let parsed: any = null;
        try {
          parsed = text ? JSON.parse(text) : null;
        } catch {
          return {
            ok: false,
            error: {
              code: 'INVALID_RESPONSE',
              status: res.status,
              message: 'LocationIQ returned non-JSON response.',
            },
          };
        }

        if (!res.ok) {
          if (res.status === 404) {
            // LocationIQ returns 404 "Unable to geocode" when no POI matches
            return { ok: true, data: [] };
          }
          if (res.status === 401) {
            return { ok: false, error: { code: 'INVALID_TOKEN', status: 401, message: 'LocationIQ token is invalid or unauthorized.' } };
          }
          if (res.status === 403) {
            return { ok: false, error: { code: 'FORBIDDEN_SCOPE', status: 403, message: 'LocationIQ token lacks permission or referrer scope.' } };
          }
          if (res.status === 429) {
            return { ok: false, error: { code: 'RATE_LIMITED', status: 429, message: 'LocationIQ rate limit or quota exceeded. Please retry shortly.' } };
          }
          if (res.status === 400) {
            return { ok: false, error: { code: 'BAD_REQUEST', status: 400, message: parsed?.error || 'Invalid LocationIQ request parameters.' } };
          }
          return { ok: false, error: { code: 'PROVIDER_ERROR', status: res.status, message: parsed?.error || `LocationIQ HTTP ${res.status}` } };
        }

        this.setCached(cacheKey, parsed);
        return { ok: true, data: parsed };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { ok: false, error: { code: 'TIMEOUT', message: `LocationIQ request timed out after ${this.timeoutMs}ms.` } };
        }
        return { ok: false, error: { code: 'PROVIDER_ERROR', message: err?.message || 'Network error reaching LocationIQ.' } };
      } finally {
        clearTimeout(timer);
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, requestPromise);
    return requestPromise;
  }

  private normalizeName(name: string): string {
    return (name || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\b(hospital|medical|centre|center|clinic|healthcare|multispeciality|super|speciality|pvt|ltd)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isLikelyClinicOnly(poi: any): boolean {
    const type = String(poi?.type || '').toLowerCase();
    const cls = String(poi?.class || '').toLowerCase();
    if (type === 'doctors' || type === 'dentist' || type === 'pharmacy' || type === 'veterinary') return true;
    if (cls === 'amenity' && type === 'clinic') return true;
    return false;
  }

  private mapExternalPoiToHospital(poi: any, originLat: number, originLon: number): NormalizedHospitalResult | null {
    const lat = Number(poi?.lat);
    const lon = Number(poi?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (this.isLikelyClinicOnly(poi)) return null;

    const rawName =
      poi?.name ||
      poi?.namedetails?.name ||
      (typeof poi?.display_name === 'string' ? poi.display_name.split(',')[0].trim() : '') ||
      'Hospital';

    const addrObj = poi?.address || {};
    const city = addrObj.city || addrObj.town || addrObj.village || addrObj.county || addrObj.state_district || '';
    const state = addrObj.state || '';
    const fullAddress =
      poi?.display_name ||
      [addrObj.road, addrObj.suburb || addrObj.neighbourhood, city, state, addrObj.postcode]
        .filter(Boolean)
        .join(', ') ||
      'Address via LocationIQ';

    const distanceKm = this.calculateDistanceKm(originLat, originLon, lat, lon);
    const phone = poi?.extratags?.phone || poi?.extratags?.['contact:phone'] || null;

    return {
      id: poi?.place_id ? `ext-liq-${poi.place_id}` : `ext-osm-${poi?.osm_type || 'node'}-${poi?.osm_id || `${lat}-${lon}`}`,
      name: rawName,
      address: fullAddress,
      city,
      state,
      phone,
      facilityType: 'EXTERNAL_HOSPITAL',
      rating: null,
      latitude: lat,
      longitude: lon,
      distanceKm,
      distanceType: 'STRAIGHT_LINE',
      estimatedDriveMinutes: Math.max(3, Math.round(distanceKm * 2.1)),
      isNetworkHospital: false,
      sourceType: 'EXTERNAL_HOSPITAL',
      sourceProvider: 'LOCATIONIQ',
      availabilitySource: 'EXTERNAL_NOT_INTEGRATED',
      availabilityStatus: 'LIVE_BED_DATA_NOT_CONNECTED',
      reservationSupported: false,
      lastCheckedAt: new Date().toISOString(),
      placeId: poi?.place_id ? String(poi.place_id) : undefined,
      osmType: poi?.osm_type ? String(poi.osm_type) : undefined,
      osmId: poi?.osm_id ? String(poi.osm_id) : undefined,
      totalBeds: 0,
      availableBeds: 0,
      availableIcuBeds: 0,
      availableEmergencyBeds: 0,
      availableOxygenBeds: 0,
      availableVentilatorBeds: 0,
      availableGeneralBeds: 0,
      bedBreakdown: {},
      servicesOffered: ['External Facility — Contact hospital directly to verify services & beds'],
    };
  }

  /**
   * Forward Geocoding (GET /v1/search)
   */
  async searchLocations(query: string, limit = 8, countrycodes?: string) {
    const q = (query || '').trim();
    if (!q) {
      throw new BadRequestException('Search query "q" is required.');
    }

    const res = await this.fetchLocationIqJson('/search', {
      q,
      format: 'json',
      addressdetails: 1,
      limit: Math.min(Math.max(1, Number(limit) || 8), 20),
      countrycodes: countrycodes || this.defaultCountry,
    });

    if (!res.ok) {
      return {
        success: false,
        error: res.error,
        results: [],
      };
    }

    const items = Array.isArray(res.data) ? res.data : [];
    return {
      success: true,
      count: items.length,
      results: items.map((item: any) => ({
        placeId: String(item.place_id || ''),
        displayName: item.display_name,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
        type: item.type,
        class: item.class,
        address: {
          locality: item.address?.suburb || item.address?.neighbourhood || item.address?.road || '',
          city: item.address?.city || item.address?.town || item.address?.village || item.address?.county || '',
          state: item.address?.state || '',
          postcode: item.address?.postcode || '',
          country: item.address?.country || '',
        },
      })),
    };
  }

  /**
   * Reverse Geocoding (GET /v1/reverse)
   */
  async reverseGeocode(lat: number, lon: number) {
    this.validateCoordinates(lat, lon);

    const res = await this.fetchLocationIqJson('/reverse', {
      lat,
      lon,
      format: 'json',
      addressdetails: 1,
    });

    if (!res.ok) {
      return {
        success: false,
        error: res.error,
        address: null,
      };
    }

    const d = res.data || {};
    const addr = d.address || {};
    return {
      success: true,
      displayName: d.display_name || null,
      address: {
        locality: addr.suburb || addr.neighbourhood || addr.road || addr.residential || '',
        city: addr.city || addr.town || addr.village || addr.county || addr.state_district || '',
        state: addr.state || '',
        postcode: addr.postcode || '',
        country: addr.country || '',
      },
      latitude: lat,
      longitude: lon,
    };
  }

  /**
   * Routing / Directions (GET /v1/directions/{profile}/{originLon},{originLat};{destLon},{destLat})
   * Strictly uses longitude,latitude order as required by LocationIQ Directions API.
   */
  async getDirections(params: {
    originLat: number;
    originLon: number;
    destinationLat: number;
    destinationLon: number;
    profile?: 'driving' | 'walking';
  }) {
    this.validateCoordinates(params.originLat, params.originLon);
    this.validateCoordinates(params.destinationLat, params.destinationLon);

    const profile = params.profile === 'walking' ? 'walking' : 'driving';
    const coordPath = `${params.originLon},${params.originLat};${params.destinationLon},${params.destinationLat}`;
    const externalMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${params.originLat},${params.originLon}&destination=${params.destinationLat},${params.destinationLon}&travelmode=${profile}`;

    const res = await this.fetchLocationIqJson(`/directions/${profile}/${coordPath}`, {
      steps: 'true',
      geometries: 'geojson',
      overview: 'full',
    });

    if (!res.ok) {
      return {
        success: false,
        error: res.error,
        profile,
        externalMapsUrl,
        route: null,
      };
    }

    const primaryRoute = Array.isArray(res.data?.routes) ? res.data.routes[0] : null;
    if (!primaryRoute) {
      return {
        success: false,
        error: { code: 'INVALID_RESPONSE', message: 'No drivable route returned by LocationIQ.' },
        profile,
        externalMapsUrl,
        route: null,
      };
    }

    const distanceKm = Number(((Number(primaryRoute.distance) || 0) / 1000).toFixed(2));
    const durationMinutes = Math.max(1, Math.round((Number(primaryRoute.duration) || 0) / 60));

    const steps: Array<{ instruction: string; distanceMeters: number; durationSeconds: number; name: string }> = [];
    if (Array.isArray(primaryRoute.legs)) {
      for (const leg of primaryRoute.legs) {
        if (Array.isArray(leg.steps)) {
          for (const st of leg.steps) {
            const maneuver = st.maneuver?.type ? `${st.maneuver.type}${st.maneuver.modifier ? ' ' + st.maneuver.modifier : ''}` : 'Continue';
            const road = st.name ? ` onto ${st.name}` : '';
            steps.push({
              instruction: `${maneuver}${road}`.trim(),
              distanceMeters: Math.round(Number(st.distance) || 0),
              durationSeconds: Math.round(Number(st.duration) || 0),
              name: st.name || '',
            });
          }
        }
      }
    }

    return {
      success: true,
      profile,
      externalMapsUrl,
      route: {
        distanceKm,
        distanceType: 'ROAD_DISTANCE',
        durationMinutes,
        geometry: primaryRoute.geometry || null,
        steps,
      },
    };
  }

  /**
   * Queries LocationIQ Nearby Places API in metres (capped at 30,000 m per request),
   * supporting multi-tag fallback and bounded multi-centre discovery for >30 km (up to 60 km).
   */
  async fetchExternalNearbyHospitals(
    originLat: number,
    originLon: number,
    radiusKm: number,
  ): Promise<{ hospitals: NormalizedHospitalResult[]; providerError?: LocationProviderError; coverageNote: string }> {
    this.validateCoordinates(originLat, originLon);

    const effectiveRadiusKm = Math.min(Math.max(1, radiusKm), this.maxSearchMeters / 1000);
    const radiusMeters = Math.round(effectiveRadiusKm * 1000);
    const tags = ['hospital', 'amenity:hospital', 'healthcare:hospital'];

    const collected: NormalizedHospitalResult[] = [];
    let lastFatalError: LocationProviderError | undefined;

    const queryNearbyAt = async (cLat: number, cLon: number, rMeters: number, tag: string) => {
      const res = await this.fetchLocationIqJson('/nearby', {
        lat: cLat,
        lon: cLon,
        tag,
        radius: Math.min(rMeters, this.maxNearbyMeters),
        format: 'json',
        limit: this.resultLimit,
      });

      if (!res.ok) {
        if (['MISSING_API_KEY', 'INVALID_TOKEN', 'FORBIDDEN_SCOPE', 'RATE_LIMITED'].includes(res.error.code)) {
          lastFatalError = res.error;
        }
        return;
      }

      const items = Array.isArray(res.data) ? res.data : [];
      for (const poi of items) {
        const mapped = this.mapExternalPoiToHospital(poi, originLat, originLon);
        if (mapped && mapped.distanceKm <= effectiveRadiusKm) {
          collected.push(mapped);
        }
      }
    };

    if (radiusMeters <= this.maxNearbyMeters) {
      // Single-centre multi-tag Nearby search (5 km, 10 km, 20 km, 30 km)
      for (const tag of tags) {
        if (lastFatalError && ['MISSING_API_KEY', 'INVALID_TOKEN', 'FORBIDDEN_SCOPE'].includes(lastFatalError.code)) {
          break;
        }
        await queryNearbyAt(originLat, originLon, radiusMeters, tag);
      }
    } else {
      // Bounded multi-centre strategy for 60 km (origin + 6 hexagonal rings at 30 km with 30,000 m radius each)
      const centres: Array<{ lat: number; lon: number }> = [{ lat: originLat, lon: originLon }];
      for (let bearing = 0; bearing < 360; bearing += 60) {
        centres.push(this.offsetCoordinate(originLat, originLon, 30, bearing));
      }

      for (const centre of centres) {
        if (lastFatalError && ['MISSING_API_KEY', 'INVALID_TOKEN', 'FORBIDDEN_SCOPE', 'RATE_LIMITED'].includes(lastFatalError.code)) {
          break;
        }
        await queryNearbyAt(centre.lat, centre.lon, this.maxNearbyMeters, 'hospital');
      }
    }

    // Forward Geocoding Search fallback if Nearby returned empty and no fatal auth error occurred
    if (collected.length === 0 && !lastFatalError) {
      const degLat = effectiveRadiusKm / 111;
      const degLon = effectiveRadiusKm / (111 * Math.max(0.2, Math.cos((originLat * Math.PI) / 180)));
      const viewbox = `${(originLon - degLon).toFixed(4)},${(originLat + degLat).toFixed(4)},${(originLon + degLon).toFixed(4)},${(originLat - degLat).toFixed(4)}`;

      const fallbackRes = await this.fetchLocationIqJson('/search', {
        q: 'hospital',
        format: 'json',
        addressdetails: 1,
        viewbox,
        bounded: 1,
        limit: this.resultLimit,
        countrycodes: this.defaultCountry,
      });

      if (fallbackRes.ok && Array.isArray(fallbackRes.data)) {
        for (const poi of fallbackRes.data) {
          const mapped = this.mapExternalPoiToHospital(poi, originLat, originLon);
          if (mapped && mapped.distanceKm <= effectiveRadiusKm) {
            collected.push(mapped);
          }
        }
      } else if (!fallbackRes.ok) {
        lastFatalError = fallbackRes.error;
      }
    }

    // Deduplicate external POIs by placeId / osmId / close coordinate + normalized name
    const deduped: NormalizedHospitalResult[] = [];
    const seenIds = new Set<string>();
    for (const item of collected) {
      const key = item.placeId
        ? `place:${item.placeId}`
        : item.osmType && item.osmId
          ? `osm:${item.osmType}:${item.osmId}`
          : `coord:${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}:${this.normalizeName(item.name)}`;

      if (seenIds.has(key)) continue;
      seenIds.add(key);
      deduped.push(item);
    }

    const coverageNote =
      radiusMeters > this.maxNearbyMeters
        ? '60 km discovery executed via bounded 7-centre LocationIQ Nearby sweep (30,000 m per centre) + bounded search fallback, filtered by Haversine straight-line distance from origin.'
        : `Direct LocationIQ Nearby search with ${radiusMeters} m radius and multi-tag hospital coverage.`;

    return {
      hospitals: deduped,
      providerError: lastFatalError,
      coverageNote,
    };
  }

  /**
   * Combined Nearby Hospital Discovery:
   * Fetches verified MediNexa network hospitals (live bed availability) + LocationIQ external hospitals,
   * deduplicates overlapping POIs without merging separate branches, and sorts by straight-line distance.
   */
  async findMergedNearbyHospitals(params: {
    latitude: number;
    longitude: number;
    radiusKm?: number;
    bedType?: string;
    search?: string;
    limit?: number;
  }) {
    const userLat = Number(params.latitude);
    const userLon = Number(params.longitude);
    this.validateCoordinates(userLat, userLon);

    const radiusKm = Math.min(Math.max(1, Number(params.radiusKm) || 20), this.maxSearchMeters / 1000);
    const searchLower = (params.search || '').trim().toLowerCase();

    // 1. Fetch MediNexa Network Hospitals from PostgreSQL
    const facilities = await this.prisma.facility.findMany({
      where: {
        status: 'ACTIVE',
        ...(searchLower
          ? {
            OR: [
              { name: { contains: searchLower, mode: 'insensitive' } },
              { city: { contains: searchLower, mode: 'insensitive' } },
              { address: { contains: searchLower, mode: 'insensitive' } },
            ],
          }
          : {}),
      },
      include: {
        beds: { where: { isActive: true }, select: { id: true, bedType: true, status: true } },
        bedStatus: true,
      },
    });

    const networkHospitals: NormalizedHospitalResult[] = [];
    for (const f of facilities) {
      let lat = f.latitude;
      let lon = f.longitude;

      // Geocode verified address if network hospital lacks stored coordinates
      if ((!lat || !lon) && f.address && this.apiKey && this.apiKey !== 'YOUR_LOCATIONIQ_API_TOKEN') {
        const geo = await this.searchLocations(`${f.name}, ${f.address}, ${f.city || ''}`, 1).catch(() => null);
        if (geo?.success && geo.results[0]) {
          lat = geo.results[0].latitude;
          lon = geo.results[0].longitude;
        }
      }

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const distanceKm = this.calculateDistanceKm(userLat, userLon, lat!, lon!);
      if (distanceKm > radiusKm) continue;

      let totalBeds = f.beds.length;
      let availableBeds = f.beds.filter((b) => b.status === BedStatus.AVAILABLE).length;
      let availableIcuBeds = f.beds.filter((b) => b.bedType === 'ICU' && b.status === BedStatus.AVAILABLE).length;
      let availableEmergencyBeds = f.beds.filter((b) => b.bedType === 'EMERGENCY' && b.status === BedStatus.AVAILABLE).length;
      let availableOxygenBeds = f.beds.filter((b) => b.bedType === 'OXYGEN' && b.status === BedStatus.AVAILABLE).length;
      let availableVentilatorBeds = f.beds.filter((b) => b.bedType === 'VENTILATOR' && b.status === BedStatus.AVAILABLE).length;
      let availableGeneralBeds = f.beds.filter((b) => b.bedType === 'GENERAL' && b.status === BedStatus.AVAILABLE).length;

      const bedBreakdown: Record<string, { total: number; available: number }> = {};
      for (const b of f.beds) {
        if (!bedBreakdown[b.bedType]) bedBreakdown[b.bedType] = { total: 0, available: 0 };
        bedBreakdown[b.bedType].total++;
        if (b.status === BedStatus.AVAILABLE) bedBreakdown[b.bedType].available++;
      }

      if (totalBeds === 0 && f.bedStatus) {
        totalBeds = f.bedStatus.totalBeds;
        availableBeds = f.bedStatus.availableBeds;
        availableIcuBeds = f.bedStatus.icuAvailable;
        availableEmergencyBeds = f.bedStatus.emergencyAvailable;
        availableGeneralBeds = f.bedStatus.generalAvailable;
        bedBreakdown['ICU'] = { total: f.bedStatus.icuBeds, available: f.bedStatus.icuAvailable };
        bedBreakdown['GENERAL'] = { total: f.bedStatus.generalBeds, available: f.bedStatus.generalAvailable };
        bedBreakdown['EMERGENCY'] = { total: f.bedStatus.emergencyBeds, available: f.bedStatus.emergencyAvailable };
      }

      if (params.bedType) {
        const typeUpper = params.bedType.toUpperCase();
        if ((bedBreakdown[typeUpper]?.available || 0) <= 0) continue;
      }

      networkHospitals.push({
        id: f.id,
        name: f.name,
        address: f.address,
        city: f.city,
        state: f.state,
        phone: f.phone,
        email: f.email,
        facilityType: f.facilityType || 'SUPER_SPECIALITY',
        rating: f.rating || 4.7,
        latitude: lat!,
        longitude: lon!,
        distanceKm,
        distanceType: 'STRAIGHT_LINE',
        estimatedDriveMinutes: Math.max(3, Math.round(distanceKm * 2.1)),
        isNetworkHospital: true,
        sourceType: 'MEDINEXA_NETWORK',
        sourceProvider: 'MEDINEXA_DATABASE',
        availabilitySource: 'MEDINEXA_LIVE_DATABASE',
        availabilityStatus: totalBeds > 0 ? 'LIVE_VERIFIED' : 'BED_INVENTORY_NOT_REGISTERED',
        reservationSupported: true,
        lastCheckedAt: new Date().toISOString(),
        totalBeds,
        availableBeds,
        availableIcuBeds,
        availableEmergencyBeds,
        availableOxygenBeds,
        availableVentilatorBeds,
        availableGeneralBeds,
        bedBreakdown,
        servicesOffered: f.servicesOffered?.length > 0 ? f.servicesOffered : ['Emergency 24x7', 'ICU', 'Pharmacy'],
      });
    }

    // 2. Fetch External Hospitals via LocationIQ (unless user filtered strictly by live bed type)
    let externalResult: { hospitals: NormalizedHospitalResult[]; providerError?: LocationProviderError; coverageNote: string } = {
      hospitals: [],
      coverageNote: 'External hospital search skipped because live bed type filter is active.',
    };

    if (!params.bedType) {
      externalResult = await this.fetchExternalNearbyHospitals(userLat, userLon, radiusKm);
    }

    // When a text search query is provided, also query LocationIQ /search directly
    // so matching hospitals by name, city, or locality are discovered beyond the top-50 /nearby cap.
    let searchedExternal: NormalizedHospitalResult[] = [];
    if (searchLower && !params.bedType) {
      const degLat = radiusKm / 111;
      const degLon = radiusKm / (111 * Math.max(0.2, Math.cos((userLat * Math.PI) / 180)));
      const viewbox = `${(userLon - degLon).toFixed(4)},${(userLat + degLat).toFixed(4)},${(userLon + degLon).toFixed(4)},${(userLat - degLat).toFixed(4)}`;

      const searchQueryText = searchLower.includes('hospital') || searchLower.includes('clinic')
        ? params.search!.trim()
        : `${params.search!.trim()} hospital`;

      const textSearchRes = await this.fetchLocationIqJson('/search', {
        q: searchQueryText,
        format: 'json',
        addressdetails: 1,
        viewbox,
        bounded: 1,
        limit: this.resultLimit,
        countrycodes: this.defaultCountry,
      });

      if (textSearchRes.ok && Array.isArray(textSearchRes.data)) {
        for (const poi of textSearchRes.data) {
          const mapped = this.mapExternalPoiToHospital(poi, userLat, userLon);
          if (mapped && mapped.distanceKm <= radiusKm) {
            searchedExternal.push(mapped);
          }
        }
      }
    }

    // Filter /nearby external results by text search if provided, then merge with /search results
    let externalHospitals = externalResult.hospitals;
    if (searchLower) {
      externalHospitals = externalHospitals.filter(
        (h) =>
          h.name.toLowerCase().includes(searchLower) ||
          Boolean(h.address?.toLowerCase().includes(searchLower)) ||
          Boolean(h.city?.toLowerCase().includes(searchLower)),
      );
      const seenExt = new Set<string>(
        externalHospitals.map((h) =>
          h.placeId ? `place:${h.placeId}` : `${h.latitude.toFixed(4)},${h.longitude.toFixed(4)}:${this.normalizeName(h.name)}`,
        ),
      );
      for (const item of searchedExternal) {
        const key = item.placeId
          ? `place:${item.placeId}`
          : `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}:${this.normalizeName(item.name)}`;
        if (!seenExt.has(key)) {
          seenExt.add(key);
          externalHospitals.push(item);
        }
      }
    }

    // 3. Deduplicate external POIs that correspond to an already-loaded MediNexa Network Hospital
    const mergedExternal = externalHospitals.filter((ext) => {
      const extNorm = this.normalizeName(ext.name);
      return !networkHospitals.some((net) => {
        const dist = this.calculateDistanceKm(ext.latitude, ext.longitude, net.latitude, net.longitude);
        if (dist > 0.15) return false;
        const netNorm = this.normalizeName(net.name);
        return extNorm === netNorm || (extNorm.length > 3 && netNorm.includes(extNorm)) || (netNorm.length > 3 && extNorm.includes(netNorm));
      });
    });

    const combined = [...networkHospitals, ...mergedExternal].sort((a, b) => a.distanceKm - b.distanceKm);
    const limit = Math.min(Math.max(1, Number(params.limit) || this.resultLimit), 100);

    return {
      userLocation: { latitude: userLat, longitude: userLon },
      radiusKm,
      distanceUnit: 'km',
      distanceType: 'STRAIGHT_LINE',
      count: Math.min(combined.length, limit),
      networkCount: networkHospitals.length,
      externalCount: mergedExternal.length,
      coverageNote: externalResult.coverageNote,
      providerError: externalResult.providerError || null,
      hospitals: combined.slice(0, limit),
    };
  }
}
