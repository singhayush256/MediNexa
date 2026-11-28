import { Injectable, BadRequestException, NotFoundException, ForbiddenException, Logger, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { ClinicalEventBusService } from '../common/events/clinical-event-bus.service';
import { PaymentStatus, InvoiceStatus, PaymentMethod, AppointmentStatus, SessionStatus } from '@prisma/client';
import { RoleCode } from '@medinexa/types';

export interface CreateOrderDto {
  amount: number; // in Rupees
  context: 'APPOINTMENT' | 'CONSULTATION' | 'LAB' | 'PHARMACY' | 'ADMISSION_ADVANCE';
  patientId: string;
  facilityId?: string;
  entityId?: string; // appointmentId, labOrderId, prescriptionId, admissionId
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
  private readonly pendingOrders = new Map<
    string,
    {
      amount: number;
      patientId: string;
      facilityId: string;
      context: string;
      entityId?: string;
      isDemo: boolean;
      createdAt: number;
    }
  >();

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
   * Safe Demo Payment Mode
   * Strictly disabled in production environments.
   */
  public isDemoMode(): boolean {
    if (process.env.NODE_ENV === 'production') {
      return false;
    }
    return (
      process.env.DEMO_PAYMENT_MODE === 'true' ||
      process.env.DEMO_MODE === 'true' ||
      !process.env.RAZORPAY_KEY_ID ||
      !process.env.RAZORPAY_KEY_SECRET ||
      process.env.NODE_ENV !== 'production'
    );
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
  ) {}

  /**
   * 1. Create a Payment Order (with non-production Demo Mode Support)
   */
  async createOrder(dto: CreateOrderDto, requestingUser?: any) {
    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }

    const patient = await this.prisma.patientProfile.findUnique({
      where: { id: dto.patientId },
      include: { user: true },
    });
    if (!patient) {
      throw new BadRequestException('Patient not found.');
    }

    const facility =
      (dto.facilityId && (await this.prisma.facility.findUnique({ where: { id: dto.facilityId } }))) ||
      (await this.prisma.facility.findFirst());

    if (!facility) {
      throw new BadRequestException('Hospital facility not found.');
    }

    if (requestingUser) {
      this.assertPatientOwnershipOrStaffFacility(requestingUser, patient, facility.id);
    }

    // If an existing invoice is referenced, derive authoritative amount from server DB
    let authoritativeAmount = Number(dto.amount);
    if (dto.entityId) {
      const existingInvoice = await this.prisma.billingInvoice.findUnique({
        where: { id: dto.entityId },
      });
      if (existingInvoice) {
        if (existingInvoice.patientId !== patient.id) {
          throw new ForbiddenException('Invoice does not belong to the specified patient.');
        }
        authoritativeAmount =
          existingInvoice.balanceDue > 0 ? existingInvoice.balanceDue : existingInvoice.totalAmount;
      }
    }

    // Amount in Paise (INR smallest unit: 1 INR = 100 paise)
    const amountInPaise = Math.round(authoritativeAmount * 100);
    const orderTimestamp = Date.now();
    const isDemo = this.isDemoMode();
    const razorpayOrderId = isDemo
      ? `DEMO_ORD_${orderTimestamp}_${crypto.randomBytes(4).toString('hex')}`
      : `order_mdnx_${orderTimestamp}_${crypto.randomBytes(4).toString('hex')}`;

    this.pendingOrders.set(razorpayOrderId, {
      amount: authoritativeAmount,
      patientId: patient.id,
      facilityId: facility.id,
      context: dto.context,
      entityId: dto.entityId,
      isDemo,
      createdAt: orderTimestamp,
    });

    // GST calculation preview based on healthcare category
    let gstRate = 0;
    let hsnSacCode = 'SAC 999311';
    let serviceCategory = 'Healthcare Services (Exempt)';

    if (dto.context === 'PHARMACY') {
      gstRate = 0.12; // 12% GST on medicines (6% CGST + 6% SGST)
      hsnSacCode = 'HSN 3004';
      serviceCategory = 'Pharmaceutical Drugs & Medicines';
    } else if (dto.context === 'LAB') {
      gstRate = 0.05; // 5% GST or exempt depending on clinical panel
      hsnSacCode = 'SAC 999312';
      serviceCategory = 'Clinical Pathology & Diagnostic Imaging';
    } else {
      gstRate = 0.00; // OPD & Consultations exempt under GST Notification 12/2017
      hsnSacCode = 'SAC 999311';
      serviceCategory = 'Clinical Outpatient Services (Exempt)';
    }

    const taxableAmount = gstRate > 0 ? Math.round((authoritativeAmount / (1 + gstRate)) * 100) / 100 : authoritativeAmount;
    const gstAmount = Math.round((authoritativeAmount - taxableAmount) * 100) / 100;
    const cgst = Math.round((gstAmount / 2) * 100) / 100;
    const sgst = Math.round((gstAmount / 2) * 100) / 100;

    this.logger.log(`💳 [PAYMENT ORDER CREATED] ${isDemo ? '[DEMO MODE]' : ''} Order ${razorpayOrderId} for ₹${authoritativeAmount} (${dto.context})`);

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

    // Validate against server-side pending order if present
    const pendingOrder = dto.razorpayOrderId ? this.pendingOrders.get(dto.razorpayOrderId) : undefined;
    if (isProduction && !pendingOrder) {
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

    const facilityId = pendingOrder?.facilityId || dto.facilityId;
    const facility =
      (facilityId && (await this.prisma.facility.findUnique({ where: { id: facilityId } }))) ||
      (await this.prisma.facility.findFirst());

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

          if (linkedAppointment.status === AppointmentStatus.REQUESTED) {
            linkedAppointment = await (tx as any).appointment.update({
              where: { id: linkedAppointment.id },
              data: { status: AppointmentStatus.CONFIRMED },
              include: {
                doctor: { include: { user: true } },
                patient: { include: { user: true } },
                facility: true,
                telemedicineSession: true,
              },
            });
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

          // Auto-provision TelemedicineSession for TELEMEDICINE appointments if missing
          if (
            linkedAppointment.type === 'TELEMEDICINE' &&
            !linkedAppointment.telemedicineSession &&
            (tx as any).telemedicineSession?.create
          ) {
            const roomCode = crypto.randomBytes(4).toString('hex');
            const roomTok = crypto.randomBytes(12).toString('hex');
            linkedTelemedSession = await (tx as any).telemedicineSession.create({
              data: {
                appointmentId: linkedAppointment.id,
                facilityId: linkedAppointment.facilityId || facility.id,
                patientId: linkedAppointment.patientId,
                doctorId: linkedAppointment.doctorId,
                roomName: `telemed-room-${roomCode}`,
                roomToken: `token-rtc-${roomTok}`,
                status: SessionStatus.SCHEDULED,
                scheduledStartTime: linkedAppointment.appointmentDate || new Date(),
                notes: linkedAppointment.reason || 'Paid Telemedicine Video Consultation',
              },
            }).catch(() => null);
          } else {
            linkedTelemedSession = linkedAppointment.telemedicineSession || null;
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

      return {
        invoice: createdInvoice,
        transaction: createdTransaction,
        appointment: linkedAppointment,
        telemedSession: linkedTelemedSession,
      };
    });

    if (pendingOrder && dto.razorpayOrderId) {
      this.pendingOrders.delete(dto.razorpayOrderId);
    }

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

    await this.prisma.billingInvoice.update({
      where: { id: invoice.id },
      data: {
        paymentStatus: PaymentStatus.REFUNDED,
        invoiceStatus: InvoiceStatus.CANCELLED,
        balanceDue: 0,
        notes: `${invoice.notes || ''} | REFUNDED: ₹${refundAmount} (${dto.reason || 'Requested by hospital'}) Ref: ${refundReference}`,
      },
    });

    this.logger.log(`💸 [REFUND PROCESSED] Refunded ₹${refundAmount} for Invoice ${dto.invoiceNumber} (Refund ID: ${refundReference})`);

    return {
      success: true,
      invoiceNumber: invoice.invoiceNumber,
      refundId: refundReference,
      amountRefunded: refundAmount,
      status: 'REFUNDED',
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
}
