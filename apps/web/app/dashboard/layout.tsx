'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { normalizeRoleCode, isRouteAuthorizedForUser } from '@medinexa/validation';
import { fetchAuthenticatedUser, getAuthorizedDashboardForRole } from '@/lib/auth-session';
import { DashboardNav } from '@/components/dashboard/DashboardNav';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { DashboardShellProvider } from '@/components/dashboard/DashboardShellContext';

const STANDALONE_WORKSTATIONS = [
  '/dashboard/reception',
  '/dashboard/doctor-appointments',
  '/dashboard/nursing',
  '/dashboard/lab',
  '/dashboard/pharmacy',
  '/dashboard/billing',
  '/dashboard/manager',
  '/dashboard/emergency',
  '/dashboard/radiology',
];

function isStandaloneWorkstation(path?: string | null, role?: string | null): boolean {
  if (!path) return false;
  if (path === '/dashboard/pharmacy/forecasting' || path === '/dashboard/pharmacy/prescriptions' || path === '/dashboard/nursing/mar') {
    return false;
  }
  // Keep the persistent Admin/Super-Admin shell mounted across all operational pages
  if (role && ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'].includes(role)) {
    return false;
  }
  return STANDALONE_WORKSTATIONS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [activeRole, setActiveRole] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function verifyDashboardAccess() {
      const user = await fetchAuthenticatedUser();
      if (!active) return;

      if (!user) {
        setIsAuthorized(false);
        router.replace(`/login?redirect=${encodeURIComponent(pathname || '/dashboard')}`);
        return;
      }

      const rawRole = user.roleCode || (typeof user.role === 'string' ? user.role : user.role?.code) || 'STAFF';
      const normalizedRole = normalizeRoleCode(rawRole);
      setActiveRole(normalizedRole);

      // STRICT PATIENT ISOLATION:
      // Patients must NEVER access any /dashboard/* screen.
      if (normalizedRole === 'PATIENT') {
        setIsAuthorized(false);
        router.replace('/portal');
        return;
      }

      // Role-specific redirection on root /dashboard
      if (pathname === '/dashboard') {
        if (['SUPER_ADMIN', 'MEDINEXA_ADMIN'].includes(normalizedRole)) {
          router.replace('/dashboard/super-admin');
          return;
        }
        if (['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE'].includes(normalizedRole)) {
          setIsAuthorized(true);
          return;
        }
        const authorizedHome = getAuthorizedDashboardForRole(normalizedRole);
        if (authorizedHome && authorizedHome !== '/dashboard') {
          router.replace(authorizedHome);
          return;
        }
      }

      // Centralized deny-by-default route-permission check
      if (!isRouteAuthorizedForUser(pathname, user)) {
        setIsAuthorized(false);
        const authorizedPath = getAuthorizedDashboardForRole(normalizedRole);
        if (authorizedPath && authorizedPath !== pathname) {
          router.replace(authorizedPath);
        }
        return;
      }

      setIsAuthorized(true);
    }

    verifyDashboardAccess();
    return () => {
      active = false;
    };
  }, [router, pathname]);

  if (isAuthorized === null) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-blue-600 flex items-center justify-center text-white font-extrabold text-2xl shadow-xl shadow-blue-500/20 animate-pulse">
          M
        </div>
        <div className="text-xs font-semibold text-slate-400">
          Verifying MediNexa RBAC Security Clearance...
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    const fallbackHref = getAuthorizedDashboardForRole(activeRole || 'STAFF');
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4 shadow-sm">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Access Not Authorized</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your current role does not have permission to view this route.
          </p>
          <button
            type="button"
            onClick={() => router.replace(fallbackHref)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
          >
            Return to Authorized Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (isStandaloneWorkstation(pathname, activeRole)) {
    return <>{children}</>;
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F8FAFC] dark:bg-[#020617] font-sans transition-colors duration-200">
      <DashboardNav />
      <div className="flex-1 flex overflow-hidden min-h-0">
        <DashboardSidebar />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 w-full min-w-0">
          <DashboardShellProvider>
            {children}
          </DashboardShellProvider>
        </main>
      </div>
    </div>
  );
}
