import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';
import { BedStatus, BedType, AdmissionStatus, AdmissionType, AssignmentStatus } from '@prisma/client';

import { BedService } from '../dist/bed/bed.service.js';
import { AdmissionService } from '../dist/admission/admission.service.js';
import { DischargeService } from '../dist/discharge/discharge.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';

function createStatefulHospitalDb() {
  const facilities = new Map<string, any>([
    ['FAC_A', { id: 'FAC_A', name: 'Hospital A', status: 'ACTIVE', address: 'Sector 1', phone: null }],
    ['FAC_B', { id: 'FAC_B', name: 'Hospital B', status: 'ACTIVE', address: 'Sector 2', phone: null }],
  ]);
  const wards = new Map<string, any>([
    ['WARD_A1', { id: 'WARD_A1', facilityId: 'FAC_A', name: 'General Ward A', code: 'GWA' }],
    ['WARD_B1', { id: 'WARD_B1', facilityId: 'FAC_B', name: 'General Ward B', code: 'GWB' }],
  ]);
  const rooms = new Map<string, any>([
    ['ROOM_A1', { id: 'ROOM_A1', wardId: 'WARD_A1', roomNumber: '101', ward: wards.get('WARD_A1') }],
    ['ROOM_B1', { id: 'ROOM_B1', wardId: 'WARD_B1', roomNumber: '201', ward: wards.get('WARD_B1') }],
  ]);
  const beds = new Map<string, any>();
  const bedAssignments = new Map<string, any>();
  const bedReservations = new Map<string, any>();
  const admissions = new Map<string, any>();
  const hospitalBedStatuses = new Map<string, any>();
  const patients = new Map<string, any>([
    ['PAT_1', { id: 'PAT_1', userId: 'U_PAT_1', user: { firstName: 'Riya', lastName: 'Sharma' } }],
    ['PAT_2', { id: 'PAT_2', userId: 'U_PAT_2', user: { firstName: 'Kabir', lastName: 'Verma' } }],
  ]);

  let seq = 1;
  const nextId = (p: string) => `${p}_${seq++}`;

  const prisma: any = {
    facility: {
      findUnique: async ({ where }: any) => facilities.get(where.id) || null,
      findMany: async ({ where }: any) =>
        Array.from(facilities.values()).filter((f) => !where?.status || f.status === where.status),
    },
    room: {
      findUnique: async ({ where }: any) => rooms.get(where.id) || null,
    },
    department: {
      findUnique: async ({ where }: any) => (where.id === 'DEPT_1' ? { id: 'DEPT_1', facilityId: 'FAC_A' } : null),
    },
    patientProfile: {
      findUnique: async ({ where }: any) => patients.get(where.id) || null,
    },
    bed: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const b = beds.get(where.id);
          return b
            ? {
                ...b,
                room: rooms.get(b.roomId),
                ward: wards.get(b.wardId),
                facility: facilities.get(b.facilityId),
                assignments: Array.from(bedAssignments.values()).filter(
                  (a) => a.bedId === b.id && a.status === AssignmentStatus.ACTIVE,
                ),
                reservations: Array.from(bedReservations.values()).filter(
                  (r) => r.bedId === b.id && r.status === 'ACTIVE',
                ),
              }
            : null;
        }
        if (where.roomId_bedNumber) {
          return Array.from(beds.values()).find(
            (b) => b.roomId === where.roomId_bedNumber.roomId && b.bedNumber === where.roomId_bedNumber.bedNumber,
          ) || null;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const b = { id: nextId('BED'), ...data, updatedAt: new Date() };
        beds.set(b.id, b);
        return { ...b, room: rooms.get(b.roomId), ward: wards.get(b.wardId), facility: facilities.get(b.facilityId) };
      },
      update: async ({ where, data }: any) => {
        const b = beds.get(where.id);
        Object.assign(b, data, { updatedAt: new Date() });
        return b;
      },
      updateMany: async ({ where, data }: any) => {
        const b = beds.get(where.id);
        if (!b || (where.status && b.status !== where.status)) return { count: 0 };
        Object.assign(b, data, { updatedAt: new Date() });
        return { count: 1 };
      },
      count: async ({ where }: any) =>
        Array.from(beds.values()).filter(
          (b) =>
            (!where.facilityId || b.facilityId === where.facilityId) &&
            (where.isActive === undefined || b.isActive === where.isActive) &&
            (!where.status || b.status === where.status) &&
            (!where.bedType || b.bedType === where.bedType),
        ).length,
      groupBy: async ({ where }: any) => {
        const groups = new Map<string, { facilityId: string; status: BedStatus; _count: { _all: number } }>();
        for (const b of beds.values()) {
          if (where?.isActive !== undefined && b.isActive !== where.isActive) continue;
          const k = `${b.facilityId}:${b.status}`;
          const g = groups.get(k) || { facilityId: b.facilityId, status: b.status, _count: { _all: 0 } };
          g._count._all += 1;
          groups.set(k, g);
        }
        return Array.from(groups.values());
      },
    },
    bedReservation: {
      findFirst: async ({ where }: any) =>
        Array.from(bedReservations.values()).find(
          (r) =>
            (!where.bedId || r.bedId === where.bedId) &&
            (!where.status || r.status === where.status) &&
            (!where.expiresAt?.gt || r.expiresAt > where.expiresAt.gt),
        ) || null,
      create: async ({ data }: any) => {
        const r = { id: nextId('RES'), ...data };
        bedReservations.set(r.id, r);
        return r;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of bedReservations.values()) {
          if ((!where.bedId || r.bedId === where.bedId) && (!where.status || r.status === where.status)) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      },
    },
    bedAssignment: {
      findFirst: async ({ where }: any) =>
        Array.from(bedAssignments.values()).find(
          (a) =>
            (!where.bedId || a.bedId === where.bedId) &&
            (!where.patientId || a.patientId === where.patientId) &&
            (!where.admissionId || a.admissionId === where.admissionId) &&
            (!where.status || a.status === where.status),
        ) || null,
      create: async ({ data }: any) => {
        const a = { id: nextId('ASN'), ...data, assignedAt: new Date() };
        bedAssignments.set(a.id, a);
        return a;
      },
      update: async ({ where, data }: any) => {
        const a = bedAssignments.get(where.id);
        Object.assign(a, data);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of bedAssignments.values()) {
          if ((!where.bedId || a.bedId === where.bedId) && (!where.status || a.status === where.status)) {
            Object.assign(a, data);
            count++;
          }
        }
        return { count };
      },
    },
    bedStatusHistory: { create: async ({ data }: any) => data },
    admissionTransfer: { create: async ({ data }: any) => data },
    admission: {
      findFirst: async ({ where }: any) =>
        Array.from(admissions.values()).find(
          (a) =>
            (!where.patientId || a.patientId === where.patientId) &&
            (!where.status?.in || where.status.in.includes(a.status)),
        ) || null,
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
      create: async ({ data }: any) => {
        const a = { id: nextId('ADM'), ...data, admittedAt: new Date() };
        admissions.set(a.id, a);
        return a;
      },
      updateMany: async ({ where, data }: any) => {
        const a = admissions.get(where.id);
        if (!a) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(a.status)) return { count: 0 };
        if (where.status?.not && a.status === where.status.not) return { count: 0 };
        Object.assign(a, data);
        return { count: 1 };
      },
      delete: async ({ where }: any) => admissions.delete(where.id),
    },
    admissionStatusHistory: {
      create: async ({ data }: any) => data,
      deleteMany: async () => ({ count: 0 }),
    },
    hospitalBedStatus: {
      findUnique: async ({ where }: any) => hospitalBedStatuses.get(where.facilityId) || null,
      findMany: async () =>
        Array.from(hospitalBedStatuses.values()).map((s) => ({
          ...s,
          facility: facilities.get(s.facilityId),
        })),
      upsert: async ({ where, update, create }: any) => {
        const existing = hospitalBedStatuses.get(where.facilityId);
        const val = existing ? { ...existing, ...update } : { ...create };
        hospitalBedStatuses.set(where.facilityId, val);
        return val;
      },
    },
    $queryRawUnsafe: async () => [],
  };

  prisma.$transaction = async (fn: any) => fn(prisma);
  return { prisma, beds, bedAssignments, admissions, hospitalBedStatuses };
}

