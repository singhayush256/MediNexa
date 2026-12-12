import { Injectable, BadRequestException, NotFoundException, ForbiddenException, Logger, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { ClinicalEventBusService } from '../common/events/clinical-event-bus.service';
import { PaymentStatus, InvoiceStatus, PaymentMethod, AppointmentStatus, SessionStatus } from '@prisma/client';
import { RoleCode } from '@medinexa/types';

export interface CreateOrderDto {
  amount?: number; // in Rupees (optional when entityId carries authoritative server price)
  context: 'APPOINTMENT' | 'CONSULTATION' | 'LAB' | 'PHARMACY' | 'ADMISSION_ADVANCE';
  patientId: string;
  facilityId?: string;
  entityId?: string; // appointmentId, labOrderId, prescriptionId, admissionId, invoiceId
  idempotencyKey?: string;
  notes?: string;
}

export interface VerifyPaymentDto {
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  patientId: string;
  facilityId?: string;
  context: 'APPOINTMENT' | 'CONSULTATION' | 'LAB' | 'PHARMACY' | 'ADMISSION_ADVANCE';
  amount: number; // in Rupees
  entityId?: string;
  notes?: string;
  simulationState?: 'SUCCESS' | 'FAILED' | 'CANCELLED';
  status?: 'SUCCESS' | 'FAILED' | 'CANCELLED';
  paymentMethod?: 'UPI' | 'CARD' | 'NET_BANKING';
}

export interface RefundPaymentDto {
  paymentId: string;
  invoiceNumber: string;
  amount?: number;
  reason?: string;
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  private getRoleCode(user: any): string {
    return (user?.roleCode || user?.role?.code || '').toUpperCase();
  }

  private getUserFacilityId(user: any): string | undefined {
    return user?.facilityId || user?.doctorProfile?.facilityId || user?.facility?.id;
  }

  private isSuperAdmin(user: any): boolean {
    const role = this.getRoleCode(user);
    return role === RoleCode.MEDINEXA_ADMIN || role === RoleCode.SUPER_ADMIN;
  }

  private assertPatientOwnershipOrStaffFacility(user: any, patient: any, facilityId?: string) {
    if (!user) {
      throw new ForbiddenException('Authentication is required for payment operations.');
    }
    if (this.isSuperAdmin(user)) return;

    const role = this.getRoleCode(user);
    if (role === RoleCode.PATIENT || role === 'GUARDIAN') {
      if (patient.userId !== user.id) {
        throw new ForbiddenException('Access denied: You may only manage payments for your own patient profile.');
      }
      return;
    }

    const userFacilityId = this.getUserFacilityId(user);
    if (!userFacilityId) {
      throw new ForbiddenException('Staff account is not assigned to a hospital facility.');
    }
    if (facilityId && facilityId !== userFacilityId) {
      throw new ForbiddenException('Cross-hospital payment access denied.');
    }
  }

  /**
   * Explicit Payment Mode:
   * - LIVE: NODE_ENV === 'production' (never simulates; requires real Razorpay keys)
   * - TEST: Razorpay test credentials (rzp_test_*) when DEMO_PAYMENT_MODE !== 'true'
   * - DEMO: Local non-production simulation (never allowed in production)
   */
  public getPaymentMode(): 'LIVE' | 'TEST' | 'DEMO' {
    if (process.env.NODE_ENV === 'production') {
      return 'LIVE';
    }
    if (process.env.DEMO_PAYMENT_MODE === 'true' || process.env.DEMO_MODE === 'true') {
      return 'DEMO';
    }
    const key = process.env.RAZORPAY_KEY_ID || '';
    const secret = process.env.RAZORPAY_KEY_SECRET || '';
    if (key.startsWith('rzp_test_') && secret) {
      return 'TEST';
    }
    return 'DEMO';
  }

  /**
   * Safe Demo Payment Mode
   * Strictly disabled in production environments.
   */
  public isDemoMode(): boolean {
    return this.getPaymentMode() === 'DEMO';
  }

  private async resolveTaxConfiguration(facilityId: string | undefined, category: string, organizationId?: string) {
    if ((this.prisma as any).taxConfiguration?.findFirst) {
      const facilityRule = facilityId
        ? await (this.prisma as any).taxConfiguration
          .findFirst({ where: { facilityId, category, isActive: true } })
          .catch(() => null)
        : null;
      const orgRule =
        !facilityRule && organizationId
          ? await (this.prisma as any).taxConfiguration
            .findFirst({ where: { organizationId, facilityId: null, category, isActive: true } })
            .catch(() => null)
          : null;
      const rule = facilityRule || orgRule;
      if (rule) {
        return {
          rateBps: Number(rule.rateBps) || 0,
          hsnSacCode: rule.hsnSacCode || 'SAC 999311',
          serviceCategory: `${rule.taxName} (${(Number(rule.rateBps) / 100).toFixed(2)}%)`,
        };
      }
    }

    // Validated Indian healthcare tax defaults when no facility override is configured
    if (category === 'PHARMACY') {
      return { rateBps: 1200, hsnSacCode: 'HSN 3004', serviceCategory: 'Pharmaceutical Drugs & Medicines' };
    }
    if (category === 'LAB') {
      return { rateBps: 500, hsnSacCode: 'SAC 999312', serviceCategory: 'Clinical Pathology & Diagnostic Imaging' };
    }
    if (category === 'SAAS_SUBSCRIPTION') {
      return { rateBps: 1800, hsnSacCode: 'SAC 998314', serviceCategory: 'B2B Healthcare SaaS Subscription' };
    }
    return { rateBps: 0, hsnSacCode: 'SAC 999311', serviceCategory: 'Clinical Outpatient Services (Exempt)' };
  }

  private computeTaxFromMinor(totalMinor: number, rateBps: number) {
    if (rateBps <= 0) {
      return { taxableMinor: totalMinor, taxMinor: 0, cgstMinor: 0, sgstMinor: 0 };
    }
    const taxableMinor = Math.round((totalMinor * 10000) / (10000 + rateBps));
    const taxMinor = totalMinor - taxableMinor;
    const cgstMinor = Math.floor(taxMinor / 2);
    const sgstMinor = taxMinor - cgstMinor;
    return { taxableMinor, taxMinor, cgstMinor, sgstMinor };
  }

  private async resolveAuthoritativeAmount(dto: CreateOrderDto, patientId: string, facilityId: string): Promise<number> {
    let authoritativeAmount = Number(dto.amount || 0);

    if (dto.entityId) {
      const existingInvoice = await this.prisma.billingInvoice.findUnique({
        where: { id: dto.entityId },
      });
      if (existingInvoice) {
        if (existingInvoice.patientId !== patientId) {
          throw new ForbiddenException('Invoice does not belong to the specified patient.');
        }
        return existingInvoice.balanceDue > 0 ? existingInvoice.balanceDue : existingInvoice.totalAmount;
      }

      if (dto.context === 'APPOINTMENT' || dto.context === 'CONSULTATION') {
        const appt = await (this.prisma as any).appointment
          ?.findUnique?.({
            where: { id: dto.entityId },
            include: { doctor: true },
          })
          .catch(() => null);
        if (appt) {
          if (appt.patientId !== patientId) {
            throw new ForbiddenException('Appointment does not belong to the specified patient.');
          }
          if (appt.facilityId && appt.facilityId !== facilityId) {
            throw new ForbiddenException('Appointment does not belong to the specified hospital facility.');
          }
          const serverFee = Number(
            (appt.consultationFeeMinor ? appt.consultationFeeMinor / 100 : 0) ||
            appt.consultationFee ||
            appt.doctor?.consultationFee ||
            0,
          );
          if (serverFee > 0) {
            return serverFee;
          }
        }
      }

      if (dto.context === 'LAB') {
        const labOrder = await (this.prisma as any).labOrder
          ?.findUnique?.({ where: { id: dto.entityId } })
          .catch(() => null);
        if (labOrder) {
          if (labOrder.patientId !== patientId) {
            throw new ForbiddenException('Lab order does not belong to the specified patient.');
          }
          if (Number(labOrder.totalAmount || 0) > 0) {
            return Number(labOrder.totalAmount);
          }
        }
      }
    }

    if (!authoritativeAmount || authoritativeAmount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }
    return authoritativeAmount;
  }

  // Razorpay Key Credentials with production fail-closed security and Demo Mode support
  private getRazorpayKeyId(): string {
    const key = process.env.RAZORPAY_KEY_ID;
    if (this.isDemoMode()) {
      return key || 'DEMO_KEY_MEDINEXA_HEALTH';
    }
    if (process.env.NODE_ENV === 'production' && !key) {
      this.logger.error('CRITICAL: RAZORPAY_KEY_ID missing in production!');
      throw new BadRequestException('Payment gateway configuration error. Please contact administrator.');
    }
    return key || 'rzp_test_medinexa_enterprise';
  }

  private getRazorpayKeySecret(): string {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (this.isDemoMode()) {
      return secret || 'demo_secret_medinexa_hackathon_2026';
    }
    if (process.env.NODE_ENV === 'production' && !secret) {
      this.logger.error('CRITICAL: RAZORPAY_KEY_SECRET missing in production!');
      throw new BadRequestException('Payment gateway configuration error. Please contact administrator.');
    }
    return secret || 'secret_medinexa_test_2026';
  }

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly clinicalEventBus?: ClinicalEventBusService,
  ) { }

  /**
   * 1. Create a Durable Payment Order (LIVE / TEST / DEMO)
   */
  async createOrder(dto: CreateOrderDto, requestingUser?: any) {
    const patient = await this.prisma.patientProfile.findUnique({
      where: { id: dto.patientId },
      include: { user: true },
    });
    if (!patient) {
      throw new BadRequestException('Patient not found.');
    }

    const resolvedFacilityId = dto.facilityId || this.getUserFacilityId(requestingUser);
    if (!resolvedFacilityId) {
      throw new BadRequestException('Hospital facilityId is required to create a payment order.');
    }
    const facility = await this.prisma.facility.findUnique({ where: { id: resolvedFacilityId } });

    if (!facility) {
      throw new BadRequestException('Hospital facility not found.');
    }

    if (requestingUser) {
      this.assertPatientOwnershipOrStaffFacility(requestingUser, patient, facility.id);
    }

    if (dto.idempotencyKey && (this.prisma as any).paymentOrder?.findUnique) {
      const existingOrder = await (this.prisma as any).paymentOrder
        .findUnique({ where: { idempotencyKey: dto.idempotencyKey } })
        .catch(() => null);
      if (existingOrder) {
        const tax = this.computeTaxFromMinor(existingOrder.amountMinor, existingOrder.taxRateBps || 0);
        return {
          orderId: existingOrder.providerOrderId,
          amount: existingOrder.amountMinor / 100,
          amountInPaise: existingOrder.amountMinor,
          currency: existingOrder.currency,
          keyId: this.getRazorpayKeyId(),
          context: existingOrder.context,
          mode: existingOrder.mode,
          isDemo: existingOrder.mode === 'DEMO',
          demoNotice: existingOrder.mode === 'DEMO' ? 'DEMO — NO REAL MONEY TRANSACTION' : undefined,
          taxBreakdown: {
            subtotal: tax.taxableMinor / 100,
            gstRate: `${((existingOrder.taxRateBps || 0) / 100).toFixed(2)}%`,
            cgst: tax.cgstMinor / 100,
            sgst: tax.sgstMinor / 100,
            totalTax: tax.taxMinor / 100,
            totalAmount: existingOrder.amountMinor / 100,
          },
          idempotentReplay: true,
        };
      }
    }

    const authoritativeAmount = await this.resolveAuthoritativeAmount(dto, patient.id, facility.id);
    const amountInPaise = Math.round(authoritativeAmount * 100);
    const orderTimestamp = Date.now();
    const mode = this.getPaymentMode();
    const isDemo = mode === 'DEMO';

    const taxConfig = await this.resolveTaxConfiguration(facility.id, dto.context, (facility as any).organizationId);
    const taxMinorCalc = this.computeTaxFromMinor(amountInPaise, taxConfig.rateBps);

    let razorpayOrderId: string;
    if (isDemo) {
      razorpayOrderId = `DEMO_ORD_${orderTimestamp}_${crypto.randomBytes(4).toString('hex')}`;
    } else {
      const keyId = this.getRazorpayKeyId();
      const keySecret = this.getRazorpayKeySecret();
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: 'INR',
          receipt: `mdnx_${orderTimestamp}_${crypto.randomBytes(3).toString('hex')}`,
          notes: {
            context: dto.context,
            patientId: patient.id,
            facilityId: facility.id,
            entityId: dto.entityId || '',
          },
        }),
      });
      if (!rzpResponse.ok) {
        const errText = await rzpResponse.text().catch(() => 'Razorpay API error');
        this.logger.error(`Razorpay order creation failed (${rzpResponse.status}): ${errText}`);
        throw new BadRequestException('Unable to create Razorpay payment order with payment provider.');
      }
      const rzpOrder: any = await rzpResponse.json();
      if (!rzpOrder?.id) {
        throw new BadRequestException('Invalid response from Razorpay Orders API.');
      }
      razorpayOrderId = rzpOrder.id;
    }

    const pendingPayload = {
      amount: authoritativeAmount,
      amountMinor: amountInPaise,
      patientId: patient.id,
      facilityId: facility.id,
      context: dto.context,
      entityId: dto.entityId,
      mode,
      isDemo,
      taxRateBps: taxConfig.rateBps,
      taxAmountMinor: taxMinorCalc.taxMinor,
      createdAt: orderTimestamp,
    };

    if ((this.prisma as any).paymentOrder?.create) {
      await (this.prisma as any).paymentOrder.create({
        data: {
          providerOrderId: razorpayOrderId,
          idempotencyKey: dto.idempotencyKey || null,
          provider: 'RAZORPAY',
          mode,
          status: 'CREATED',
          context: dto.context,
          entityId: dto.entityId || null,
          patientId: patient.id,
          facilityId: facility.id,
          organizationId: (facility as any).organizationId || null,
          currency: 'INR',
          amountMinor: amountInPaise,
          taxRateBps: taxConfig.rateBps,
          taxAmountMinor: taxMinorCalc.taxMinor,
          metadata: JSON.stringify({ notes: dto.notes || null }),
          expiresAt: new Date(orderTimestamp + 30 * 60 * 1000),
        },
      });
    }

    // Audit trail for order creation
    await (this.prisma as any).auditEvent?.create?.({
      data: {
        userId: requestingUser?.id || patient.userId || null,
        role: this.getRoleCode(requestingUser) || 'PATIENT',
        facilityId: facility.id,
        action: 'PAYMENT_ORDER_CREATED',
        resource: razorpayOrderId,
        details: JSON.stringify(pendingPayload),
      },
    }).catch(() => null);

    const gstRate = taxConfig.rateBps / 10000;
    const hsnSacCode = taxConfig.hsnSacCode;
    const serviceCategory = taxConfig.serviceCategory;
    const taxableAmount = taxMinorCalc.taxableMinor / 100;
    const gstAmount = taxMinorCalc.taxMinor / 100;
    const cgst = taxMinorCalc.cgstMinor / 100;
    const sgst = taxMinorCalc.sgstMinor / 100;

    this.logger.log(`💳 [PAYMENT ORDER CREATED] [${mode}] Order ${razorpayOrderId} for ₹${authoritativeAmount} (${dto.context})`);

    return {
      orderId: razorpayOrderId,
      amount: authoritativeAmount,
      amountInPaise,
      currency: 'INR',
      keyId: this.getRazorpayKeyId(),
      context: dto.context,
      isDemo,
      demoNotice: isDemo ? 'DEMO — NO REAL MONEY TRANSACTION' : undefined,
      hsnSacCode,
      serviceCategory,
      taxBreakdown: {
        taxableAmount,
        cgst,
        sgst,
        totalGst: gstAmount,
      },
      customer: {
        name: `${patient.user.firstName} ${patient.user.lastName}`,
        email: patient.user.email,
        phone: patient.phone || patient.user.phone || '+91 9800000000',
      },
      facility: {
        name: facility?.name || 'MediNexa Multispeciality Hospital',
        gstin: '09AABCM1234F1Z8',
      },
    };
  }

  /**
   * 1b. Non-production Payment Simulation Endpoint
   */
  async simulatePayment(dto: VerifyPaymentDto, requestingUser?: any) {
    if (process.env.NODE_ENV === 'production' || !this.isDemoMode()) {
      throw new ForbiddenException('Payment simulation is strictly disabled in production.');
    }
    return this.verifyPayment(
      {
        ...dto,
        simulationState: dto.simulationState || 'SUCCESS',
      },
      requestingUser,
    );
  }

  /**
   * 2. Verify Payment & Settle Invoice
   */
  async verifyPayment(dto: VerifyPaymentDto, requestingUser?: any) {
    const isProduction = process.env.NODE_ENV === 'production';

    // Strictly block any client-triggered demo/simulation claims in production
    if (
      isProduction &&
      (dto.simulationState !== undefined ||
        dto.status !== undefined ||
        dto.razorpayOrderId?.startsWith('DEMO_') ||
        dto.razorpayPaymentId?.startsWith('DEMO_') ||
        dto.razorpayPaymentId?.startsWith('pay_demo_'))
    ) {
      throw new ForbiddenException('Demo payment simulation and DEMO_ identifiers are strictly forbidden in production.');
    }

    const isDemo = !isProduction && this.isDemoMode();
    const simState = isDemo ? dto.simulationState || dto.status || 'SUCCESS' : 'SUCCESS';

    // 2.1 Handle Simulated Bank Decline / Failure (non-production only)
    if (isDemo && simState === 'FAILED') {
      this.logger.warn(`⚠️ [DEMO PAYMENT AUDIT] Simulated payment DECLINED: Order ${dto.razorpayOrderId}`);
      return {
        success: false,
        status: 'FAILED',
        isDemo: true,
        demoNotice: 'DEMO — NO REAL MONEY TRANSACTION',
        orderId: dto.razorpayOrderId,
        message: 'Payment declined: Simulated transaction failed as requested by demo test.',
      };
    }

    // 2.2 Handle Simulated User Cancellation (non-production only)
    if (isDemo && simState === 'CANCELLED') {
      this.logger.log(`ℹ️ [DEMO PAYMENT AUDIT] Simulated payment CANCELLED: Order ${dto.razorpayOrderId}`);
      return {
        success: false,
        status: 'CANCELLED',
        isDemo: true,
        demoNotice: 'DEMO — NO REAL MONEY TRANSACTION',
        orderId: dto.razorpayOrderId,
        message: 'Payment cancelled: Simulated transaction was aborted by the user.',
      };
    }

    // 2.3 Cryptographic HMAC SHA256 Signature Verification (mandatory in production / live mode)
    if (!isDemo) {
      if (!dto.razorpayOrderId || !dto.razorpayPaymentId || !dto.razorpaySignature) {
        throw new BadRequestException('Order ID, Payment ID, and Razorpay signature are required.');
      }
      const secret = this.getRazorpayKeySecret();
      const body = `${dto.razorpayOrderId}|${dto.razorpayPaymentId}`;
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(body.toString())
        .digest('hex');

      let isValidSignature = false;
      try {
        const expectedBuf = Buffer.from(expectedSignature, 'hex');
        const actualBuf = Buffer.from(dto.razorpaySignature, 'hex');
        if (expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)) {
          isValidSignature = true;
        }
      } catch {
        isValidSignature = false;
      }

      if (!isValidSignature) {
        this.logger.error(`❌ [SIGNATURE MISMATCH] Payment signature verification failed for order ${dto.razorpayOrderId}`);
        throw new BadRequestException('Payment signature verification failed. Possible tampering detected.');
      }
    }

    // Validate against durable server-side PaymentOrder (or legacy AuditEvent if table absent in unit mock)
    let pendingOrder: any = undefined;
    if (dto.razorpayOrderId && (this.prisma as any).paymentOrder?.findUnique) {
      const dbOrder = await (this.prisma as any).paymentOrder
        .findUnique({ where: { providerOrderId: dto.razorpayOrderId } })
        .catch(() => null);
      if (dbOrder) {
        if (dbOrder.status === 'CAPTURED' && dbOrder.invoiceId) {
          const settledInv = await this.prisma.billingInvoice.findUnique({
            where: { id: dbOrder.invoiceId },
            include: { payments: true },
          });
          if (settledInv) {
            return {
              success: true,
              isDemo,
              demoNotice: isDemo ? 'DEMO — NO REAL MONEY TRANSACTION' : undefined,
              invoiceNumber: settledInv.invoiceNumber,
              invoiceId: settledInv.id,
              transactionId: settledInv.payments?.[0]?.id || dbOrder.providerPaymentId,
              transactionReference: dbOrder.providerPaymentId || dto.razorpayPaymentId,
              razorpayPaymentId: dbOrder.providerPaymentId || dto.razorpayPaymentId,
              razorpayOrderId: dto.razorpayOrderId,
              amount: dbOrder.amountMinor / 100,
              status: 'PAID',
              message: 'Payment already processed and reconciled (Idempotent replay).',
              paymentDate: dbOrder.capturedAt?.toISOString() || new Date().toISOString(),
            };
          }
        }
        pendingOrder = {
          amount: dbOrder.amountMinor / 100,
          patientId: dbOrder.patientId,
          facilityId: dbOrder.facilityId,
          context: dbOrder.context,
          entityId: dbOrder.entityId,
          isDemo: dbOrder.mode === 'DEMO',
          taxRateBps: dbOrder.taxRateBps || 0,
        };
      }
    }
    if (!pendingOrder && dto.razorpayOrderId && (this.prisma as any).auditEvent?.findFirst) {
      const persistedOrder = await (this.prisma as any).auditEvent
        .findFirst({
          where: { action: 'PAYMENT_ORDER_CREATED', resource: dto.razorpayOrderId },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => null);
      if (persistedOrder?.details) {
        try {
          pendingOrder = JSON.parse(persistedOrder.details);
        } catch { }
      }
    }
    if ((isProduction || !isDemo) && !pendingOrder) {
      throw new BadRequestException('Invalid or expired payment order.');
    }

    // Resolve patient & authorize caller
    let resolvedPatientId = pendingOrder?.patientId || dto.patientId;
    if (!resolvedPatientId) {
      if (isProduction || !isDemo) {
        throw new BadRequestException('Patient identification (patientId) is required for payment verification.');
      }
      const defaultPatient = await this.prisma.patientProfile.findFirst();
      if (!defaultPatient) {
        throw new BadRequestException('Patient record not found.');
      }
      resolvedPatientId = defaultPatient.id;
    }

    const patient = await this.prisma.patientProfile.findUnique({
      where: { id: resolvedPatientId },
      include: { user: true },
    });
    if (!patient) {
      throw new BadRequestException('Patient record not found.');
    }

    const facilityId = pendingOrder?.facilityId || dto.facilityId || this.getUserFacilityId(requestingUser);
    if (!facilityId) {
      throw new BadRequestException('Hospital facilityId is required for payment verification.');
    }
    const facility = await this.prisma.facility.findUnique({ where: { id: facilityId } });

    if (!facility) {
      throw new BadRequestException('Hospital facility not found.');
    }

    if (requestingUser) {
      this.assertPatientOwnershipOrStaffFacility(requestingUser, patient, facility.id);
    }

    // Never trust client-supplied amount when server order exists
    const effectiveAmount = pendingOrder
      ? pendingOrder.amount
      : Number(dto.amount) > 0
        ? Number(dto.amount)
        : 1500;

    if (pendingOrder && dto.amount !== undefined && Math.abs(Number(dto.amount) - pendingOrder.amount) > 0.01) {
      throw new BadRequestException('Payment amount mismatch against server order.');
    }

    // Resolve transaction reference (always fictional DEMO_TXN_ in demo mode)
    const effectiveTxnReference = isDemo
      ? (dto.razorpayPaymentId?.startsWith('DEMO_') ? dto.razorpayPaymentId : `DEMO_TXN_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`)
      : dto.razorpayPaymentId!;

    // Idempotency check: prevent duplicate billing settlement for the exact same transaction
    const existingTxn = await this.prisma.paymentTransaction.findFirst({
      where: { transactionReference: effectiveTxnReference },
      include: { invoice: true },
    });
    if (existingTxn && existingTxn.invoice) {
      this.logger.log(`[PAYMENT IDEMPOTENT] Transaction ${effectiveTxnReference} already settled.`);
      return {
        success: true,
        isDemo,
        demoNotice: isDemo ? 'DEMO — NO REAL MONEY TRANSACTION' : undefined,
        invoiceNumber: existingTxn.invoice.invoiceNumber,
        invoiceId: existingTxn.invoice.id,
        transactionId: existingTxn.id,
        transactionReference: effectiveTxnReference,
        razorpayPaymentId: effectiveTxnReference,
        razorpayOrderId: dto.razorpayOrderId,
        amount: existingTxn.amount,
        status: 'PAID',
        message: 'Payment already processed and reconciled (Idempotent replay).',
        paymentDate: existingTxn.createdAt?.toISOString() || new Date().toISOString(),
      };
    }

    const invoiceNumber = `INV-2026-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    let gstRate = 0;
    let itemDescription = 'Hospital Clinical Consultation Fee';
    let itemType: any = 'OPD';

    if (dto.context === 'PHARMACY') {
      gstRate = 0.12;
      itemDescription = 'Hospital Formulary Dispense (HSN 3004 - 12% GST)';
      itemType = 'PHARMACY';
    } else if (dto.context === 'LAB') {
      gstRate = 0.05;
      itemDescription = 'Pathology Diagnostic Panel (NABL-aligned quality standard)';
      itemType = 'LAB';
    } else if (dto.context === 'ADMISSION_ADVANCE') {
      gstRate = 0.00;
      itemDescription = 'Inpatient Bed Admission Advance Deposit (SAC 999311)';
      itemType = 'ROOM';
    }

    const taxableAmount = gstRate > 0 ? Math.round((effectiveAmount / (1 + gstRate)) * 100) / 100 : effectiveAmount;
    const gstAmount = Math.round((effectiveAmount - taxableAmount) * 100) / 100;

    const paymentNote = isDemo
      ? `DEMO — NO REAL MONEY TRANSACTION | Ref: ${effectiveTxnReference} (Order: ${dto.razorpayOrderId}) | Context: ${dto.context || 'CLINICAL'}`
      : `Razorpay Payment Successful: ${effectiveTxnReference} (Order: ${dto.razorpayOrderId}) | Category: ${dto.context || 'OPD'}`;

    const methodEnum =
      dto.paymentMethod === 'CARD'
        ? PaymentMethod.CARD
        : dto.paymentMethod === 'NET_BANKING'
          ? PaymentMethod.NET_BANKING
          : PaymentMethod.UPI;

    const resolvedEntityId = pendingOrder?.entityId || dto.entityId;
    const isConsultationContext = dto.context === 'APPOINTMENT' || dto.context === 'CONSULTATION';

    const { invoice, transaction, appointment, telemedSession } = await this.prisma.$transaction(async (tx) => {
      let linkedAppointment: any = null;
      let linkedTelemedSession: any = null;

      if (isConsultationContext && resolvedEntityId && (tx as any).appointment?.findUnique) {
        linkedAppointment = await (tx as any).appointment.findUnique({
          where: { id: resolvedEntityId },
          include: {
            doctor: { include: { user: true } },
            patient: { include: { user: true } },
            facility: true,
            telemedicineSession: true,
          },
        });

        if (linkedAppointment) {
          if (linkedAppointment.patientId !== resolvedPatientId) {
            throw new ForbiddenException('Access denied: Appointment does not belong to the paying patient.');
          }

          if (
            linkedAppointment.status === AppointmentStatus.REQUESTED ||
            linkedAppointment.status === ('PENDING_PAYMENT' as any)
          ) {
            linkedAppointment = await (tx as any).appointment.update({
              where: { id: linkedAppointment.id },
              data: {
                status: AppointmentStatus.CONFIRMED,
                paymentStatus: PaymentStatus.PAID,
                slotLockExpiresAt: null,
              },
              include: {
                doctor: { include: { user: true } },
                patient: { include: { user: true } },
                facility: true,
                telemedicineSession: true,
              },
            });
          } else {
            await (tx as any).appointment
              .update({
                where: { id: linkedAppointment.id },
                data: {
                  paymentStatus: PaymentStatus.PAID,
                  slotLockExpiresAt: null,
                },
              })
              .catch(() => null);
          }

          // Persist canonical Invoice linked to Appointment so paymentStatus=PAID is preserved across lifecycle
          if ((tx as any).invoice?.create) {
            await (tx as any).invoice.create({
              data: {
                invoiceNumber: `${invoiceNumber}-APT`,
                patientId: resolvedPatientId,
                appointmentId: linkedAppointment.id,
                facilityId: linkedAppointment.facilityId || facility.id,
                subtotal: taxableAmount,
                taxAmount: gstAmount,
                discountAmount: 0,
                totalAmount: effectiveAmount,
                netAmount: effectiveAmount,
                paidAmount: effectiveAmount,
                balanceAmount: 0,
                paymentStatus: PaymentStatus.PAID,
                invoiceStatus: InvoiceStatus.PAID,
                status: InvoiceStatus.PAID,
              },
            }).catch(() => null);
          }

          // Auto-provision TelemedicineSession for TELEMEDICINE/VIDEO appointments if missing
          if (
            (linkedAppointment.type === 'TELEMEDICINE' || linkedAppointment.type === 'VIDEO') &&
            !linkedAppointment.telemedicineSession &&
            (tx as any).telemedicineSession?.create
          ) {
            const roomCode = crypto.randomBytes(4).toString('hex');
            const roomName = `telemed-room-${roomCode}`;
            const schedStart = linkedAppointment.appointmentDate ? new Date(linkedAppointment.appointmentDate) : new Date();
            if (linkedAppointment.startTime && /^\d{1,2}:\d{2}/.test(linkedAppointment.startTime)) {
              const [hh, mm] = linkedAppointment.startTime.split(':').map(Number);
              schedStart.setUTCHours(hh || 0, mm || 0, 0, 0);
            }
            const beforeMins = Number(process.env.TELEMEDICINE_JOIN_WINDOW_MINUTES_BEFORE || 15);
            const afterMins = Number(process.env.TELEMEDICINE_JOIN_WINDOW_MINUTES_AFTER || 30);
            linkedTelemedSession = await (tx as any).telemedicineSession.create({
              data: {
                appointmentId: linkedAppointment.id,
                facilityId: linkedAppointment.facilityId || facility.id,
                patientId: linkedAppointment.patientId,
                doctorId: linkedAppointment.doctorId,
                roomName,
                livekitRoomName: roomName,
                videoProvider: 'LIVEKIT',
                roomToken: null,
                windowStartsAt: new Date(schedStart.getTime() - beforeMins * 60000),
                windowEndsAt: new Date(schedStart.getTime() + (30 + afterMins) * 60000),
                status: SessionStatus.SCHEDULED,
                scheduledStartTime: schedStart,
                notes: linkedAppointment.reason || 'Paid Telemedicine Video Consultation',
              },
            }).catch(() => null);
          } else {
            linkedTelemedSession = linkedAppointment.telemedicineSession || null;
          }
        }
      }

      // Atomic conditional claim on durable PaymentOrder BEFORE creating any invoice/transaction
      if (dto.razorpayOrderId && (tx as any).paymentOrder?.updateMany) {
        const orderGuard = await (tx as any).paymentOrder.updateMany({
          where: {
            providerOrderId: dto.razorpayOrderId,
            status: { in: ['CREATED', 'AUTHORIZED'] },
          },
          data: {
            status: 'CAPTURED',
            providerPaymentId: effectiveTxnReference,
            capturedAt: new Date(),
          },
        });
        if (orderGuard.count === 0) {
          const existingCaptured = await (tx as any).paymentOrder
            .findUnique({ where: { providerOrderId: dto.razorpayOrderId } })
            .catch(() => null);
          if (existingCaptured?.status === 'CAPTURED') {
            throw new BadRequestException('Concurrent settlement rejected: Order already captured.');
          }
        }
      }

      const createdInvoice = await tx.billingInvoice.create({
        data: {
          invoiceNumber,
          patientId: resolvedPatientId,
          facilityId: facility.id,
          subtotal: taxableAmount,
          taxAmount: gstAmount,
          discountAmount: 0,
          totalAmount: effectiveAmount,
          amountPaid: effectiveAmount,
          balanceDue: 0,
          paymentStatus: PaymentStatus.PAID,
          invoiceStatus: InvoiceStatus.PAID,
          notes: paymentNote,
        },
      });

      await tx.billingLineItem.create({
        data: {
          invoiceId: createdInvoice.id,
          itemType,
          itemName: itemDescription,
          quantity: 1,
          unitPrice: taxableAmount,
          taxPercent: Math.round(gstRate * 100),
          discountPercent: 0,
          totalPrice: effectiveAmount,
        },
      });

      const createdTransaction = await tx.paymentTransaction.create({
        data: {
          invoiceId: createdInvoice.id,
          paymentMethod: methodEnum,
          transactionReference: effectiveTxnReference,
          amount: effectiveAmount,
          status: 'SUCCESS',
        },
      });

      if (dto.razorpayOrderId && (tx as any).paymentOrder?.updateMany) {
        await (tx as any).paymentOrder
          .updateMany({
            where: { providerOrderId: dto.razorpayOrderId },
            data: { invoiceId: createdInvoice.id },
          })
          .catch(() => null);
      }

      return {
        invoice: createdInvoice,
        transaction: createdTransaction,
        appointment: linkedAppointment,
        telemedSession: linkedTelemedSession,
      };
    });

    // Idempotent Doctor & Patient Payment Notifications + Real-Time Event Sync
    if (appointment && this.notificationService) {
      const patientName = appointment.patient?.user
        ? `${appointment.patient.user.firstName} ${appointment.patient.user.lastName}`.trim()
        : `${patient.user?.firstName || 'Patient'} ${patient.user?.lastName || ''}`.trim();
      const apptDateStr = appointment.appointmentDate
        ? new Date(appointment.appointmentDate).toISOString().split('T')[0]
        : 'Scheduled Date';
      const apptTimeStr = appointment.startTime || 'Scheduled Time';
      const doctorUserId = appointment.doctor?.userId || appointment.doctor?.user?.id;

      if (doctorUserId) {
        const existingDocNotif = await (this.prisma as any).notification?.findFirst?.({
          where: {
            userId: doctorUserId,
            entityType: 'Appointment',
            entityId: appointment.id,
            title: 'Consultation Payment Received',
          },
        }).catch(() => null);

        if (!existingDocNotif) {
          await this.notificationService
            .createNotification({
              userId: doctorUserId,
              type: 'BILLING' as any,
              title: 'Consultation Payment Received',
              message: `Payment has been successfully completed for your upcoming ${appointment.type === 'TELEMEDICINE' ? 'telemedicine ' : ''}consultation with ${patientName} (${appointment.appointmentNumber}) on ${apptDateStr} at ${apptTimeStr}. Amount: ₹${effectiveAmount} INR. Status: Payment Completed.`,
              entityType: 'Appointment',
              entityId: appointment.id,
            })
            .catch((err) => this.logger.warn(`Failed to notify doctor of payment: ${err?.message}`));
        }
      }

      const patientUserId = appointment.patient?.userId || patient.userId;
      if (patientUserId) {
        const existingPatNotif = await (this.prisma as any).notification?.findFirst?.({
          where: {
            userId: patientUserId,
            entityType: 'Appointment',
            entityId: appointment.id,
            title: 'Payment Successful & Consultation Confirmed',
          },
        }).catch(() => null);

        if (!existingPatNotif) {
          await this.notificationService
            .createNotification({
              userId: patientUserId,
              type: 'APPOINTMENT_CONFIRMED' as any,
              title: 'Payment Successful & Consultation Confirmed',
              message: `Your payment of ₹${effectiveAmount} INR for ${appointment.appointmentNumber} on ${apptDateStr} at ${apptTimeStr} is verified. Payment Completed.`,
              entityType: 'Appointment',
              entityId: appointment.id,
            })
            .catch((err) => this.logger.warn(`Failed to notify patient of payment: ${err?.message}`));
        }
      }
    }

    if (appointment && this.clinicalEventBus) {
      this.clinicalEventBus.emit('appointment.updated', {
        id: appointment.id,
        appointmentId: appointment.id,
        facilityId: appointment.facilityId || facility.id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        status: appointment.status,
        paymentStatus: 'PAID',
        telemedicineSessionId: telemedSession?.id || null,
      });
    }

    this.logger.log(`✅ [PAYMENT SETTLED] ${isDemo ? '[DEMO MODE]' : ''} Invoice ${invoiceNumber} created and settled for ₹${effectiveAmount} [${effectiveTxnReference}]`);

    return {
      success: true,
      isDemo,
      demoNotice: isDemo ? 'DEMO — NO REAL MONEY TRANSACTION' : undefined,
      invoiceNumber: invoice.invoiceNumber,
      invoiceId: invoice.id,
      transactionId: transaction.id,
      transactionReference: effectiveTxnReference,
      razorpayPaymentId: effectiveTxnReference,
      razorpayOrderId: dto.razorpayOrderId,
      amount: effectiveAmount,
      currency: 'INR',
      status: 'PAID',
      paymentStatus: 'PAID',
      appointmentId: appointment?.id || resolvedEntityId || null,
      appointmentStatus: appointment?.status || null,
      telemedicineSessionId: telemedSession?.id || null,
      message: `${isDemo ? '[DEMO SIMULATION] ' : ''}Payment of ₹${effectiveAmount} verified successfully. Invoice ${invoice.invoiceNumber} issued.`,
      taxBreakdown: {
        subtotal: taxableAmount,
        gstAmount,
        total: effectiveAmount,
      },
      paymentDate: new Date().toISOString(),
    };
  }

  /**
   * 3. Payment History for a Patient or Facility (Scoped by Caller Identity)
   */
  async getPaymentHistory(patientId?: string, facilityId?: string, requestingUser?: any) {
    const whereClause: any = {};

    if (requestingUser) {
      const role = this.getRoleCode(requestingUser);
      if (role === RoleCode.PATIENT || role === 'GUARDIAN') {
        const myProfile = await this.prisma.patientProfile.findUnique({
          where: { userId: requestingUser.id },
          select: { id: true },
        });
        if (!myProfile) return [];
        if (patientId && patientId !== myProfile.id) {
          throw new ForbiddenException('Access denied: You may only view your own payment history.');
        }
        whereClause.patientId = myProfile.id;
      } else if (!this.isSuperAdmin(requestingUser)) {
        const userFacilityId = this.getUserFacilityId(requestingUser);
        if (!userFacilityId) {
          throw new ForbiddenException('Staff account is not assigned to a hospital facility.');
        }
        if (facilityId && facilityId !== userFacilityId) {
          throw new ForbiddenException('Cross-hospital payment history access denied.');
        }
        whereClause.facilityId = userFacilityId;
        if (patientId) whereClause.patientId = patientId;
      } else {
        if (patientId) whereClause.patientId = patientId;
        if (facilityId) whereClause.facilityId = facilityId;
      }
    } else {
      if (patientId) whereClause.patientId = patientId;
      if (facilityId) whereClause.facilityId = facilityId;
    }

    const invoices = await this.prisma.billingInvoice.findMany({
      where: whereClause,
      include: {
        patient: { include: { user: true } },
        items: true,
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return invoices.map((inv) => ({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      patientName: inv.patient ? `${inv.patient.user.firstName} ${inv.patient.user.lastName}` : 'Patient',
      patientPhone: inv.patient?.phone || inv.patient?.user.phone,
      totalAmount: inv.totalAmount,
      amountPaid: inv.amountPaid,
      taxAmount: inv.taxAmount,
      status: inv.paymentStatus,
      paymentMethod: inv.payments[0]?.paymentMethod || 'ONLINE',
      transactionReference: inv.payments[0]?.transactionReference || 'N/A',
      createdAt: inv.createdAt,
      items: inv.items.map((li) => ({
        name: li.itemName,
        type: li.itemType,
        amount: li.totalPrice,
      })),
    }));
  }

  /**
   * 4. Process Refund (Authorized Staff & Same-Facility Only)
   */
  async processRefund(dto: RefundPaymentDto, requestingUser?: any) {
    const invoice = await this.prisma.billingInvoice.findFirst({
      where: { invoiceNumber: dto.invoiceNumber },
      include: { payments: true },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${dto.invoiceNumber} not found.`);
    }

    if (requestingUser && !this.isSuperAdmin(requestingUser)) {
      const role = this.getRoleCode(requestingUser);
      if (role === RoleCode.PATIENT || role === 'GUARDIAN') {
        throw new ForbiddenException('Patients are not permitted to self-issue refunds.');
      }
      const userFacilityId = this.getUserFacilityId(requestingUser);
      if (!userFacilityId || invoice.facilityId !== userFacilityId) {
        throw new ForbiddenException('Cross-hospital refund access denied.');
      }
    }

    if (invoice.paymentStatus === PaymentStatus.REFUNDED) {
      throw new BadRequestException('Invoice is already refunded.');
    }

    const refundAmount = dto.amount ?? invoice.amountPaid;
    if (refundAmount <= 0 || refundAmount > invoice.amountPaid) {
      throw new BadRequestException('Refund amount must be positive and cannot exceed the amount paid.');
    }

    const refundReference = `rfnd_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const isPartial = refundAmount < invoice.amountPaid;
    const newPaymentStatus = isPartial ? PaymentStatus.PARTIAL : PaymentStatus.REFUNDED;
    const newInvoiceStatus = isPartial ? InvoiceStatus.PARTIALLY_PAID : InvoiceStatus.CANCELLED;

    await this.prisma.billingInvoice.update({
      where: { id: invoice.id },
      data: {
        paymentStatus: newPaymentStatus,
        invoiceStatus: newInvoiceStatus,
        balanceDue: 0,
        notes: `${invoice.notes || ''} | ${isPartial ? 'CREDIT NOTE' : 'REFUNDED'}: ₹${refundAmount} (${dto.reason || 'Requested by hospital'}) Ref: ${refundReference}`,
      },
    });

    if ((this.prisma as any).paymentOrder?.findFirst) {
      const linkedOrder = await (this.prisma as any).paymentOrder
        .findFirst({ where: { invoiceId: invoice.id } })
        .catch(() => null);
      if (
        linkedOrder?.providerPaymentId &&
        linkedOrder.mode !== 'DEMO' &&
        !String(linkedOrder.providerPaymentId).startsWith('DEMO_')
      ) {
        const keyId = this.getRazorpayKeyId();
        const keySecret = this.getRazorpayKeySecret();
        const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzpRefundRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(linkedOrder.providerPaymentId)}/refund`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: Math.round(refundAmount * 100),
              notes: { reason: dto.reason || 'Hospital/Patient refund', invoiceNumber: dto.invoiceNumber },
            }),
          },
        );
        if (!rzpRefundRes.ok) {
          const errText = await rzpRefundRes.text().catch(() => 'Razorpay refund API error');
          throw new BadRequestException(`Razorpay refund failed: ${errText}`);
        }
      }
    }

    if ((this.prisma as any).paymentOrder?.updateMany) {
      await (this.prisma as any).paymentOrder
        .updateMany({
          where: { invoiceId: invoice.id },
          data: { status: isPartial ? 'PARTIALLY_REFUNDED' : 'REFUNDED' },
        })
        .catch(() => null);
    }

    if ((this.prisma as any).paymentOrder?.findFirst && (this.prisma as any).appointment?.update) {
      const linkedOrder = await (this.prisma as any).paymentOrder
        .findFirst({ where: { invoiceId: invoice.id } })
        .catch(() => null);
      if (linkedOrder?.entityId && (linkedOrder.context === 'CONSULTATION' || linkedOrder.context === 'TELEMEDICINE' || linkedOrder.context === 'APPOINTMENT')) {
        await (this.prisma as any).appointment
          .update({
            where: { id: linkedOrder.entityId },
            data: {
              paymentStatus: isPartial ? ('PARTIALLY_REFUNDED' as any) : PaymentStatus.REFUNDED,
              ...(isPartial ? {} : { status: 'REFUNDED' as any, slotLockExpiresAt: new Date() }),
            },
          })
          .catch(() => null);
      }
    }

    await (this.prisma as any).auditEvent
      ?.create?.({
        data: {
          userId: requestingUser?.id || null,
          role: this.getRoleCode(requestingUser) || 'STAFF',
          facilityId: invoice.facilityId,
          action: 'CREDIT_NOTE_ISSUED',
          resource: invoice.invoiceNumber,
          details: JSON.stringify({ refundReference, refundAmount, reason: dto.reason || 'Hospital refund settlement' }),
        },
      })
      .catch(() => null);

    this.logger.log(`💸 [REFUND PROCESSED] Refunded ₹${refundAmount} for Invoice ${dto.invoiceNumber} (Refund ID: ${refundReference})`);

    return {
      success: true,
      invoiceNumber: invoice.invoiceNumber,
      refundId: refundReference,
      amountRefunded: refundAmount,
      status: isPartial ? 'PARTIALLY_REFUNDED' : 'REFUNDED',
      reason: dto.reason || 'Hospital refund settlement',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * 5. Get Statutory GST Receipt Data (Scoped by Caller Identity)
   */
  async getReceiptData(invoiceNumber: string, requestingUser?: any) {
    const invoice = await this.prisma.billingInvoice.findFirst({
      where: { invoiceNumber },
      include: {
        patient: { include: { user: true } },
        facility: true,
        items: true,
        payments: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceNumber} not found.`);
    }

    if (requestingUser) {
      this.assertPatientOwnershipOrStaffFacility(requestingUser, invoice.patient, invoice.facilityId);
    }

    return {
      invoiceNumber: invoice.invoiceNumber,
      date: invoice.createdAt,
      hospital: {
        name: invoice.facility.name,
        address: `${invoice.facility.address}, ${invoice.facility.city}, ${invoice.facility.state} - ${invoice.facility.postalCode}`,
        phone: invoice.facility.phone,
        gstin: '09AABCM1234F1Z8',
      },
      patient: {
        name: `${invoice.patient.user.firstName} ${invoice.patient.user.lastName}`,
        email: invoice.patient.user.email,
        phone: invoice.patient.phone || invoice.patient.user.phone,
        uhid: invoice.patient.address?.includes('UHID: ')
          ? invoice.patient.address.split('|')[0].replace('UHID: ', '').trim()
          : `UHID-2026-${invoice.patient.id.slice(0, 6).toUpperCase()}`,
      },
      items: invoice.items.map((item) => ({
        description: item.itemName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        taxPercent: item.taxPercent,
        total: item.totalPrice,
      })),
      subtotal: invoice.subtotal,
      taxAmount: invoice.taxAmount,
      totalAmount: invoice.totalAmount,
      paymentStatus: invoice.paymentStatus,
      paymentMethod: invoice.payments[0]?.paymentMethod || 'ONLINE_RAZORPAY',
      transactionReference: invoice.payments[0]?.transactionReference || 'RZP-PAID',
    };
  }

  /**
   * 6. Signed Razorpay Clinical Payment Webhook Handler (Idempotent & Durable)
   */
  async handleRazorpayWebhook(payload: any, razorpaySignature?: string, rawBody?: Buffer | string) {
    const webhookSecret =
      process.env.NODE_ENV === 'production'
        ? process.env.RAZORPAY_WEBHOOK_SECRET
        : process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
    if (!webhookSecret) {
      throw new BadRequestException('Razorpay webhook secret is not configured.');
    }
    if (!razorpaySignature || typeof razorpaySignature !== 'string') {
      throw new ForbiddenException('Missing X-Razorpay-Signature header.');
    }

    const bodyString = rawBody ? rawBody.toString('utf8') : JSON.stringify(payload ?? {});
    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(bodyString).digest('hex');

    let sigValid = false;
    try {
      const a = Buffer.from(expectedSig, 'hex');
      const b = Buffer.from(razorpaySignature, 'hex');
      sigValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      sigValid = false;
    }
    if (!sigValid) {
      throw new ForbiddenException('Invalid Razorpay webhook signature.');
    }

    const paymentEntity = payload?.payload?.payment?.entity;
    const eventId = paymentEntity?.id
      ? `pay_wh:${payload.event || 'payment'}:${paymentEntity.id}`
      : `pay_wh:${payload?.event || 'unknown'}:${crypto.createHash('sha256').update(bodyString).digest('hex').slice(0, 16)}`;

    const payloadHash = crypto.createHash('sha256').update(bodyString).digest('hex');

    if ((this.prisma as any).paymentWebhookEvent?.findUnique) {
      const existingWebhook = await (this.prisma as any).paymentWebhookEvent
        .findUnique({ where: { eventId } })
        .catch(() => null);
      if (existingWebhook) {
        return { received: true, gateway: 'RAZORPAY', status: 'ALREADY_PROCESSED' };
      }
      await (this.prisma as any).paymentWebhookEvent
        .create({
          data: {
            provider: 'RAZORPAY',
            eventId,
            eventType: payload?.event || 'unknown',
            signatureValid: true,
            payloadHash,
            status: 'PROCESSED',
          },
        })
        .catch(() => null);
    } else if ((this.prisma as any).auditEvent?.findFirst) {
      const alreadyProcessed = await (this.prisma as any).auditEvent
        .findFirst({
          where: { action: 'PAYMENT_WEBHOOK_PROCESSED', resource: eventId },
        })
        .catch(() => null);
      if (alreadyProcessed) {
        return { received: true, gateway: 'RAZORPAY', status: 'ALREADY_PROCESSED' };
      }
      await (this.prisma as any).auditEvent
        .create({
          data: {
            role: 'SYSTEM_WEBHOOK',
            action: 'PAYMENT_WEBHOOK_PROCESSED',
            resource: eventId,
            details: JSON.stringify({ event: payload?.event, orderId: paymentEntity?.order_id }),
          },
        })
        .catch(() => null);
    }

    if (payload?.event === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
      let cached: any = null;
      if ((this.prisma as any).paymentOrder?.findUnique) {
        const dbOrder = await (this.prisma as any).paymentOrder
          .findUnique({ where: { providerOrderId: paymentEntity.order_id } })
          .catch(() => null);
        if (dbOrder) {
          cached = {
            patientId: dbOrder.patientId,
            facilityId: dbOrder.facilityId,
            context: dbOrder.context,
            amount: dbOrder.amountMinor / 100,
            entityId: dbOrder.entityId,
          };
        }
      }
      if (!cached) {
        const persistedOrder = await (this.prisma as any).auditEvent
          ?.findFirst?.({
            where: { action: 'PAYMENT_ORDER_CREATED', resource: paymentEntity.order_id },
            orderBy: { createdAt: 'desc' },
          })
          .catch(() => null);
        cached = persistedOrder?.details ? JSON.parse(persistedOrder.details) : null;
      }

      if (cached) {
        const expectedBody = `${paymentEntity.order_id}|${paymentEntity.id}`;
        const internalSig = crypto.createHmac('sha256', this.getRazorpayKeySecret()).update(expectedBody).digest('hex');
        await this.verifyPayment({
          razorpayOrderId: paymentEntity.order_id,
          razorpayPaymentId: paymentEntity.id,
          razorpaySignature: internalSig,
          patientId: cached.patientId,
          facilityId: cached.facilityId,
          context: cached.context,
          amount: cached.amount,
          entityId: cached.entityId,
        });
      }
    }

    if (payload?.event === 'payment.failed' && paymentEntity?.order_id) {
      await this.markOrderFailed(
        {
          razorpayOrderId: paymentEntity.order_id,
          reason: paymentEntity.error_description || paymentEntity.error_reason || 'Razorpay payment failed',
        },
        undefined,
      );
    }

    return {
      received: true,
      gateway: 'RAZORPAY',
      event: payload?.event || 'unknown',
      status: 'PROCESSED_SUCCESSFULLY',
    };
  }

  /**
   * 6b. Mark Payment Failed & Release Slot Lock for Retry / Rebooking
   */
  async markOrderFailed(
    dto: { razorpayOrderId: string; reason?: string },
    requestingUser?: any,
  ) {
    if (!dto?.razorpayOrderId) {
      throw new BadRequestException('razorpayOrderId is required.');
    }

    const dbOrder = (this.prisma as any).paymentOrder?.findUnique
      ? await (this.prisma as any).paymentOrder
          .findUnique({ where: { providerOrderId: dto.razorpayOrderId } })
          .catch(() => null)
      : null;

    if (dbOrder && requestingUser && !this.isSuperAdmin(requestingUser)) {
      const role = this.getRoleCode(requestingUser);
      if (role === RoleCode.PATIENT && dbOrder.patientId) {
        const pat = await this.prisma.patientProfile.findUnique({
          where: { userId: requestingUser.id || requestingUser.userId },
          select: { id: true },
        });
        if (!pat || pat.id !== dbOrder.patientId) {
          throw new ForbiddenException('Access denied: Cannot update payment order for another patient.');
        }
      }
    }

    if (dbOrder && dbOrder.status === 'CAPTURED') {
      return { success: true, status: 'ALREADY_CAPTURED', orderId: dto.razorpayOrderId };
    }

    if ((this.prisma as any).paymentOrder?.updateMany) {
      await (this.prisma as any).paymentOrder
        .updateMany({
          where: { providerOrderId: dto.razorpayOrderId, status: { in: ['CREATED', 'AUTHORIZED'] } },
          data: {
            status: 'FAILED',
            failureReason: dto.reason || 'Payment failed or cancelled by patient',
            failedAt: new Date(),
          },
        })
        .catch(() => null);
    }

    if (dbOrder?.entityId && (this.prisma as any).appointment?.updateMany) {
      await (this.prisma as any).appointment
        .updateMany({
          where: { id: dbOrder.entityId, status: 'PENDING_PAYMENT' as any },
          data: {
            paymentStatus: PaymentStatus.FAILED,
            slotLockExpiresAt: new Date(),
          },
        })
        .catch(() => null);
    }

    if (dbOrder?.patientId && this.notificationService) {
      const pat = await this.prisma.patientProfile
        .findUnique({ where: { id: dbOrder.patientId }, select: { userId: true } })
        .catch(() => null);
      if (pat?.userId) {
        await this.notificationService
          .createNotification({
            userId: pat.userId,
            type: 'BILLING' as any,
            title: 'Payment Failed',
            message: `Your consultation payment (${dto.razorpayOrderId}) did not complete: ${dto.reason || 'Please retry payment to confirm your slot.'}`,
            entityType: 'Appointment',
            entityId: dbOrder.entityId || dto.razorpayOrderId,
          })
          .catch(() => null);
      }
    }

    return {
      success: true,
      status: 'FAILED',
      orderId: dto.razorpayOrderId,
      slotReleased: Boolean(dbOrder?.entityId),
    };
  }

  /**
   * 7. Financial Reconciliation Report (Orders vs Invoices vs Transactions)
   */
  async getReconciliationReport(facilityId: string | undefined, requestingUser?: any) {
    const resolvedFacilityId = facilityId || this.getUserFacilityId(requestingUser);
    if (!resolvedFacilityId && !this.isSuperAdmin(requestingUser)) {
      throw new ForbiddenException('Facility context is required for financial reconciliation.');
    }

    const orderWhere: any = resolvedFacilityId ? { facilityId: resolvedFacilityId } : {};
    const invWhere: any = resolvedFacilityId ? { facilityId: resolvedFacilityId } : {};

    const orders: any[] = (this.prisma as any).paymentOrder?.findMany
      ? await (this.prisma as any).paymentOrder.findMany({ where: orderWhere, orderBy: { createdAt: 'desc' }, take: 200 })
      : [];
    const invoices = await this.prisma.billingInvoice.findMany({
      where: invWhere,
      include: { payments: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const capturedOrders = orders.filter((o) => o.status === 'CAPTURED');
    const capturedMinor = capturedOrders.reduce((sum, o) => sum + Number(o.amountMinor || 0), 0);
    const settledPaise = Math.round(
      invoices
        .filter((i) => i.paymentStatus === PaymentStatus.PAID)
        .reduce((sum, i) => sum + Number(i.amountPaid || 0) * 100, 0),
    );

    const unmatchedOrders = capturedOrders.filter((o) => !o.invoiceId).map((o) => o.providerOrderId);

    return {
      facilityId: resolvedFacilityId || 'ALL',
      totalOrders: orders.length,
      capturedOrders: capturedOrders.length,
      totalCapturedAmount: capturedMinor / 100,
      totalSettledInvoiceAmount: settledPaise / 100,
      varianceAmount: (capturedMinor - settledPaise) / 100,
      unmatchedOrderIds: unmatchedOrders,
      reconciled: unmatchedOrders.length === 0 && capturedMinor === settledPaise,
      generatedAt: new Date().toISOString(),
    };
  }
}
