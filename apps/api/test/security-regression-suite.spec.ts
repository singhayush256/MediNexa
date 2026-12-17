import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';
import { of } from 'rxjs';
import { FieldEncryptionService } from '../dist/common/crypto/field-encryption.service.js';
import { SecurityAuditInterceptor } from '../dist/common/interceptors/security-audit.interceptor.js';
import { RefreshTokenService } from '../dist/auth/refresh-token.service.js';
import { isAllowedCorsOrigin } from '../dist/common/utils/cors-origin.util.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('MediNexa Security, Privacy & Regression Prevention Suite', () => {
  it('SEC-01: FieldEncryptionService requires dedicated ENCRYPTION_KEY in production, supports key rotation, and fails closed', () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      assert.throws(
        () =>
          new FieldEncryptionService({
            get: (k: string) => (k === 'JWT_SECRET' ? 'jwt-secret-only-should-never-be-used-for-encryption' : undefined),
          } as any),
        /ENCRYPTION_KEY/i,
      );

      const oldKey = 'old-encryption-key-at-least-32-chars-long-2025';
      const newKey = 'new-encryption-key-at-least-32-chars-long-2026';

      const svcOld = new FieldEncryptionService({
        get: (k: string) => (k === 'ENCRYPTION_KEY' ? oldKey : undefined),
      } as any);
      const cipherOld = svcOld.encrypt('ABHA-91-1234-5678-9012');
      assert.ok(cipherOld.startsWith('enc:v1:'));
      assert.ok(!cipherOld.includes('ABHA-91'));

      const svcRotated = new FieldEncryptionService({
        get: (k: string) =>
          k === 'ENCRYPTION_KEY' ? newKey : k === 'ENCRYPTION_KEY_PREVIOUS' ? oldKey : undefined,
      } as any);
      assert.strictEqual(svcRotated.decrypt(cipherOld), 'ABHA-91-1234-5678-9012');

      const reEncrypted = svcRotated.rotateCiphertext(cipherOld);
      assert.ok(reEncrypted.startsWith('enc:v1:'));
      assert.notStrictEqual(reEncrypted, cipherOld);

      assert.throws(() => svcRotated.decrypt('enc:v99:dead:beef:cafe'), /Unsupported encrypted field version/i);
      assert.throws(() => svcRotated.decrypt('enc:v1:001122:334455:corrupted'), /integrity verification failed/i);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('SEC-02: SecurityAuditInterceptor never logs request body values or PHI', () => {
    const capturedEvents: any[] = [];
    const prisma: any = {
      auditEvent: {
        create: async ({ data }: any) => {
          capturedEvents.push(data);
          return data;
        },
      },
    };
    const interceptor = new SecurityAuditInterceptor(prisma);
    const mockCtx: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          url: '/api/v1/ehr/encounters',
          route: { path: '/ehr/encounters' },
          headers: { 'user-agent': 'test-agent', 'x-request-id': 'req-123' },
          params: { patientId: 'PAT_1' },
          user: { id: 'DOC_1', roleCode: 'DOCTOR', facilityId: 'FAC_1' },
          body: {
            diagnosis: 'Sensitive Hypertension Stage 2',
            clinicalNotes: 'Private patient clinical narrative',
            abhaNumber: '91-9999-8888-7777',
            password: 'SecretPassword123!',
          },
        }),
        getResponse: () => ({ statusCode: 201 }),
      }),
    };

    interceptor.intercept(mockCtx, { handle: () => of({ ok: true }) }).subscribe();

    assert.strictEqual(capturedEvents.length, 1);
    const details = capturedEvents[0].details;
    assert.ok(!details.includes('Sensitive Hypertension Stage 2'));
    assert.ok(!details.includes('Private patient clinical narrative'));
    assert.ok(!details.includes('91-9999-8888-7777'));
    assert.ok(!details.includes('SecretPassword123!'));
    const parsed = JSON.parse(details);
    assert.strictEqual(parsed.body, undefined);
    assert.deepStrictEqual(parsed.submittedFieldKeys, ['diagnosis', 'clinicalNotes', 'abhaNumber', 'password']);
  });

  it('SEC-03: RefreshTokenService enforces atomic single-use rotation and fails closed in production if DB unavailable', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      // 1. Strict production fail-closed check
      process.env.NODE_ENV = 'production';
      const failingPrisma: any = {
        $executeRawUnsafe: async () => {
          throw new Error('DB down');
        },
        $queryRawUnsafe: async () => {
          throw new Error('DB down');
        },
      };
      const prodRts = new RefreshTokenService(failingPrisma);
      await assert.rejects(() => prodRts.createRefreshToken('USR_1'), /Session persistence unavailable/i);

      // 2. Concurrent rotation race prevention in memory/test mode
      process.env.NODE_ENV = 'test';
      const testRts = new RefreshTokenService(failingPrisma);
      const created = await testRts.createRefreshToken('USR_RACE');
      const [resA, resB] = await Promise.allSettled([
        testRts.rotateRefreshToken(created.refreshToken),
        testRts.rotateRefreshToken(created.refreshToken),
      ]);
      const fulfilledCount = [resA, resB].filter((r) => r.status === 'fulfilled').length;
      const rejectedCount = [resA, resB].filter((r) => r.status === 'rejected').length;
      assert.strictEqual(fulfilledCount, 1);
      assert.strictEqual(rejectedCount, 1);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('SEC-04..SEC-09: Static regression checks for demoSwitch, AI fallback, upload limits, /uploads/ cache, CORS, and CI audit', () => {
    const rootDir = path.resolve(__dirname, '..', '..', '..');

    const authSvcSrc = fs.readFileSync(path.join(rootDir, 'apps', 'api', 'src', 'auth', 'auth.service.ts'), 'utf8');
    assert.ok(authSvcSrc.includes("process.env.DEMO_MODE !== 'true'"), 'demoSwitch must require DEMO_MODE=true');
    assert.ok(!authSvcSrc.includes('findFirst({\n        where: { status: UserStatus.ACTIVE }'), 'arbitrary user fallback must stay removed');

    const aiRouteSrc = fs.readFileSync(path.join(rootDir, 'apps', 'web', 'app', 'api', 'v1', 'ai', 'chat', 'route.ts'), 'utf8');
    assert.ok(!aiRouteSrc.includes('Dr. Arvind Deshmukh'), 'AI route must not fabricate doctor names');
    assert.ok(!aiRouteSrc.includes('Dolo 650'), 'AI route must not fabricate medication dosages');

    const attachCtrlSrc = fs.readFileSync(path.join(rootDir, 'apps', 'api', 'src', 'attachment', 'attachment.controller.ts'), 'utf8');
    assert.ok(attachCtrlSrc.includes('fileSize:'), 'AttachmentController must enforce request-level fileSize limit');

    const mainSrc = fs.readFileSync(path.join(rootDir, 'apps', 'api', 'src', 'main.ts'), 'utf8');
    assert.ok(!mainSrc.includes("req.url.startsWith('/uploads/')"), '/uploads/ must not receive public Cache-Control');

    const ciSrc = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.ok(!ciSrc.includes('npm audit --omit=dev --audit-level=critical || true'), 'CI must not suppress critical npm audit failures');

    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      assert.strictEqual(isAllowedCorsOrigin('https://medinexa-medicalweb.vercel.app'), true);
      assert.strictEqual(isAllowedCorsOrigin('https://evil-attacker.example.com'), false);
      assert.strictEqual(isAllowedCorsOrigin('https://evil-phishing.vercel.app'), false);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
