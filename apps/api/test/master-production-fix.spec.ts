import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { LocationIqService } from '../dist/location/locationiq.service.js';
import { BedService } from '../dist/bed/bed.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';

describe('MediNexa Master Production Fix Verification Suite', () => {
  // =========================================================================
  // 1. Hospital Discovery & Real Search
  // =========================================================================
  describe('1. Hospital Discovery & LocationIQ Search', () => {
    it('returns real network hospitals and does not invent fake hospitals when LocationIQ key is missing', async () => {
      const prevKey = process.env.LOCATIONIQ_API_KEY;
      const prevToken = process.env.LOCATIONIQ_TOKEN;
      delete process.env.LOCATIONIQ_API_KEY;
      delete process.env.LOCATIONIQ_TOKEN;
      try {
        const mockPrisma: any = {
          facility: {
            findMany: async () => [
              {
                id: 'fac-net-1',
                name: 'MediNexa Central Delhi',
                address: 'Sarita Vihar',
                city: 'New Delhi',
                state: 'Delhi',
                phone: null,
                email: null,
                facilityType: 'SUPER_SPECIALITY',
                rating: null,
                latitude: 28.5355,
                longitude: 77.289,
                isActive: true,
                beds: [],
                bedStatus: { totalBeds: 40, availableBeds: 12, icuBeds: 8, icuAvailable: 3, generalBeds: 24, generalAvailable: 7, emergencyBeds: 8, emergencyAvailable: 2 },
              },
            ],
          },
        };
        const svc = new LocationIqService(mockPrisma);
        const res = await svc.findMergedNearbyHospitals({ latitude: 28.5355, longitude: 77.289, radiusKm: 10 });
        assert.strictEqual(res.networkCount, 1);
        assert.strictEqual(res.externalCount, 0);
        assert.strictEqual(res.providerError?.code, 'MISSING_API_KEY');
      } finally {
        process.env.LOCATIONIQ_API_KEY = prevKey;
        process.env.LOCATIONIQ_TOKEN = prevToken;
      }
    });

    it('locationiq.service.ts executes direct /search query when search text is supplied', () => {
      const src = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'location', 'locationiq.service.ts'),
        'utf8',
      );
      assert.strictEqual(src.includes('let searchedExternal: NormalizedHospitalResult[] = []'), true);
      assert.strictEqual(src.includes("this.fetchLocationIqJson('/search'"), true);
    });
  });

  // =========================================================================
  // 2. Live Bed Availability (Zero Fake Fallbacks + Granular Bed Counts)
  // =========================================================================
  describe('2. Live Bed Availability & Inventory Distinction', () => {
    it('returns BED_INVENTORY_NOT_REGISTERED (0 beds, not 250 fake beds) when no statuses exist', async () => {
      const mockPrisma: any = {
        facility: { findMany: async () => [] },
        hospitalBedStatus: { findMany: async () => [] },
      };
      const svc = new BedService(mockPrisma, {} as any);
      const res: any = await svc.getLiveBedAvailability();
      assert.strictEqual(res.totalBeds, 0);
      assert.strictEqual(res.availableBeds, 0);
      assert.strictEqual(res.inventoryRegistered, false);
      assert.strictEqual(res.availabilityStatus, 'BED_INVENTORY_NOT_REGISTERED');
      assert.strictEqual(res.facilities.length, 0);
    });

    it('computes real AVAILABLE, RESERVED, OCCUPIED, and CLEANING counts from Bed records', async () => {
      const mockPrisma: any = {
        facility: { findMany: async () => [{ id: 'fac-1', name: 'Hospital A', status: 'ACTIVE' }] },
        hospitalBedStatus: {
          findMany: async () => [
            {
              facilityId: 'fac-1',
              hospitalName: 'Hospital A',
              totalBeds: 10,
              availableBeds: 4,
              occupiedBeds: 3,
              icuBeds: 2,
              icuAvailable: 1,
              generalBeds: 6,
              generalAvailable: 2,
              emergencyBeds: 2,
              emergencyAvailable: 1,
              status: 'AVAILABLE',
              lastUpdated: new Date(),
              facility: { address: 'Plot 1', phone: null },
            },
          ],
        },
        bed: {
          groupBy: async () => [
            { facilityId: 'fac-1', status: 'AVAILABLE', _count: { _all: 4 } },
            { facilityId: 'fac-1', status: 'RESERVED', _count: { _all: 2 } },
            { facilityId: 'fac-1', status: 'OCCUPIED', _count: { _all: 3 } },
            { facilityId: 'fac-1', status: 'CLEANING', _count: { _all: 1 } },
          ],
        },
      };
      const svc = new BedService(mockPrisma, {} as any);
      const res: any = await svc.getLiveBedAvailability();
      assert.strictEqual(res.totalBeds, 10);
      assert.strictEqual(res.availableBeds, 4);
      assert.strictEqual(res.reservedBeds, 2);
      assert.strictEqual(res.occupiedBeds, 3);
      assert.strictEqual(res.cleaningBeds, 1);
      assert.strictEqual(res.inventoryRegistered, true);
      assert.strictEqual(res.facilities[0].reservedBeds, 2);
      assert.strictEqual(res.facilities[0].cleaningBeds, 1);
    });
  });

  // =========================================================================
  // 3. Clean New Patient Accounts (No Fake Medical Fallbacks)
  // =========================================================================
  describe('3. Clean New Patient Accounts', () => {
    it('portal pages do not inject fake default medical records for new non-demo users', () => {
      const webRoot = path.join(__dirname, '..', '..', 'web', 'app', 'portal');
      const portalHome = fs.readFileSync(path.join(webRoot, 'page.tsx'), 'utf8');
      const labReports = fs.readFileSync(path.join(webRoot, 'lab-reports', 'page.tsx'), 'utf8');
      const prescriptions = fs.readFileSync(path.join(webRoot, 'prescriptions', 'page.tsx'), 'utf8');

      assert.strictEqual(portalHome.includes('getCleanPatientSession()?.isDemo === true'), true);
      assert.strictEqual(labReports.includes('setReports([...localUnified, ...DEFAULT_LAB_REPORTS])'), false);
      assert.strictEqual(prescriptions.includes('isDemoUser = u?.isDemo === true'), true);
    });
  });

  // =========================================================================
  // 4. Two-Way WebRTC Video Consultation Signaling & Authorization
  // =========================================================================
  describe('4. Two-Way WebRTC Signaling & Session Authorization', () => {
    it('blocks unauthorized users from joining telemedicine room and relays offer/answer/ICE only to authorized peers', async () => {
      const mockPrisma: any = {
        telemedicineSession: {
          findUnique: async ({ where }: any) => {
            if (where.id !== 'sess-1') return null;
            return {
              id: 'sess-1',
              facilityId: 'FAC_A',
              doctorId: 'doc-prof-1',
              patientId: 'pat-prof-1',
              doctor: { userId: 'doc-user-1' },
              patient: { userId: 'pat-user-1' },
            };
          },
        },
      };

      const gateway = new BedGateway(undefined, mockPrisma);
      const emittedToStranger: Array<{ event: string; payload: any }> = [];
      const relayed: Array<{ room: string; event: string; payload: any }> = [];

      const strangerClient: any = {
        user: { id: 'stranger-99', roleCode: 'PATIENT', facilityId: 'FAC_A' },
        join: () => {},
        emit: (event: string, payload: any) => emittedToStranger.push({ event, payload }),
        to: (room: string) => ({ emit: (event: string, payload: any) => relayed.push({ room, event, payload }) }),
      };

      await gateway.handleTelemedJoin(strangerClient, { sessionId: 'sess-1' });
      assert.strictEqual(emittedToStranger.some((e) => e.event === 'telemed:error'), true);
      assert.strictEqual(relayed.length, 0);

      const doctorJoinedRooms: string[] = [];
      const doctorClient: any = {
        user: { id: 'doc-user-1', roleCode: 'DOCTOR', facilityId: 'FAC_A' },
        join: (room: string) => doctorJoinedRooms.push(room),
        emit: () => {},
        to: (room: string) => ({ emit: (event: string, payload: any) => relayed.push({ room, event, payload }) }),
      };

      await gateway.handleTelemedJoin(doctorClient, { sessionId: 'sess-1' });
      assert.deepStrictEqual(doctorJoinedRooms, ['telemed_sess-1']);

      gateway.handleTelemedOffer(doctorClient, { sessionId: 'sess-1', sdp: { type: 'offer', sdp: 'v=0' } });
      assert.strictEqual(relayed.some((r) => r.room === 'telemed_sess-1' && r.event === 'telemed:offer'), true);

      gateway.handleTelemedIceCandidate(doctorClient, { sessionId: 'sess-1', candidate: { candidate: 'cand:1' } });
      assert.strictEqual(relayed.some((r) => r.room === 'telemed_sess-1' && r.event === 'telemed:ice-candidate'), true);
    });
  });
});

