import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ForbiddenException, ConflictException } from '@nestjs/common';
import { RoleCode } from '@medinexa/types';
import { PersonIdentityService } from '../dist/common/identity/person-identity.service.js';
import { PatientService } from '../dist/patient/patient.service.js';
import { EhrService } from '../dist/ehr/ehr.service.js';
import { PharmacyService } from '../dist/pharmacy/pharmacy.service.js';
import { LabService } from '../dist/lab/lab.service.js';
import { ReminderService } from '../dist/reminder/reminder.service.js';
import { OrganizationService } from '../dist/organization/organization.service.js';

describe('Master Patient Lifecycle & Connected Operations Suite', () => {
  describe('1. Atomic Patient Code & Appointment Sequence Allocation', () => {
    it('allocates monotonic, collision-free MNX-PAT and MNX-APT sequences concurrently', async () => {
      const counters: Record<string, number> = {};
      const mockPrisma: any = {
        sequenceCounter: {
          upsert: async ({ where }: any) => {
            counters[where.name] = (counters[where.name] || 0) + 1;
            return { name: where.name, value: counters[where.name] };
          },
        },
      };

      const identityService = new PersonIdentityService(mockPrisma);

      const patientCodes = await Promise.all([
        identityService.allocateNextSequence('PATIENT_CODE', 'MNX-PAT'),
        identityService.allocateNextSequence('PATIENT_CODE', 'MNX-PAT'),
        identityService.allocateNextSequence('PATIENT_CODE', 'MNX-PAT'),
      ]);

      assert.deepEqual(patientCodes, ['MNX-PAT-00000001', 'MNX-PAT-00000002', 'MNX-PAT-00000003']);

      const aptNumbers = await Promise.all([
        identityService.allocateNextSequence('APPOINTMENT_NUMBER', 'MNX-APT'),
        identityService.allocateNextSequence('APPOINTMENT_NUMBER', 'MNX-APT'),
      ]);

      assert.deepEqual(aptNumbers, ['MNX-APT-00000001', 'MNX-APT-00000002']);
    });

    it('never overwrites an existing permanent patientCode on assignPermanentPatientCode', async () => {
      let updated = false;
      const mockPrisma: any = {
        user: {
          findUnique: async () => ({ id: 'u-1', patientId: 'MNX-PAT-00000042' }),
          update: async () => {
            updated = true;
          },
        },
        patientProfile: {
          update: async () => ({}),
        },
      };

      const identityService = new PersonIdentityService(mockPrisma);
      const code = await identityService.assignPermanentPatientCode('u-1', 'p-1');
      assert.equal(code, 'MNX-PAT-00000042');
      assert.equal(updated, false);
    });
  });

  describe('2. Duplicate Patient Detection & Authorized Merge', () => {
    it('detects potential duplicates without auto-merging and blocks non-admin merge', async () => {
      const mockPrisma: any = {
        patientProfile: {
          findMany: async () => [
            {
              id: 'p-existing',
              patientCode: 'MNX-PAT-00000010',
              phone: '+91 9811122233',
              dateOfBirth: new Date('1990-05-01'),
              user: {
                id: 'u-existing',
                email: 'asha@example.com',
                firstName: 'Asha',
                lastName: 'Verma',
                phone: '+91 9811122233',
                patientId: 'MNX-PAT-00000010',
                medinexaPersonId: 'ASH-1234-VM',
              },
            },
          ],
        },
      };
      const mockAudit: any = { logPhiAccess: async () => {} };
      const patientService = new PatientService(mockPrisma, mockAudit);

      const dupResult = await patientService.detectPotentialDuplicates({
        email: 'asha@example.com',
        phone: '9811122233',
      });
      assert.equal(dupResult.requiresVerification, true);
      assert.equal(dupResult.candidates[0].patientCode, 'MNX-PAT-00000010');
      assert.ok(dupResult.candidates[0].matchReasons.includes('EXACT_EMAIL'));

      await assert.rejects(
        () =>
          patientService.mergePatientRecords(
            { canonicalPatientId: 'p-1', duplicatePatientId: 'p-2', verificationReason: 'Verified ID' },
            { id: 'rec-1', roleCode: RoleCode.RECEPTIONIST },
          ),
        ForbiddenException,
      );
    });
  });

  describe('3. Security & Scoped Portal Access (EHR, Pharmacy, Lab)', () => {
    it('blocks Reception, Pharmacy, Lab, and Billing from full longitudinal EHR timeline', async () => {
      const ehrService = new EhrService({} as any, {} as any, { logPhiAccess: async () => {} } as any, { emit: () => {} } as any);

      for (const roleCode of [RoleCode.RECEPTIONIST, RoleCode.PHARMACY_STAFF, RoleCode.LAB_STAFF, RoleCode.BILLING_STAFF]) {
        await assert.rejects(
          () => ehrService.getPatientClinicalTimeline('p-1', { id: 'staff-1', roleCode }),
          ForbiddenException,
        );
      }
    });

    it('returns masked phone and scoped prescriptions on Pharmacy patient-code lookup', async () => {
      const mockPrisma: any = {
        patientProfile: {
          findFirst: async () => ({
            id: 'p-1',
            patientCode: 'MNX-PAT-00000007',
            gender: 'FEMALE',
            phone: '+91 9876543210',
            user: { firstName: 'Priya', lastName: 'Singh', phone: '+91 9876543210', patientId: 'MNX-PAT-00000007', medinexaPersonId: 'PRI-2841-XD' },
          }),
        },
        prescription: { findMany: async () => [{ id: 'rx-1', prescriptionNumber: 'RX-001', items: [] }] },
        medicationOrder: { findMany: async () => [{ id: 'ord-1', status: 'PRESCRIBED', items: [] }] },
      };

      const pharmacyService = new PharmacyService(mockPrisma);
      const res = await pharmacyService.lookupPatientPrescriptionsByCode('MNX-PAT-00000007', {
        id: 'ph-1',
        roleCode: RoleCode.PHARMACY_STAFF,
        facilityId: 'HOSPITAL_A',
      });

      assert.equal(res.patientVerification.patientCode, 'MNX-PAT-00000007');
      assert.equal(res.patientVerification.maskedPhone, '******3210');
      assert.equal(res.prescriptions.length, 1);
      assert.equal(res.medicationOrders.length, 1);
    });

    it('emits patient notification when LabService verifies all results on an order', async () => {
      let createdNotif: any = null;
      const mockTx: any = {
        labResult: {
          findUnique: async () => ({
            id: 'res-1',
            resultStatus: 'PRELIMINARY',
            labOrderItem: { labOrderId: 'ord-1', labOrder: { facilityId: 'HOSPITAL_A' } },
          }),
          update: async () => ({ id: 'res-1', resultStatus: 'FINAL' }),
        },
        labOrderItem: {
          findMany: async () => [{ id: 'item-1', results: [{ id: 'res-1', resultStatus: 'FINAL' }] }],
        },
        labOrder: {
          update: async () => ({ id: 'ord-1', patient: { userId: 'u-patient-1' } }),
        },
        notification: {
          create: async ({ data }: any) => {
            createdNotif = data;
            return data;
          },
        },
      };
      const mockPrisma: any = { $transaction: async (fn: any) => fn(mockTx) };
      const mockWard: any = { validateFacilityAccess: async () => {} };

      const labService = new LabService(mockPrisma, mockWard);
      const verified = await labService.verifyLabResult('res-1', { id: 'lab-1', roleCode: RoleCode.LAB_STAFF, facilityId: 'HOSPITAL_A' });

      assert.equal(verified.resultStatus, 'FINAL');
      assert.ok(createdNotif);
      assert.equal(createdNotif.userId, 'u-patient-1');
      assert.equal(createdNotif.message, 'Your laboratory report is ready to view in MediNexa.');
    });
  });

  describe('4. Medication Reminder Midnight Rollover & 60 km Hospital Discovery', () => {
    it('isolates today schedule by explicit local calendar date and preserves prior day history', async () => {
      const mockPrisma: any = {
        medicationReminder: {
          findMany: async ({ where }: any) => {
            // Confirm query filters histories strictly to the requested localDate range
            const startIso = where.startDate.lte.toISOString();
            assert.ok(startIso.startsWith('2026-11-28'));
            return [];
          },
        },
        prescription: { findMany: async () => [] },
        patientProfile: { findUnique: async () => null },
        auditEvent: { findFirst: async () => null, findMany: async () => [] },
      };

      const reminderService = new ReminderService(mockPrisma, {} as any, {} as any);
      const schedule = await reminderService.getTodaySchedule('p-1', { id: 'p-1', role: RoleCode.PATIENT, patientProfile: { id: 'p-1' } }, {
        date: '2026-11-28',
        tz: 'Asia/Kolkata',
      });

      assert.equal(schedule.localDate, '2026-11-28');
      assert.equal(schedule.timezone, 'Asia/Kolkata');
    });

    it('defaults nearby hospital discovery radius to 60 km and labels network hospitals honestly', async () => {
      const mockPrisma: any = {
        facility: {
          findMany: async () => [
            {
              id: 'fac-1',
              name: 'MediNexa General Hospital',
              code: 'MNX-A',
              address: 'Knowledge Park II',
              city: 'Greater Noida',
              state: 'UP',
              phone: '+91 98110 10001',
              email: 'contact@medinexa.com',
              latitude: 28.5398,
              longitude: 77.2882,
              servicesOffered: ['ICU', 'Emergency'],
              beds: [{ id: 'b-1', bedType: 'ICU', status: 'AVAILABLE' }],
              bedStatus: null,
            },
          ],
        },
      };

      const orgService = new OrganizationService(mockPrisma);
      const res = await orgService.findNearbyHospitals({ latitude: 28.5398, longitude: 77.2882 });

      assert.equal(res.radiusKm, 60);
      assert.equal(res.hospitals.length, 1);
      assert.equal((res.hospitals[0] as any).isNetworkHospital, true);
      assert.equal((res.hospitals[0] as any).availabilitySource, 'MEDINEXA_LIVE_DATABASE');
      assert.equal((res.hospitals[0] as any).reservationSupported, true);
    });
  });
});

