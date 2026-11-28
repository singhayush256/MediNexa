import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';
import jwt from 'jsonwebtoken';

import { PaymentService } from '../dist/payments/payment.service.js';
import { TelemedicineService } from '../dist/telemedicine/telemedicine.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { ClinicalEventBusService } from '../dist/common/events/clinical-event-bus.service.js';
import { AppointmentStatus, PaymentStatus, SessionStatus } from '@prisma/client';

function createTelemedicinePaymentHarness() {
  let seq = 1;
  const nextId = (p: string) => `${p}_${seq++}`;

  const facilities = new Map<string, any>([
    ['FAC_1', { id: 'FAC_1', name: 'MediNexa General Hospital', code: 'MNX-A' }],
  ]);
  const patients = new Map<string, any>([
    [
      'PAT_1',
      {
        id: 'PAT_1',
        userId: 'USR_PAT_1',
        user: { id: 'USR_PAT_1', firstName: 'Ayush', lastName: 'Singh', email: 'ayush@patient.medinexa.health' },
      },
    ],
    [
      'PAT_2',
      {
        id: 'PAT_2',
        userId: 'USR_PAT_2',
        user: { id: 'USR_PAT_2', firstName: 'Rohan', lastName: 'Verma', email: 'rohan@patient.medinexa.health' },
      },
    ],
  ]);
  const doctors = new Map<string, any>([
    [
      'DOC_1',
      {
        id: 'DOC_1',
        userId: 'USR_DOC_1',
        facilityId: 'FAC_1',
        user: { id: 'USR_DOC_1', firstName: 'Rajesh', lastName: 'Singh', email: 'dr.rajesh@medinexa.com' },
      },
    ],
  ]);
  const appointments = new Map<string, any>([
    [
      'APT_1',
      {
        id: 'APT_1',
        appointmentNumber: 'APT-TELE-001',
        patientId: 'PAT_1',
        doctorId: 'DOC_1',
        facilityId: 'FAC_1',
        type: 'TELEMEDICINE',
        status: AppointmentStatus.REQUESTED,
        appointmentDate: new Date('2026-12-01T10:00:00Z'),
        startTime: '10:00',
        endTime: '10:30',
        reason: 'Video cardiac follow-up',
      },
    ],
  ]);
  const invoices = new Map<string, any>();
  const billingInvoices = new Map<string, any>();
  const billingLineItems = new Map<string, any>();
  const paymentTransactions = new Map<string, any>();
  const telemedicineSessions = new Map<string, any>();
  const notifications = new Map<string, any>();

  const hydrateAppointment = (a: any) => ({
    ...a,
    patient: patients.get(a.patientId),
    doctor: doctors.get(a.doctorId),
    facility: facilities.get(a.facilityId),
    invoices: [...invoices.values()].filter((inv) => inv.appointmentId === a.id),
    telemedicineSession: [...telemedicineSessions.values()].find((s) => s.appointmentId === a.id) || null,
  });

  const hydrateSession = (s: any) => ({
    ...s,
    patient: patients.get(s.patientId),
    doctor: doctors.get(s.doctorId),
    facility: facilities.get(s.facilityId),
    appointment: s.appointmentId ? hydrateAppointment(appointments.get(s.appointmentId)) : null,
  });

  const prisma: any = {
    facility: {
      findUnique: async ({ where }: any) => facilities.get(where.id) || null,
      findFirst: async () => [...facilities.values()][0] || null,
    },
    patientProfile: {
      findUnique: async ({ where }: any) => patients.get(where.id) || null,
      findFirst: async () => [...patients.values()][0] || null,
    },
    appointment: {
      findUnique: async ({ where }: any) => {
        const a = appointments.get(where.id);
        return a ? hydrateAppointment(a) : null;
      },
      update: async ({ where, data }: any) => {
        const a = appointments.get(where.id);
        if (!a) return null;
        Object.assign(a, data);
        return hydrateAppointment(a);
      },
    },
    invoice: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('INV'), ...data, updatedAt: new Date() };
        invoices.set(rec.id, rec);
        return rec;
      },
    },
    billingInvoice: {
      findUnique: async ({ where }: any) => billingInvoices.get(where.id) || null,
      create: async ({ data }: any) => {
        const rec = { id: nextId('BINV'), ...data, createdAt: new Date() };
        billingInvoices.set(rec.id, rec);
        return rec;
      },
    },
    billingLineItem: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('BLI'), ...data };
        billingLineItems.set(rec.id, rec);
        return rec;
      },
    },
    paymentTransaction: {
      findFirst: async ({ where }: any) => {
        const found = [...paymentTransactions.values()].find(
          (t) => t.transactionReference === where.transactionReference,
        );
        if (!found) return null;
        return { ...found, invoice: billingInvoices.get(found.invoiceId) || null };
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('TXN'), ...data, createdAt: new Date() };
        paymentTransactions.set(rec.id, rec);
        return rec;
      },
    },
    telemedicineSession: {
      findUnique: async ({ where }: any) => {
        const s = telemedicineSessions.get(where.id);
        return s ? hydrateSession(s) : null;
      },
      findMany: async ({ where }: any) => {
        return [...telemedicineSessions.values()]
          .filter((s) => (!where?.doctorId || s.doctorId === where.doctorId) && (!where?.patientId || s.patientId === where.patientId))
          .map(hydrateSession);
      },
      create: async ({ data }: any) => {
        const rec = { id: nextId('TELE'), createdAt: new Date(), ...data };
        telemedicineSessions.set(rec.id, rec);
        return hydrateSession(rec);
      },
      update: async ({ where, data }: any) => {
        const s = telemedicineSessions.get(where.id);
        if (!s) return null;
        Object.assign(s, data);
        return hydrateSession(s);
      },
    },
    notification: {
      findFirst: async ({ where }: any) => {
        return (
          [...notifications.values()].find(
            (n) =>
              n.userId === where.userId &&
              n.entityType === where.entityType &&
              n.entityId === where.entityId &&
              n.title === where.title,
          ) || null
        );
      },
    },
    $transaction: async (fn: any) => fn(prisma),
  };

  const eventBus = new ClinicalEventBusService();
  const emittedEvents: any[] = [];
  eventBus.subscribe((ev) => emittedEvents.push(ev));

  const notificationService: any = {
    createNotification: async (dto: any) => {
      const rec = { id: nextId('NOTIF'), ...dto, isRead: false, createdAt: new Date() };
      notifications.set(rec.id, rec);
      eventBus.emit('notification.created', rec);
      return rec;
    },
  };

  const paymentService = new PaymentService(prisma, notificationService, eventBus);
  const telemedicineService = new TelemedicineService(prisma, notificationService, eventBus);
  const bedGateway = new BedGateway(eventBus, prisma);

  return {
    prisma,
    paymentService,
    telemedicineService,
    bedGateway,
    appointments,
    invoices,
    billingInvoices,
    telemedicineSessions,
    notifications,
    emittedEvents,
  };
}

