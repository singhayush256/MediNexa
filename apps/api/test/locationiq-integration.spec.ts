import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { LocationIqService } from '../dist/location/locationiq.service.js';

describe('LocationIQ Integration & Real Nearby Hospital Discovery Suite', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.LOCATIONIQ_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  const mockPrisma: any = {
    facility: {
      findMany: async () => [
        {
          id: 'fac-net-1',
          name: 'Apollo MediNexa Hospital',
          address: 'Knowledge Park II',
          city: 'Greater Noida',
          state: 'UP',
          phone: '+91 98110 10001',
          email: 'apollo@medinexa.com',
          latitude: 28.5398,
          longitude: 77.2882,
          facilityType: 'SUPER_SPECIALITY',
          rating: 4.8,
          servicesOffered: ['ICU', 'Emergency'],
          beds: [{ id: 'b-1', bedType: 'ICU', status: 'AVAILABLE' }],
          bedStatus: null,
        },
      ],
    },
  };

  it('reports MISSING_API_KEY gracefully without crashing when LOCATIONIQ_API_KEY is unset', async () => {
    const service = new LocationIqService(mockPrisma);
    service.onModuleInit();

    const status = service.getConfigStatus();
    assert.equal(status.configured, false);

    const res = await service.findMergedNearbyHospitals({
      latitude: 28.5398,
      longitude: 77.2882,
      radiusKm: 20,
    });

    assert.equal(res.providerError?.code, 'MISSING_API_KEY');
    assert.equal(res.networkCount, 1);
    assert.equal(res.externalCount, 0);
  });

  it('sends radius in metres (10 km -> 10000, 20 km -> 20000) and merges external hospitals with deduplication', async () => {
    process.env.LOCATIONIQ_API_KEY = 'test-token-value';
    const capturedUrls: string[] = [];

    globalThis.fetch = (async (url: any) => {
      const urlStr = String(url);
      capturedUrls.push(urlStr);
      return new Response(
        JSON.stringify([
          {
            place_id: 'liq-dup-1',
            osm_type: 'way',
            osm_id: '101',
            name: 'Apollo MediNexa Hospital',
            display_name: 'Apollo MediNexa Hospital, Knowledge Park II, Greater Noida',
            lat: '28.5398',
            lon: '77.2882',
            type: 'hospital',
            class: 'amenity',
          },
          {
            place_id: 'liq-ext-2',
            osm_type: 'node',
            osm_id: '202',
            name: 'Yatharth Super Speciality Hospital',
            display_name: 'Yatharth Super Speciality Hospital, Omega I, Greater Noida',
            lat: '28.4744',
            lon: '77.5040',
            type: 'hospital',
            class: 'amenity',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as any;

    const service = new LocationIqService(mockPrisma);
    const res10 = await service.findMergedNearbyHospitals({
      latitude: 28.5398,
      longitude: 77.2882,
      radiusKm: 10,
    });

    assert.ok(capturedUrls.some((u) => u.includes('/nearby?') && u.includes('radius=10000')));
    assert.equal(res10.networkCount, 1);

    const res20 = await service.findMergedNearbyHospitals({
      latitude: 28.5398,
      longitude: 77.2882,
      radiusKm: 20,
    });
    assert.ok(capturedUrls.some((u) => u.includes('radius=20000')));

    // Should keep distinct external hospital if within 20km, and deduplicate overlapping Apollo hospital
    const names = res20.hospitals.map((h) => h.name);
    assert.equal(names.filter((n) => n.includes('Apollo')).length, 1);
  });

  it('caps multi-centre 60 km Nearby requests at 30000 m and filters by Haversine distance from original origin', async () => {
    process.env.LOCATIONIQ_API_KEY = 'test-token-value';
    const radiiSeen: number[] = [];

    globalThis.fetch = (async (url: any) => {
      const u = new URL(String(url));
      const r = Number(u.searchParams.get('radius'));
      if (r) radiiSeen.push(r);

      return new Response(
        JSON.stringify([
          {
            place_id: 'liq-far-outside',
            name: 'Far Outside Hospital',
            display_name: 'Far Outside Hospital, Agra',
            lat: '27.1767',
            lon: '78.0081',
            type: 'hospital',
          },
          {
            place_id: 'liq-within-55',
            name: 'AIIMS New Delhi',
            display_name: 'AIIMS, Ansari Nagar, New Delhi',
            lat: '28.5672',
            lon: '77.2100',
            type: 'hospital',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as any;

    const service = new LocationIqService(mockPrisma);
    const res = await service.findMergedNearbyHospitals({
      latitude: 28.5398,
      longitude: 77.2882,
      radiusKm: 60,
    });

    assert.ok(radiiSeen.length >= 7);
    assert.ok(radiiSeen.every((r) => r <= 30000));
    assert.ok(res.hospitals.every((h) => h.distanceKm <= 60));
    assert.ok(res.hospitals.some((h) => h.name === 'AIIMS New Delhi' && !h.isNetworkHospital && !h.reservationSupported));
    assert.ok(!res.hospitals.some((h) => h.name === 'Far Outside Hospital'));
  });

  it('calls LocationIQ Directions API in strict longitude,latitude order and parses route geometry', async () => {
    process.env.LOCATIONIQ_API_KEY = 'test-token-value';
    let requestedPath = '';

    globalThis.fetch = (async (url: any) => {
      requestedPath = String(url);
      return new Response(
        JSON.stringify({
          routes: [
            {
              distance: 12450,
              duration: 1320,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [77.2882, 28.5398],
                  [77.2100, 28.5672],
                ],
              },
              legs: [
                {
                  steps: [
                    { maneuver: { type: 'depart' }, name: 'Sector Road', distance: 500, duration: 45 },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as any;

    const service = new LocationIqService(mockPrisma);
    const dir = await service.getDirections({
      originLat: 28.5398,
      originLon: 77.2882,
      destinationLat: 28.5672,
      destinationLon: 77.2100,
      profile: 'driving',
    });

    assert.ok(requestedPath.includes('/directions/driving/77.2882,28.5398;77.21,28.5672'));
    assert.equal(dir.success, true);
    assert.equal(dir.route?.distanceKm, 12.45);
    assert.equal(dir.route?.durationMinutes, 22);
    assert.equal(dir.route?.steps.length, 1);
  });

  it('surfaces 401/429 provider errors honestly instead of returning silent empty results', async () => {
    process.env.LOCATIONIQ_API_KEY = 'bad-token';

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: 'Invalid key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as any;

    const service = new LocationIqService(mockPrisma);
    const res = await service.fetchExternalNearbyHospitals(28.5398, 77.2882, 20);
    assert.equal(res.providerError?.code, 'INVALID_TOKEN');
  });

  it('rejects out-of-range coordinates', () => {
    const service = new LocationIqService(mockPrisma);
    assert.throws(() => service.validateCoordinates(95, 77), BadRequestException);
    assert.throws(() => service.validateCoordinates(28, 190), BadRequestException);
  });
});

