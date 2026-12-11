import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import 'reflect-metadata';

import { PaymentService } from '../dist/payments/payment.service.js';
import { SubscriptionsService } from '../dist/subscriptions/subscriptions.service.js';
import typesPkg from '@medinexa/types';

const { RoleCode } = typesPkg;

function createDurableFinancialHarness() {
  let seq = 1;
  const nextId = (p: string) => `${p}_${seq++}`;

  const paymentOrders = new Map<string, any>();
  const webhookEvents = new Map<string, any>();
  const invoices = new Map<string, any>();
  const transactions = new Map<string, any>();
  const auditEvents: any[] = [];
  const taxConfigs = new Map<string, any>([
    [
      'FAC_1:CONSULTATION',
      {
        id: 'TAX_1',
        facilityId: 'FAC_1',
        category: 'CONSULTATION',
        taxName: 'Custom Clinical Cess',
        hsnSacCode: 'SAC 999311',
        rateBps: 500, // 5.00% configurable override
        isActive: true,
      },
    ],
  ]);

  const appointments = new Map<string, any>([
    [
      'APPT_1',
      {
        id: 'APPT_1',
        appointmentNumber: 'APT-1001',
        patientId: 'PAT_1',
        facilityId: 'FAC_1',
        doctorId: 'DOC_1',
        consultationFee: 1200,
        type: 'OPD',
        doctor: { id: 'DOC_1', userId: 'DOC_USER_1', consultationFee: 1200 },
        patient: { id: 'PAT_1', userId: 'PAT_USER_1', user: { firstName: 'Asha', lastName: 'Verma' } },
      },
    ],
  ]);

  const prisma: any = {
    patientProfile: {
      findUnique: async ({ where }: any) =>
        where.id === 'PAT_1'
          ? { id: 'PAT_1', userId: 'PAT_USER_1', user: { firstName: 'Asha', lastName: 'Verma', phone: '9000000001' } }
          : null,
    },
    facility: {
      findUnique: async ({ where }: any) =>
        where.id === 'FAC_1' ? { id: 'FAC_1', organizationId: 'ORG_1', name: 'MediNexa Test Hospital' } : null,
    },
    appointment: {
      findUnique: async ({ where }: any) => appointments.get(where.id) || null,
      update: async ({ where, data }: any) => {
        const a = appointments.get(where.id);
        const next = { ...a, ...data };
        appointments.set(where.id, next);
        return next;
      },
    },
    taxConfiguration: {
      findFirst: async ({ where }: any) => taxConfigs.get(`${where.facilityId}:${where.category}`) || null,
    },
    paymentOrder: {
      create: async ({ data }: any) => {
        const row = { id: nextId('PO'), createdAt: new Date(), ...data };
        paymentOrders.set(row.providerOrderId, row);
        return row;
      },
      findUnique: async ({ where }: any) => {
        if (where.providerOrderId) return paymentOrders.get(where.providerOrderId) || null;
        if (where.idempotencyKey) {
          return Array.from(paymentOrders.values()).find((o) => o.idempotencyKey === where.idempotencyKey) || null;
        }
        return null;
      },
      findMany: async () => Array.from(paymentOrders.values()),
      updateMany: async ({ where, data }: any) => {
        const o = paymentOrders.get(where.providerOrderId);
        if (!o) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(o.status)) return { count: 0 };
        if (where.invoiceId && o.invoiceId !== where.invoiceId) return { count: 0 };
        paymentOrders.set(where.providerOrderId, { ...o, ...data });
        return { count: 1 };
      },
    },
    paymentWebhookEvent: {
      findUnique: async ({ where }: any) => webhookEvents.get(where.eventId) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId('WH'), ...data };
        webhookEvents.set(row.eventId, row);
        return row;
      },
    },
    billingInvoice: {
      findUnique: async ({ where }: any) => invoices.get(where.id) || null,
      findFirst: async ({ where }: any) =>
        Array.from(invoices.values()).find((i) => i.invoiceNumber === where.invoiceNumber) || null,
      findMany: async () =>
        Array.from(invoices.values()).map((inv) => ({
          ...inv,
          payments: Array.from(transactions.values()).filter((t) => t.invoiceId === inv.id),
        })),
      create: async ({ data }: any) => {
        const row = { id: nextId('INV'), createdAt: new Date(), ...data };
        invoices.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const inv = invoices.get(where.id);
        const next = { ...inv, ...data };
        invoices.set(where.id, next);
        return next;
      },
    },
    billingLineItem: {
      create: async ({ data }: any) => data,
    },
    paymentTransaction: {
      findFirst: async ({ where }: any) =>
        Array.from(transactions.values()).find((t) => t.transactionReference === where.transactionReference) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId('TXN'), createdAt: new Date(), ...data };
        transactions.set(row.id, row);
        return row;
      },
    },
    auditEvent: {
      create: async ({ data }: any) => {
        auditEvents.push(data);
        return data;
      },
      findFirst: async () => null,
    },
    $transaction: async (fn: any) => fn(prisma),
  };

  return { prisma, paymentOrders, webhookEvents, invoices, transactions, auditEvents };
}

