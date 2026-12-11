import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { EhrService } from '../dist/ehr/ehr.service.js';
import { DischargeService } from '../dist/discharge/discharge.service.js';
import { PharmacyService } from '../dist/pharmacy/pharmacy.service.js';
import { RadiologyService } from '../dist/radiology/radiology.service.js';
import { IcuService } from '../dist/icu/icu.service.js';
import { ReferralService } from '../dist/referral/referral.service.js';
import { CommandCenterService } from '../dist/command-center/command-center.service.js';
import typesPkg from '@medinexa/types';
import prismaPkg from '@prisma/client';
const {
  AdmissionStatus,
  AssignmentStatus,
  BedStatus,
  NoteStatus,
  RoleCode,
} = typesPkg;
const { ClearanceStatus, DischargeStatus, MedicationStatus } = prismaPkg;

function createMockAuditService() {
  return {
    logPhiAccess: async () => undefined,
    logSecurityEvent: async () => undefined,
    log: async () => undefined,
  } as any;
}

function createMockWardService() {
  return {
    validateFacilityAccess: async () => true,
  } as any;
}

function createMockBedGateway() {
  return {
    emitBedStatusChanged: () => undefined,
    emitAdmissionDischarged: () => undefined,
    emitAdmissionCreated: () => undefined,
    emitBedUpdated: () => undefined,
    emitCriticalAlert: () => undefined,
  } as any;
}

