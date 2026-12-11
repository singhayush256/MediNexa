import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@medinexa/types';
import { normalizeRoleCode } from '@medinexa/validation';

export interface AuthenticatedRequestContext {
  userId: string;
  roleCode: string;
  organizationId: string | null;
  facilityId: string | null;
  doctorProfileId: string | null;
  patientProfileId: string | null;
  correlationId: string | null;
  isSuperAdmin: boolean;
}

export function extractAuthContext(reqOrUser: any): AuthenticatedRequestContext {
  const user = reqOrUser?.user || reqOrUser || {};
  const rawRole = user.roleCode || user.role?.code || user.role || '';
  const roleCode = rawRole ? normalizeRoleCode(rawRole) : '';
  const facilityId = user.facilityId || user.facility?.id || user.doctorProfile?.facilityId || null;

  return {
    userId: user.id || user.sub || user.userId || '',
    roleCode,
    organizationId: user.organizationId || user.organization?.id || null,
    facilityId,
    doctorProfileId: user.doctorProfile?.id || null,
    patientProfileId: user.patientProfile?.id || null,
    correlationId: reqOrUser?.headers?.['x-correlation-id'] || null,
    isSuperAdmin: roleCode === RoleCode.MEDINEXA_ADMIN || roleCode === RoleCode.SUPER_ADMIN,
  };
}

export function assertFacilityAccess(ctx: AuthenticatedRequestContext, targetFacilityId?: string | null): string {
  if (ctx.isSuperAdmin) {
    if (!targetFacilityId && !ctx.facilityId) {
      throw new ForbiddenException('Facility context is required.');
    }
    return (targetFacilityId || ctx.facilityId)!;
  }
  if (!ctx.facilityId) {
    throw new ForbiddenException('Authenticated staff account is not assigned to a facility.');
  }
  if (targetFacilityId && targetFacilityId !== ctx.facilityId) {
    throw new ForbiddenException('Cross-facility access denied.');
  }
  return ctx.facilityId;
}
