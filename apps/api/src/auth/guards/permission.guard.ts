import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission, normalizeRoleCode, roleHasAnyPermission } from '@medinexa/validation';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    @Optional() private prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>('isPublic', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const { user } = req;

    if (!user) {
      throw new UnauthorizedException('Authentication required prior to permission check.');
    }

    const userRoleCode = user.roleCode || (user.role && user.role.code) || user.role;
    if (!userRoleCode) {
      throw new ForbiddenException('Access denied. No active role associated with user.');
    }

    const normalizedUserRole = normalizeRoleCode(userRoleCode);
    const explicitPermissions = Array.isArray(user.permissions) ? user.permissions : undefined;

    const allowed = roleHasAnyPermission(
      normalizedUserRole,
      requiredPermissions,
      explicitPermissions,
    );

    if (!allowed) {
      const clientIp =
        req.ip ||
        (req.headers && (req.headers['x-forwarded-for'] as string)) ||
        '127.0.0.1';
      const resourceUrl = (req.originalUrl || req.url || 'API_ENDPOINT').split('?')[0];

      if (this.prisma) {
        this.prisma.auditEvent
          .create({
            data: {
              userId: user.id || null,
              role: userRoleCode,
              facilityId: user.facilityId || null,
              action: 'PERMISSION_DENIED',
              resource: resourceUrl,
              details: JSON.stringify({
                requiredPermissions,
                userRole: normalizedUserRole,
                method: req.method,
              }),
              ipAddress: clientIp,
            },
          })
          .catch(() => {});
      }

      throw new ForbiddenException(
        `Access denied. Role '${normalizedUserRole}' lacks required permission(s): [${requiredPermissions.join(', ')}].`,
      );
    }

    return true;
  }
}
