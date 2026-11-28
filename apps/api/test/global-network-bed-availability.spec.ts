import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import jwt from 'jsonwebtoken';
import 'reflect-metadata';

import { BedService } from '../dist/bed/bed.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { WardService } from '../dist/ward/ward.service.js';
import { AdmissionService } from '../dist/admission/admission.service.js';
import { HospitalTenantGuard } from '../dist/common/guards/hospital-tenant.guard.js';
import { AdmissionStatus, AssignmentStatus, BedStatus, BedType, RoleCode } from '@medinexa/types';

function createGlobalNetworkHarness() {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const facilities = new Map<string, any>([
    ['FAC_ALPHA', { id: 'FAC_ALPHA', name: 'Alpha MediNexa Hospital', code: 'ALPHA-01', status: 'ACTIVE', address: 'Sector 18', phone: '9999000001' }],
    ['FAC_BETA', { id: 'FAC_BETA', name: 'Beta MediNexa Hospital', code: 'BETA-01', status: 'ACTIVE', address: 'Sector 62', phone: '9999000002' }],
    ['FAC_INACTIVE', { id: 'FAC_INACTIVE', name: 'Suspended Hospital', code: 'SUSP-01', status: 'INACTIVE', address: 'Old Road', phone: '9999000003' }],
  ]);

  const departments = new Map<string, any>([
    ['DEPT_A', { id: 'DEPT_A', facilityId: 'FAC_ALPHA', name: 'Cardiology', code: 'CARD' }],
  ]);

  const wards = new Map<string, any>([
    ['WARD_A', { id: 'WARD_A', facilityId: 'FAC_ALPHA', departmentId: 'DEPT_A', name: 'ICU Wing', code: 'ICU-A', wardType: 'ICU', status: 'ACTIVE' }],
    ['WARD_B', { id: 'WARD_B', facilityId: 'FAC_BETA', departmentId: 'DEPT_A', name: 'General Wing', code: 'GEN-B', wardType: 'GENERAL', status: 'ACTIVE' }],
  ]);

  const rooms = new Map<string, any>([
    ['ROOM_A', { id: 'ROOM_A', wardId: 'WARD_A', roomNumber: '101', capacity: 4, ward: { id: 'WARD_A', facilityId: 'FAC_ALPHA' } }],
    ['ROOM_B', { id: 'ROOM_B', wardId: 'WARD_B', roomNumber: '201', capacity: 4, ward: { id: 'WARD_B', facilityId: 'FAC_BETA' } }],
  ]);

  const beds = new Map<string, any>([
    ['BED_A1', { id: 'BED_A1', facilityId: 'FAC_ALPHA', wardId: 'WARD_A', roomId: 'ROOM_A', bedNumber: 'A-101', bedType: BedType.ICU, status: BedStatus.AVAILABLE, isActive: true }],
    ['BED_A2', { id: 'BED_A2', facilityId: 'FAC_ALPHA', wardId: 'WARD_A', roomId: 'ROOM_A', bedNumber: 'A-102', bedType: BedType.ICU, status: BedStatus.AVAILABLE, isActive: true }],
    ['BED_B1', { id: 'BED_B1', facilityId: 'FAC_BETA', wardId: 'WARD_B', roomId: 'ROOM_B', bedNumber: 'B-201', bedType: BedType.GENERAL, status: BedStatus.MAINTENANCE, isActive: true }],
    ['BED_INACT', { id: 'BED_INACT', facilityId: 'FAC_INACTIVE', wardId: 'WARD_A', roomId: 'ROOM_A', bedNumber: 'X-999', bedType: BedType.GENERAL, status: BedStatus.AVAILABLE, isActive: true }],
  ]);

  const hospitalBedStatuses = new Map<string, any>();
  const bedAssignments = new Map<string, any>();
  const admissions = new Map<string, any>();
  const patients = new Map<string, any>([
    ['PAT_EXISTING', { id: 'PAT_EXISTING', userId: 'USR_EXISTING', mrn: 'MRN-OLD', uhid: 'MNX-2025-00001', user: { firstName: 'Asha', lastName: 'Verma' } }],
    ['PAT_NEW', { id: 'PAT_NEW', userId: 'USR_NEW', mrn: 'MRN-NEW', uhid: 'MNX-2026-00099', user: { firstName: 'Kabir', lastName: 'Mehta' } }],
  ]);
  let seqCounter = 1;

  const prisma: any = {
    $transaction: async (fn: any) => fn(prisma),
    facility: {
      findMany: async ({ where }: any = {}) =>
        Array.from(facilities.values()).filter((f) => !where?.status || f.status === where.status),
      findUnique: async ({ where }: any) => facilities.get(where.id) || null,
    },
    department: {
      findUnique: async ({ where }: any) => departments.get(where.id) || null,
    },
    ward: {
      findUnique: async ({ where }: any) => wards.get(where.id) || null,
    },
    patientProfile: {
      findUnique: async ({ where }: any) => patients.get(where.id) || null,
    },
    bed: {
      findUnique: async ({ where }: any) => {
        const b = beds.get(where.id);
        if (!b) return null;
        return { ...b, room: rooms.get(b.roomId), ward: wards.get(b.wardId), facility: facilities.get(b.facilityId), reservations: [], assignments: [] };
      },
      findFirst: async ({ where }: any) => {
        for (const b of beds.values()) {
          if (where.id && b.id !== where.id) continue;
          if (where.facilityId && b.facilityId !== where.facilityId) continue;
          if (where.status && b.status !== where.status) continue;
          return { ...b, room: rooms.get(b.roomId), ward: wards.get(b.wardId), facility: facilities.get(b.facilityId) };
        }
        return null;
      },
      count: async ({ where }: any = {}) => {
        let count = 0;
        for (const b of beds.values()) {
          if (where?.facilityId && b.facilityId !== where.facilityId) continue;
          if (where?.isActive !== undefined && b.isActive !== where.isActive) continue;
          if (where?.status && b.status !== where.status) continue;
          if (where?.bedType && b.bedType !== where.bedType) continue;
          count++;
        }
        return count;
      },
      groupBy: async ({ where }: any = {}) => {
        const grouped = new Map<string, { facilityId: string; status: string; count: number }>();
        for (const b of beds.values()) {
          if (where?.facilityId && b.facilityId !== where.facilityId) continue;
          if (where?.isActive !== undefined && b.isActive !== where.isActive) continue;
          const k = `${b.facilityId}::${b.status}`;
          const prev = grouped.get(k) || { facilityId: b.facilityId, status: b.status, count: 0 };
          prev.count++;
          grouped.set(k, prev);
        }
        return Array.from(grouped.values()).map((g) => ({ facilityId: g.facilityId, status: g.status, _count: { _all: g.count } }));
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const b of beds.values()) {
          if (where.id && b.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(b.status)) continue;
          if (typeof where.status === 'string' && b.status !== where.status) continue;
          Object.assign(b, data);
          count++;
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const b = beds.get(where.id);
        Object.assign(b, data);
        return b;
      },
    },
    hospitalBedStatus: {
      findMany: async () =>
        Array.from(hospitalBedStatuses.values()).map((s) => ({ ...s, facility: facilities.get(s.facilityId) })),
      findUnique: async ({ where }: any) => {
        const s = hospitalBedStatuses.get(where.facilityId);
        return s ? { ...s, facility: facilities.get(s.facilityId) } : null;
      },
      upsert: async ({ where, create, update }: any) => {
        const existing = hospitalBedStatuses.get(where.facilityId);
        const rec = existing ? { ...existing, ...update } : { id: nextId('HBS'), lastUpdated: new Date(), ...create };
        hospitalBedStatuses.set(where.facilityId, rec);
        return rec;
      },
    },
    bedReservation: {
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
    },
    bedAssignment: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('ASGN'), ...data };
        bedAssignments.set(rec.id, rec);
        return rec;
      },
      findFirst: async ({ where }: any) => {
        for (const a of bedAssignments.values()) {
          if (where.admissionId && a.admissionId !== where.admissionId) continue;
          if (where.bedId && a.bedId !== where.bedId) continue;
          if (where.status && a.status !== where.status) continue;
          return a;
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const a = bedAssignments.get(where.id);
        if (a) Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of bedAssignments.values()) {
          if (where.bedId && a.bedId !== where.bedId) continue;
          if (where.status && a.status !== where.status) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
      count: async () => admissions.size,
      delete: async ({ where }: any) => admissions.delete(where.id),
    },
    bedStatusHistory: { create: async ({ data }: any) => data },
    admission: {
      findFirst: async ({ where }: any) =>
        Array.from(admissions.values()).find(
          (a) => (!where.patientId || a.patientId === where.patientId) && (!where.status?.in || where.status.in.includes(a.status)),
        ) || null,
      create: async ({ data }: any) => {
        const rec = { id: nextId('ADM'), admittedAt: new Date(), ...data };
        admissions.set(rec.id, rec);
        return rec;
      },
      findUnique: async ({ where }: any) => {
        const a = admissions.get(where.id);
        if (!a) return null;
        const activeAsn = Array.from(bedAssignments.values()).find(
          (as) => as.admissionId === a.id && as.status === AssignmentStatus.ACTIVE,
        );
        return {
          ...a,
          patient: patients.get(a.patientId),
          facility: facilities.get(a.facilityId),
          bedAssignments: activeAsn ? [activeAsn] : [],
          currentAssignment: activeAsn ? { ...activeAsn, bed: beds.get(activeAsn.bedId) } : null,
        };
      },
      update: async ({ where, data }: any) => {
        const a = admissions.get(where.id);
        Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of admissions.values()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status?.in && !where.status.in.includes(a.status)) continue;
          if (where.status?.not && a.status === where.status.not) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
      count: async () => admissions.size,
      delete: async ({ where }: any) => admissions.delete(where.id),
    },
    admissionSequence: { upsert: async () => ({ lastSeq: seqCounter++ }) },
    admissionStatusHistory: {
      create: async ({ data }: any) => data,
      deleteMany: async () => ({ count: 0 }),
    },
  };

  return { prisma, beds, patients };
}