describe('Telemedicine Payment Sync & Two-Way WebRTC Signaling Suite', () => {
  let ctx: ReturnType<typeof createTelemedicinePaymentHarness>;
  const patientUser = { id: 'USR_PAT_1', roleCode: 'PATIENT', patientProfile: { id: 'PAT_1' } };
  const doctorUser = { id: 'USR_DOC_1', roleCode: 'DOCTOR', facilityId: 'FAC_1', doctorProfile: { id: 'DOC_1' } };
  const unrelatedUser = { id: 'USR_OTHER', roleCode: 'PATIENT', patientProfile: { id: 'PAT_2' } };

  beforeEach(() => {
    ctx = createTelemedicinePaymentHarness();
  });

  it('1. Verifies consultation payment, updates appointment CONFIRMED, provisions TelemedicineSession, and notifies doctor', async () => {
    const order = await ctx.paymentService.createOrder(
      {
        amount: 800,
        context: 'CONSULTATION',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        entityId: 'APT_1',
      },
      patientUser,
    );

    const result: any = await ctx.paymentService.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        razorpayPaymentId: 'DEMO_TXN_TELE_001',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        context: 'CONSULTATION',
        amount: 800,
        entityId: 'APT_1',
        paymentMethod: 'UPI',
      },
      patientUser,
    );

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.paymentStatus, 'PAID');
    assert.strictEqual(result.appointmentId, 'APT_1');
    assert.ok(result.telemedicineSessionId, 'TelemedicineSession should be auto-provisioned');

    const appt = ctx.appointments.get('APT_1');
    assert.strictEqual(appt.status, AppointmentStatus.CONFIRMED);

    const invs = [...ctx.invoices.values()].filter((i) => i.appointmentId === 'APT_1');
    assert.strictEqual(invs.length, 1);
    assert.strictEqual(invs[0].paymentStatus, PaymentStatus.PAID);

    const docNotifs = [...ctx.notifications.values()].filter(
      (n) => n.userId === 'USR_DOC_1' && n.title === 'Consultation Payment Received',
    );
    assert.strictEqual(docNotifs.length, 1, 'Doctor must receive Consultation Payment Received notification');
    assert.ok(docNotifs[0].message.includes('APT-TELE-001'));
    assert.ok(docNotifs[0].message.includes('Payment Completed'));

    assert.ok(
      ctx.emittedEvents.some((e) => e.type === 'appointment.updated' && e.payload.paymentStatus === 'PAID'),
      'Real-time appointment.updated event must be emitted',
    );
  });

  it('2. Duplicate payment verification/webhook replay is idempotent and does not duplicate notifications', async () => {
    const order = await ctx.paymentService.createOrder(
      { amount: 800, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1', entityId: 'APT_1' },
      patientUser,
    );

    await ctx.paymentService.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        razorpayPaymentId: 'DEMO_TXN_REPLAY_1',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        context: 'CONSULTATION',
        amount: 800,
        entityId: 'APT_1',
      },
      patientUser,
    );

    const replay: any = await ctx.paymentService.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        razorpayPaymentId: 'DEMO_TXN_REPLAY_1',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        context: 'CONSULTATION',
        amount: 800,
        entityId: 'APT_1',
      },
      patientUser,
    );

    assert.strictEqual(replay.status, 'PAID');
    const docNotifs = [...ctx.notifications.values()].filter(
      (n) => n.userId === 'USR_DOC_1' && n.title === 'Consultation Payment Received',
    );
    assert.strictEqual(docNotifs.length, 1, 'Replay must not create duplicate doctor notifications');
  });

  it('3. Failed payment never confirms appointment or notifies doctor', async () => {
    const order = await ctx.paymentService.createOrder(
      { amount: 800, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1', entityId: 'APT_1' },
      patientUser,
    );

    const res: any = await ctx.paymentService.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        patientId: 'PAT_1',
        context: 'CONSULTATION',
        amount: 800,
        entityId: 'APT_1',
        simulationState: 'FAILED',
      },
      patientUser,
    );

    assert.strictEqual(res.success, false);
    assert.strictEqual(res.status, 'FAILED');
    assert.strictEqual(ctx.appointments.get('APT_1').status, AppointmentStatus.REQUESTED);
    assert.strictEqual(ctx.notifications.size, 0);
  });

  it('4. Consultation start -> end preserves PAID paymentStatus after completion', async () => {
    const order = await ctx.paymentService.createOrder(
      { amount: 800, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1', entityId: 'APT_1' },
      patientUser,
    );
    const payRes: any = await ctx.paymentService.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        razorpayPaymentId: 'DEMO_TXN_LIFE_1',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        context: 'CONSULTATION',
        amount: 800,
        entityId: 'APT_1',
      },
      patientUser,
    );

    const sessionId = payRes.telemedicineSessionId;
    const started = await ctx.telemedicineService.startSession(sessionId, doctorUser);
    assert.strictEqual(started.status, SessionStatus.LIVE);
    assert.strictEqual(ctx.appointments.get('APT_1').status, AppointmentStatus.IN_PROGRESS);

    const ended = await ctx.telemedicineService.endSession(sessionId, { notes: 'Completed call' }, doctorUser);
    assert.strictEqual(ended.status, SessionStatus.COMPLETED);
    assert.ok(ended.endTime);
    assert.ok(ended.durationMinutes! >= 1);
    assert.strictEqual(ctx.appointments.get('APT_1').status, AppointmentStatus.COMPLETED);

    const docSessions = await ctx.telemedicineService.getMySessions(doctorUser);
    assert.strictEqual(docSessions.length, 1);
    assert.strictEqual(docSessions[0].appointment.invoices[0].paymentStatus, PaymentStatus.PAID);
  });

  it('5. Authenticated BedGateway signaling handles Patient-first join order and blocks unauthorized users', async () => {
    const createdSession = await ctx.prisma.telemedicineSession.create({
      data: {
        appointmentId: 'APT_1',
        facilityId: 'FAC_1',
        patientId: 'PAT_1',
        doctorId: 'DOC_1',
        roomName: 'telemed-room-auth',
        status: SessionStatus.SCHEDULED,
      },
    });
    const sid = createdSession.id;

    const secret = process.env.JWT_SECRET || 'medinexa-dev-jwt-secret-key-change-in-production-day2';
    const patToken = jwt.sign({ sub: 'USR_PAT_1', roleCode: 'PATIENT', facilityId: 'FAC_1' }, secret);
    const docToken = jwt.sign({ sub: 'USR_DOC_1', roleCode: 'DOCTOR', facilityId: 'FAC_1' }, secret);
    const otherToken = jwt.sign({ sub: 'USR_OTHER', roleCode: 'PATIENT', facilityId: 'FAC_1' }, secret);

    const roomSockets = new Map<string, any[]>();
    const emitted: Array<{ target: string; event: string; payload: any }> = [];

    const makeSocket = (id: string, token: string): any => {
      const sock: any = {
        id,
        handshake: { auth: { token }, headers: {} },
        join: (room: string) => {
          const list = roomSockets.get(room) || [];
          if (!list.includes(sock)) list.push(sock);
          roomSockets.set(room, list);
        },
        leave: (room: string) => {
          const list = (roomSockets.get(room) || []).filter((s) => s.id !== id);
          roomSockets.set(room, list);
        },
        emit: (event: string, payload: any) => emitted.push({ target: id, event, payload }),
        to: (room: string) => ({
          emit: (event: string, payload: any) => emitted.push({ target: `room:${room}`, event, payload }),
        }),
      };
      return sock;
    };

    ctx.bedGateway.server = {
      in: (room: string) => ({
        fetchSockets: async () => roomSockets.get(room) || [],
      }),
    } as any;

    const otherSock = makeSocket('sock-other', otherToken);
    await ctx.bedGateway.handleTelemedJoin(otherSock, { sessionId: sid });
    assert.ok(emitted.some((e) => e.target === 'sock-other' && e.event === 'telemed:error'));

    // Patient joins FIRST
    const patSock = makeSocket('sock-pat', patToken);
    await ctx.bedGateway.handleTelemedJoin(patSock, { sessionId: sid });

    // Doctor joins SECOND — must receive telemed:room-peers containing Patient so Doctor initiates offer
    const docSock = makeSocket('sock-doc', docToken);
    await ctx.bedGateway.handleTelemedJoin(docSock, { sessionId: sid });

    const docRoomPeers = emitted.find((e) => e.target === 'sock-doc' && e.event === 'telemed:room-peers');
    assert.ok(docRoomPeers, 'Doctor must receive telemed:room-peers when Patient joined first');
    assert.strictEqual(docRoomPeers!.payload.peers.length, 1);
    assert.strictEqual(docRoomPeers!.payload.peers[0].userId, 'USR_PAT_1');

    // Relay media-state & call-ended
    ctx.bedGateway.handleTelemedMediaState(docSock, { sessionId: sid, isMicOn: false, isCamOn: true });
    assert.ok(
      emitted.some((e) => e.target === `room:telemed_${sid}` && e.event === 'telemed:media-state' && e.payload.isMicOn === false),
    );
  });

  it('6. TelemedicineService.getIceServers reads TURN from env without hardcoding credentials', () => {
    const prevUrl = process.env.WEBRTC_TURN_URL;
    try {
      delete process.env.WEBRTC_TURN_URL;
      const stunOnly = ctx.telemedicineService.getIceServers();
      assert.strictEqual(stunOnly.turnConfigured, false);
      assert.ok(stunOnly.iceServers.length >= 2);

      process.env.WEBRTC_TURN_URL = 'turn:turn.medinexa.example:3478';
      const withTurn = ctx.telemedicineService.getIceServers();
      assert.strictEqual(withTurn.turnConfigured, true);
      assert.ok(withTurn.iceServers.some((s) => s.urls === 'turn:turn.medinexa.example:3478'));
    } finally {
      if (prevUrl) process.env.WEBRTC_TURN_URL = prevUrl;
      else delete process.env.WEBRTC_TURN_URL;
    }
  });
});