describe('Phase 3: End-to-End Clinical Workflow Invariants & Guardrails', () => {
  it('EHR: blocks non-clinicians (RECEPTIONIST, PHARMACY_STAFF, PATIENT) from signing or amending clinical notes while allowing DOCTOR', async () => {
    const notes = new Map<string, any>([
      [
        'NOTE_1',
        {
          id: 'NOTE_1',
          encounterId: 'ENC_1',
          authorId: 'DOC_USER_1',
          content: 'Initial assessment',
          status: NoteStatus.DRAFT,
          encounter: { id: 'ENC_1', facilityId: 'FAC_1' },
          versions: [],
        },
      ],
    ]);

    const prisma: any = {
      clinicalNote: {
        findUnique: async ({ where }: any) => notes.get(where.id) || null,
        update: async ({ where, data }: any) => {
          const existing = notes.get(where.id);
          const updated = { ...existing, ...data };
          notes.set(where.id, updated);
          return updated;
        },
      },
      clinicalNoteVersion: {
        create: async ({ data }: any) => data,
      },
      $transaction: async (fn: any) => fn(prisma),
    };

    const ehr = new EhrService(prisma, createMockWardService(), createMockAuditService());

    await assert.rejects(
      () => ehr.signNote('NOTE_1', { id: 'REC_1', roleCode: RoleCode.RECEPTIONIST }),
      /Only authorized clinicians/,
    );
    await assert.rejects(
      () => ehr.signNote('NOTE_1', { id: 'PHARM_1', roleCode: RoleCode.PHARMACY_STAFF }),
      /Only authorized clinicians/,
    );
    await assert.rejects(
      () => ehr.signNote('NOTE_1', { id: 'PAT_1', roleCode: RoleCode.PATIENT }),
      /Only authorized clinicians/,
    );

    const signed = await ehr.signNote('NOTE_1', { id: 'DOC_USER_1', roleCode: RoleCode.DOCTOR });
    assert.strictEqual(signed.status, NoteStatus.SIGNED);

    await assert.rejects(
      () =>
        ehr.amendNote(
          'NOTE_1',
          { content: 'Tampered', reason: 'Unauthorized' } as any,
          { id: 'REC_1', roleCode: RoleCode.RECEPTIONIST },
        ),
      /Only authorized clinicians/,
    );

    const amended = await ehr.amendNote(
      'NOTE_1',
      { content: 'Updated assessment', reason: 'Lab results reviewed' } as any,
      { id: 'DOC_USER_1', roleCode: RoleCode.DOCTOR },
    );
    assert.strictEqual(amended.status, NoteStatus.AMENDED);
  });

  it('Discharge: enforces clinician role, valid attendingDoctorId (no patientId fallback), and 4-department clearance before finalizing', async () => {
    const admissions = new Map<string, any>([
      [
        'ADM_1',
        {
          id: 'ADM_1',
          admissionNumber: 'ADM-1001',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          admittedBy: 'REC_USER_1',
          status: AdmissionStatus.ADMITTED,
          bedAssignments: [
            {
              id: 'BA_1',
              bedId: 'BED_1',
              status: AssignmentStatus.ACTIVE,
              bed: { id: 'BED_1', bedNumber: 'ICU-01', facilityId: 'FAC_1' },
            },
          ],
        },
      ],
    ]);
    const summaries = new Map<string, any>();
    const clearances = new Map<string, any>();
    const bedStatuses: any[] = [];

    const prisma: any = {
      admission: {
        findUnique: async ({ where }: any) => admissions.get(where.id) || null,
        updateMany: async ({ where, data }: any) => {
          const adm = admissions.get(where.id);
          if (!adm || adm.status === AdmissionStatus.DISCHARGED) return { count: 0 };
          admissions.set(where.id, { ...adm, ...data });
          return { count: 1 };
        },
      },
      doctorProfile: {
        findFirst: async ({ where }: any) =>
          where.userId === 'DOC_USER_1' ? { id: 'DOC_PROF_1', userId: 'DOC_USER_1' } : null,
      },
      dischargeSummary: {
        upsert: async ({ where, create, update }: any) => {
          const existing = summaries.get(where.admissionId);
          const next = existing ? { ...existing, ...update } : { id: 'SUM_1', ...create };
          summaries.set(where.admissionId, next);
          return next;
        },
        updateMany: async ({ where, data }: any) => {
          const s = summaries.get(where.admissionId);
          if (s) summaries.set(where.admissionId, { ...s, ...data });
          return { count: s ? 1 : 0 };
        },
      },
      departmentClearance: {
        upsert: async ({ where, create, update }: any) => {
          const key = `${where.admissionId_departmentType.admissionId}:${where.admissionId_departmentType.departmentType}`;
          const existing = clearances.get(key);
          const next = existing ? { ...existing, ...update } : { id: key, ...create };
          clearances.set(key, next);
          return next;
        },
        findMany: async ({ where }: any) =>
          Array.from(clearances.values()).filter((c) => c.admissionId === where.admissionId),
      },
      bedAssignment: {
        update: async ({ data }: any) => data,
      },
      bed: {
        update: async ({ where, data }: any) => {
          bedStatuses.push({ id: where.id, status: data.status });
          return { id: where.id, ...data };
        },
      },
      bedStatusHistory: {
        create: async ({ data }: any) => data,
      },
      admissionStatusHistory: {
        create: async ({ data }: any) => data,
      },
      $transaction: async (fn: any) => fn(prisma),
    };

    const bedService: any = {
      syncHospitalBedStatus: async () => undefined,
      syncFacilityBedCounts: async () => undefined,
    };
    const discharge = new DischargeService(prisma, bedService, createMockBedGateway());

    // Non-clinician blocked
    await assert.rejects(
      () =>
        discharge.createSummary(
          { admissionId: 'ADM_1', diagnosis: 'Viral fever' } as any,
          { id: 'REC_USER_1', roleCode: RoleCode.RECEPTIONIST, facilityId: 'FAC_1' },
        ),
      /Only an authorized doctor or hospital administrator/,
    );

    // Admin without doctorProfile or admitting doctor cannot fall back to patientId
    await assert.rejects(
      () =>
        discharge.createSummary(
          { admissionId: 'ADM_1', diagnosis: 'Viral fever' } as any,
          { id: 'ADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' },
        ),
      /valid attending doctor profile is required/,
    );

    // Authorized doctor creates summary cleanly
    const summary = await discharge.createSummary(
      { admissionId: 'ADM_1', diagnosis: 'Recovered pneumonia' } as any,
      { id: 'DOC_USER_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' },
    );
    assert.strictEqual(summary.attendingDoctorId, 'DOC_PROF_1');
    assert.strictEqual(summary.status, DischargeStatus.DRAFT);

    // Finalize blocked while clearances are PENDING
    await assert.rejects(
      () => discharge.finalizeDischarge('ADM_1', { id: 'DOC_USER_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' }),
      /Final discharge is blocked until all 4 multi-department clearances/,
    );

    // Approve all 4 clearances
    for (const dept of ['PHARMACY', 'LAB', 'WARD', 'BILLING']) {
      await discharge.approveClearance(
        dept,
        { admissionId: 'ADM_1', status: ClearanceStatus.APPROVED } as any,
        { id: 'DOC_USER_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' },
      );
    }

    const finalized = await discharge.finalizeDischarge('ADM_1', {
      id: 'DOC_USER_1',
      roleCode: RoleCode.DOCTOR,
      facilityId: 'FAC_1',
    });
    assert.strictEqual(finalized.status, AdmissionStatus.DISCHARGED);
    assert.strictEqual(bedStatuses[0].status, BedStatus.CLEANING);
  });

  it('Pharmacy: enforces transactional stock deduction, blocks expired/over-dispense/negative stock, and computes real analytics without fabricated defaults', async () => {
    const inventory = new Map<string, any>([
      [
        'INV_VALID',
        {
          id: 'INV_VALID',
          facilityId: 'FAC_1',
          medicineName: 'Cefixime 200mg',
          batchNumber: 'B-2027',
          stockQuantity: 10,
          reorderLevel: 5,
          expiryDate: new Date(Date.now() + 180 * 86400000),
          purchasePrice: 20,
        },
      ],
      [
        'INV_EXPIRED',
        {
          id: 'INV_EXPIRED',
          facilityId: 'FAC_1',
          medicineName: 'Expired Syrup',
          batchNumber: 'B-2020',
          stockQuantity: 50,
          reorderLevel: 5,
          expiryDate: new Date(Date.now() - 10 * 86400000),
          purchasePrice: 10,
        },
      ],
    ]);

    const orders = new Map<string, any>([
      [
        'ORD_1',
        {
          id: 'ORD_1',
          facilityId: 'FAC_1',
          patientId: 'PAT_1',
          status: MedicationStatus.PRESCRIBED,
          items: [
            {
              id: 'ITEM_1',
              medicationOrderId: 'ORD_1',
              medicineName: 'Cefixime 200mg',
              quantity: 6,
              dispensedQuantity: 0,
              status: MedicationStatus.PRESCRIBED,
            },
          ],
        },
      ],
    ]);
    const txLogs: any[] = [];

    const prisma: any = {
      clinicalEncounter: {
        findUnique: async () => ({ id: 'ENC_1', patientId: 'PAT_1', doctorId: 'DOC_1', facilityId: 'FAC_1' }),
      },
      medicationOrder: {
        findUnique: async ({ where }: any) => orders.get(where.id) || null,
        findMany: async () => [],
        update: async ({ where, data }: any) => {
          const o = orders.get(where.id);
          const next = { ...o, ...data };
          orders.set(where.id, next);
          return next;
        },
      },
      medicationItem: {
        findMany: async ({ where }: any) => orders.get(where.medicationOrderId)?.items || [],
        update: async ({ where, data }: any) => {
          const ord = orders.get('ORD_1');
          ord.items = ord.items.map((it: any) => (it.id === where.id ? { ...it, ...data } : it));
          return ord.items.find((it: any) => it.id === where.id);
        },
      },
      pharmacyInventory: {
        findUnique: async ({ where }: any) => inventory.get(where.id) || null,
        findMany: async () => [],
        updateMany: async ({ where, data }: any) => {
          const inv = inventory.get(where.id);
          if (!inv || inv.stockQuantity < where.stockQuantity.gte) return { count: 0 };
          inv.stockQuantity -= data.stockQuantity.decrement;
          return { count: 1 };
        },
      },
      inventoryTransaction: {
        create: async ({ data }: any) => {
          txLogs.push(data);
          return data;
        },
      },
      $transaction: async (fn: any) => fn(prisma),
    };

    const pharmacy = new PharmacyService(prisma);
    const pharmacist = { id: 'PHARM_1', roleCode: RoleCode.PHARMACY_STAFF, facilityId: 'FAC_1' };

    // Reject prescription item without medicationId or medicineName (no medication.findFirst fallback)
    await assert.rejects(
      () =>
        pharmacy.createPrescription(
          { encounterId: 'ENC_1', items: [{ dosage: '1-0-1', frequency: 'BID', duration: '5d' }] } as any,
          { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' },
        ),
      /must specify either medicationId or medicineName/,
    );

    // Reject negative stock adjustment
    await assert.rejects(
      () => pharmacy.adjustInventoryStock('INV_VALID', { stockQuantity: -5 } as any, pharmacist),
      /cannot be negative/,
    );

    // Reject expired batch
    await assert.rejects(
      () =>
        pharmacy.dispenseMedication(
          {
            medicationOrderId: 'ORD_1',
            dispensedItems: [{ itemId: 'ITEM_1', inventoryId: 'INV_EXPIRED', dispenseQuantity: 2 }],
          } as any,
          pharmacist,
        ),
      /Cannot dispense expired medicine batch/,
    );

    // Reject over-dispensing beyond prescribed quantity (6)
    await assert.rejects(
      () =>
        pharmacy.dispenseMedication(
          {
            medicationOrderId: 'ORD_1',
            dispensedItems: [{ itemId: 'ITEM_1', inventoryId: 'INV_VALID', dispenseQuantity: 7 }],
          } as any,
          pharmacist,
        ),
      /Remaining prescribed quantity: 6/,
    );

    // Valid partial dispense (4 of 6)
    const partial = await pharmacy.dispenseMedication(
      {
        medicationOrderId: 'ORD_1',
        dispensedItems: [{ itemId: 'ITEM_1', inventoryId: 'INV_VALID', dispenseQuantity: 4 }],
      } as any,
      pharmacist,
    );
    assert.strictEqual(partial.status, MedicationStatus.PARTIALLY_DISPENSED);
    assert.strictEqual(inventory.get('INV_VALID').stockQuantity, 6);
    assert.strictEqual(txLogs.length, 1);

    // Empty analytics returns 0s, not fabricated 24 / 185 / 85400.0
    const analytics = await pharmacy.getAnalytics(pharmacist);
    assert.strictEqual(analytics.ordersToday, 0);
    assert.strictEqual(analytics.medicinesDispensed, 0);
    assert.strictEqual(analytics.stockValue, 0);
    assert.deepStrictEqual(analytics.topDispensedMedicines, []);
  });

  it('Radiology, ICU, Referral, and CommandCenter: no arbitrary cross-tenant findFirst fallbacks or fabricated alerts', async () => {
    const emptyPrisma: any = {
      doctorProfile: { findFirst: async () => null },
      patientProfile: { findFirst: async () => null },
      imagingStudy: { findUnique: async () => null, findFirst: async () => null },
      radiologyOrder: { findUnique: async () => null },
      facility: { findUnique: async () => ({ id: 'FAC_1' }), findFirst: async () => null },
      executiveAlert: { findMany: async () => [] },
    };

    const radiology = new RadiologyService(emptyPrisma, createMockBedGateway());
    await assert.rejects(
      () =>
        radiology.createReport(
          { findings: 'Normal', impression: 'Normal' } as any,
          { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' },
        ),
      /without a valid patient, study, or order reference/,
    );

    const icu = new IcuService(emptyPrisma, createMockBedGateway());
    await assert.rejects(
      () =>
        icu.createRound(
          { patientId: 'PAT_1', diagnosis: 'Sepsis', assessment: 'Stable', treatmentPlan: 'IV' } as any,
          { id: 'ADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' },
        ),
      /No Doctor Profile found in facility/,
    );

    const referral = new ReferralService(emptyPrisma, createMockBedGateway(), createMockAuditService());
    await assert.rejects(
      () =>
        referral.createReferral(
          {
            patientId: 'PAT_1',
            sourceFacilityId: 'FAC_1',
            destinationFacilityId: 'FAC_2',
            reason: 'Tertiary care',
          } as any,
          { id: 'ADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' },
        ),
      /valid referring doctor profile is required/,
    );

    const commandCenter = new CommandCenterService(emptyPrisma, createMockBedGateway());
    const alerts = await commandCenter.getAlerts({
      id: 'ADMIN_1',
      roleCode: RoleCode.HOSPITAL_ADMIN,
      facilityId: 'FAC_1',
    });
    assert.deepStrictEqual(alerts, []);
  });
});
