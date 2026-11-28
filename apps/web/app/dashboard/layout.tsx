'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { normalizeRoleCode } from '@medinexa/validation';
import { getAuthorizedDashboardForRole } from '@/lib/auth-session';
import { DashboardNav } from '@/components/dashboard/DashboardNav';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { DashboardShellProvider } from '@/components/dashboard/DashboardShellContext';

/**
 * Enterprise RBAC Route Access Rules:
 * Strict whitelist of permitted roles for each dashboard route prefix.
 * Zero cross-portal access or user impersonation allowed.
 */
const ROUTE_PERMISSIONS: Record<string, string[]> = {
  // Super Admin Platform
  '/dashboard/super-admin': ['SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/admin/backup': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/admin': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'MANAGER', 'HR_MANAGER'],

  // Executive & Admin Settings
  '/dashboard/command-center': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'NURSE', 'EMS_OPERATOR', 'WARD_MANAGER', 'EMERGENCY_STAFF', 'AMBULANCE_DRIVER'],
  '/dashboard/executive': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/system-health': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/audit': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/security': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/subscription': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/analytics': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/procurement': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'BILLING_STAFF'],

  // Hospital Revenue & Finance
  '/dashboard/revenue': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'BILLING_STAFF', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],
  '/dashboard/finance': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'BILLING_STAFF', 'SUPER_ADMIN', 'MEDINEXA_ADMIN'],

  // Billing & Insurance Claims
  '/dashboard/billing': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'BILLING_STAFF'],
  '/dashboard/insurance': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'BILLING_STAFF', 'INSURANCE_COORDINATOR', 'INSURANCE_STAFF'],
  '/dashboard/claims': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'BILLING_STAFF', 'INSURANCE_COORDINATOR', 'INSURANCE_STAFF'],

  // Staff Management (HRMS) & Manager Operations
  '/dashboard/manager': ['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'MANAGER', 'HR_MANAGER', 'WARD_MANAGER'],
  '/dashboard/hrms': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'MANAGER', 'HR_MANAGER', 'EXECUTIVE'],

  // Pharmacy & Prescriptions
  '/dashboard/pharmacy/prescriptions': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'PHARMACY_STAFF', 'PHARMACIST'],
  '/dashboard/pharmacy/forecasting': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'PHARMACY_STAFF', 'PHARMACIST'],
  '/dashboard/pharmacy': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'PHARMACY_STAFF', 'PHARMACIST'],
  '/dashboard/inventory': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'PHARMACY_STAFF', 'PHARMACIST', 'EXECUTIVE'],
  '/dashboard/medication-reminders': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'NURSE', 'PHARMACY_STAFF', 'PHARMACIST'],

  // Laboratory, Radiology & Diagnostics
  '/dashboard/lab': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'LAB_STAFF', 'LAB_TECH', 'LAB_TECHNICIAN', 'DOCTOR', 'RADIOLOGIST'],
  '/dashboard/laboratory': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'LAB_STAFF', 'LAB_TECH', 'LAB_TECHNICIAN', 'DOCTOR', 'RADIOLOGIST'],
  '/dashboard/blood-bank': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'LAB_STAFF', 'LAB_TECH', 'EXECUTIVE'],
  '/dashboard/radiology': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'RADIOLOGIST', 'DOCTOR', 'LAB_STAFF'],

  // Doctor Station & Clinical Consultations
  '/dashboard/doctors': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'],
  '/dashboard/doctor-appointments': ['DOCTOR'],
  '/dashboard/doctor-queue': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN'],
  '/dashboard/telemedicine': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'],
  '/dashboard/clinical': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'],
  '/dashboard/copilot': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE', 'NURSE'],
  '/dashboard/ot': ['DOCTOR', 'NURSE', 'HOSPITAL_ADMIN', 'ADMIN'],
  '/dashboard/icu': ['DOCTOR', 'NURSE', 'WARD_MANAGER', 'HOSPITAL_ADMIN', 'ADMIN'],

  // Nursing Care & Emergency
  '/dashboard/nursing/mar': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'NURSE', 'WARD_MANAGER'],
  '/dashboard/nursing': ['NURSE'],
  '/dashboard/emergency': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'NURSE', 'DOCTOR', 'EMERGENCY_STAFF', 'EMS_OPERATOR'],

  // Health Score & Family Doctor Station
  '/dashboard/health-score': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE', 'NURSE', 'RECEPTIONIST', 'WARD_MANAGER'],
  '/dashboard/family-doctor': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'],
  '/dashboard/patients/digital-twin': ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE', 'NURSE', 'WARD_MANAGER'],

  // Appointment Booking, Patients, Admissions & Front Desk
  '/dashboard/appointments': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'EXECUTIVE'],
  '/dashboard/patients': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'WARD_MANAGER', 'BILLING_STAFF', 'INSURANCE_COORDINATOR', 'RADIOLOGIST', 'LAB_STAFF', 'EXECUTIVE'],
  '/dashboard/admissions': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'NURSE', 'WARD_MANAGER', 'EXECUTIVE'],
  '/dashboard/hospital/beds': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'NURSE', 'WARD_MANAGER', 'EMERGENCY_STAFF', 'EXECUTIVE'],
  '/dashboard/hospital': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'EXECUTIVE'],
  '/dashboard/nearby-hospitals': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'EMS_OPERATOR', 'AMBULANCE_DRIVER', 'EXECUTIVE'],
  '/dashboard/bed-bookings': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'RECEPTIONIST', 'WARD_MANAGER', 'NURSE', 'EXECUTIVE'],
  '/dashboard/opd': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'EXECUTIVE'],
  '/dashboard/reception': ['RECEPTIONIST'],
  '/dashboard/ward-manager': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'WARD_MANAGER', 'NURSE', 'EXECUTIVE'],
  '/dashboard/queue': ['RECEPTIONIST'],
  '/dashboard/triage': ['RECEPTIONIST', 'NURSE', 'EMERGENCY_STAFF'],
  '/dashboard/emergency-ambulance': ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'MEDINEXA_ADMIN', 'DOCTOR', 'NURSE', 'AMBULANCE_DRIVER', 'EMS_OPERATOR', 'EMERGENCY_STAFF', 'EXECUTIVE'],
  '/dashboard/ambulance': ['AMBULANCE_DRIVER', 'EMS_OPERATOR'],
  '/dashboard/ems': ['AMBULANCE_DRIVER', 'EMS_OPERATOR'],
};