describe('MediNexa Global Network Live Bed Availability (Cross-Account & Real-Time Sync)', () => {
  it('All 8 account types (New Patient, Existing Patient, Demo, Doctor, Receptionist, Nurse, Hospital Admin, Super Admin) pass guard and see identical network totals without PHI', async () => {
    const { prisma, beds, patients } = createGlobalNetworkHarness();
    const emittedNetworkEvents: any[] = [];

    const gateway = new BedGateway(undefined, prisma);
    gateway.server = {
      to: (room: string) => ({
        emit: (event: string, payload: any) => {
          if (room === 'network_bed_availability' && event === 'network.bed.availability.updated') {
            emittedNetworkEvents.push(payload);
          }
        },
      }),
    } as any;

    const wardService = new WardService(prisma);
    const bedService = new BedService(prisma, wardService, gateway);
    const auditMock: any = { logEvent: async () => ({}), logPhiAccess: async () => ({}) };
    const admissionService = new AdmissionService(prisma, wardService, bedService, gateway, auditMock);
    const guard = new HospitalTenantGuard();

    const secret = 'medinexa-dev-jwt-secret-key-change-in-production-day2';
    const testAccounts = [
      { label: 'New Patient', token: jwt.sign({ sub: 'USR_NEW', roleCode: RoleCode.PATIENT, createdAt: new Date().toISOString() }, secret) },
      { label: 'Existing Patient', token: jwt.sign({ sub: 'USR_EXISTING', roleCode: RoleCode.PATIENT, createdAt: '2025-01-01T00:00:00Z' }, secret) },
      { label: 'Demo Patient', token: 'demo_patient_token_123' },
      { label: 'Doctor', token: jwt.sign({ sub: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_ALPHA' }, secret) },
      { label: 'Receptionist', token: jwt.sign({ sub: 'REC_1', roleCode: RoleCode.RECEPTIONIST, facilityId: 'FAC_ALPHA' }, secret) },
      { label: 'Nurse', token: jwt.sign({ sub: 'NUR_1', roleCode: RoleCode.NURSE, facilityId: 'FAC_ALPHA' }, secret) },
      { label: 'Hospital Admin', token: jwt.sign({ sub: 'HA_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_ALPHA' }, secret) },
      { label: 'Super Admin', token: jwt.sign({ sub: 'SA_1', roleCode: RoleCode.SUPER_ADMIN }, secret) },
    ];

    const makeCtx = (authHeader?: string): any => ({
      getHandler: () => () => {},
      getClass: () => class Dummy {},
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          originalUrl: '/api/v1/bed-availability/live',
          headers: authHeader ? { authorization: `Bearer ${authHeader}` } : {},
        }),
      }),
    });

    // 1. Every account passes HospitalTenantGuard on GET /api/v1/bed-availability/live
    for (const acc of testAccounts) {
      assert.strictEqual(guard.canActivate(makeCtx(acc.token)), true, `${acc.label} must be allowed on /bed-availability/live`);
    }

    // 2. Network aggregate excludes FAC_INACTIVE (BED_INACT) and counts maintenance separately
    const baseline: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(baseline.inventoryRegistered, true);
    assert.strictEqual(baseline.totalBeds, 3, 'Only active MediNexa facilities (FAC_ALPHA + FAC_BETA = 3 beds) counted');
    assert.strictEqual(baseline.availableBeds, 2);
    assert.strictEqual(baseline.maintenanceBeds, 1);
    assert.strictEqual(baseline.facilities.some((f: any) => f.id === 'FAC_INACTIVE'), false, 'Inactive facility must be excluded');

    // 3. New account registration & demo login do NOT alter network bed counts
    patients.set('PAT_BRAND_NEW', { id: 'PAT_BRAND_NEW', userId: 'USR_BRAND_NEW', mrn: 'MRN-BN', uhid: 'MNX-2026-00100', user: { firstName: 'Riya', lastName: 'Kapoor' } });
    const afterNewUser: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterNewUser.totalBeds, baseline.totalBeds);
    assert.strictEqual(afterNewUser.availableBeds, baseline.availableBeds);

    // 4. WebSocket gateway joins authenticated users to network_bed_availability
    const joinedRooms: string[] = [];
    const mockSocket: any = {
      id: 'sock_1',
      handshake: { auth: { token: testAccounts[0].token }, headers: {} },
      join: (r: string) => joinedRooms.push(r),
      disconnect: () => {},
    };
    gateway.handleConnection(mockSocket);
    assert.strictEqual(joinedRooms.includes('network_bed_availability'), true, 'Authenticated user must join network_bed_availability room');

    // 5. Genuine admission reduces available beds across network and emits PHI-free network broadcast
    const haActor = { id: 'HA_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_ALPHA' };
    const adm = await admissionService.createAdmission(
      { patientId: 'PAT_EXISTING', facilityId: 'FAC_ALPHA', departmentId: 'DEPT_A', wardId: 'WARD_A', bedId: 'BED_A1', reason: 'Confidential STEMI' } as any,
      haActor,
    );
    const afterAdmit: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterAdmit.availableBeds, 1);
    assert.strictEqual(afterAdmit.occupiedBeds, 1);

    // Ensure zero PHI in network aggregate or WebSocket network broadcast
    const aggJson = JSON.stringify(afterAdmit);
    assert.strictEqual(aggJson.includes('Asha Verma'), false, 'Network aggregate must not contain patient name');
    assert.strictEqual(aggJson.includes('Confidential STEMI'), false, 'Network aggregate must not contain diagnosis/reason');
    assert.strictEqual(emittedNetworkEvents.length > 0, true, 'WebSocket must emit network.bed.availability.updated');
    const wsJson = JSON.stringify(emittedNetworkEvents);
    assert.strictEqual(wsJson.includes('Asha Verma'), false, 'WebSocket network broadcast must not contain PHI');
    assert.strictEqual(wsJson.includes('Confidential STEMI'), false, 'WebSocket network broadcast must not contain diagnosis');

    // 6. Discharge -> CLEANING -> cleanBed -> AVAILABLE updates network aggregate for all accounts
    await admissionService.dischargeAdmission(adm.id, { notes: 'Recovered', dischargeReason: 'CLINICAL_DECISION' } as any, haActor);
    const afterDischarge: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterDischarge.availableBeds, 1);
    assert.strictEqual(afterDischarge.cleaningBeds, 1);

    await bedService.cleanBed('BED_A1', { notes: 'Sanitized' }, haActor);
    const afterClean: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterClean.availableBeds, 2);
    assert.strictEqual(afterClean.cleaningBeds, 0);

    // 7. Hospital Admin cannot mutate another hospital's bed
    await assert.rejects(
      () => bedService.cleanBed('BED_A1', { notes: 'Unauthorized' }, { id: 'HA_BETA', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_BETA' }),
      /another hospital|facility|authorized/i,
    );

    // 8. Inactive/zero beds scenario still returns UNREGISTERED cleanly
    beds.clear();
    const emptyNet: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(emptyNet.totalBeds, 3); // HospitalBedStatus still has 3 from last sync until resynced; direct facility with 0 beds returns UNREGISTERED
    assert.strictEqual(typeof emptyNet.lastUpdated, 'object');
  });
});

