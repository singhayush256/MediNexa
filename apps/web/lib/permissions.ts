'use client';

import { useMemo } from 'react';
import {
  Permission,
  getPermissionsForRole,
  roleHasPermission,
  roleHasAnyPermission,
  roleHasAllPermissions,
  isRouteAuthorizedForUser,
  normalizeRoleCode,
} from '@medinexa/validation';
import { useAuthenticatedUser } from './auth-session';

export function usePermissions() {
  const { user, loading, refreshUser } = useAuthenticatedUser();

  const roleCode = useMemo(() => {
    if (!user) return null;
    const raw = user.roleCode || (typeof user.role === 'string' ? user.role : user.role?.code);
    return raw ? normalizeRoleCode(raw) : null;
  }, [user]);

  const permissions = useMemo(() => {
    if (!roleCode) return [];
    const rolePerms = getPermissionsForRole(roleCode);
    const explicit = Array.isArray(user?.permissions) ? user.permissions : [];
    return Array.from(new Set([...rolePerms, ...explicit]));
  }, [roleCode, user?.permissions]);

  return {
    user,
    roleCode,
    permissions,
    loading,
    refresh: refreshUser,
    can: (permission: Permission | string) =>
      roleHasPermission(roleCode, permission, user?.permissions),
    canAny: (required: readonly (Permission | string)[]) =>
      roleHasAnyPermission(roleCode, required, user?.permissions),
    canAll: (required: readonly (Permission | string)[]) =>
      roleHasAllPermissions(roleCode, required, user?.permissions),
    canAccessRoute: (pathname: string) => isRouteAuthorizedForUser(pathname, user),
  };
}
