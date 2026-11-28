import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { BedService } from '../dist/bed/bed.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { WardService } from '../dist/ward/ward.service.js';
import { AdmissionService } from '../dist/admission/admission.service.js';
import { AdmissionStatus, AssignmentStatus, BedStatus, BedType, ReservationStatus, RoleCode } from '@medinexa/types';

function createRoleWorkflowHarness() {
  let seq = 10;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const facilities = new Map<string, any>([
    ['FAC_1', { id: 'FAC_1', name: 'MediNexa Hospital One', code: 'MNX-1', status: 'ACTIVE', address: 'Plot 1', phone: '9990001111' }],
    ['FAC_2', { id: 'FAC_2', name: 'MediNexa Hospital Two', code: 'MNX-2', status: 'ACTIVE', address: 'Plot 2', phone: '9990002222' }],
  ]);
  const departments = new Map<string, any>([
    ['DEPT_1', { id: 'DEPT_1', facilityId: 'FAC_1', name: 'Critical Care', code: 'ICU' }],
  ]);
  const wards = new Map<string, any>([
    ['WARD_1', { id: 'WARD_1', facilityId: 'FAC_1', departmentId: 'DEPT_1', name: 'ICU Ward', code: 'W-ICU', status: 'ACTIVE' }],
  ]);
  const rooms = new Map<string, any>([
    ['ROOM_1', { id: 'ROOM_1', wardId: 'WARD_1', roomNumber: '101', capacity: 10, ward: { id: 'WARD_1', facilityId: 'FAC_1' } }],
  ]);
  const beds = new Map<string, any>([
    ['BED_1', { id: 'BED_1', facilityId: 'FAC_1', wardId: 'WARD_1', roomId: 'ROOM_1', bedNumber: 'ICU-01', bedType: BedType.ICU, status: BedStatus.AVAILABLE, isActive: true }],
    ['BED_2', { id: 'BED_2', facilityId: 'FAC_1', wardId: 'WARD_1', roomId: 'ROOM_1', bedNumber: 'ICU-02', bedType: BedType.ICU, status: BedStatus.AVAILABLE, isActive: true }],
    ['BED_3', { id: 'BED_3', facilityId: 'FAC_1', wardId: 'WARD_1', roomId: 'ROOM_1', bedNumber: 'ICU-03', bedType: BedType.ICU, status: BedStatus.OUT_OF_SERVICE, isActive: true }],
  ]);
  const patients = new Map<string, any>([
    ['PAT_1', { id: 'PAT_1', userId: 'USR_PAT_1', mrn: 'MRN-1', uhid: 'MNX-2026-00001', user: { firstName: 'Rohan', lastName: 'Sharma' } }],
  ]);
  const managerPermissions: any[] = [];
  const hospitalBedStatuses = new Map<string, any>();
  const bedAssignments = new Map<string, any>();
  const bedReservations = new Map<string, any>();
  const admissions = new Map<string, any>();
  const auditEvents: any[] = [];
  let seqCounter = 1;

  const prisma: any = {
    $transaction: async (fn: any) => fn(prisma),
    facility: {
      findMany: async ({ where }: any = {}) =>
        Array.from(facilities.values()).filter((f) => !where?.status || f.status === where.status),
      findUnique: async ({ where }: any) => facilities.get(where.id) || null,
    },
    department: { findUnique: async ({ where }: any) => departments.get(where.id) || null },
    ward: { findUnique: async ({ where }: any) => wards.get(where.id) || null },
    room: {
      findUnique: async ({ where }: any) => {
        const r = rooms.get(where.id);
        return r ? { ...r, ward: wards.get(r.wardId) } : null;
      },
    },
    patientProfile: { findUnique: async ({ where }: any) => patients.get(where.id) || null },
    managerPermission: {
      findFirst: async ({ where }: any) =>
        managerPermissions.find(
          (p) =>
            p.managerId === where.managerId &&
            p.facilityId === where.facilityId &&
            p.permissionCode === where.permissionCode &&
            p.granted === where.granted &&
            p.revokedAt === where.revokedAt,
        ) || null,
    },
    auditEvent: {
      create: async ({ data }: any) => {
        auditEvents.push(data);
        return data;
      },
    },
    bed: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const b = beds.get(where.id);
          if (!b) return null;
          const activeAsn = Array.from(bedAssignments.values()).filter(
            (a) => a.bedId === b.id && a.status === AssignmentStatus.ACTIVE,
          );
          return {
            ...b,
            room: rooms.get(b.roomId),
            ward: wards.get(b.wardId),
            facility: facilities.get(b.facilityId),
            reservations: [],
            assignments: activeAsn.map((a) => ({
              ...a,
              patient: patients.get(a.patientId),
              admission: admissions.get(a.admissionId),
            })),
          };
        }
        if (where.roomId_bedNumber) {
          for (const b of beds.values()) {
            if (b.roomId === where.roomId_bedNumber.roomId && b.bedNumber === where.roomId_bedNumber.bedNumber) return b;
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('BED'), ...data };
        beds.set(rec.id, rec);
        return { ...rec, room: rooms.get(rec.roomId), ward: wards.get(rec.wardId), facility: facilities.get(rec.facilityId) };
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
      findFirst: async ({ where }: any) => {
        for (const r of bedReservations.values()) {
          if (where.bedId && r.bedId !== where.bedId) continue;
          if (where.status && r.status !== where.status) continue;
          return r;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('RES'), ...data };
        bedReservations.set(rec.id, rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const r = bedReservations.get(where.id);
        if (r) Object.assign(r, data);
        return r;
      },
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
    },
    bedStatusHistory: { create: async ({ data }: any) => data },
    admissionTransfer: { create: async ({ data }: any) => data },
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

  return { prisma, beds, managerPermissions, auditEvents, bedReservations };
}

describe('MediNexa Complete Live Bed Availability Role-Permission & Lifecycle Workflow', () => {
  it('Enforces role permissions (Admin, Manager, Doctor, Receptionist, Nurse, Housekeeping, Patient, Demo, Super Admin) and full lifecycle', async () => {
    const { prisma, beds, managerPermissions, auditEvents, bedReservations } = createRoleWorkflowHarness();
    const gateway = new BedGateway(undefined, prisma);
    const wardService = new WardService(prisma);
    const bedService = new BedService(prisma, wardService, gateway);
    const auditMock: any = { logEvent: async () => ({}), logPhiAccess: async () => ({}) };
    const admissionService = new AdmissionService(prisma, wardService, bedService, gateway, auditMock);

    const hospitalAdmin = { id: 'HA_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' };
    const otherHospitalAdmin = { id: 'HA_2', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_2' };
    const superAdmin = { id: 'SA_1', roleCode: RoleCode.SUPER_ADMIN };
    const manager = { id: 'MGR_1', roleCode: RoleCode.MANAGER, facilityId: 'FAC_1' };
    const doctor = { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' };
    const receptionist = { id: 'REC_1', roleCode: RoleCode.RECEPTIONIST, facilityId: 'FAC_1' };
    const nurse = { id: 'NUR_1', roleCode: RoleCode.NURSE, facilityId: 'FAC_1' };
    const housekeeping = { id: 'HK_1', roleCode: 'HOUSEKEEPING', facilityId: 'FAC_1' };
    const patient = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT };
    const demoUser = { id: 'DEMO_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1', isDemo: true };

    // 1. Demo & Patient are strictly read-only
    await assert.rejects(
      () => bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-90', bedType: BedType.ICU }, demoUser),
      /read-only|Demo/i,
    );
    await assert.rejects(
      () => bedService.reserveBed('BED_1', { patientId: 'PAT_1' } as any, patient),
      /Patients cannot modify/i,
    );

    // 2. Doctor, Nurse, Receptionist, Super Admin cannot create physical beds
    for (const actor of [doctor, nurse, receptionist, superAdmin]) {
      await assert.rejects(
        () => bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-91', bedType: BedType.ICU }, actor),
        /not authorized/i,
      );
    }

    // 3. Manager delegated permissions: denied -> granted -> revoked
    await assert.rejects(
      () => bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-04', bedType: BedType.ICU }, manager),
      /lacks explicit Hospital Admin permission/i,
    );
    managerPermissions.push({
      managerId: 'MGR_1',
      facilityId: 'FAC_1',
      permissionCode: 'BED_REGISTER',
      granted: true,
      revokedAt: null,
    });
    const mgrBed = await bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-04', bedType: BedType.ICU }, manager);
    assert.strictEqual(mgrBed.bedNumber, 'ICU-04');
    managerPermissions[0].revokedAt = new Date();
    await assert.rejects(
      () => bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-05', bedType: BedType.ICU }, manager),
      /lacks explicit Hospital Admin permission/i,
    );

    // 4. Cross-hospital isolation
    await assert.rejects(
      () => bedService.createBed({ roomId: 'ROOM_1', bedNumber: 'ICU-99', bedType: BedType.ICU }, otherHospitalAdmin),
      /another hospital/i,
    );

    // 5. Super Admin cannot directly mutate an individual patient's bed assignment
    await assert.rejects(
      () => bedService.assignBed('BED_1', { patientId: 'PAT_1', admissionId: 'ADM_X' } as any, superAdmin),
      /not authorized/i,
    );

    // 6. Central counting: includes outOfServiceBeds and never trusts fabricated numbers in updateBedStatus
    await bedService.updateBedStatus('FAC_1', { totalBeds: 9999, availableBeds: 8888 });
    const live1: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(live1.totalBeds, 4, 'Real physical bed count (4) must not be overwritten by 9999');
    assert.strictEqual(live1.availableBeds, 3);
    assert.strictEqual(live1.outOfServiceBeds, 1);

    // 7. Receptionist reserves BED_1 -> AVAILABLE becomes 2, RESERVED becomes 1
    await bedService.reserveBed('BED_1', { patientId: 'PAT_1', reason: 'Planned surgery' } as any, receptionist);
    const liveReserved: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(liveReserved.availableBeds, 2);
    assert.strictEqual(liveReserved.reservedBeds, 1);
    await bedService.cancelReservation('BED_1', 'Rescheduled', receptionist);

    // 8. Admission -> OCCUPIED; cannot bypass cleaning via direct status update
    const adm = await admissionService.createAdmission(
      { patientId: 'PAT_1', facilityId: 'FAC_1', departmentId: 'DEPT_1', wardId: 'WARD_1', bedId: 'BED_1', reason: 'Acute care' } as any,
      receptionist,
    );
    await assert.rejects(
      () => bedService.updateBedStatusDirect('BED_1', BedStatus.AVAILABLE, 'Shortcut', hospitalAdmin),
      /Complete patient discharge and bed cleaning first/i,
    );

    // 9. Transfer BED_1 -> BED_2: BED_1 enters CLEANING, BED_2 becomes OCCUPIED
    await bedService.transferBed('BED_1', { targetBedId: 'BED_2', reason: 'Step-down' } as any, nurse);
    const afterXfer: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(afterXfer.occupiedBeds, 1);
    assert.strictEqual(afterXfer.cleaningBeds, 1);
    assert.strictEqual(afterXfer.availableBeds, 1);

    // 10. Housekeeping cleans BED_1; blocked if conflicting reservation exists
    bedReservations.set('RES_CONFLICT', { id: 'RES_CONFLICT', bedId: 'BED_1', status: ReservationStatus.ACTIVE });
    await assert.rejects(
      () => bedService.cleanBed('BED_1', { notes: 'Done' }, housekeeping),
      /conflicting reservation/i,
    );
    bedReservations.clear();
    await bedService.cleanBed('BED_1', { notes: 'Sanitized' }, housekeeping);

    // 11. Discharge BED_2 -> always enters CLEANING (even if targetStatus: AVAILABLE passed)
    await admissionService.dischargeAdmission(
      adm.id,
      { notes: 'Recovered', dischargeReason: 'CLINICAL_DECISION', targetStatus: BedStatus.AVAILABLE } as any,
      doctor,
    );
    assert.strictEqual(beds.get('BED_2').status, BedStatus.CLEANING);
    await bedService.cleanBed('BED_2', { notes: 'Sanitized after discharge' }, housekeeping);

    // 12. Nurse can report damaged bed to MAINTENANCE, but only Admin/Maintenance/authorized Manager can restore
    await bedService.setMaintenance('BED_1', { reason: 'Rail broken' } as any, nurse);
    await assert.rejects(
      () => bedService.completeMaintenance('BED_1', 'Fixed', nurse),
      /not authorized/i,
    );
    await bedService.completeMaintenance('BED_1', 'Inspected & fixed', hospitalAdmin);

    const finalLive: any = await bedService.getLiveBedAvailability();
    assert.strictEqual(finalLive.totalBeds, 4);
    assert.strictEqual(finalLive.availableBeds, 3);
    assert.strictEqual(finalLive.outOfServiceBeds, 1);
    assert.strictEqual(auditEvents.length > 0, true, 'Audit events recorded for bed inventory changes');
  });
});

