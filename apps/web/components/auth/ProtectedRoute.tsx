'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  Permission,
  isRouteAuthorizedForUser,
  roleHasAnyPermission,
  normalizeRoleCode,
} from '@medinexa/validation';
import { fetchAuthenticatedUser, AuthenticatedUser } from '@/lib/auth-session';
import { AccessDenied } from './AccessDenied';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPermissions?: readonly Permission[];
  allowedRoles?: readonly string[];
  loadingMessage?: string;
}

export function ProtectedRoute({
  children,
  requiredPermissions,
  allowedRoles,
  loadingMessage = 'Verifying session and permissions...',
}: ProtectedRouteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<'loading' | 'authorized' | 'denied'>('loading');
  const [verifiedRole, setVerifiedRole] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function verify() {
      const user: AuthenticatedUser | null = await fetchAuthenticatedUser();
      if (!active) return;

      if (!user) {
        setStatus('denied');
        router.replace(`/login?redirect=${encodeURIComponent(pathname || '/')}`);
        return;
      }

      const rawRole = user.roleCode || (typeof user.role === 'string' ? user.role : user.role?.code);
      const role = rawRole ? normalizeRoleCode(rawRole) : null;
      setVerifiedRole(role);

      // 1. Centralized route-policy check (deny-by-default)
      if (!isRouteAuthorizedForUser(pathname, user)) {
        setStatus('denied');
        return;
      }

      // 2. Optional explicit role check
      if (allowedRoles && allowedRoles.length > 0) {
        const matchesRole = role ? allowedRoles.some((r) => normalizeRoleCode(r) === role) : false;
        if (!matchesRole) {
          setStatus('denied');
          return;
        }
      }

      // 3. Optional explicit permission check
      if (requiredPermissions && requiredPermissions.length > 0) {
        if (!roleHasAnyPermission(role, requiredPermissions, user.permissions)) {
          setStatus('denied');
          return;
        }
      }

      setStatus('authorized');
    }

    verify();
    return () => {
      active = false;
    };
  }, [pathname, router, allowedRoles, requiredPermissions]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-blue-600 flex items-center justify-center text-white font-extrabold text-2xl shadow-xl shadow-teal-500/20 animate-pulse">
          M
        </div>
        <div className="text-xs font-semibold text-slate-400">{loadingMessage}</div>
      </div>
    );
  }

  if (status === 'denied') {
    return <AccessDenied roleCode={verifiedRole} />;
  }

  return <>{children}</>;
}
