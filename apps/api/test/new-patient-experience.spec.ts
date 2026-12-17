import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import { PatientPortalService } from '../dist/patient-portal/patient-portal.service.js';
import { DoctorService } from '../dist/doctor/doctor.service.js';
import typesPkg from '@medinexa/types';

const { RoleCode } = typesPkg;

describe('New Patient Experience & Clean-Slate Data Isolation Suite', () => {
  it('1. Brand-new patient starts with zero personal records across all 9 portal sections', async () => {
    const newPatientUser = { id: 'U_NEW_1', email: 'newpatient@example.in', roleCode: RoleCode.PATIENT };
    const newPatientProfile = { id: 'PAT_NEW_1', userId: 'U_NEW_1', patientCode: 'MNX-PAT-1001' };

    const emptyPrisma: any = {
      patientProfile: {
        findUnique: async () => newPatientProfile,
        findFirst: async () => newPatientProfile,
      },
      appointment: { findMany: async () => [] },
      prescription: { findMany: async () => [] },
      labOrder: { findMany: async () => [] },
      invoice: { findMany: async () => [] },
      billingInvoice: { findMany: async () => [] },
      patientInsurance: { findMany: async () => [] },
      insurancePolicy: { findMany: async () => [] },
      familyMember: { findMany: async () => [] },
      healthGoal: { findMany: async () => [] },
      fileAttachment: { findMany: async () => [] },
      auditEvent: { create: async ({ data }: any) => data },
    };

    const portalSvc = new PatientPortalService(emptyPrisma);
    const [appts, rx, labs, bills, insurance, family, goals] = await Promise.all([
      portalSvc.getAppointments(newPatientUser),
      portalSvc.getPrescriptions(newPatientUser),
      portalSvc.getLabReports(newPatientUser),
      portalSvc.getBills(newPatientUser),
      portalSvc.getInsurance(newPatientUser),
      portalSvc.getFamily(newPatientUser),
      portalSvc.getHealthGoals(newPatientUser),
    ]);

    assert.strictEqual(appts.length, 0);
    assert.strictEqual(rx.length, 0);
    assert.strictEqual(labs.length, 0);
    assert.strictEqual(bills.length, 0);
    assert.strictEqual(insurance.length, 0);
    assert.strictEqual(family.length, 0);
    assert.strictEqual(goals.length, 0);
  });

  it('2. New patient can add insurance, family members, and health goals with DB persistence & cross-patient isolation', async () => {
    const insurances: any[] = [];
    const familyRows: any[] = [];
    const goalRows: any[] = [];

    const prisma: any = {
      patientProfile: {
        findUnique: async ({ where }: any) => {
          if (where.userId === 'U_NEW_1' || where.id === 'PAT_NEW_1') {
            return { id: 'PAT_NEW_1', userId: 'U_NEW_1', facilityId: 'FAC_1' };
          }
          if (where.userId === 'U_OTHER_2' || where.id === 'PAT_OTHER_2') {
            return { id: 'PAT_OTHER_2', userId: 'U_OTHER_2', facilityId: 'FAC_1' };
          }
          return null;
        },
        findFirst: async ({ where }: any) => {
          const matches = (uid: string, pid: string) =>
            where?.userId === uid ||
            where?.id === pid ||
            where?.OR?.some((c: any) => c.userId === uid || c.id === uid || c.id === pid);
          if (matches('U_NEW_1', 'PAT_NEW_1')) {
            return { id: 'PAT_NEW_1', userId: 'U_NEW_1', facilityId: 'FAC_1' };
          }
          if (matches('U_OTHER_2', 'PAT_OTHER_2')) {
            return { id: 'PAT_OTHER_2', userId: 'U_OTHER_2', facilityId: 'FAC_1' };
          }
          return null;
        },
      },
      insuranceProvider: {
        findFirst: async () => ({ id: 'PROV_1', name: 'Star Health Synthetic' }),
        create: async ({ data }: any) => ({ id: 'PROV_1', ...data }),
      },
      insurancePolicy: {
        create: async ({ data }: any) => {
          const row = { id: `POL_${insurances.length + 1}`, createdAt: new Date(), ...data };
          insurances.push(row);
          return row;
        },
        findMany: async ({ where }: any) => insurances.filter((i) => i.patientId === where.patientId),
      },
      patientInsurance: {
        findMany: async () => [],
      },
      familyMember: {
        create: async ({ data }: any) => {
          const row = { id: `FAM_${familyRows.length + 1}`, ...data };
          familyRows.push(row);
          return row;
        },
        findMany: async ({ where }: any) => familyRows.filter((f) => f.patientId === where.patientId),
      },
      healthGoal: {
        findFirst: async () => null,
        create: async ({ data }: any) => {
          const row = { id: `GOAL_${goalRows.length + 1}`, ...data };
          goalRows.push(row);
          return row;
        },
        findMany: async ({ where }: any) => goalRows.filter((g) => g.patientId === where.patientId),
      },
      auditEvent: { create: async ({ data }: any) => data },
    };

    const portalSvc = new PatientPortalService(prisma);
    const pat1 = { id: 'U_NEW_1', roleCode: RoleCode.PATIENT };
    const pat2 = { id: 'U_OTHER_2', roleCode: RoleCode.PATIENT };

    await portalSvc.addInsurance(
      {
        providerName: 'Star Health Synthetic',
        policyNumber: 'POL-2026-001',
        holderName: 'Asha Patel',
        coverageAmount: 500000,
        validTill: '2027-12-31',
      } as any,
      pat1,
    );
    await portalSvc.addFamilyMember({ name: 'Ramesh Patel', relation: 'FATHER' } as any, pat1);
    await portalSvc.createOrUpdateHealthGoal({ title: 'Daily Walk', targetValue: 8000, unit: 'steps' } as any, pat1);

    assert.strictEqual((await portalSvc.getInsurance(pat1)).length, 1);
    assert.strictEqual((await portalSvc.getFamily(pat1)).length, 1);
    assert.strictEqual((await portalSvc.getHealthGoals(pat1)).length, 1);

    // Another patient sees empty & cannot read PAT_NEW_1's records even if passing PAT_NEW_1
    assert.strictEqual((await portalSvc.getInsurance(pat2)).length, 0);
    assert.strictEqual((await portalSvc.getInsurance(pat2, 'PAT_NEW_1')).length, 0);
  });

  it('3. Live doctor discovery works immediately for newly registered patients without fake doctors', async () => {
    const prisma: any = {
      doctorProfile: {
        findMany: async ({ where }: any) => {
          assert.ok(where.status?.notIn?.includes('SUSPENDED'));
          return [
            {
              id: 'DOC_REAL_1',
              status: 'ACTIVE',
              user: { firstName: 'Rohan', lastName: 'Mehta' },
              facility: { id: 'FAC_1', name: 'MediNexa General', status: 'ACTIVE' },
              specialty: { name: 'Cardiology' },
            },
          ];
        },
      },
    };
    const docSvc = new DoctorService(prisma);
    const docs = await docSvc.getDoctors({}, { id: 'U_NEW_1', roleCode: RoleCode.PATIENT });
    assert.strictEqual(docs.length, 1);
    assert.strictEqual(docs[0].id, 'DOC_REAL_1');
  });
});
