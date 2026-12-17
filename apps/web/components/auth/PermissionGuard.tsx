'use client';

import React from 'react';
import { Permission } from '@medinexa/validation';
import { usePermissions } from '@/lib/permissions';

interface PermissionGuardProps {
  permission?: Permission | string;
  anyOf?: readonly (Permission | string)[];
  allOf?: readonly (Permission | string)[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function PermissionGuard({
  permission,
  anyOf,
  allOf,
  fallback = null,
  children,
}: PermissionGuardProps) {
  const { can, canAny, canAll, loading } = usePermissions();

  if (loading) return null;

  let allowed = false;
  if (permission) {
    allowed = can(permission);
  } else if (anyOf && anyOf.length > 0) {
    allowed = canAny(anyOf);
  } else if (allOf && allOf.length > 0) {
    allowed = canAll(allOf);
  }

  if (!allowed) return <>{fallback}</>;
  return <>{children}</>;
}

export const CanAccess = PermissionGuard;
