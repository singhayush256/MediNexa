import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import 'reflect-metadata';
import { createRequire } from 'node:module';
import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSIONS,
  ROLE_PERMISSIONS_MAP,
  getPermissionsForRole,
  roleHasPermission,
  resolveRoutePolicy,
  isRouteAuthorizedForUser,
  isKnownPermission,
} from '@medinexa/validation';

const require = createRequire(import.meta.url);
const { PermissionGuard } = require('../dist/auth/guards/permission.guard');
const { RolesGuard } = require('../dist/auth/guards/roles.guard');
const { HospitalTenantGuard } = require('../dist/common/guards/hospital-tenant.guard');

function makeExecutionContext(req: any, metadata: Record<string, any> = {}): ExecutionContext {
  const handler = () => {};
  class TestController {}
  for (const [key, val] of Object.entries(metadata)) {
    Reflect.defineMetadata(key, val, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => TestController,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({}),
      getNext: () => ({}),
    }),
  } as unknown as ExecutionContext;
}

describe('Route Security, Centralized Permissions & IDOR Regression Suite', () => {
  it('blocks logged-out users from protected patient, doctor, and admin routes', () => {
    assert.equal(isRouteAuthorizedForUser('/portal', null), false);
    assert.equal(isRouteAuthorizedForUser('/portal/prescriptions', null), false);
    assert.equal(isRouteAuthorizedForUser('/patient', null), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/doctor-appointments', null), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/admin', null), false);
    assert.equal(isRouteAuthorizedForUser('/super-admin', null), false);
  });

  it('allows explicitly public routes without authentication', () => {
    assert.equal(isRouteAuthorizedForUser('/', null), true);
    assert.equal(isRouteAuthorizedForUser('/login', null), true);
    assert.equal(isRouteAuthorizedForUser('/doctors', null), true);
    assert.equal(isRouteAuthorizedForUser('/nearby-hospitals', null), true);
  });

  it('denies unclassified routes by default', () => {
    assert.equal(resolveRoutePolicy('/some-brand-new-unclassified-page'), null);
    assert.equal(
      isRouteAuthorizedForUser('/some-brand-new-unclassified-page', { roleCode: 'MEDINEXA_ADMIN' }),
      false,
    );
  });

  it('blocks cross-role direct URL manipulation across portals', () => {
    const patient = { roleCode: 'PATIENT' };
    const doctor = { roleCode: 'DOCTOR' };
    const pharmacy = { roleCode: 'PHARMACY_STAFF' };
    const lab = { roleCode: 'LAB_STAFF' };
    const admin = { roleCode: 'HOSPITAL_ADMIN' };

    // Patient cannot open doctor, admin, pharmacy, lab, or super-admin
    assert.equal(isRouteAuthorizedForUser('/dashboard/doctor-appointments', patient), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/admin', patient), false);
    assert.equal(isRouteAuthorizedForUser('/super-admin', patient), false);
    assert.equal(isRouteAuthorizedForUser('/portal', patient), true);

    // Doctor cannot open admin, super-admin, or patient portal
    assert.equal(isRouteAuthorizedForUser('/dashboard/admin', doctor), false);
    assert.equal(isRouteAuthorizedForUser('/super-admin', doctor), false);
    assert.equal(isRouteAuthorizedForUser('/portal', doctor), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/doctor-appointments', doctor), true);

    // Pharmacy <-> Lab isolation
    assert.equal(isRouteAuthorizedForUser('/dashboard/lab', pharmacy), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/pharmacy', pharmacy), true);
    assert.equal(isRouteAuthorizedForUser('/dashboard/pharmacy', lab), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/lab', lab), true);

    // Hospital Admin cannot open Super Admin
    assert.equal(isRouteAuthorizedForUser('/super-admin', admin), false);
    assert.equal(isRouteAuthorizedForUser('/dashboard/admin', admin), true);
  });

  it('denies unknown roles and unknown permissions (deny-by-default)', () => {
    assert.deepEqual(getPermissionsForRole('HACKER_ROLE'), []);
    assert.equal(roleHasPermission('HACKER_ROLE', PERMISSIONS.ADMIN_DASHBOARD_READ), false);
    assert.equal(isKnownPermission('nonexistent.permission'), false);
    assert.equal(roleHasPermission('MEDINEXA_ADMIN', 'nonexistent.permission'), false);
  });

  it('enforces PermissionGuard fail-closed with PHI-free audit logging', async () => {
    const auditLogs: any[] = [];
    const mockPrisma = {
      auditEvent: {
        create: async (payload: any) => {
          auditLogs.push(payload.data);
        },
      },
    } as any;

    const guard = new PermissionGuard(new Reflector(), mockPrisma);

    // Unauthenticated -> UnauthorizedException
    const unauthCtx = makeExecutionContext(
      { method: 'GET', url: '/api/v1/admin/staff' },
      { permissions: [PERMISSIONS.ADMIN_STAFF_MANAGE] },
    );
    await assert.rejects(() => guard.canActivate(unauthCtx), UnauthorizedException);

    // Patient attempting admin endpoint -> ForbiddenException + audit log without PHI
    const patientCtx = makeExecutionContext(
      {
        method: 'GET',
        url: '/api/v1/admin/staff?secret=token123',
        user: { id: 'user-p1', roleCode: 'PATIENT', facilityId: 'fac-1' },
      },
      { permissions: [PERMISSIONS.ADMIN_STAFF_MANAGE] },
    );
    await assert.rejects(() => guard.canActivate(patientCtx), ForbiddenException);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'PERMISSION_DENIED');
    assert.equal(auditLogs[0].resource, '/api/v1/admin/staff');
    assert.equal(JSON.stringify(auditLogs[0]).includes('token123'), false);

    // Hospital Admin -> allowed
    const adminCtx = makeExecutionContext(
      {
        method: 'GET',
        url: '/api/v1/admin/staff',
        user: { id: 'user-a1', roleCode: 'HOSPITAL_ADMIN', facilityId: 'fac-1' },
      },
      { permissions: [PERMISSIONS.ADMIN_STAFF_MANAGE] },
    );
    assert.equal(await guard.canActivate(adminCtx), true);
  });

  it('enforces RolesGuard fail-closed and respects @Public()', async () => {
    const guard = new RolesGuard(new Reflector());

    const publicCtx = makeExecutionContext({ method: 'GET', url: '/api/v1/opd/live-board' }, { isPublic: true, roles: ['DOCTOR'] });
    assert.equal(await guard.canActivate(publicCtx), true);

    const deniedCtx = makeExecutionContext(
      { method: 'POST', url: '/api/v1/pharmacy/dispense', user: { id: 'p1', roleCode: 'PATIENT' } },
      { roles: ['PHARMACY_STAFF'] },
    );
    await assert.rejects(() => guard.canActivate(deniedCtx), ForbiddenException);
  });

  it('blocks cross-tenant hospital ID manipulation in HospitalTenantGuard', () => {
    const tenantGuard = new HospitalTenantGuard();
    const ctx = makeExecutionContext({
      method: 'GET',
      originalUrl: '/api/v1/patients',
      headers: {},
      query: { facilityId: 'hospital-B' },
      params: {},
      body: {},
      user: { id: 'doc-1', roleCode: 'DOCTOR', facilityId: 'hospital-A' },
    });

    assert.throws(() => tenantGuard.canActivate(ctx), ForbiddenException);
  });

  it('maps every defined role in ROLE_PERMISSIONS_MAP with non-empty least-privilege sets', () => {
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS_MAP)) {
      assert.ok(perms.length > 0, `Role ${role} should have at least one permission`);
    }
  });
});
