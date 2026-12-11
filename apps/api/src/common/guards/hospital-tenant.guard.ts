import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { RoleCode } from '@medinexa/types';
import { normalizeRoleCode } from '@medinexa/validation';
import { getJwtSecret } from '../utils/jwt-secret.util';

const CLINICAL_PHI_PREFIXES = [
  '/api/v1/ehr',
  '/api/v1/patient-portal',
  '/api/v1/prescriptions',
  '/api/v1/clinical-copilot',
  '/api/v1/attachments',
];

const PUBLIC_ROUTE_PREFIXES = [
  '/api/v1/auth/',
  '/api/v1/health',
  '/api/v1/public/',
  '/api/v1/locations/',
  '/api/v1/bed-availability',
  '/api/v1/subscriptions/plans',
  '/api/v1/subscriptions/webhooks/',
  '/api/v1/payments/webhooks/',
  '/api/v1/doctors',
  '/api/v1/queue',
  '/api/v1/ai/chat',
  '/api/v1/ai/health',
  '/api/v1/ai/occupancy-',
  '/api/v1/ai/predictive-health',
];

/**
 * HospitalTenantGuard
 *
 * Enforces strict multi-tenant hospital data isolation between facilities (e.g. Hospital A vs Hospital B).
 * Resolves authenticated user identity even when executing globally before route-level JwtAuthGuard,
 * and fails closed on protected routes when authentication is missing.
 */
@Injectable()
export class HospitalTenantGuard implements CanActivate {
  private readonly logger = new Logger(HospitalTenantGuard.name);

  private isExplicitPublicRoute(context: ExecutionContext, req: any): boolean {
    const isPublicMeta =
      Reflect.getMetadata('isPublic', context.getHandler()) ||
      Reflect.getMetadata('isPublic', context.getClass());
    if (isPublicMeta) return true;

    const url: string = (req.originalUrl || req.url || '').split('?')[0];
    return PUBLIC_ROUTE_PREFIXES.some((prefix) => url.startsWith(prefix));
  }

  private resolveAuthenticatedUser(req: any): any {
    if (req.user) return req.user;

    const authHeader = req.headers?.authorization || req.headers?.Authorization;
    const cookieToken = req.cookies?.medinexa_access_token;
    const token =
      authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : cookieToken || null;

    if (!token) return null;

    let secret: string;
    try {
      secret = getJwtSecret();
    } catch {
      this.logger.error('CRITICAL: JWT_SECRET missing or weak in strict environment.');
      throw new UnauthorizedException('Authentication configuration error.');
    }

    try {
      return jwt.verify(token, secret);
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const method = (req.method || 'GET').toUpperCase();
    const isReadMethod = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
    const classGuards: any[] = Reflect.getMetadata('__guards__', context.getClass()) || [];
    const handlerGuards: any[] = Reflect.getMetadata('__guards__', context.getHandler()) || [];
    const allGuards = [...classGuards, ...handlerGuards];
    const requiresJwtAuth = allGuards.some(
      (g) => g?.name === 'JwtAuthGuard' || g?.constructor?.name === 'JwtAuthGuard',
    );
    const hasOptionalJwt = allGuards.some(
      (g) => g?.name === 'OptionalJwtAuthGuard' || g?.constructor?.name === 'OptionalJwtAuthGuard',
    );

    // Explicit public read endpoints without JwtAuthGuard (e.g. GET /bed-availability/live, /health, /public/*)
    // must never reject callers with 401/403 due to stale/expired/demo optional Authorization headers.
    if (this.isExplicitPublicRoute(context, req) && isReadMethod && !requiresJwtAuth) {
      return true;
    }

    const user = this.resolveAuthenticatedUser(req);

    // If no authenticated user, allow ONLY explicitly public routes or OptionalJwtAuthGuard routes
    if (!user) {
      if (this.isExplicitPublicRoute(context, req) && !requiresJwtAuth) {
        return true;
      }
      if (hasOptionalJwt) {
        return true;
      }
      throw new UnauthorizedException('Authentication required for tenant-protected resource.');
    }

    const rawRole = user.roleCode || user.role?.code || user.role;
    const normalizedRole = rawRole ? normalizeRoleCode(rawRole) : null;

    // 1. Platform administrators require an audited operational reason to access clinical PHI routes
    if (normalizedRole === 'MEDINEXA_ADMIN' || normalizedRole === RoleCode.SUPER_ADMIN) {
      const url: string = (req.originalUrl || req.url || '').split('?')[0];
      const isClinicalPhiRoute = CLINICAL_PHI_PREFIXES.some((prefix) => url.startsWith(prefix));
      if (isClinicalPhiRoute) {
        const opReason = (req.headers?.['x-operational-reason'] || '').toString().trim();
        if (opReason.length < 10) {
          throw new ForbiddenException(
            'Platform administrators cannot access clinical PHI without an explicit audited operational reason (X-Operational-Reason).',
          );
        }
      }
      return true;
    }

    // 2. Patients have universal access across network hospitals
    if (normalizedRole === RoleCode.PATIENT || normalizedRole === 'GUARDIAN') {
      return true;
    }

    // 3. Operational Staff: resolve assigned facility
    const assignedFacilityId =
      user.facilityId ||
      user.facility?.id ||
      user.doctorProfile?.facilityId ||
      null;

    // Fail-Closed: Operational staff without an assigned facility must NEVER bypass tenant isolation.
    if (!assignedFacilityId) {
      this.logger.warn(
        `[MULTI-TENANT VIOLATION] Staff user ${user.email} (${normalizedRole}) has no assigned facility. Access Denied (Fail-Closed).`,
      );
      throw new ForbiddenException(
        `Access Denied: Operational staff accounts must be assigned to an authorized healthcare facility to access facility resources.`,
      );
    }

    // Attach effective facility to request for downstream service queries
    req.effectiveFacilityId = assignedFacilityId;

    // Check incoming target facility indicators from Query, Params, or Body
    const queryFacility = req.query?.facilityId || req.query?.hospitalId;
    const paramFacility = req.params?.facilityId || req.params?.hospitalId;
    const bodyFacility = req.body?.facilityId || req.body?.hospitalId;

    const requestedFacility = queryFacility || paramFacility || bodyFacility;

    if (requestedFacility && typeof requestedFacility === 'string') {
      const cleanRequested = requestedFacility.trim().toUpperCase();
      const cleanAssigned = assignedFacilityId.trim().toUpperCase();

      // Normalize common aliases: 'HOSPITAL_A' vs UUID or 'HOSPITAL_B'
      const isMatch =
        cleanRequested === cleanAssigned ||
        (cleanAssigned.includes('HOSPITAL_A') && cleanRequested.includes('HOSPITAL_A')) ||
        (cleanAssigned.includes('HOSPITAL_B') && cleanRequested.includes('HOSPITAL_B'));

      if (!isMatch) {
        this.logger.warn(
          `[MULTI-TENANT VIOLATION] User ${user.email} (${normalizedRole}) assigned to '${assignedFacilityId}' attempted to access facility '${requestedFacility}'. Access Denied.`,
        );
        throw new ForbiddenException(
          `Cross-hospital access violation: You are assigned to hospital '${assignedFacilityId}' and do not have permission to access data from hospital '${requestedFacility}'.`,
        );
      }
    }

    // Automatically enforce assigned facility on query if missing, so staff queries stay scoped
    if (req.query && typeof req.query === 'object' && !req.query.facilityId) {
      req.query.facilityId = assignedFacilityId;
    }

    return true;
  }
}
