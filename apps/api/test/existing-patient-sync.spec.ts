import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';
import { PatientPortalService } from '../dist/patient-portal/patient-portal.service.js';

describe('MediNexa Existing Patient Portal Data Synchronization Suite', () => {
  it('1. Existing patient retrieves synchronized appointments, prescriptions+dispenses, lab reports, admissions, discharge summaries, bills, insurance, family, and health goals', async () => {
    const pat1Profile = { id: 'PAT_EXIST_1', userId: 'U_EXIST_1', facilityId: 'FAC_A' };
    const now = new Date('2026-10-15T10:00:00Z');

    const prisma: any = {
      patientProfile: {
        findFirst: async ({ where }: any) => {
          const has = (uid: string, pid: string, email: string) =>
            where?.OR?.some(
              (c: any) =>
                c.userId === uid ||
                c.id === pid ||
                c.user?.email === email,
            ) ||
            where?.userId === uid ||
            where?.id === pid;
          if (has('U_EXIST_1', 'PAT_EXIST_1', 'existing.patient@example.com')) {
            return pat1Profile;
          }
          if (has('U_OTHER_99', 'PAT_OTHER_99', 'other@example.com')) {
            return { id: 'PAT_OTHER_99', userId: 'U_OTHER_99', facilityId: 'FAC_A' };
          }
          return null;
        },
        findUnique: async ({ where }: any) => (where.id === 'PAT_EXIST_1' ? pat1Profile : null),
      },
      appointment: {
        findMany: async ({ where }: any) => {
          const hasPat = where?.OR?.some((c: any) => c.patientId === 'PAT_EXIST_1' || c.patient?.userId === 'U_EXIST_1');
          return hasPat
            ? [
                {
                  id: 'APPT_1',
                  patientId: 'PAT_EXIST_1',
                  status: 'CONFIRMED',
                  queueTokenNumber: 12,
                  appointmentDate: now,
                  doctor: { user: { firstName: 'Rajesh', lastName: 'Verma', email: 'r.verma@example.com' }, department: { name: 'Cardiology' } },
                  facility: { id: 'FAC_A', name: 'MediNexa General Hospital' },
                },
              ]
            : [];
        },
      },
      prescription: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'RX_1',
                  prescriptionNumber: 'RX-2026-101',
                  patientId: 'PAT_EXIST_1',
                  status: 'ISSUED',
                  prescribedAt: now,
                  createdAt: now,
                  facility: { id: 'FAC_A', name: 'MediNexa General Hospital' },
                  doctor: { user: { firstName: 'Rajesh', lastName: 'Verma' }, department: { name: 'Cardiology' } },
                  items: [
                    {
                      id: 'RXI_1',
                      dosage: '500 mg',
                      frequency: '1-0-1',
                      duration: '5 Days',
                      refillsAllowed: 2,
                      refillsUsed: 0,
                      medication: { brandName: 'Azithro-500', genericName: 'Azithromycin', medicineName: 'Azithromycin' },
                    },
                  ],
                  dispenses: [{ id: 'DISP_1', dispensedAt: now, quantityDispensed: 10 }],
                },
              ]
            : [],
      },
      labOrder: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'LAB_1',
                  orderNumber: 'LAB-2026-009',
                  patientId: 'PAT_EXIST_1',
                  status: 'VERIFIED',
                  createdAt: now,
                  doctor: { user: { firstName: 'Rajesh', lastName: 'Verma' } },
                  facility: { id: 'FAC_A', name: 'MediNexa General Hospital' },
                  testItems: [],
                  items: [
                    {
                      id: 'LI_1',
                      status: 'VERIFIED',
                      labTest: { name: 'Complete Blood Count', category: 'PATHOLOGY' },
                      results: [{ resultValue: '14.1 g/dL', referenceRange: '13.0 - 17.0', unit: 'g/dL', abnormalFlag: 'NORMAL' }],
                    },
                  ],
                  specimens: [],
                },
              ]
            : [],
      },
      admission: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'ADM_1',
                  patientId: 'PAT_EXIST_1',
                  status: 'DISCHARGED',
                  admittedAt: now,
                  dischargedAt: now,
                  facility: { id: 'FAC_A', name: 'MediNexa General Hospital' },
                  department: { name: 'Internal Medicine' },
                  bedAssignments: [{ id: 'BA_1', status: 'COMPLETED', bed: { id: 'BED_1', bedNumber: 'ICU-02', room: null, ward: { name: 'ICU' } } }],
                  transfers: [],
                  statusHistory: [],
                  dischargeSummary: { id: 'DS_1', diagnosis: 'Recovered viral fever' },
                },
              ]
            : [],
      },
      dischargeSummary: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'DS_1',
                  patientId: 'PAT_EXIST_1',
                  diagnosis: 'Recovered viral fever',
                  createdAt: now,
                  attendingDoctor: { user: { firstName: 'Rajesh', lastName: 'Verma' } },
                  admission: { facility: { id: 'FAC_A', name: 'MediNexa General Hospital' }, department: { name: 'Internal Medicine' } },
                },
              ]
            : [],
      },
      invoice: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'INV_1',
                  invoiceNumber: 'INV-2026-501',
                  patientId: 'PAT_EXIST_1',
                  totalAmount: 2400,
                  paidAmount: 2400,
                  balanceAmount: 0,
                  status: 'PAID',
                  createdAt: now,
                  facility: { id: 'FAC_A', name: 'MediNexa General Hospital' },
                  items: [{ itemName: 'Cardiology Consultation + CBC' }],
                  payments: [],
                },
              ]
            : [],
      },
      billingInvoice: { findMany: async () => [] },
      insurancePolicy: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1'
            ? [
                {
                  id: 'POL_1',
                  policyNumber: 'POL-EXIST-99',
                  insuranceProviderId: 'PROV_1',
                  provider: { name: 'National Health Synthetic' },
                  memberId: 'MEM-1',
                  coverageAmount: 300000,
                  utilizedAmount: 0,
                  validFrom: now,
                  validTill: new Date('2027-12-31'),
                  policyStatus: 'ACTIVE',
                  claims: [],
                  createdAt: now,
                },
              ]
            : [],
      },
      patientInsurance: { findMany: async () => [] },
      familyMember: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1' ? [{ id: 'FAM_1', patientId: 'PAT_EXIST_1', name: 'Meera Nair', relation: 'SPOUSE' }] : [],
      },
      healthGoal: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_EXIST_1' ? [{ id: 'GOAL_1', patientId: 'PAT_EXIST_1', title: 'Walking', targetValue: 7000 }] : [],
      },
    };

    const svc = new PatientPortalService(prisma);
    const existingUser = { id: 'U_EXIST_1', email: 'existing.patient@example.com', roleCode: 'PATIENT' };
    const otherUser = { id: 'U_OTHER_99', email: 'other@example.com', roleCode: 'PATIENT' };

    const [appts, rxs, labs, adms, discharges, bills, ins, fam, goals] = await Promise.all([
      svc.getAppointments(existingUser),
      svc.getPrescriptions(existingUser),
      svc.getLabReports(existingUser),
      svc.getAdmissions(existingUser),
      svc.getDischargeSummaries(existingUser),
      svc.getBills(existingUser),
      svc.getInsurance(existingUser),
      svc.getFamily(existingUser),
      svc.getHealthGoals(existingUser),
    ]);

    assert.strictEqual(appts.length, 1);
    assert.strictEqual(appts[0].doctor.user.firstName, 'Rajesh');
    assert.strictEqual(rxs.length, 1);
    assert.strictEqual(rxs[0].facilityName, 'MediNexa General Hospital');
    assert.strictEqual(rxs[0].dispenseStatus, 'DISPENSED');
    assert.strictEqual(rxs[0].dispensedCount, 1);
    assert.strictEqual(labs.length, 1);
    assert.strictEqual(labs[0].testItems[0].testName, 'Complete Blood Count');
    assert.strictEqual(adms.length, 1);
    assert.strictEqual(adms[0].currentBed?.bedNumber, 'ICU-02');
    assert.strictEqual(discharges.length, 1);
    assert.strictEqual(discharges[0].attendingDoctor.user.firstName, 'Rajesh');
    assert.strictEqual(bills.length, 1);
    assert.strictEqual(bills[0].invoiceNumber, 'INV-2026-501');
    assert.strictEqual(ins.length, 1);
    assert.strictEqual(fam.length, 1);
    assert.strictEqual(goals.length, 1);

    // Cross-patient isolation: otherUser cannot see existingUser's records even with PAT_EXIST_1 param
    assert.strictEqual((await svc.getPrescriptions(otherUser, 'PAT_EXIST_1')).length, 0);
    assert.strictEqual((await svc.getLabReports(otherUser, 'PAT_EXIST_1')).length, 0);
    assert.strictEqual((await svc.getBills(otherUser, 'PAT_EXIST_1')).length, 0);
  });
});
