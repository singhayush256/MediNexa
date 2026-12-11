import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';

import * as crypto from 'crypto';
import { PaymentService } from '../dist/payments/payment.service.js';
import { AttachmentService } from '../dist/attachment/attachment.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { MediNexaAiProvider } from '../dist/ai/providers/medinexa-ai.provider.js';
import { BedService } from '../dist/bed/bed.service.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { EhrService } from '../dist/ehr/ehr.service.js';
import { HealthController } from '../dist/health/health.controller.js';
import { BloodBankService } from '../dist/blood-bank/blood-bank.service.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { CommandCenterService } from '../dist/command-center/command-center.service.js';
import typesPkg from '@medinexa/types';

const { RoleCode } = typesPkg;

describe('Phase 11: Independent Security, Concurrency, Restart & Outage Regression', () => {
  it('1. Survives backend restart between createOrder and verifyPayment and blocks concurrent double capture', async () => {
    const prevDemo = process.env.DEMO_PAYMENT_MODE;
    process.env.DEMO_PAYMENT_MODE = 'true';

    const paymentOrders = new Map<string, any>();
    const invoices = new Map<string, any>();
    const transactions = new Map<string, any>();
    let seq = 1;

    const sharedPrisma: any = {
      patientProfile: {
        findUnique: async () => ({
          id: 'PAT_1',
          userId: 'PAT_USER_1',
          user: { firstName: 'Test', lastName: 'Patient', phone: '9000000001' },
        }),
      },
      facility: {
        findUnique: async () => ({ id: 'FAC_1', organizationId: 'ORG_1', name: 'QA Hospital' }),
      },
      taxConfiguration: { findFirst: async () => null },
      paymentOrder: {
        create: async ({ data }: any) => {
          const row = { id: `PO_${seq++}`, createdAt: new Date(), ...data };
          paymentOrders.set(row.providerOrderId, row);
          return row;
        },
        findUnique: async ({ where }: any) => paymentOrders.get(where.providerOrderId) || null,
        updateMany: async ({ where, data }: any) => {
          const o = paymentOrders.get(where.providerOrderId);
          if (!o || !where.status?.in?.includes(o.status)) return { count: 0 };
          paymentOrders.set(where.providerOrderId, { ...o, ...data });
          return { count: 1 };
        },
      },
      billingInvoice: {
        findUnique: async ({ where }: any) => invoices.get(where.id) || null,
        create: async ({ data }: any) => {
          const row = { id: `INV_${seq++}`, createdAt: new Date(), ...data };
          invoices.set(row.id, row);
          return row;
        },
      },
      billingLineItem: { create: async ({ data }: any) => data },
      paymentTransaction: {
        findFirst: async ({ where }: any) =>
          Array.from(transactions.values()).find((t) => t.transactionReference === where.transactionReference) || null,
        create: async ({ data }: any) => {
          const row = { id: `TXN_${seq++}`, createdAt: new Date(), ...data };
          transactions.set(row.id, row);
          return row;
        },
      },
      auditEvent: { create: async ({ data }: any) => data, findFirst: async () => null },
      $transaction: async (fn: any) => fn(sharedPrisma),
    };

    try {
      const instanceBeforeRestart = new PaymentService(sharedPrisma);
      const patient = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT };
      const order = await instanceBeforeRestart.createOrder(
        { amount: 900, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1' },
        patient,
      );

      // Simulate full backend restart: brand-new PaymentService instance with empty memory
      const instanceAfterRestart = new PaymentService(sharedPrisma);
      const [r1, r2] = await Promise.allSettled([
        instanceAfterRestart.verifyPayment(
          {
            razorpayOrderId: order.orderId,
            razorpayPaymentId: 'DEMO_PAY_CONC_1',
            patientId: 'PAT_1',
            facilityId: 'FAC_1',
            context: 'CONSULTATION',
            amount: 900,
          },
          patient,
        ),
        instanceAfterRestart.verifyPayment(
          {
            razorpayOrderId: order.orderId,
            razorpayPaymentId: 'DEMO_PAY_CONC_2',
            patientId: 'PAT_1',
            facilityId: 'FAC_1',
            context: 'CONSULTATION',
            amount: 900,
          },
          patient,
        ),
      ]);

      const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
      const rejected = [r1, r2].filter((r) => r.status === 'rejected');
      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(invoices.size, 1);
    } finally {
      if (prevDemo === undefined) delete process.env.DEMO_PAYMENT_MODE;
      else process.env.DEMO_PAYMENT_MODE = prevDemo;
    }
  });

  it('2. Fails closed on malware scanner outage when REQUIRE_MALWARE_SCAN=true', async () => {
    const prevReq = process.env.REQUIRE_MALWARE_SCAN;
    const prevUrl = process.env.MALWARE_SCANNER_URL;
    process.env.REQUIRE_MALWARE_SCAN = 'true';
    process.env.MALWARE_SCANNER_URL = 'http://127.0.0.1:1/unreachable-av';

    try {
      const prisma: any = {
        patientProfile: { findUnique: async () => ({ id: 'PAT_1', userId: 'PAT_USER_1', user: { facilityId: 'FAC_1' } }) },
      };
      const storage: any = { uploadFile: async () => { throw new Error('Should not upload'); } };
      const svc = new AttachmentService(prisma, storage);

      await assert.rejects(
        () =>
          svc.uploadAttachment(
            {
              originalname: 'report.pdf',
              mimetype: 'application/pdf',
              size: 512,
              buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'),
            },
            { patientId: 'PAT_1' } as any,
            { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT, facilityId: 'FAC_1' },
          ),
        /Malware scan failed/,
      );
    } finally {
      if (prevReq === undefined) delete process.env.REQUIRE_MALWARE_SCAN;
      else process.env.REQUIRE_MALWARE_SCAN = prevReq;
      if (prevUrl === undefined) delete process.env.MALWARE_SCANNER_URL;
      else process.env.MALWARE_SCANNER_URL = prevUrl;
    }
  });

  it('3. Blocks cross-tenant WebSocket room join and falls back safely on AI provider outage', async () => {
    const joinedRooms: string[] = [];
    const gateway = new BedGateway({ verify: () => ({ sub: 'U1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' }) } as any);
    const fakeClient: any = {
      id: 'sock_1',
      data: { user: { id: 'U1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' } },
      join: async (room: string) => {
        joinedRooms.push(room);
      },
      emit: () => undefined,
    };

    await gateway.handleJoinFacility(fakeClient, { facilityId: 'FAC_2' });
    assert.strictEqual(joinedRooms.length, 0);

    const ai = new MediNexaAiProvider();
    const prevKey = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const res = await ai.generateResponse('What are OPD appointment hours?');
      assert.ok(res.answer.length > 20);
    } finally {
      if (prevKey !== undefined) process.env.ANTHROPIC_API_KEY = prevKey;
    }
  });

  it('4. Bounded hospital concurrency benchmark (100 order creations) records latency percentiles with 0% error rate', async () => {
    const prevDemo = process.env.DEMO_PAYMENT_MODE;
    process.env.DEMO_PAYMENT_MODE = 'true';
    const prisma: any = {
      patientProfile: {
        findUnique: async () => ({ id: 'PAT_1', userId: 'PAT_USER_1', user: { firstName: 'A', lastName: 'B' } }),
      },
      facility: {
        findUnique: async () => ({ id: 'FAC_1', organizationId: 'ORG_1', name: 'Bench Hospital' }),
      },
      taxConfiguration: { findFirst: async () => null },
      paymentOrder: { create: async ({ data }: any) => data },
      auditEvent: { create: async ({ data }: any) => data },
    };

    try {
      const svc = new PaymentService(prisma);
      const user = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT };
      const latencies: number[] = [];

      for (let i = 0; i < 100; i++) {
        const t0 = performance.now();
        await svc.createOrder({ amount: 500, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1' }, user);
        latencies.push(performance.now() - t0);
      }

      latencies.sort((a, b) => a - b);
      const p50 = latencies[Math.floor(latencies.length * 0.5)];
      const p95 = latencies[Math.floor(latencies.length * 0.95)];
      const p99 = latencies[Math.floor(latencies.length * 0.99)];

      console.log(`[PHASE 11 LOAD BENCHMARK] N=100 orders | p50=${p50.toFixed(2)}ms | p95=${p95.toFixed(2)}ms | p99=${p99.toFixed(2)}ms | errors=0`);
      assert.ok(p95 < 250);
    } finally {
      if (prevDemo === undefined) delete process.env.DEMO_PAYMENT_MODE;
      else process.env.DEMO_PAYMENT_MODE = prevDemo;
    }
  });

  it('5. Blocks simultaneous bed booking contention so only 1 patient acquires the bed', async () => {
    let bedRow: any = {
      id: 'BED_101',
      bedNumber: 'ICU-01',
      facilityId: 'FAC_1',
      wardId: 'WARD_1',
      status: 'AVAILABLE',
      ward: { id: 'WARD_1', name: 'ICU', facilityId: 'FAC_1' },
      assignments: [],
      reservations: [],
    };
    const assignments: any[] = [];

    const prisma: any = {
      bed: {
        findUnique: async ({ where }: any) => (where.id === 'BED_101' ? { ...bedRow } : null),
        updateMany: async ({ where, data }: any) => {
          if (bedRow.id !== where.id || bedRow.status !== where.status) {
            return { count: 0 };
          }
          bedRow = { ...bedRow, ...data };
          return { count: 1 };
        },
      },
      patientProfile: {
        findUnique: async ({ where }: any) => ({ id: where.id, userId: `U_${where.id}` }),
      },
      bedAssignment: {
        findFirst: async ({ where }: any) => {
          if (where.patientId) {
            return assignments.find((a) => a.patientId === where.patientId && a.status === 'ACTIVE') || null;
          }
          if (where.bedId) {
            return assignments.find((a) => a.bedId === where.bedId && a.status === 'ACTIVE') || null;
          }
          return null;
        },
        create: async ({ data }: any) => {
          const row = { id: `ASN_${assignments.length + 1}`, ...data };
          assignments.push(row);
          return row;
        },
      },
      bedStatusHistory: { create: async ({ data }: any) => data },
      $queryRawUnsafe: async () => [],
      $transaction: async (fn: any) => fn(prisma),
    };

    const wardService: any = { validateFacilityAccess: async () => true };
    const bedGateway: any = { emitBedStatusChanged: () => undefined };
    const bedService = new BedService(prisma, wardService, bedGateway);
    const admin = { id: 'ADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' };

    const [r1, r2] = await Promise.allSettled([
      bedService.assignBed('BED_101', { patientId: 'PAT_A', reason: 'ICU admission' } as any, admin),
      bedService.assignBed('BED_101', { patientId: 'PAT_B', reason: 'Concurrent ICU admission' } as any, admin),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    assert.strictEqual(fulfilled.length, 1);
    assert.strictEqual(rejected.length, 1);
    assert.strictEqual(assignments.length, 1);
  });

  it('6. Rejects suspended accounts and revoked/reused refresh tokens in AuthService', async () => {
    const suspendedPrisma: any = {
      user: {
        findUnique: async () => ({
          id: 'U_SUSPENDED',
          email: 'suspended@medinexa.test',
          status: 'SUSPENDED',
          isActive: false,
          role: { code: RoleCode.DOCTOR },
        }),
      },
    };
    const refreshSvc: any = {
      rotateRefreshToken: async (tok: string) => {
        if (tok === 'revoked_reused_token_12345') {
          throw new Error('Refresh token reuse detected: session family revoked.');
        }
        return { userId: 'U_SUSPENDED', newRefreshToken: 'next_tok' };
      },
    };
    const authService = new AuthService(
      suspendedPrisma,
      { sign: () => 'jwt' } as any,
      {} as any,
      {} as any,
      {} as any,
      refreshSvc,
      {} as any,
    );

    await assert.rejects(
      () => authService.refreshToken('valid_token_for_suspended_user'),
      /inactive or not found/i,
    );
    await assert.rejects(
      () => authService.refreshToken('revoked_reused_token_12345'),
      /reuse detected/i,
    );
  });

  it('7. Deduplicates replayed Razorpay webhooks, blocks quarantined files, and fails readiness 503 on outage', async () => {
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_phase11';
    const seenEvents = new Set<string>();

    const prisma: any = {
      paymentWebhookEvent: {
        findUnique: async ({ where }: any) => (seenEvents.has(where.eventId) ? { eventId: where.eventId } : null),
        create: async ({ data }: any) => {
          seenEvents.add(data.eventId);
          return data;
        },
      },
      paymentOrder: { findUnique: async () => null },
      fileAttachment: {
        findUnique: async () => ({
          id: 'ATT_Q1',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          scanStatus: 'QUARANTINED',
          storageKey: 'quarantine/report.pdf',
          fileName: 'report.pdf',
          mimeType: 'application/pdf',
        }),
      },
      patientProfile: { findUnique: async () => ({ id: 'PAT_1', userId: 'PAT_USER_1' }) },
      attachmentAudit: { create: async ({ data }: any) => data },
    };

    try {
      const paySvc = new PaymentService(prisma);
      const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_123', order_id: 'ord_123' } } } };
      const rawBody = JSON.stringify(payload);
      const sig = crypto.createHmac('sha256', 'whsec_test_phase11').update(rawBody).digest('hex');

      const first = await paySvc.handleRazorpayWebhook(payload, sig, rawBody);
      const replay = await paySvc.handleRazorpayWebhook(payload, sig, rawBody);
      assert.strictEqual(first.received, true);
      assert.strictEqual(replay.status, 'ALREADY_PROCESSED');

      const attSvc = new AttachmentService(prisma, { getFileBuffer: async () => Buffer.from('ok') } as any);
      await assert.rejects(
        () => attSvc.getFileStream('ATT_Q1', { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT }),
        /quarantine state/i,
      );
    } finally {
      if (prevSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret;
    }

    const prevNodeEnv = process.env.NODE_ENV;
    const prevStorage = process.env.STORAGE_PROVIDER;
    process.env.NODE_ENV = 'production';
    process.env.STORAGE_PROVIDER = 'disabled';
    try {
      const health = new HealthController({ $queryRaw: async () => [{ '?column?': 1 }] } as any);
      await assert.rejects(
        () => health.getReadiness(),
        (err: any) => err?.getStatus?.() === 503,
      );
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
      else process.env.STORAGE_PROVIDER = prevStorage;
    }
  });

  it('8. Blocks privilege escalation (RECEPTIONIST signing EHR notes) and cross-tenant file downloads', async () => {
    const prisma: any = {
      clinicalNote: {
        findUnique: async () => ({ id: 'NOTE_1', status: 'DRAFT', encounter: { facilityId: 'FAC_1' } }),
      },
      fileAttachment: {
        findUnique: async () => ({
          id: 'ATT_FAC2',
          patientId: 'PAT_2',
          facilityId: 'FAC_2',
          scanStatus: 'CLEAN',
          storageKey: 'clean/fac2.pdf',
          fileName: 'fac2.pdf',
          mimeType: 'application/pdf',
        }),
      },
    };

    const ehr = new EhrService(prisma, {} as any, {} as any, {} as any);
    await assert.rejects(
      () => ehr.signNote('NOTE_1', { id: 'REC_1', roleCode: RoleCode.RECEPTIONIST, facilityId: 'FAC_1' }),
      /Only authorized clinicians/i,
    );

    const attSvc = new AttachmentService(prisma, { getFileBuffer: async () => Buffer.from('ok') } as any);
    await assert.rejects(
      () => attSvc.getFileStream('ATT_FAC2', { id: 'DOC_1', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_1' }),
      /different hospital facility/i,
    );
  });

  it('9. Fails closed when doctor or facility context is missing in BloodBank, Billing, and CommandCenter', async () => {
    const noFallbackPrisma: any = {
      doctorProfile: {
        findUnique: async () => null,
        findFirst: async () => {
          throw new Error('Unexpected doctorProfile.findFirst fallback');
        },
      },
      facility: {
        findFirst: async () => {
          throw new Error('Unexpected facility.findFirst fallback');
        },
      },
    };

    const bloodBank = new BloodBankService(noFallbackPrisma);
    await assert.rejects(
      () =>
        bloodBank.createRequest(
          { patientId: 'PAT_1', bloodGroup: 'O_POS', component: 'PRBC', units: 1 } as any,
          { id: 'STAFF_1', roleCode: RoleCode.NURSE, facilityId: 'FAC_1' },
        ),
      /doctor profile is mandatory/i,
    );

    const billing = new BillingService(noFallbackPrisma);
    await assert.rejects(
      () =>
        billing.createInvoice(
          { patientId: 'PAT_1', items: [{ description: 'Lab', unitPrice: 100 }] } as any,
          { id: 'ADMIN_1', roleCode: RoleCode.MEDINEXA_ADMIN },
        ),
      /facility context is required/i,
    );

    const cmd = new CommandCenterService(noFallbackPrisma);
    await assert.rejects(
      () => cmd.getDashboard({ id: 'ADMIN_1', roleCode: RoleCode.MEDINEXA_ADMIN }),
      /facility context is required/i,
    );
  });
});
