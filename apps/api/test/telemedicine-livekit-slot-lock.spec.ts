import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import * as crypto from 'crypto';
import { AppointmentService } from '../dist/appointment/appointment.service.js';
import { PaymentService } from '../dist/payments/payment.service.js';
import { TelemedicineService } from '../dist/telemedicine/telemedicine.service.js';
import typesPkg from '@medinexa/types';

const { AppointmentType, RoleCode } = typesPkg;

describe('Phase 2: Telemedicine Slot Locking, Payment Failure & LiveKit Token Suite', () => {
  it('1. Locks TELEMEDICINE slot with PENDING_PAYMENT, prevents double booking, and reclaims expired lock', async () => {
    const appts: any[] = [];
    let seq = 1;
    const prisma: any = {
      patientProfile: {
        findUnique: async () => ({ id: 'PAT_1', userId: 'U_PAT_1' }),
        findFirst: async () => ({ id: 'PAT_1' }),
      },
      doctorProfile: {
        findUnique: async () => ({
          id: 'DOC_1',
          facilityId: 'FAC_1',
          departmentId: 'DEPT_1',
          consultationFee: 750,
          userId: 'U_DOC_1',
        }),
      },
      appointment: {
        findUnique: async () => null,
        findFirst: async ({ where }: any) =>
          appts.find(
            (a) =>
              a.doctorId === where.doctorId &&
              a.startTime === where.startTime &&
              new Date(a.appointmentDate).toISOString() === new Date(where.appointmentDate).toISOString(),
          ) || null,
        delete: async ({ where }: any) => {
          const idx = appts.findIndex((a) => a.id === where.id);
          if (idx >= 0) appts.splice(idx, 1);
          return { id: where.id };
        },
        create: async ({ data }: any) => {
          const row = { id: `APT_${seq++}`, ...data };
          appts.push(row);
          return row;
        },
      },
      $transaction: async (fn: any) => fn(prisma),
    };

    const svc = new AppointmentService(prisma);
    const patient = { id: 'U_PAT_1', roleCode: RoleCode.PATIENT };
    const first = await svc.bookAppointment(
      {
        patientId: 'PAT_1',
        doctorId: 'DOC_1',
        facilityId: 'FAC_1',
        departmentId: 'DEPT_1',
        appointmentDate: '2026-12-20',
        startTime: '10:00',
        endTime: '10:30',
        type: AppointmentType.VIDEO,
        reason: 'Fever follow-up',
        symptoms: 'Mild fever for 2 days',
      },
      patient,
    );

    assert.strictEqual(first.status, 'PENDING_PAYMENT');
    assert.strictEqual(first.consultationFeeMinor, 75000);
    assert.ok(first.slotLockExpiresAt instanceof Date);

    // Concurrent/second booking on active lock must fail
    await assert.rejects(
      () =>
        svc.bookAppointment(
          {
            patientId: 'PAT_1',
            doctorId: 'DOC_1',
            facilityId: 'FAC_1',
            departmentId: 'DEPT_1',
            appointmentDate: '2026-12-20',
            startTime: '10:00',
            endTime: '10:30',
            type: AppointmentType.VIDEO,
            reason: 'Duplicate attempt',
          },
          patient,
        ),
      /already booked/i,
    );

    // Expire lock and verify slot is reclaimed cleanly
    appts[0].slotLockExpiresAt = new Date(Date.now() - 60_000);
    const second = await svc.bookAppointment(
      {
        patientId: 'PAT_1',
        doctorId: 'DOC_1',
        facilityId: 'FAC_1',
        departmentId: 'DEPT_1',
        appointmentDate: '2026-12-20',
        startTime: '10:00',
        endTime: '10:30',
        type: AppointmentType.VIDEO,
        reason: 'Rebooked after expiry',
      },
      patient,
    );
    assert.strictEqual(second.id, 'APT_2');
    assert.strictEqual(appts.length, 1);
  });

  it('2. PaymentService.markOrderFailed releases PENDING_PAYMENT slot lock and notifies patient', async () => {
    const order = { providerOrderId: 'order_fail_1', status: 'CREATED', patientId: 'PAT_1', entityId: 'APT_1' };
    let apptState = { id: 'APT_1', status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', slotLockExpiresAt: new Date(Date.now() + 600_000) };
    const notifications: any[] = [];

    const prisma: any = {
      paymentOrder: {
        findUnique: async () => order,
        updateMany: async ({ data }: any) => {
          Object.assign(order, data);
          return { count: 1 };
        },
      },
      patientProfile: {
        findUnique: async () => ({ id: 'PAT_1', userId: 'U_PAT_1' }),
      },
      appointment: {
        updateMany: async ({ data }: any) => {
          Object.assign(apptState, data);
          return { count: 1 };
        },
      },
    };
    const notifSvc: any = {
      createNotification: async (payload: any) => {
        notifications.push(payload);
        return payload;
      },
    };

    const paySvc = new PaymentService(prisma, notifSvc);
    const res = await paySvc.markOrderFailed(
      { razorpayOrderId: 'order_fail_1', reason: 'Bank declined' },
      { id: 'U_PAT_1', roleCode: RoleCode.PATIENT },
    );

    assert.strictEqual(res.status, 'FAILED');
    assert.strictEqual(order.status, 'FAILED');
    assert.strictEqual(apptState.paymentStatus, 'FAILED');
    assert.ok(apptState.slotLockExpiresAt.getTime() <= Date.now());
    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(notifications[0].title, 'Payment Failed');
  });

  it('3. TelemedicineService.joinSession generates ephemeral LiveKit JWT and enforces payment/ownership/window', async () => {
    const prevUrl = process.env.LIVEKIT_URL;
    const prevKey = process.env.LIVEKIT_API_KEY;
    const prevSecret = process.env.LIVEKIT_API_SECRET;
    process.env.LIVEKIT_URL = 'wss://livekit.example.medinexa.in';
    process.env.LIVEKIT_API_KEY = 'lk_key_synthetic_test';
    process.env.LIVEKIT_API_SECRET = 'lk_secret_synthetic_test_32_characters_long';

    const notifications: any[] = [];
    const now = Date.now();
    const sessionRow: any = {
      id: 'SES_LK_1',
      facilityId: 'FAC_1',
      patientId: 'PAT_1',
      doctorId: 'DOC_1',
      roomName: 'telemed-room-lk1',
      livekitRoomName: 'telemed-room-lk1',
      roomToken: null,
      status: 'SCHEDULED',
      windowStartsAt: new Date(now - 5 * 60_000),
      windowEndsAt: new Date(now + 45 * 60_000),
      patient: { id: 'PAT_1', userId: 'U_PAT_1', user: { firstName: 'Asha', lastName: 'Patel' } },
      doctor: { id: 'DOC_1', userId: 'U_DOC_1', user: { firstName: 'Rohan', lastName: 'Mehta' } },
      appointment: {
        id: 'APT_1',
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        consultationFeeMinor: 80000,
        invoices: [],
      },
    };

    const prisma: any = {
      telemedicineSession: {
        findUnique: async () => sessionRow,
        update: async ({ data }: any) => {
          Object.assign(sessionRow, data);
          return sessionRow;
        },
      },
      telemedicineParticipant: {
        create: async ({ data }: any) => data,
      },
    };
    const notifSvc: any = {
      createNotification: async (p: any) => {
        notifications.push(p);
        return p;
      },
    };

    try {
      const teleSvc = new TelemedicineService(prisma, notifSvc);

      // Patient joins -> gets signed LiveKit JWT (3 dot-separated segments) & notifies doctor
      const joined = await teleSvc.joinSession('SES_LK_1', { deviceInfo: 'Chrome' }, {
        id: 'U_PAT_1',
        roleCode: RoleCode.PATIENT,
        facilityId: 'FAC_1',
        firstName: 'Asha',
        lastName: 'Patel',
      });

      assert.strictEqual(joined.provider, 'LIVEKIT');
      assert.strictEqual(joined.livekitUrl, 'wss://livekit.example.medinexa.in');
      assert.strictEqual(joined.token?.split('.').length, 3);
      assert.strictEqual(sessionRow.roomToken, null);
      assert.strictEqual(notifications.length, 1);
      assert.strictEqual(notifications[0].userId, 'U_DOC_1');

      // Unauthorized patient from same facility must be blocked
      await assert.rejects(
        () =>
          teleSvc.joinSession('SES_LK_1', undefined, {
            id: 'U_PAT_INTRUDER',
            roleCode: RoleCode.PATIENT,
            facilityId: 'FAC_1',
          }),
        /not authorized/i,
      );

      // Unpaid appointment must be blocked
      sessionRow.appointment.paymentStatus = 'PENDING';
      await assert.rejects(
        () =>
          teleSvc.joinSession('SES_LK_1', undefined, {
            id: 'U_PAT_1',
            roleCode: RoleCode.PATIENT,
            facilityId: 'FAC_1',
          }),
        /payment must be verified/i,
      );
    } finally {
      if (prevUrl === undefined) delete process.env.LIVEKIT_URL;
      else process.env.LIVEKIT_URL = prevUrl;
      if (prevKey === undefined) delete process.env.LIVEKIT_API_KEY;
      else process.env.LIVEKIT_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.LIVEKIT_API_SECRET;
      else process.env.LIVEKIT_API_SECRET = prevSecret;
    }
  });

  it('4. Complete E2E journey: book -> Razorpay HMAC verify -> LiveKit join -> start -> Rx issue -> end', async () => {
    const prevDemo = process.env.DEMO_PAYMENT_MODE;
    const prevKey = process.env.RAZORPAY_KEY_ID;
    const prevSec = process.env.RAZORPAY_KEY_SECRET;
    const prevLkUrl = process.env.LIVEKIT_URL;
    const prevLkKey = process.env.LIVEKIT_API_KEY;
    const prevLkSec = process.env.LIVEKIT_API_SECRET;

    process.env.DEMO_PAYMENT_MODE = 'false';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_e2e_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_e2e_secret_12345';
    process.env.LIVEKIT_URL = 'wss://livekit.e2e.medinexa.in';
    process.env.LIVEKIT_API_KEY = 'lk_e2e_key';
    process.env.LIVEKIT_API_SECRET = 'lk_e2e_secret_32_characters_minimum';

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => ({
      ok: true,
      json: async () => ({ id: 'order_rzp_e2e_1', amount: 60000, currency: 'INR' }),
      text: async () => '',
    })) as any;

    const appts = new Map<string, any>();
    const orders = new Map<string, any>();
    const sessions = new Map<string, any>();
    const notifications: any[] = [];
    const prescriptions: any[] = [];
    let seq = 1;

    const doctorObj = {
      id: 'DOC_1',
      userId: 'U_DOC_1',
      facilityId: 'FAC_1',
      departmentId: 'DEPT_1',
      consultationFee: 600,
      user: { id: 'U_DOC_1', firstName: 'Rohan', lastName: 'Mehta' },
    };
    const patientObj = {
      id: 'PAT_1',
      userId: 'U_PAT_1',
      user: { id: 'U_PAT_1', firstName: 'Asha', lastName: 'Patel', phone: '9000000001' },
    };

    const prisma: any = {
      patientProfile: { findUnique: async () => patientObj, findFirst: async () => patientObj },
      doctorProfile: { findUnique: async () => doctorObj },
      facility: { findUnique: async () => ({ id: 'FAC_1', organizationId: 'ORG_1', name: 'MediNexa Hospital' }) },
      taxConfiguration: { findFirst: async () => null },
      appointment: {
        findUnique: async ({ where }: any) => {
          const a = appts.get(where.id);
          return a ? { ...a, doctor: doctorObj, patient: patientObj, telemedicineSession: sessions.get(a.telemedicineSessionId) || null } : null;
        },
        findFirst: async () => null,
        create: async ({ data }: any) => {
          const row = { id: `APT_E2E_${seq++}`, ...data };
          appts.set(row.id, row);
          return row;
        },
        update: async ({ where, data }: any) => {
          const row = { ...appts.get(where.id), ...data };
          appts.set(where.id, row);
          return { ...row, doctor: doctorObj, patient: patientObj, telemedicineSession: null };
        },
      },
      paymentOrder: {
        create: async ({ data }: any) => {
          orders.set(data.providerOrderId, data);
          return data;
        },
        findUnique: async ({ where }: any) => orders.get(where.providerOrderId) || null,
        updateMany: async ({ where, data }: any) => {
          const o = orders.get(where.providerOrderId);
          if (!o) return { count: 0 };
          orders.set(where.providerOrderId, { ...o, ...data });
          return { count: 1 };
        },
      },
      billingInvoice: { findUnique: async () => null, create: async ({ data }: any) => ({ id: 'INV_1', ...data }) },
      billingLineItem: { create: async ({ data }: any) => data },
      paymentTransaction: { findFirst: async () => null, create: async ({ data }: any) => ({ id: 'TXN_1', ...data }) },
      invoice: { create: async ({ data }: any) => data },
      telemedicineSession: {
        create: async ({ data }: any) => {
          const s = { id: 'SES_E2E_1', ...data, windowStartsAt: new Date(Date.now() - 300_000), windowEndsAt: new Date(Date.now() + 1_800_000) };
          sessions.set(s.id, s);
          const a = appts.get(data.appointmentId);
          if (a) a.telemedicineSessionId = s.id;
          return s;
        },
        findUnique: async ({ where }: any) => {
          const s = sessions.get(where.id);
          if (!s) return null;
          return { ...s, doctor: doctorObj, patient: patientObj, appointment: { ...appts.get(s.appointmentId), invoices: [{ paymentStatus: 'PAID' }] } };
        },
        update: async ({ where, data }: any) => {
          const s = { ...sessions.get(where.id), ...data };
          sessions.set(where.id, s);
          return { ...s, doctor: doctorObj, patient: patientObj, appointment: appts.get(s.appointmentId) };
        },
      },
      telemedicineParticipant: { create: async ({ data }: any) => data },
      clinicalEncounter: { findFirst: async () => ({ id: 'ENC_1', patientId: 'PAT_1' }) },
      medication: { findFirst: async () => ({ id: 'MED_1', name: 'Paracetamol 500mg' }) },
      prescription: {
        create: async ({ data }: any) => {
          const rx = { id: 'RX_1', ...data };
          prescriptions.push(rx);
          return rx;
        },
      },
      auditEvent: { create: async ({ data }: any) => data, findFirst: async () => null },
      notification: { findFirst: async () => null },
      $transaction: async (fn: any) => fn(prisma),
    };

    const notifSvc: any = {
      createNotification: async (n: any) => {
        notifications.push(n);
        return n;
      },
    };

    try {
      const apptSvc = new AppointmentService(prisma);
      const paySvc = new PaymentService(prisma, notifSvc);
      const teleSvc = new TelemedicineService(prisma, notifSvc);

      const patUser = { id: 'U_PAT_1', roleCode: RoleCode.PATIENT, facilityId: 'FAC_1', firstName: 'Asha', lastName: 'Patel' };
      const docUser = { id: 'U_DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1', doctorProfile: { id: 'DOC_1' }, firstName: 'Rohan', lastName: 'Mehta' };

      // 1. Patient books VIDEO appointment -> PENDING_PAYMENT
      const booked = await apptSvc.bookAppointment(
        {
          patientId: 'PAT_1',
          doctorId: 'DOC_1',
          facilityId: 'FAC_1',
          departmentId: 'DEPT_1',
          appointmentDate: '2026-12-20',
          startTime: '11:00',
          endTime: '11:30',
          type: AppointmentType.VIDEO,
          reason: 'Persistent cough',
        },
        patUser,
      );
      assert.strictEqual(booked.status, 'PENDING_PAYMENT');

      // 2. Razorpay TEST order & HMAC signature verification -> CONFIRMED + LiveKit session
      const order = await paySvc.createOrder(
        { amount: 600, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1', entityId: booked.id },
        patUser,
      );
      const sig = crypto.createHmac('sha256', 'rzp_test_e2e_secret_12345').update(`${order.orderId}|pay_rzp_e2e_1`).digest('hex');
      const verified = await paySvc.verifyPayment(
        { razorpayOrderId: order.orderId, razorpayPaymentId: 'pay_rzp_e2e_1', razorpaySignature: sig, patientId: 'PAT_1', facilityId: 'FAC_1', context: 'CONSULTATION', amount: 600, entityId: booked.id },
        patUser,
      );
      assert.strictEqual(verified.appointmentStatus, 'CONFIRMED');
      assert.strictEqual(verified.telemedicineSessionId, 'SES_E2E_1');
      assert.strictEqual(sessions.get('SES_E2E_1').videoProvider, 'LIVEKIT');

      // 3. Doctor & Patient join LiveKit room with ephemeral tokens
      const docJoin = await teleSvc.joinSession('SES_E2E_1', undefined, docUser);
      const patJoin = await teleSvc.joinSession('SES_E2E_1', undefined, patUser);
      assert.strictEqual(docJoin.provider, 'LIVEKIT');
      assert.strictEqual(patJoin.provider, 'LIVEKIT');
      assert.ok(docJoin.token && patJoin.token);

      // 4. Doctor starts consultation -> Patient blocked from Rx -> Doctor issues Rx -> Doctor ends consultation
      await teleSvc.startSession('SES_E2E_1', docUser);
      await assert.rejects(
        () => teleSvc.issuePrescription('SES_E2E_1', { medications: [{ name: 'Paracetamol', dosage: '500mg', frequency: '1-0-1', duration: '3d' }] }, patUser),
        /Only an authorized doctor/i,
      );
      const rxRes = await teleSvc.issuePrescription('SES_E2E_1', { medications: [{ name: 'Paracetamol', dosage: '500mg', frequency: '1-0-1', duration: '3d' }] }, docUser);
      assert.strictEqual(rxRes.success, true);
      assert.strictEqual(prescriptions.length, 1);

      const ended = await teleSvc.endSession('SES_E2E_1', { notes: 'Resolved' }, docUser);
      assert.strictEqual(ended.status, 'COMPLETED');
      assert.strictEqual(appts.get(booked.id).status, 'COMPLETED');
      assert.strictEqual(appts.get(booked.id).paymentStatus, 'PAID');
      assert.ok(notifications.some((n) => n.title === 'Digital Prescription Available' && n.userId === 'U_PAT_1'));
    } finally {
      globalThis.fetch = origFetch;
      if (prevDemo === undefined) delete process.env.DEMO_PAYMENT_MODE; else process.env.DEMO_PAYMENT_MODE = prevDemo;
      if (prevKey === undefined) delete process.env.RAZORPAY_KEY_ID; else process.env.RAZORPAY_KEY_ID = prevKey;
      if (prevSec === undefined) delete process.env.RAZORPAY_KEY_SECRET; else process.env.RAZORPAY_KEY_SECRET = prevSec;
      if (prevLkUrl === undefined) delete process.env.LIVEKIT_URL; else process.env.LIVEKIT_URL = prevLkUrl;
      if (prevLkKey === undefined) delete process.env.LIVEKIT_API_KEY; else process.env.LIVEKIT_API_KEY = prevLkKey;
      if (prevLkSec === undefined) delete process.env.LIVEKIT_API_SECRET; else process.env.LIVEKIT_API_SECRET = prevLkSec;
    }
  });
});
