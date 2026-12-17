import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';
import { DoctorService } from '../dist/doctor/doctor.service.js';
import { BedBookingService } from '../dist/bed-booking/bed-booking.service.js';
import { PatientPortalService } from '../dist/patient-portal/patient-portal.service.js';
import { LocationIqService } from '../dist/location/locationiq.service.js';

describe('MediNexa New vs Existing Patient Shared Service Consistency Suite', () => {
  it('1. Both new and existing patients see identical registered doctors, bed inventory/bookings isolation, and nearby hospitals while keeping personal records separated', async () => {
    const newPatientUser = { id: 'U_NEW_PAT', email: 'new.pat@example.com', phone: '+919000000001', roleCode: 'PATIENT' };
    const existingPatientUser = { id: 'U_OLD_PAT', email: 'old.pat@example.com', phone: '+919000000002', roleCode: 'PATIENT' };

    const profiles: Record<string, any> = {
      U_NEW_PAT: { id: 'PAT_NEW', userId: 'U_NEW_PAT', facilityId: 'FAC_1' },
      U_OLD_PAT: { id: 'PAT_OLD', userId: 'U_OLD_PAT', facilityId: 'FAC_1' },
    };

    const sharedDoctors = [
      {
        id: 'DOC_1',
        status: 'ACTIVE',
        consultationFee: 700,
        user: { id: 'U_DOC_1', firstName: 'Ananya', lastName: 'Rao', email: 'a.rao@example.com', status: 'ACTIVE' },
        department: { id: 'DEP_1', name: 'Cardiology' },
        specialty: { id: 'SPEC_1', name: 'Cardiology' },
        facility: { id: 'FAC_1', name: 'MediNexa General Hospital', city: 'New Delhi' },
      },
    ];

    const sharedBedBookings: any[] = [
      {
        id: 'BKG_OLD_1',
        bookingNumber: 'BKG-2026-10001',
        patientId: 'PAT_OLD',
        patientPhone: '+919000000002',
        patientEmail: 'old.pat@example.com',
        facilityId: 'FAC_1',
        status: 'RESERVED',
        createdAt: new Date('2026-10-01T10:00:00Z'),
        facility: { id: 'FAC_1', name: 'MediNexa General Hospital', code: 'MGH', city: 'New Delhi', phone: '+911122334455' },
        allocatedBed: null,
      },
    ];

    const sharedFacility = {
      id: 'FAC_1',
      name: 'MediNexa General Hospital',
      code: 'MGH',
      city: 'New Delhi',
      state: 'Delhi',
      address: '10 Health Ave',
      phone: '+911122334455',
      latitude: 28.6139,
      longitude: 77.209,
      isActive: true,
      beds: [
        { id: 'BED_1', status: 'AVAILABLE', bedType: 'GENERAL' },
        { id: 'BED_2', status: 'OCCUPIED', bedType: 'ICU' },
      ],
    };

    const prisma: any = {
      patientProfile: {
        findUnique: async ({ where }: any) => profiles[where?.userId] || null,
        findFirst: async ({ where }: any) => {
          const check = (uid: string, pid: string, email: string) =>
            where?.userId === uid ||
            where?.id === pid ||
            where?.OR?.some((c: any) => c.userId === uid || c.id === pid || c.user?.email === email);
          if (check('U_NEW_PAT', 'PAT_NEW', 'new.pat@example.com')) return profiles.U_NEW_PAT;
          if (check('U_OLD_PAT', 'PAT_OLD', 'old.pat@example.com')) return profiles.U_OLD_PAT;
          return null;
        },
      },
      doctorProfile: {
        findMany: async () => sharedDoctors,
      },
      facility: {
        findUnique: async ({ where }: any) => (where?.id === 'FAC_1' ? sharedFacility : null),
        findMany: async () => [sharedFacility],
      },
      bedBooking: {
        updateMany: async () => ({ count: 0 }),
        findMany: async ({ where }: any) => {
          const or = where?.OR || [];
          return sharedBedBookings.filter((b) =>
            or.some(
              (c: any) =>
                (c.patientId && b.patientId === c.patientId) ||
                (c.patientPhone && b.patientPhone === c.patientPhone) ||
                (c.patientEmail && b.patientEmail === c.patientEmail),
            ),
          );
        },
        create: async ({ data }: any) => {
          const created = {
            id: `BKG_${sharedBedBookings.length + 1}`,
            ...data,
            createdAt: new Date(),
            facility: { id: 'FAC_1', name: 'MediNexa General Hospital', code: 'MGH', city: 'New Delhi', phone: '+911122334455' },
            allocatedBed: null,
          };
          sharedBedBookings.push(created);
          return created;
        },
      },
      hospitalBedStatus: {
        findUnique: async () => null,
        upsert: async () => ({}),
      },
      bed: {
        findMany: async () => sharedFacility.beds,
      },
      prescription: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_OLD'
            ? [{ id: 'RX_OLD', patientId: 'PAT_OLD', status: 'ISSUED', prescribedAt: new Date(), createdAt: new Date(), items: [], dispenses: [], doctor: { user: { firstName: 'Ananya', lastName: 'Rao' } } }]
            : [],
      },
      labOrder: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_OLD'
            ? [{ id: 'LAB_OLD', patientId: 'PAT_OLD', status: 'VERIFIED', createdAt: new Date(), testItems: [], items: [], specimens: [] }]
            : [],
      },
      invoice: {
        findMany: async ({ where }: any) =>
          where.patientId === 'PAT_OLD'
            ? [{ id: 'INV_OLD', patientId: 'PAT_OLD', totalAmount: 1000, paidAmount: 1000, balanceAmount: 0, status: 'PAID', createdAt: new Date(), items: [], payments: [] }]
            : [],
      },
      billingInvoice: { findMany: async () => [] },
    };

    const doctorSvc = new DoctorService(prisma);
    const bedBookingSvc = new BedBookingService(
      prisma,
      { broadcastBedUpdate: () => {}, server: { emit: () => {} } } as any,
      { createNotification: async () => ({}) } as any,
      { sendMail: async () => ({}) } as any,
    );
    const portalSvc = new PatientPortalService(prisma);
    const locationSvc = new LocationIqService(prisma);

    // 1. Both patients see the exact same registered doctors
    const [newDocs, oldDocs] = await Promise.all([
      doctorSvc.getDoctors({}),
      doctorSvc.getDoctors({}),
    ]);
    assert.strictEqual(newDocs.length, 1);
    assert.strictEqual(oldDocs.length, 1);
    assert.strictEqual(newDocs[0].id, oldDocs[0].id);

    // 2. Both patients see the same nearby MediNexa hospital source
    const [newHosp, oldHosp] = await Promise.all([
      locationSvc.findMergedNearbyHospitals({ latitude: 28.6139, longitude: 77.209, radiusKm: 25 }),
      locationSvc.findMergedNearbyHospitals({ latitude: 28.6139, longitude: 77.209, radiusKm: 25 }),
    ]);
    assert.strictEqual(newHosp.hospitals.length, oldHosp.hospitals.length);
    assert.strictEqual(newHosp.hospitals[0].id, 'FAC_1');

    // 3. Bed bookings are patient-specific: new patient starts with 0, existing patient sees their 1 booking
    assert.strictEqual((await bedBookingSvc.getMyBookings(newPatientUser)).length, 0);
    assert.strictEqual((await bedBookingSvc.getMyBookings(existingPatientUser)).length, 1);

    // New patient creates a bed booking; only new patient sees it
    await bedBookingSvc.createBooking(
      {
        facilityId: 'FAC_1',
        patientName: 'New Patient',
        patientPhone: '+919000000001',
        patientEmail: 'new.pat@example.com',
        bedType: 'GENERAL' as any,
      } as any,
      newPatientUser,
    );
    assert.strictEqual((await bedBookingSvc.getMyBookings(newPatientUser)).length, 1);
    assert.strictEqual((await bedBookingSvc.getMyBookings(existingPatientUser)).length, 1);

    // 4. Personal medical records remain separated: new patient is empty, existing patient keeps historical records
    assert.strictEqual((await portalSvc.getPrescriptions(newPatientUser)).length, 0);
    assert.strictEqual((await portalSvc.getLabReports(newPatientUser)).length, 0);
    assert.strictEqual((await portalSvc.getBills(newPatientUser)).length, 0);

    assert.strictEqual((await portalSvc.getPrescriptions(existingPatientUser)).length, 1);
    assert.strictEqual((await portalSvc.getLabReports(existingPatientUser)).length, 1);
    assert.strictEqual((await portalSvc.getBills(existingPatientUser)).length, 1);
  });
});
