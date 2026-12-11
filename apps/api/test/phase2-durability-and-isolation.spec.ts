import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';

import { PaymentService } from '../dist/payments/payment.service.js';
import { SubscriptionsService } from '../dist/subscriptions/subscriptions.service.js';
import { AbdmService } from '../dist/abdm/abdm.service.js';
import { RoleCode } from '@medinexa/types';

// @ts-ignore
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Phase 2 Durability, ML Security & Isolation Suite (AUD-007..010)', () => {
  it('AUD-007: PaymentService persists pendingOrders & webhook idempotency across server restarts', async () => {
    const auditEvents: any[] = [];
    const prisma: any = {
      facility: { findUnique: async () => ({ id: 'FAC_1', name: 'Hospital A' }), findFirst: async () => ({ id: 'FAC_1' }) },
      patientProfile: {
        findUnique: async () => ({ id: 'PAT_1', userId: 'USR_PAT_1', user: { firstName: 'A', lastName: 'B', email: 'a@b.com' } }),
      },
      auditEvent: {
        create: async ({ data }: any) => {
          const rec = { id: `AE_${auditEvents.length + 1}`, createdAt: new Date(), ...data };
          auditEvents.push(rec);
          return rec;
        },
        findFirst: async ({ where }: any) =>
          auditEvents.find((e) => e.action === where.action && e.resource === where.resource) || null,
      },
      paymentTransaction: {
        findFirst: async () => null,
        create: async ({ data }: any) => ({ id: 'TXN_1', ...data }),
      },
      billingInvoice: {
        findUnique: async () => null,
        create: async ({ data }: any) => ({ id: 'BINV_1', ...data }),
      },
      billingLineItem: { create: async ({ data }: any) => data },
      $transaction: async (fn: any) => fn(prisma),
    };

    const psInstance1 = new PaymentService(prisma);
    const order = await psInstance1.createOrder(
      { amount: 900, context: 'CONSULTATION', patientId: 'PAT_1', facilityId: 'FAC_1' },
      { id: 'USR_PAT_1', roleCode: RoleCode.PATIENT },
    );
    assert.ok(auditEvents.some((e) => e.action === 'PAYMENT_ORDER_CREATED' && e.resource === order.orderId));

    // Simulate server restart: new PaymentService instance (empty in-memory pendingOrders Map)
    const psInstance2 = new PaymentService(prisma);
    const verifyRes = await psInstance2.verifyPayment(
      {
        razorpayOrderId: order.orderId,
        razorpayPaymentId: 'DEMO_TXN_RESTART',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        context: 'CONSULTATION',
        amount: 900,
      },
      { id: 'USR_PAT_1', roleCode: RoleCode.PATIENT },
    );
    assert.strictEqual(verifyRes.status, 'PAID');

    // Webhook signature & durable idempotency across restart
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    try {
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_secret_123';
      const payload = { event: 'payment.authorized', payload: { payment: { entity: { id: 'pay_999', order_id: order.orderId } } } };
      const raw = JSON.stringify(payload);
      const sig = crypto.createHmac('sha256', 'whsec_test_secret_123').update(raw).digest('hex');

      await assert.rejects(() => psInstance2.handleRazorpayWebhook(payload, 'deadbeef', raw), (err: any) => err?.status === 403);

      const firstWh = await psInstance2.handleRazorpayWebhook(payload, sig, raw);
      assert.strictEqual(firstWh.status, 'PROCESSED_SUCCESSFULLY');

      const psInstance3 = new PaymentService(prisma);
      const replayWh = await psInstance3.handleRazorpayWebhook(payload, sig, raw);
      assert.strictEqual(replayWh.status, 'ALREADY_PROCESSED');
    } finally {
      if (prevSecret) process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret;
      else delete process.env.RAZORPAY_WEBHOOK_SECRET;
    }
  });

  it('AUD-007: SubscriptionsService persists webhook idempotency across restarts', async () => {
    const auditEvents: any[] = [];
    const prisma: any = {
      auditEvent: {
        create: async ({ data }: any) => {
          auditEvents.push(data);
          return data;
        },
        findFirst: async ({ where }: any) =>
          auditEvents.find((e) => e.action === where.action && e.resource === where.resource) || null,
      },
    };
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    try {
      process.env.RAZORPAY_WEBHOOK_SECRET = 'sub_wh_secret_123';
      const payload = { event: 'subscription.charged', payload: { payment: { entity: { id: 'pay_sub_1' } } } };
      const raw = JSON.stringify(payload);
      const sig = crypto.createHmac('sha256', 'sub_wh_secret_123').update(raw).digest('hex');

      const s1 = new SubscriptionsService(prisma);
      const r1 = await s1.handleRazorpayWebhook(payload, sig, raw);
      assert.strictEqual(r1.status, 'PROCESSED_SUCCESSFULLY');

      const s2 = new SubscriptionsService(prisma);
      const r2 = await s2.handleRazorpayWebhook(payload, sig, raw);
      assert.strictEqual(r2.status, 'ALREADY_PROCESSED');
    } finally {
      if (prevSecret) process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret;
      else delete process.env.RAZORPAY_WEBHOOK_SECRET;
    }
  });

  it('AUD-008: ML FastAPI service enforces restricted CORS and X-Service-Key authentication', () => {
    const pyPath = path.resolve(__dirname, '../../../services/ml-forecasting/main.py');
    const content = fs.readFileSync(pyPath, 'utf8');
    assert.ok(!content.includes('allow_origins=["*"]'), 'ML service must not use wildcard CORS');
    assert.ok(content.includes('verify_service_key'), 'ML service must enforce verify_service_key on /forecast');
    assert.ok(content.includes('X-Service-Key'), 'ML service must validate X-Service-Key header');
  });

  it('AUD-010: AbdmService rejects missing facilityId instead of using hardcoded UUID fallback', async () => {
    const abdm = new AbdmService({} as any);
    await assert.rejects(
      () => abdm.getAuditLogs({ roleCode: RoleCode.MEDINEXA_ADMIN }),
      (err: any) => err?.status === 400 && /Facility ID is required/i.test(err.message),
    );
  });
});
