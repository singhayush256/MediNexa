import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';
import jsonwebtoken from 'jsonwebtoken';
const jwt: any = (jsonwebtoken as any).default || jsonwebtoken;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { HospitalTenantGuard } from '../dist/common/guards/hospital-tenant.guard.js';
import { PaymentService } from '../dist/payments/payment.service.js';
import { BackupService } from '../dist/backup/backup.service.js';
import { SubscriptionsService } from '../dist/subscriptions/subscriptions.service.js';
import { AttachmentService } from '../dist/attachment/attachment.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { PatientService } from '../dist/patient/patient.service.js';
import { LocationIqService } from '../dist/location/locationiq.service.js';
import { OtpService } from '../dist/auth/otp.service.js';

describe('MediNexa P0 & P1 Security Remediation Regression Suite', () => {
  // =========================================================================
  // P0-1: TOTP Password Reset Takeover Prevention
  // =========================================================================
  describe('P0-1: TOTP Password Reset Account Takeover', () => {
    it('auth.service.ts never returns manualSetupKey, qrCodeUrl, or resetSessionToken in forgotPasswordOtp', () => {
      const authSrc = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'auth', 'auth.service.ts'),
        'utf8',
      );
      const forgotStart = authSrc.indexOf('async forgotPasswordOtp(');
      const forgotEnd = authSrc.indexOf('/**', forgotStart);
      const forgotBlock = authSrc.slice(forgotStart, forgotEnd);

      assert.strictEqual(forgotBlock.includes('generateSetupCredentials'), false);
      assert.strictEqual(forgotBlock.includes('manualSetupKey'), false);
      assert.strictEqual(forgotBlock.includes('qrCodeUrl'), false);
      assert.strictEqual(forgotBlock.includes('resetSessionToken'), false);
    });

    it('resetPasswordOtp never verifies against a client-supplied resetSessionToken', () => {
      const authSrc = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'auth', 'auth.service.ts'),
        'utf8',
      );
      const resetStart = authSrc.indexOf('async resetPasswordOtp(');
      const getMeStart = authSrc.indexOf('async getMe(');
      const resetBlock = authSrc.slice(resetStart, getMeStart);

      assert.strictEqual(resetBlock.includes('jwtService.verify'), false);
      assert.strictEqual(resetBlock.includes('payload.encryptedSecret'), false);
      assert.strictEqual(resetBlock.includes('revokeAllUserTokens'), true);
    });
  });

  // =========================================================================
  // P0-2: Production Payment & Signature Bypass Prevention
  // =========================================================================
  describe('P0-2: Production Payment & Signature Bypass', () => {
    it('blocks DEMO_ prefixes, simulationState, and simulatePayment in NODE_ENV=production', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      process.env.RAZORPAY_KEY_ID = 'rzp_live_test';
      process.env.RAZORPAY_KEY_SECRET = 'live_secret_test';
      try {
        const svc = new PaymentService({} as any);
        assert.strictEqual(svc.isDemoMode(), false);

        await assert.rejects(
          () =>
            svc.verifyPayment(
              {
                razorpayOrderId: 'DEMO_ORD_123',
                patientId: 'pat-1',
                context: 'CONSULTATION',
                amount: 500,
              },
              { id: 'user-1', roleCode: 'PATIENT' },
            ),
          /strictly forbidden in production/i,
        );

        await assert.rejects(
          () =>
            svc.verifyPayment(
              {
                razorpayOrderId: 'order_123',
                patientId: 'pat-1',
                context: 'CONSULTATION',
                amount: 500,
                simulationState: 'SUCCESS',
              },
              { id: 'user-1', roleCode: 'PATIENT' },
            ),
          /strictly forbidden in production/i,
        );

        await assert.rejects(
          () =>
            svc.simulatePayment(
              {
                razorpayOrderId: 'order_123',
                patientId: 'pat-1',
                context: 'CONSULTATION',
                amount: 500,
              },
              { id: 'user-1', roleCode: 'PATIENT' },
            ),
          /strictly disabled in production/i,
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('rejects invalid Razorpay HMAC signatures in live mode and blocks patient self-refunds', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      process.env.RAZORPAY_KEY_ID = 'rzp_live_test';
      process.env.RAZORPAY_KEY_SECRET = 'live_secret_test';
      try {
        const mockPrisma: any = {
          billingInvoice: {
            findFirst: async () => ({
              id: 'inv-1',
              invoiceNumber: 'INV-1',
              facilityId: 'fac-1',
              amountPaid: 500,
              paymentStatus: 'PAID',
            }),
          },
        };
        const svc = new PaymentService(mockPrisma);

        await assert.rejects(
          () =>
            svc.verifyPayment(
              {
                razorpayOrderId: 'order_real_1',
                razorpayPaymentId: 'pay_real_1',
                razorpaySignature: '0000deadbeef',
                patientId: 'pat-1',
                context: 'CONSULTATION',
                amount: 500,
              },
              { id: 'user-1', roleCode: 'PATIENT' },
            ),
          /signature verification failed/i,
        );

        await assert.rejects(
          () =>
            svc.processRefund(
              { paymentId: 'pay-1', invoiceNumber: 'INV-1' },
              { id: 'user-1', roleCode: 'PATIENT' },
            ),
          /not permitted to self-issue refunds/i,
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });

  // =========================================================================
  // P0-3: Global HospitalTenantGuard Execution-Order Fix
  // =========================================================================
  describe('P0-3: Global HospitalTenantGuard Fail-Closed Enforcement', () => {
    const makeCtx = (req: any, guards: any[] = []): any => ({
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => {
        const fn = () => {};
        Reflect.defineMetadata('__guards__', guards, fn);
        return fn;
      },
      getClass: () => {
        class Dummy {}
        return Dummy;
      },
    });

    it('rejects unauthenticated requests to protected tenant routes', () => {
      const guard = new HospitalTenantGuard();
      assert.throws(
        () =>
          guard.canActivate(
            makeCtx({ originalUrl: '/api/v1/patients', headers: {}, query: {} }),
          ),
        /Authentication required/i,
      );
    });

    it('allows explicit public routes without authentication', () => {
      const guard = new HospitalTenantGuard();
      assert.strictEqual(
        guard.canActivate(
          makeCtx({ originalUrl: '/api/v1/health', headers: {}, query: {} }),
        ),
        true,
      );
    });

    it('blocks cross-hospital requests even when req.user is not yet populated (Bearer JWT resolved in guard)', () => {
      const secret = 'test-tenant-secret-123';
      const prevSecret = process.env.JWT_SECRET;
      process.env.JWT_SECRET = secret;
      try {
        const token = jwt.sign(
          { sub: 'doc-1', email: 'doc@hospa.com', roleCode: 'DOCTOR', facilityId: 'HOSPITAL_A' },
          secret,
        );
        const guard = new HospitalTenantGuard();
        assert.throws(
          () =>
            guard.canActivate(
              makeCtx({
                originalUrl: '/api/v1/appointments',
                method: 'GET',
                url: '/api/v1/appointments?facilityId=HOSPITAL_B',
                headers: { authorization: `Bearer ${token}` },
                query: { facilityId: 'HOSPITAL_B' },
              }),
            ),
          /Cross-hospital access violation/i,
        );
      } finally {
        process.env.JWT_SECRET = prevSecret;
      }
    });
  });

  // =========================================================================
  // P0-4: WebSocket Room Isolation & Production JWT Secret Enforcement
  // =========================================================================
  describe('P0-4: WebSocket PHI Isolation & Secret Enforcement', () => {
    it('never calls global server.emit in BedGateway and enforces room-scoped emission', () => {
      const gateway = new BedGateway();
      const globalEmits: string[] = [];
      const roomEmits: Array<{ room: string; event: string }> = [];

      (gateway as any).server = {
        emit: (event: string) => globalEmits.push(event),
        to: (room: string) => ({
          emit: (event: string) => roomEmits.push({ room, event }),
        }),
      };

      gateway.emitAdmissionCreated({ facilityId: 'fac-A', patientUserId: 'pat-1' });
      gateway.emitNotificationCreated({ userId: 'pat-1', facilityId: 'fac-A' });
      gateway.emitAppointmentStatusChanged({ facilityId: 'fac-A', patientUserId: 'pat-1' });
      gateway.emitMedicineCommunicationChanged({ facilityId: 'fac-A', patientUserId: 'pat-1', enabled: true });

      assert.strictEqual(globalEmits.length, 0);
      assert.strictEqual(roomEmits.some((r) => r.room === 'facility_fac-A'), true);
      assert.strictEqual(roomEmits.some((r) => r.room === 'user_pat-1'), true);
      assert.strictEqual(roomEmits.some((r) => r.room === 'facility_fac-B'), false);
    });

    it('rejects WebSocket connections in production when JWT_SECRET is missing or dev fallback', () => {
      const prevEnv = process.env.NODE_ENV;
      const prevSecret = process.env.JWT_SECRET;
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      try {
        const gateway = new BedGateway();
        let disconnected = false;
        const fakeToken = jwt.sign(
          { sub: 'u1', roleCode: 'DOCTOR', facilityId: 'fac-1' },
          'medinexa-dev-jwt-secret-key-change-in-production-day2',
        );
        const fakeClient: any = {
          id: 'sock-1',
          handshake: { auth: { token: fakeToken }, headers: {}, query: {} },
          join: () => {},
          disconnect: () => {
            disconnected = true;
          },
        };
        gateway.handleConnection(fakeClient);
        assert.strictEqual(disconnected, true);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.JWT_SECRET = prevSecret;
      }
    });
  });

  // =========================================================================
  // P1-1: Cross-Tenant Backup Isolation & Encryption
  // =========================================================================
  describe('P1-1: Cross-Tenant Backup Isolation', () => {
    it('prevents Hospital A Admin from listing or downloading Hospital B backups', async () => {
      const mockPrisma: any = {
        patientProfile: { findMany: async () => [] },
        appointment: { findMany: async () => [] },
        billingInvoice: { findMany: async () => [] },
        prescription: { findMany: async () => [] },
        labOrder: { findMany: async () => [] },
        admission: { findMany: async () => [] },
        auditEvent: { create: async () => ({}) },
      };

      const svc = new BackupService(mockPrisma);
      const adminA = { id: 'adm-a', roleCode: 'HOSPITAL_ADMIN', facilityId: 'HOSP_A' };
      const adminB = { id: 'adm-b', roleCode: 'HOSPITAL_ADMIN', facilityId: 'HOSP_B' };

      const metaB = await svc.createBackup('MANUAL', adminB);
      assert.strictEqual(metaB.encrypted, true);
      assert.strictEqual(metaB.facilityId, 'HOSP_B');

      const listForA = svc.getBackups(adminA);
      assert.strictEqual(listForA.some((m) => m.id === metaB.id), false);

      await assert.rejects(
        () => svc.getBackupDownload(metaB.id, adminA),
        /Cross-hospital backup access denied/i,
      );
    });
  });

  // =========================================================================
  // P1-2: Stripe & Razorpay Webhook Verification + Idempotency
  // =========================================================================
  describe('P1-2: Stripe & Razorpay Webhook Verification', () => {
    it('rejects invalid Stripe and Razorpay signatures and handles valid webhooks idempotently', async () => {
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_stripe';
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_rzp';

      const svc = new SubscriptionsService({} as any);
      const stripePayload = { id: 'evt_1', type: 'invoice.payment_succeeded' };
      const rawStripe = JSON.stringify(stripePayload);
      const ts = '1700000000';
      const validStripeSig = crypto
        .createHmac('sha256', 'whsec_test_stripe')
        .update(`${ts}.${rawStripe}`)
        .digest('hex');

      await assert.rejects(
        () => svc.handleStripeWebhook(stripePayload, `t=${ts},v1=deadbeef`, rawStripe),
        /Invalid Stripe webhook signature/i,
      );

      const first = await svc.handleStripeWebhook(stripePayload, `t=${ts},v1=${validStripeSig}`, rawStripe);
      assert.strictEqual(first.status, 'PROCESSED_SUCCESSFULLY');
      const replay = await svc.handleStripeWebhook(stripePayload, `t=${ts},v1=${validStripeSig}`, rawStripe);
      assert.strictEqual(replay.status, 'ALREADY_PROCESSED');

      const rzpPayload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_99' } } } };
      const rawRzp = JSON.stringify(rzpPayload);
      const validRzpSig = crypto.createHmac('sha256', 'whsec_test_rzp').update(rawRzp).digest('hex');

      await assert.rejects(
        () => svc.handleRazorpayWebhook(rzpPayload, 'bad_sig', rawRzp),
        /Invalid Razorpay webhook signature/i,
      );

      const rzpOk = await svc.handleRazorpayWebhook(rzpPayload, validRzpSig, rawRzp);
      assert.strictEqual(rzpOk.status, 'PROCESSED_SUCCESSFULLY');
    });
  });

  // =========================================================================
  // P1-3: Universal Patient Cross-Hospital Staff Access Prevention
  // =========================================================================
  describe('P1-3: Universal Patient Cross-Hospital Staff Access', () => {
    it('blocks Hospital A staff from viewing a self-registered universal patient (facilityId: null) without registration/encounter', async () => {
      const mockPrisma: any = {
        patientProfile: {
          findUnique: async () => ({
            id: 'pat-univ-1',
            userId: 'user-univ-1',
            user: { id: 'user-univ-1', facilityId: null, firstName: 'Riya', lastName: 'Sharma' },
            emergencyContacts: [],
          }),
        },
        hospitalPatientRegistration: { findFirst: async () => null },
        admission: { findFirst: async () => null },
        appointment: { findFirst: async () => null },
        clinicalEncounter: { findFirst: async () => null },
      };

      const svc = new PatientService(mockPrisma, {} as any, {} as any, {} as any);
      await assert.rejects(
        () => svc.getPatientById('pat-univ-1', { id: 'doc-a', roleCode: 'DOCTOR', facilityId: 'HOSP_A' }),
        /Cross-hospital access violation/i,
      );
    });
  });

  // =========================================================================
  // P1-4: File Upload Magic-Byte Validation & Safe Download Headers
  // =========================================================================
  describe('P1-4: Attachment Upload Signature & Header Security', () => {
    it('rejects PE executables and application/octet-stream uploads', async () => {
      const svc = new AttachmentService({} as any, {} as any);
      const peBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ header

      await assert.rejects(
        () =>
          svc.uploadAttachment(
            {
              originalname: 'malware.exe',
              mimetype: 'application/octet-stream',
              size: peBuffer.length,
              buffer: peBuffer,
            },
            { patientId: 'pat-1', category: 'GENERAL_DOCUMENT' } as any,
            { id: 'doc-1', facilityId: 'fac-1', roleCode: 'DOCTOR' },
          ),
        /Unsupported file MIME type/i,
      );

      await assert.rejects(
        () =>
          svc.uploadAttachment(
            {
              originalname: 'malware.dcm',
              mimetype: 'application/octet-stream',
              size: peBuffer.length,
              buffer: peBuffer,
            },
            { patientId: 'pat-1', category: 'GENERAL_DOCUMENT' } as any,
            { id: 'doc-1', facilityId: 'fac-1', roleCode: 'DOCTOR' },
          ),
        /Executable or active script payloads are strictly prohibited/i,
      );

      await assert.rejects(
        () =>
          svc.uploadAttachment(
            {
              originalname: 'fake.pdf',
              mimetype: 'application/pdf',
              size: peBuffer.length,
              buffer: peBuffer,
            },
            { patientId: 'pat-1', category: 'GENERAL_DOCUMENT' } as any,
            { id: 'doc-1', facilityId: 'fac-1', roleCode: 'DOCTOR' },
          ),
        /Executable or active script payloads are strictly prohibited/i,
      );
    });
  });

  // =========================================================================
  // P1-5: Cryptographically Secure Staff Invitation Tokens
  // =========================================================================
  describe('P1-5: Cryptographic Staff Invitation Tokens', () => {
    it('hrms.service.ts uses crypto.randomBytes and stores SHA-256 hash instead of Math.random()', () => {
      const hrmsSrc = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'hrms', 'hrms.service.ts'),
        'utf8',
      );
      const inviteStart = hrmsSrc.indexOf('async sendEmployeeInvitation(');
      const inviteEnd = hrmsSrc.indexOf('async getEmployeeById(');
      const inviteBlock = hrmsSrc.slice(inviteStart, inviteEnd);

      assert.strictEqual(inviteBlock.includes('Math.random'), false);
      assert.strictEqual(inviteBlock.includes('crypto.randomBytes(32)'), true);
      assert.strictEqual(inviteBlock.includes("createHash('sha256')"), true);
    });
  });

  // =========================================================================
  // Section 5 Additional Coverage: Raw-Body Webhooks, WS Rooms, Nullable LocationIQ, Scan Policy & OTP Replay
  // =========================================================================
  describe('Section 5 Closure: Additional Security Regression Coverage', () => {
    it('P0-1: OtpService rejects OTP replay after single-use verification', async () => {
      const otpSvc = new OtpService();
      const sent = await otpSvc.generateAndSendOtp('patient.replay@medinexa.in', 'PASSWORD_RESET', { userId: 'u-1' });
      const code = sent.previewOtp!;
      const first = await otpSvc.verifyOtp('patient.replay@medinexa.in', code, 'PASSWORD_RESET');
      assert.strictEqual(first.success, true);

      await assert.rejects(
        () => otpSvc.verifyOtp('patient.replay@medinexa.in', code, 'PASSWORD_RESET'),
        /No active OTP found/i,
      );
    });

    it('P0-3: HospitalTenantGuard fails closed in production when JWT_SECRET is missing', () => {
      const prevEnv = process.env.NODE_ENV;
      const prevSecret = process.env.JWT_SECRET;
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      try {
        const guard = new HospitalTenantGuard();
        const ctx: any = {
          switchToHttp: () => ({
            getRequest: () => ({
              originalUrl: '/api/v1/patients',
              headers: { authorization: 'Bearer any.jwt.token' },
              query: {},
            }),
          }),
          getHandler: () => () => {},
          getClass: () => class Dummy {},
        };
        assert.throws(() => guard.canActivate(ctx), /Authentication configuration error/i);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.JWT_SECRET = prevSecret;
      }
    });

    it('P0-4: BedGateway blocks unauthorized join_facility, join_user, and join_role', () => {
      const gateway = new BedGateway();
      const joinedRooms: string[] = [];
      const mockClient: any = {
        user: { sub: 'doc-1', roleCode: 'DOCTOR', facilityId: 'HOSP_A', email: 'doc@hospa.com' },
        join: (room: string) => joinedRooms.push(room),
      };

      gateway.handleJoinFacility(mockClient, { facilityId: 'HOSP_B' });
      gateway.handleJoinUser(mockClient, { userId: 'other-user-2' });
      gateway.handleJoinRole(mockClient, { facilityId: 'HOSP_A', roleCode: 'HOSPITAL_ADMIN' });

      assert.strictEqual(joinedRooms.length, 0);

      gateway.handleJoinFacility(mockClient, { facilityId: 'HOSP_A' });
      assert.deepStrictEqual(joinedRooms, ['facility_HOSP_A']);
    });

    it('P1-1: BackupService encrypts data at rest, blocks cross-tenant restore, and requires key in production', async () => {
      const mockPrisma: any = {
        patientProfile: { findMany: async () => [{ id: 'p-1', user: { id: 'u-1', email: 'a@b.com', firstName: 'A', lastName: 'B', phone: null, facilityId: 'HOSP_A', status: 'ACTIVE' } }] },
        appointment: { findMany: async () => [] },
        billingInvoice: { findMany: async () => [] },
        prescription: { findMany: async () => [] },
        labOrder: { findMany: async () => [] },
        admission: { findMany: async () => [] },
        auditEvent: { create: async () => ({}) },
      };

      const svc = new BackupService(mockPrisma);
      const adminA = { id: 'adm-a', roleCode: 'HOSPITAL_ADMIN', facilityId: 'HOSP_A' };
      const adminB = { id: 'adm-b', roleCode: 'HOSPITAL_ADMIN', facilityId: 'HOSP_B' };
      const metaA = await svc.createBackup('MANUAL', adminA);

      const rawEntry = (svc as any).backupStore.get(metaA.id);
      assert.strictEqual(typeof rawEntry.encryptedPayload, 'string');
      assert.strictEqual(rawEntry.encryptedPayload.includes('a@b.com'), false);

      await assert.rejects(() => svc.restoreBackup(metaA.id, adminB), /Cross-hospital backup restore denied/i);

      const prevEnv = process.env.NODE_ENV;
      const prevBk = process.env.BACKUP_ENCRYPTION_KEY;
      const prevJwt = process.env.JWT_SECRET;
      process.env.NODE_ENV = 'production';
      delete process.env.BACKUP_ENCRYPTION_KEY;
      delete process.env.JWT_SECRET;
      try {
        const prodSvc = new BackupService(mockPrisma);
        await assert.rejects(() => prodSvc.createBackup('MANUAL', adminA), /BACKUP_ENCRYPTION_KEY/i);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.BACKUP_ENCRYPTION_KEY = prevBk;
        process.env.JWT_SECRET = prevJwt;
      }
    });

    it('P1-2: Stripe and Razorpay webhooks verify against exact rawBody Buffer', async () => {
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_raw_stripe';
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_raw_rzp';

      const svc = new SubscriptionsService({} as any);
      const payload = { id: 'evt_raw_1', type: 'invoice.paid' };
      const rawBuffer = Buffer.from('{  "id": "evt_raw_1",   "type": "invoice.paid"  }', 'utf8');
      const ts = '1700000100';
      const sigForRaw = crypto
        .createHmac('sha256', 'whsec_raw_stripe')
        .update(`${ts}.${rawBuffer.toString('utf8')}`)
        .digest('hex');

      const ok = await svc.handleStripeWebhook(payload, `t=${ts},v1=${sigForRaw}`, rawBuffer);
      assert.strictEqual(ok.status, 'PROCESSED_SUCCESSFULLY');

      const rzpPayload = { event: 'subscription.charged', payload: { payment: { entity: { id: 'pay_raw_1' } } } };
      const rzpRaw = Buffer.from('{ "event": "subscription.charged", "payload": { "payment": { "entity": { "id": "pay_raw_1" } } } }', 'utf8');
      const rzpSig = crypto.createHmac('sha256', 'whsec_raw_rzp').update(rzpRaw.toString('utf8')).digest('hex');

      const rzpOk = await svc.handleRazorpayWebhook(rzpPayload, rzpSig, rzpRaw);
      assert.strictEqual(rzpOk.status, 'PROCESSED_SUCCESSFULLY');
    });

    it('P1-4: AttachmentService rejects upload when REQUIRE_MALWARE_SCAN=true and no scanner is configured', async () => {
      const prevReq = process.env.REQUIRE_MALWARE_SCAN;
      const prevUrl = process.env.MALWARE_SCANNER_URL;
      const prevHost = process.env.CLAMAV_HOST;
      process.env.REQUIRE_MALWARE_SCAN = 'true';
      delete process.env.MALWARE_SCANNER_URL;
      delete process.env.CLAMAV_HOST;
      try {
        const svc = new AttachmentService({} as any, {} as any);
        const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n', 'utf8');
        await assert.rejects(
          () =>
            svc.uploadAttachment(
              { originalname: 'report.pdf', mimetype: 'application/pdf', size: pdfBuf.length, buffer: pdfBuf },
              { patientId: 'pat-1', category: 'LAB_REPORT' } as any,
              { id: 'doc-1', facilityId: 'fac-1', roleCode: 'DOCTOR' },
            ),
          /Malware scanning is required but no scanner is configured/i,
        );
      } finally {
        process.env.REQUIRE_MALWARE_SCAN = prevReq;
        process.env.MALWARE_SCANNER_URL = prevUrl;
        process.env.CLAMAV_HOST = prevHost;
      }
    });

    it('LocationIQ: findMergedNearbyHospitals preserves null address, city, and state without fake fallbacks', async () => {
      const mockPrisma: any = {
        facility: {
          findMany: async () => [
            {
              id: 'fac-null-1',
              name: 'Rural Clinic',
              address: null,
              city: null,
              state: null,
              phone: null,
              email: null,
              facilityType: 'CLINIC',
              rating: null,
              latitude: 28.6139,
              longitude: 77.209,
              isActive: true,
              beds: [],
              bedStatus: null,
            },
          ],
        },
      };

      const prevKey = process.env.LOCATIONIQ_API_KEY;
      const prevToken = process.env.LOCATIONIQ_TOKEN;
      delete process.env.LOCATIONIQ_API_KEY;
      delete process.env.LOCATIONIQ_TOKEN;
      try {
        const svc = new LocationIqService(mockPrisma);
        const res = await svc.findMergedNearbyHospitals({ latitude: 28.6139, longitude: 77.209, radiusKm: 10, search: 'clinic' });
        assert.strictEqual(res.hospitals.length, 1);
        assert.strictEqual(res.hospitals[0].address, null);
        assert.strictEqual(res.hospitals[0].city, null);
        assert.strictEqual(res.hospitals[0].state, null);
      } finally {
        process.env.LOCATIONIQ_API_KEY = prevKey;
        process.env.LOCATIONIQ_TOKEN = prevToken;
      }
    });
  });
});
