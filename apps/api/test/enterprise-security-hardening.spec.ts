import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import 'reflect-metadata';
import jwt from 'jsonwebtoken';
import { Reflector } from '@nestjs/core';

import { RolesGuard } from '../dist/auth/guards/roles.guard.js';
import { HospitalTenantGuard } from '../dist/common/guards/hospital-tenant.guard.js';
import { JwtStrategy } from '../dist/auth/strategies/jwt.strategy.js';
import { RefreshTokenService } from '../dist/auth/refresh-token.service.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { BedGateway } from '../dist/bed/events/bed.gateway.js';
import { getJwtSecret, validateProductionEnvironment } from '../dist/common/utils/jwt-secret.util.js';
import { RoleCode, UserStatus } from '@medinexa/types';

function makeHttpContext(req: any, rolesMeta?: string[]) {
  const handler = () => {};
  const cls = class {};
  if (rolesMeta) {
    Reflect.defineMetadata('roles', rolesMeta, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as any;
}

describe('Enterprise Security & Multi-Tenant Negative Authorization Suite', () => {
  it('1. Fail-closed JWT secret & production startup environment validation', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    const prevDb = process.env.DATABASE_URL;
    const prevDemo = process.env.DEMO_MODE;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'medinexa-dev-jwt-secret-key-change-in-production-day2';
      assert.throws(() => getJwtSecret(), /FATAL SECURITY ERROR/);

      process.env.JWT_SECRET = 'short';
      assert.throws(() => getJwtSecret(), /FATAL SECURITY ERROR/);

      process.env.JWT_SECRET = 'super-strong-production-secret-key-at-least-32-chars';
      process.env.DATABASE_URL = 'postgresql://user:pass@host:5432/db';
      process.env.DEMO_MODE = 'true';
      assert.throws(() => validateProductionEnvironment(), /DEMO_MODE must not be enabled/);

      const snapshot = { ...process.env };
      try {
        process.env.DEMO_MODE = 'false';
        process.env.DEMO_PAYMENT_MODE = 'false';
        process.env.JWT_REFRESH_SECRET = 'super-strong-refresh-secret-key-at-least-32-chars';
        process.env.DIRECT_URL = 'postgresql://user:pass@host:5432/db';
        process.env.STORAGE_PROVIDER = 'supabase';
        process.env.SUPABASE_URL = 'https://vault.example.supabase.co';
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic_service_role_key';
        process.env.RAZORPAY_KEY_ID = 'rzp_live_placeholder';
        process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_placeholder';
        assert.doesNotThrow(() => validateProductionEnvironment());
      } finally {
        process.env = snapshot;
      }
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.JWT_SECRET = prevSecret;
      process.env.DATABASE_URL = prevDb;
      process.env.DEMO_MODE = prevDemo;
    }
  });

  it('2. RolesGuard is deny-by-default: MEDINEXA_ADMIN is denied on DOCTOR-only endpoint', async () => {
    const guard = new RolesGuard(new Reflector());
    const ctx = makeHttpContext(
      { user: { id: 'SA_1', roleCode: RoleCode.MEDINEXA_ADMIN }, headers: {}, method: 'GET', url: '/ehr/notes' },
      [RoleCode.DOCTOR],
    );
    await assert.rejects(
      () => guard.canActivate(ctx),
      (err: any) => err?.status === 403,
    );
  });

  it('3. HospitalTenantGuard blocks cross-facility access & unreasoned super-admin PHI access', () => {
    const guard = new HospitalTenantGuard();
    const secret = getJwtSecret();

    const docAToken = jwt.sign({ sub: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' }, secret);
    const crossCtx = makeHttpContext({
      method: 'GET',
      url: '/api/v1/admissions?facilityId=FAC_B',
      query: { facilityId: 'FAC_B' },
      headers: { authorization: `Bearer ${docAToken}` },
    });
    assert.throws(
      () => guard.canActivate(crossCtx),
      (err: any) => err?.status === 403 && /Cross-hospital access violation/i.test(err.message),
    );

    const saToken = jwt.sign({ sub: 'SA_1', roleCode: RoleCode.MEDINEXA_ADMIN }, secret);
    const saPhiNoReason = makeHttpContext({
      method: 'GET',
      url: '/api/v1/ehr/encounters',
      query: {},
      headers: { authorization: `Bearer ${saToken}` },
    });
    assert.throws(
      () => guard.canActivate(saPhiNoReason),
      (err: any) => err?.status === 403 && /X-Operational-Reason/i.test(err.message),
    );

    const saPhiWithReason = makeHttpContext({
      method: 'GET',
      url: '/api/v1/ehr/encounters',
      query: {},
      headers: {
        authorization: `Bearer ${saToken}`,
        'x-operational-reason': 'Support ticket #INC-4021 audit',
      },
    });
    assert.strictEqual(guard.canActivate(saPhiWithReason), true);
  });

  it('4. JwtStrategy rejects suspended/disabled accounts immediately', async () => {
    const configService: any = { get: (k: string) => (k === 'JWT_SECRET' ? getJwtSecret() : 'test') };
    const prisma: any = {
      user: {
        findUnique: async () => ({
          id: 'USR_SUSP',
          status: UserStatus.SUSPENDED,
          isActive: false,
          role: { code: 'DOCTOR' },
        }),
      },
    };
    const strategy = new JwtStrategy(configService, prisma);
    await assert.rejects(
      () => strategy.validate({ sub: 'USR_SUSP', email: 's@medinexa.com', role: 'DOCTOR' } as any),
      (err: any) => err?.status === 401,
    );
  });

  it('5. RefreshTokenService detects token replay and revokes entire family', async () => {
    const prisma: any = {
      $executeRawUnsafe: async () => {
        throw new Error('use memory store');
      },
      $queryRawUnsafe: async () => {
        throw new Error('use memory store');
      },
    };
    const rts = new RefreshTokenService(prisma);
    const created = await rts.createRefreshToken('USR_1');
    const rotated = await rts.rotateRefreshToken(created.refreshToken);
    assert.ok(rotated.newRefreshToken !== created.refreshToken);

    // Replay the old consumed token -> must fail and revoke family
    await assert.rejects(
      () => rts.rotateRefreshToken(created.refreshToken),
      (err: any) => err?.status === 401 && /Compromised session detected/i.test(err.message),
    );

    // Even the newer token in the compromised family must now be revoked
    await assert.rejects(
      () => rts.rotateRefreshToken(rotated.newRefreshToken),
      (err: any) => err?.status === 401,
    );
  });

  it('6. AuthService scopes Hospital Admin 2FA governance to own facility and blocks cross-facility/super-admin targets', async () => {
    const users = new Map<string, any>([
      ['USR_DOC_B', { id: 'USR_DOC_B', email: 'doc.b@medinexa.com', facilityId: 'FAC_B', role: { code: 'DOCTOR' } }],
      ['USR_SA', { id: 'USR_SA', email: 'sa@medinexa.com', facilityId: null, role: { code: 'MEDINEXA_ADMIN' } }],
    ]);
    const prisma: any = {
      user: {
        findUnique: async ({ where }: any) => users.get(where.id) || null,
        update: async () => ({}),
      },
    };
    const authService = new AuthService(
      prisma,
      { sign: () => 'tok' } as any,
      {} as any,
      { checkUserLockout: () => {} } as any,
      {} as any,
      {} as any,
    );

    const hospAdminA = { id: 'ADM_A', roleCode: RoleCode.HOSPITAL_ADMIN, facilityId: 'FAC_A' };
    await assert.rejects(
      () => authService.adminResetUserTotp('USR_DOC_B', hospAdminA),
      (err: any) => err?.status === 403 && /Cross-facility/i.test(err.message),
    );
    await assert.rejects(
      () => authService.adminUnlockUser('USR_SA', hospAdminA),
      (err: any) => err?.status === 403 && /platform administrator/i.test(err.message),
    );
  });

  it('7. BedGateway WebSocket enforces auth, blocks cross-facility room joins, and removes global role rooms', () => {
    const gateway = new BedGateway();
    const secret = getJwtSecret();
    const docAToken = jwt.sign({ sub: 'DOC_A', roleCode: RoleCode.DOCTOR, facilityId: 'FAC_A' }, secret);

    const joinedRooms: string[] = [];
    let disconnected = false;
    const unauthSock: any = {
      id: 's-unauth',
      handshake: { auth: {}, headers: {} },
      join: (r: string) => joinedRooms.push(r),
      disconnect: () => {
        disconnected = true;
      },
    };
    gateway.handleConnection(unauthSock);
    assert.strictEqual(disconnected, true, 'Unauthenticated WebSocket must be disconnected');

    const docASock: any = {
      id: 's-doc-a',
      handshake: { auth: { token: docAToken }, headers: {} },
      join: (r: string) => joinedRooms.push(r),
      disconnect: () => {},
    };
    gateway.handleConnection(docASock);
    gateway.handleJoinFacility(docASock, { facilityId: 'FAC_B' });
    gateway.handleJoinUser(docASock, { userId: 'USR_OTHER' });
    gateway.handleJoinRole(docASock, { facilityId: 'FAC_B', roleCode: 'DOCTOR' });
    gateway.handleJoinRole(docASock, { facilityId: 'FAC_A', roleCode: 'DOCTOR' });

    assert.ok(!joinedRooms.includes('facility_FAC_B'), 'Must block cross-facility WebSocket room');
    assert.ok(!joinedRooms.includes('user_USR_OTHER'), 'Must block other user WebSocket room');
    assert.ok(!joinedRooms.includes('role_DOCTOR'), 'Must NOT allow global cross-tenant role room');
    assert.ok(!joinedRooms.includes('role_FAC_B_DOCTOR'), 'Must block cross-facility role room');
    assert.ok(joinedRooms.includes('role_FAC_A_DOCTOR'), 'Must allow facility-scoped role room');
  });
});
