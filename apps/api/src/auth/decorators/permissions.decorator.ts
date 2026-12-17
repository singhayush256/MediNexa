import { SetMetadata } from '@nestjs/common';
import { Permission } from '@medinexa/validation';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Declarative endpoint permission requirement.
 * Enforced by PermissionGuard (deny-by-default).
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