const SORTED_ROUTE_PREFIXES = Object.keys(ROUTE_PERMISSIONS).sort((a, b) => b.length - a.length);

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
    // 1. Check for authentication token
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') ||
          localStorage.getItem('token') ||
          sessionStorage.getItem('medinexa_token')
        : null;

    if (!token) {
      setIsAuthorized(false);
      router.replace(`/login?redirect=${encodeURIComponent(pathname || '/dashboard')}`);
      return;
    }

    // 2. Resolve normalized user role
    let roleCode = 'STAFF';
    const rawUser = localStorage.getItem('medinexa_user');
    if (rawUser) {
      try {
        const parsed = JSON.parse(rawUser);
        roleCode = parsed.roleCode || (parsed.role && parsed.role.code) || parsed.role || 'STAFF';
      } catch (e) {}
    }

    const normalizedRole = normalizeRoleCode(roleCode);
    setActiveRole(normalizedRole);

    // 3. STRICT PATIENT ISOLATION:
    // Patients must NEVER access any /dashboard/* screen.
    if (normalizedRole === 'PATIENT') {
      setIsAuthorized(false);
      router.replace('/portal');
      return;
    }

    // 4. Role-specific redirection on root /dashboard
    if (pathname === '/dashboard') {
      if (['SUPER_ADMIN', 'MEDINEXA_ADMIN'].includes(normalizedRole)) {
        router.replace('/dashboard/super-admin');
        return;
      }
      if (['HOSPITAL_ADMIN', 'ADMIN', 'EXECUTIVE'].includes(normalizedRole)) {
        setIsAuthorized(true);
        return;
      }
      if (normalizedRole === 'RECEPTIONIST') {
        router.replace('/dashboard/reception');
        return;
      }
      if (['LAB_STAFF', 'LAB_TECH', 'LAB_TECHNICIAN'].includes(normalizedRole)) {
        router.replace('/dashboard/lab');
        return;
      }
      if (normalizedRole === 'RADIOLOGIST') {
        router.replace('/dashboard/radiology');
        return;
      }
      if (['PHARMACY_STAFF', 'PHARMACIST'].includes(normalizedRole)) {
        router.replace('/dashboard/pharmacy');
        return;
      }
      if (normalizedRole === 'BILLING_STAFF') {
        router.replace('/dashboard/billing');
        return;
      }
      if (['INSURANCE_COORDINATOR', 'INSURANCE_STAFF'].includes(normalizedRole)) {
        router.replace('/dashboard/insurance');
        return;
      }
      if (normalizedRole === 'NURSE') {
        router.replace('/dashboard/nursing');
        return;
      }
      if (['MANAGER', 'WARD_MANAGER', 'HR_MANAGER'].includes(normalizedRole)) {
        router.replace('/dashboard/manager');
        return;
      }
      if (['EMERGENCY_STAFF', 'EMS_OPERATOR'].includes(normalizedRole)) {
        router.replace('/dashboard/emergency');
        return;
      }
      if (normalizedRole === 'AMBULANCE_DRIVER') {
        router.replace('/dashboard/emergency-ambulance');
        return;
      }
      if (normalizedRole === 'DOCTOR') {
        router.replace('/dashboard/doctor-appointments');
        return;
      }
    }

    // 5. Strict role-level route isolation:
    // Check route permissions against the active role.
    // Impersonation and unauthorized navigation are strictly blocked and redirected
    // to the authenticated user's own single authorized portal.
    if (pathname && pathname !== '/dashboard') {
      const matchedPrefix = SORTED_ROUTE_PREFIXES.find(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      );

      if (matchedPrefix) {
        const allowedRoles = ROUTE_PERMISSIONS[matchedPrefix];
        const hasAccess = allowedRoles.some((r) => normalizeRoleCode(r) === normalizedRole);

        if (!hasAccess) {
          setIsAuthorized(false);
          const authorizedPath = getAuthorizedDashboardForRole(normalizedRole);
          if (authorizedPath && authorizedPath !== pathname) {
            router.replace(authorizedPath);
          }
          return;
        }
      }
    }

    setIsAuthorized(true);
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