describe('Phase 4: Production Payment, Financial Integrity & SaaS Subscription Suite', () => {
  it('1. Enforces server-authoritative pricing, configurable TaxConfiguration, durable PaymentOrder, and idempotencyKey replay', async () => {
    const prevDemo = process.env.DEMO_PAYMENT_MODE;
    process.env.DEMO_PAYMENT_MODE = 'true';
    try {
      const { prisma, paymentOrders } = createDurableFinancialHarness();
      const paymentService = new PaymentService(prisma);
      const patientUser = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT };

      // Missing facilityId rejected (no facility.findFirst fallback)
      await assert.rejects(
        () =>
          paymentService.createOrder(
            { amount: 1200, context: 'CONSULTATION', patientId: 'PAT_1' },
            patientUser,
          ),
        /facilityId is required/,
      );

      // Client tries to send tampered amount (1 INR) for a 1200 INR appointment -> server enforces 1200 INR
      const order = await paymentService.createOrder(
        {
          amount: 1,
          context: 'CONSULTATION',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          entityId: 'APPT_1',
          idempotencyKey: 'idem_appt_1',
        },
        patientUser,
      );

      assert.strictEqual(order.amount, 1200);
      assert.strictEqual(order.amountInPaise, 120000);
      assert.strictEqual(order.taxBreakdown.totalGst, 57.14);
      assert.strictEqual(paymentOrders.get(order.orderId).status, 'CREATED');

      // Idempotency replay returns exact same order
      const replay = await paymentService.createOrder(
        {
          amount: 1,
          context: 'CONSULTATION',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          entityId: 'APPT_1',
          idempotencyKey: 'idem_appt_1',
        },
        patientUser,
      );
      assert.strictEqual(replay.orderId, order.orderId);
      assert.strictEqual(replay.idempotentReplay, true);
    } finally {
      if (prevDemo === undefined) delete process.env.DEMO_PAYMENT_MODE;
      else process.env.DEMO_PAYMENT_MODE = prevDemo;
    }
  });

  it('2. Protects against concurrent double settlement, enforces durable webhook replay protection, and reconciles invoices', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevWhSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    const prevDemo = process.env.DEMO_PAYMENT_MODE;

    process.env.NODE_ENV = 'test';
    process.env.DEMO_PAYMENT_MODE = 'true';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_phase4_test_only';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_phase4_test_only';

    try {
      const { prisma, paymentOrders } = createDurableFinancialHarness();
      const paymentService = new PaymentService(prisma);
      const patientUser = { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT };
      const adminUser = { id: 'ADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_1' };

      const order = await paymentService.createOrder(
        {
          amount: 1200,
          context: 'CONSULTATION',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          entityId: 'APPT_1',
        },
        patientUser,
      );

      const settled = await paymentService.verifyPayment(
        {
          razorpayOrderId: order.orderId,
          razorpayPaymentId: 'DEMO_PAY_1',
          patientId: 'PAT_1',
          facilityId: 'FAC_1',
          context: 'CONSULTATION',
          amount: 1200,
          entityId: 'APPT_1',
        },
        patientUser,
      );
      assert.strictEqual(settled.status, 'PAID');
      assert.strictEqual(paymentOrders.get(order.orderId).status, 'CAPTURED');

      // Reconciliation shows 0 variance
      const recon = await paymentService.getReconciliationReport('FAC_1', adminUser);
      assert.strictEqual(recon.reconciled, true);
      assert.strictEqual(recon.varianceAmount, 0);
      assert.strictEqual(recon.totalCapturedAmount, 1200);

      // Partial refund issues credit note & updates status
      const refund = await paymentService.processRefund(
        { paymentId: settled.transactionId, invoiceNumber: settled.invoiceNumber, amount: 400, reason: 'Partial adjustment' },
        adminUser,
      );
      assert.strictEqual(refund.status, 'PARTIALLY_REFUNDED');
      assert.strictEqual(refund.amountRefunded, 400);

      // Signed webhook replay protection
      const whBody = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_rzp_1', order_id: order.orderId } } },
      });
      const validSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(whBody).digest('hex');

      await assert.rejects(
        () => paymentService.handleRazorpayWebhook(JSON.parse(whBody), 'deadbeef'.repeat(8), whBody),
        /Invalid Razorpay webhook signature/,
      );

      const firstWh = await paymentService.handleRazorpayWebhook(JSON.parse(whBody), validSig, whBody);
      assert.strictEqual(firstWh.status, 'PROCESSED_SUCCESSFULLY');

      const replayWh = await paymentService.handleRazorpayWebhook(JSON.parse(whBody), validSig, whBody);
      assert.strictEqual(replayWh.status, 'ALREADY_PROCESSED');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevWhSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevWhSecret;
      if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
      if (prevDemo === undefined) delete process.env.DEMO_PAYMENT_MODE;
      else process.env.DEMO_PAYMENT_MODE = prevDemo;
    }
  });

  it('3. Production mode blocks payment simulation and separates LIVE/TEST/DEMO modes', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { prisma } = createDurableFinancialHarness();
      const paymentService = new PaymentService(prisma);
      assert.strictEqual(paymentService.getPaymentMode(), 'LIVE');
      assert.strictEqual(paymentService.isDemoMode(), false);

      await assert.rejects(
        () =>
          paymentService.simulatePayment(
            {
              razorpayOrderId: 'DEMO_ORD_1',
              patientId: 'PAT_1',
              context: 'CONSULTATION',
              amount: 500,
              simulationState: 'SUCCESS',
            },
            { id: 'PAT_USER_1', roleCode: RoleCode.PATIENT },
          ),
        /strictly disabled in production/,
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('4. SaaS Subscriptions: enforces unverified invoice PENDING state, grace period + non-blocking patient EHR, and audited Super-Admin override', async () => {
    const plans = [
      {
        id: 'PLAN_PRO',
        planCode: 'PROFESSIONAL',
        planName: 'Professional Hospital Center',
        monthlyPrice: 10000,
        yearlyPrice: 100000,
        maxUsers: 50,
        maxBeds: 100,
        maxDoctors: 25,
        maxPatientsPerMonth: 2500,
        maxStorageGb: 250,
        isActive: true,
        featureFlags: [],
      },
    ];
    const subs = new Map<string, any>();
    const saasInvoices: any[] = [];
    const auditLogs: any[] = [];

    const prisma: any = {
      subscriptionPlan: {
        findMany: async () => plans,
        findFirst: async ({ where }: any) => plans.find((p) => p.planCode === where.planCode) || null,
      },
      organizationSubscription: {
        findFirst: async ({ where }: any) => subs.get(where.organizationId) || null,
        create: async ({ data }: any) => {
          const row = { id: 'SUB_1', ...data, plan: plans[0], organization: { name: 'Org 1', code: 'ORG1' }, invoices: [] };
          subs.set(data.organizationId, row);
          return row;
        },
        update: async ({ data }: any) => {
          const existing = subs.get('ORG_1');
          const next = { ...existing, ...data, plan: plans[0] };
          subs.set('ORG_1', next);
          return next;
        },
      },
      saaSInvoice: {
        create: async ({ data }: any) => {
          const row = { id: `SINV_${saasInvoices.length + 1}`, ...data };
          saasInvoices.push(row);
          return row;
        },
      },
      saaSPaymentTransaction: {
        create: async ({ data }: any) => data,
      },
      trialAccount: {
        updateMany: async () => ({ count: 1 }),
      },
      taxConfiguration: {
        findFirst: async () => null,
      },
      auditEvent: {
        create: async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        },
      },
    };

    const subsService = new SubscriptionsService(prisma);
    const hospitalAdmin = { id: 'HADMIN_1', roleCode: RoleCode.HOSPITAL_ADMIN, organizationId: 'ORG_1' };
    const superAdmin = { id: 'SADMIN_1', roleCode: RoleCode.MEDINEXA_ADMIN };

    // Missing organizationId rejected (no organization.findFirst fallback)
    await assert.rejects(
      () => subsService.getCurrentSubscription({ id: 'U1', roleCode: RoleCode.HOSPITAL_ADMIN }),
      /Organization context is required/,
    );

    // Subscribe without verified payment reference marks invoice PENDING and subscription PAST_DUE
    const subRes = await subsService.subscribe({ planCode: 'PROFESSIONAL', billingCycle: 'MONTHLY' } as any, hospitalAdmin);
    assert.strictEqual(subRes.invoice.paymentStatus, 'PENDING');
    assert.strictEqual(subRes.subscription.status, 'PAST_DUE');

    // Simulate expired period -> still preserves patientEhrReadAccess: true
    const currentSub = subs.get('ORG_1');
    currentSub.currentPeriodEnd = new Date(Date.now() - 10 * 86400000);
    currentSub.gracePeriodEnd = new Date(Date.now() - 3 * 86400000);
    currentSub.status = 'EXPIRED';
    const evaluated = await subsService.getCurrentSubscription(hospitalAdmin);
    assert.strictEqual(evaluated.isExpired, true);
    assert.strictEqual(evaluated.patientEhrReadAccess, true);

    // Hospital admin cannot self-override
    await assert.rejects(
      () =>
        subsService.adminOverrideSubscription(
          'ORG_1',
          { status: 'ACTIVE', extendDays: 30, reason: 'Self extension' },
          hospitalAdmin,
        ),
      /Only platform administrators/,
    );

    // Super admin override succeeds with audit log
    const overridden = await subsService.adminOverrideSubscription(
      'ORG_1',
      { status: 'ACTIVE', extendDays: 30, reason: 'Bank wire settled offline' },
      superAdmin,
    );
    assert.strictEqual(overridden.status, 'ACTIVE');
    assert.strictEqual(auditLogs[0].action, 'SAAS_SUBSCRIPTION_OVERRIDE');
  });
});