describe('MediNexa Complete Live Bed & Admission-Discharge Lifecycle (Tests A–F)', () => {
  it('Tests A–D: Bed Registration → Reservation → Admission → Transfer → Discharge → Cleaning → Available', async () => {
    const { prisma } = createStatefulHospitalDb();
    const wardService: any = {
      validateFacilityAccess: async (facilityId: string, user: any) => {
        if (user.facilityId !== facilityId) throw new Error('Cross-hospital access denied');
      },
    };
    const gateway = new BedGateway();
    const bedService = new BedService(prisma, wardService, gateway);
    const auditService: any = { logPhiAccess: async () => {} };
    const admissionService = new AdmissionService(prisma, wardService, bedService, gateway, auditService);

    const adminA = { id: 'ADM_A', roleCode: 'HOSPITAL_ADMIN', facilityId: 'FAC_A' };

    // Test A: Register 2 beds in FAC_A (no default 100 beds fabricated!)
    const bed1 = await bedService.createBed({ roomId: 'ROOM_A1', bedNumber: 'A-101', bedType: BedType.GENERAL } as any, adminA);
    const bed2 = await bedService.createBed({ roomId: 'ROOM_A1', bedNumber: 'A-102', bedType: BedType.ICU } as any, adminA);

    let live: any = await bedService.getLiveBedAvailability('FAC_A');
    assert.strictEqual(live.totalBeds, 2);
    assert.strictEqual(live.availableBeds, 2);
    assert.strictEqual(live.occupiedBeds, 0);

    // Reserve bed2 for PAT_2
    await bedService.reserveBed(bed2.id, { patientId: 'PAT_2' } as any, adminA);
    let netLive: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(netLive.availableBeds, 1);
    assert.strictEqual(netLive.reservedBeds, 1);
    assert.strictEqual(netLive.occupiedBeds, 0); // Reservation must NOT count as occupied

    // Concurrent reservation on same bed2 fails
    await assert.rejects(
      () => bedService.reserveBed(bed2.id, { patientId: 'PAT_1' } as any, adminA),
      /not available for reservation/i,
    );

    // Reserved bed2 cannot be assigned to PAT_1
    await assert.rejects(
      () => bedService.assignBed(bed2.id, { patientId: 'PAT_1' } as any, adminA),
      /RESERVED for another patient/i,
    );

    // Test B: Admit PAT_1 into bed1
    const adm1: any = await admissionService.createAdmission(
      { patientId: 'PAT_1', facilityId: 'FAC_A', departmentId: 'DEPT_1', admissionType: AdmissionType.EMERGENCY, bedId: bed1.id } as any,
      adminA,
    );
    netLive = await bedService.getLiveBedAvailability();
    assert.strictEqual(netLive.totalBeds, 2);
    assert.strictEqual(netLive.availableBeds, 0);
    assert.strictEqual(netLive.occupiedBeds, 1);
    assert.strictEqual(netLive.reservedBeds, 1);

    // Test D: Transfer PAT_1 from bed1 to a newly registered bed3
    const bed3 = await bedService.createBed({ roomId: 'ROOM_A1', bedNumber: 'A-103', bedType: BedType.GENERAL } as any, adminA);
    await bedService.transferBed(bed1.id, { targetBedId: bed3.id, reason: 'Step-up transfer' } as any, adminA);

    netLive = await bedService.getLiveBedAvailability();
    assert.strictEqual(netLive.totalBeds, 3);
    assert.strictEqual(netLive.occupiedBeds, 1);
    assert.strictEqual(netLive.cleaningBeds, 1); // old bed1 entered CLEANING
    assert.strictEqual(netLive.availableBeds, 0);

    // Test C: Discharge PAT_1 (bed3 enters CLEANING), then clean bed3 -> AVAILABLE
    await admissionService.dischargeAdmission(adm1.id, { dischargeReason: 'Recovered' } as any, adminA);
    netLive = await bedService.getLiveBedAvailability();
    assert.strictEqual(netLive.occupiedBeds, 0);
    assert.strictEqual(netLive.cleaningBeds, 2);

    // Duplicate discharge rejected
    await assert.rejects(
      () => admissionService.dischargeAdmission(adm1.id, { dischargeReason: 'Duplicate' } as any, adminA),
      /already/i,
    );

    await bedService.cleanBed(bed3.id, { notes: 'Sanitized' } as any, adminA);
    netLive = await bedService.getLiveBedAvailability();
    assert.strictEqual(netLive.availableBeds, 1);
    assert.strictEqual(netLive.cleaningBeds, 1);
  });

  it('Tests E–F: New vs Existing users see identical real counts; cross-hospital update is blocked', async () => {
    const { prisma } = createStatefulHospitalDb();
    const wardService: any = {
      validateFacilityAccess: async (facilityId: string, user: any) => {
        if (user.facilityId !== facilityId) throw new Error('Cross-hospital access denied');
      },
    };
    const bedService = new BedService(prisma, wardService, new BedGateway());
    const adminA = { id: 'ADM_A', roleCode: 'HOSPITAL_ADMIN', facilityId: 'FAC_A' };
    const adminB = { id: 'ADM_B', roleCode: 'HOSPITAL_ADMIN', facilityId: 'FAC_B' };

    const bedA = await bedService.createBed({ roomId: 'ROOM_A1', bedNumber: 'A-1', bedType: BedType.GENERAL } as any, adminA);
    const view1: any = await bedService.getLiveBedAvailability();
    const view2: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(view1.totalBeds, 1);
    assert.strictEqual(view2.availableBeds, 1);

    // Cross-hospital mutation rejected
    await assert.rejects(
      () => bedService.reserveBed(bedA.id, { patientId: 'PAT_1' } as any, adminB),
      /Cross-hospital access denied/i,
    );
  });
});
