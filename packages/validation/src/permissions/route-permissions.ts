import { normalizeRoleCode } from '../index';
import { PERMISSIONS, Permission } from './permission.constants';
import { roleHasAnyPermission } from './role-permissions';

export type RouteAccessMode = 'PUBLIC' | 'AUTH_ONLY' | 'PROTECTED';

export interface RoutePolicy {
  /** Exact route or prefix pattern (without trailing slash except root '/') */
  pattern: string;
  mode: RouteAccessMode;
  /** Required permissions (ANY match grants access; empty for PUBLIC/AUTH_ONLY) */
  requiredPermissions: readonly Permission[];
  /** Explicit role override list (optional; if empty, derived from requiredPermissions) */
  allowedRoles?: readonly string[];
  /** True when the route requires a hospital tenant context (non-super-admin facility route) */
  requiresTenant?: boolean;
  /** Description for audit & documentation */
  description: string;
}

/**
 * Authoritative Route Security Registry for every Next.js route in apps/web/app.
 * Deny-by-default: any route not matching an explicit rule is denied access.
 */
export const ROUTE_SECURITY_REGISTRY: readonly RoutePolicy[] = [
  // =========================================================
  // 1. PUBLIC MARKETING, DISCOVERY & SYSTEM STATUS ROUTES
  // =========================================================
  { pattern: '/', mode: 'PUBLIC', requiredPermissions: [], description: 'Public homepage' },
  { pattern: '/about', mode: 'PUBLIC', requiredPermissions: [], description: 'About MediNexa' },
  { pattern: '/platform', mode: 'PUBLIC', requiredPermissions: [], description: 'Platform overview' },
  { pattern: '/pricing', mode: 'PUBLIC', requiredPermissions: [], description: 'Pricing & plans' },
  { pattern: '/security', mode: 'PUBLIC', requiredPermissions: [], description: 'Security & trust center' },
  { pattern: '/contact', mode: 'PUBLIC', requiredPermissions: [], description: 'Contact & support' },
  { pattern: '/faq', mode: 'PUBLIC', requiredPermissions: [], description: 'Frequently asked questions' },
  { pattern: '/status', mode: 'PUBLIC', requiredPermissions: [], description: 'Service status' },
  { pattern: '/privacy', mode: 'PUBLIC', requiredPermissions: [], description: 'Privacy policy' },
  { pattern: '/terms', mode: 'PUBLIC', requiredPermissions: [], description: 'Terms of service' },
  { pattern: '/request-demo', mode: 'PUBLIC', requiredPermissions: [], description: 'Demo enquiry form' },
  { pattern: '/demo', mode: 'PUBLIC', requiredPermissions: [], description: 'Sandbox demo entry' },
  { pattern: '/trial', mode: 'PUBLIC', requiredPermissions: [], description: 'Trial onboarding' },
  { pattern: '/doctors', mode: 'PUBLIC', requiredPermissions: [], description: 'Public doctor directory' },
  { pattern: '/nearby-hospitals', mode: 'PUBLIC', requiredPermissions: [], description: 'Public nearby hospitals finder' },
  { pattern: '/book-appointment', mode: 'PUBLIC', requiredPermissions: [], description: 'Public appointment booking entry' },
  { pattern: '/bed-booking', mode: 'PUBLIC', requiredPermissions: [], description: 'Public bed availability & booking entry' },
  { pattern: '/queue', mode: 'PUBLIC', requiredPermissions: [], description: 'Public live OPD queue display' },
  { pattern: '/emergency/sos', mode: 'PUBLIC', requiredPermissions: [], description: 'Public emergency SOS guidance' },
  { pattern: '/unauthorized', mode: 'PUBLIC', requiredPermissions: [], description: 'Access denied page' },

  // =========================================================
  // 2. AUTHENTICATION ROUTES
  // =========================================================
  { pattern: '/login', mode: 'AUTH_ONLY', requiredPermissions: [], description: 'User login' },
  { pattern: '/register', mode: 'AUTH_ONLY', requiredPermissions: [], description: 'Patient/org registration' },
  { pattern: '/forgot-password', mode: 'AUTH_ONLY', requiredPermissions: [], description: 'Password reset request' },
  { pattern: '/reset-password', mode: 'AUTH_ONLY', requiredPermissions: [], description: 'Password reset completion' },
  { pattern: '/auth', mode: 'AUTH_ONLY', requiredPermissions: [], description: 'Auth sub-flows (login, MFA, invitation)' },

  // =========================================================
  // 3. SUPER ADMIN PORTAL (/super-admin/* & /dashboard/super-admin)
  // =========================================================
  {
    pattern: '/super-admin',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.SUPER_ADMIN_DASHBOARD_READ, PERMISSIONS.SUPER_ADMIN_HOSPITALS_MANAGE],
    allowedRoles: ['MEDINEXA_ADMIN'],
    description: 'Platform Super Admin portal',
  },
  {
    pattern: '/dashboard/super-admin',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.SUPER_ADMIN_DASHBOARD_READ],
    allowedRoles: ['MEDINEXA_ADMIN'],
    description: 'Super Admin dashboard',
  },

  // =========================================================
  // 4. PATIENT PORTAL (/portal/* & /patient/*)
  // =========================================================
  {
    pattern: '/portal',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PATIENT_PORTAL_READ],
    allowedRoles: ['PATIENT'],
    description: 'Patient portal root and sub-pages',
  },
  {
    pattern: '/patient',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PATIENT_PORTAL_READ],
    allowedRoles: ['PATIENT'],
    description: 'Legacy/direct patient portal & health score routes',
  },

  // =========================================================
  // 5. HOSPITAL STAFF & CLINICAL DASHBOARDS (/dashboard/* & /hospital/*)
  // =========================================================
  {
    pattern: '/dashboard',
    mode: 'PROTECTED',
    requiredPermissions: [
      PERMISSIONS.ADMIN_DASHBOARD_READ,
      PERMISSIONS.DOCTOR_DASHBOARD_READ,
      PERMISSIONS.NURSING_DASHBOARD_READ,
      PERMISSIONS.RECEPTION_DASHBOARD_READ,
      PERMISSIONS.LAB_DASHBOARD_READ,
      PERMISSIONS.RADIOLOGY_DASHBOARD_READ,
      PERMISSIONS.PHARMACY_DASHBOARD_READ,
      PERMISSIONS.BILLING_DASHBOARD_READ,
      PERMISSIONS.INSURANCE_CLAIMS_MANAGE,
      PERMISSIONS.MANAGER_OPERATIONS_READ,
      PERMISSIONS.EMERGENCY_DASHBOARD_READ,
      PERMISSIONS.EMS_READ,
      PERMISSIONS.SUPER_ADMIN_DASHBOARD_READ,
    ],
    description: 'Hospital staff dashboard root (redirects to role home)',
  },
  {
    pattern: '/dashboard/admin/backup',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_BACKUP_MANAGE],
    requiresTenant: true,
    description: 'Hospital backup & restore',
  },
  {
    pattern: '/dashboard/admin',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_DASHBOARD_READ, PERMISSIONS.ADMIN_STAFF_MANAGE],
    requiresTenant: true,
    description: 'Hospital administration & staff settings',
  },
  {
    pattern: '/dashboard/command-center',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_COMMAND_CENTER_READ],
    requiresTenant: true,
    description: 'Hospital command center',
  },
  {
    pattern: '/dashboard/executive',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_ANALYTICS_READ],
    requiresTenant: true,
    description: 'Executive clinical & revenue dashboards',
  },
  {
    pattern: '/dashboard/system-health',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_SECURITY_READ, PERMISSIONS.MONITORING_READ],
    description: 'System health telemetry',
  },
  {
    pattern: '/dashboard/monitoring',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.MONITORING_READ],
    description: 'Infrastructure & service monitoring',
  },
  {
    pattern: '/dashboard/security',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_SECURITY_READ],
    description: 'Security controls & posture',
  },
  {
    pattern: '/dashboard/subscription',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_SUBSCRIPTION_MANAGE],
    requiresTenant: true,
    description: 'SaaS subscription & billing',
  },
  {
    pattern: '/dashboard/analytics',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_ANALYTICS_READ],
    requiresTenant: true,
    description: 'Hospital analytics',
  },
  {
    pattern: '/dashboard/bi',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_ANALYTICS_READ],
    requiresTenant: true,
    description: 'Business intelligence',
  },
  {
    pattern: '/dashboard/procurement',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PROCUREMENT_MANAGE],
    requiresTenant: true,
    description: 'Hospital procurement & POs',
  },
  {
    pattern: '/dashboard/revenue',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.REVENUE_READ],
    requiresTenant: true,
    description: 'Revenue cycle management',
  },
  {
    pattern: '/dashboard/finance',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.FINANCE_READ],
    requiresTenant: true,
    description: 'Hospital finance ledger',
  },
  {
    pattern: '/dashboard/billing',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.BILLING_DASHBOARD_READ, PERMISSIONS.BILLING_INVOICE_READ],
    requiresTenant: true,
    description: 'Billing & invoices',
  },
  {
    pattern: '/dashboard/insurance',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.INSURANCE_CLAIMS_MANAGE],
    requiresTenant: true,
    description: 'Insurance desk',
  },
  {
    pattern: '/dashboard/claims',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.INSURANCE_CLAIMS_MANAGE],
    requiresTenant: true,
    description: 'Insurance claims',
  },
  {
    pattern: '/dashboard/manager',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.MANAGER_OPERATIONS_READ],
    requiresTenant: true,
    description: 'Operations & ward manager portal',
  },
  {
    pattern: '/dashboard/hrms',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.HRMS_READ],
    requiresTenant: true,
    description: 'HRMS & staff scheduling',
  },
  {
    pattern: '/dashboard/pharmacy/prescriptions',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PHARMACY_PRESCRIPTIONS_READ],
    requiresTenant: true,
    description: 'Pharmacy prescription queue',
  },
  {
    pattern: '/dashboard/pharmacy/forecasting',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PHARMACY_FORECASTING_READ],
    requiresTenant: true,
    description: 'Pharmacy demand forecasting',
  },
  {
    pattern: '/dashboard/pharmacy',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.PHARMACY_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Pharmacy workstation',
  },
  {
    pattern: '/dashboard/inventory',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.INVENTORY_READ],
    requiresTenant: true,
    description: 'Hospital inventory',
  },
  {
    pattern: '/dashboard/medication-reminders',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.MEDICATION_REMINDERS_MANAGE],
    requiresTenant: true,
    description: 'Medication reminder management',
  },
  {
    pattern: '/dashboard/lab',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.LAB_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Laboratory workstation',
  },
  {
    pattern: '/dashboard/blood-bank',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.BLOOD_BANK_MANAGE],
    requiresTenant: true,
    description: 'Blood bank management',
  },
  {
    pattern: '/dashboard/radiology',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.RADIOLOGY_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Radiology workstation',
  },
  {
    pattern: '/dashboard/doctors',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.DOCTOR_DASHBOARD_READ, PERMISSIONS.ADMIN_STAFF_MANAGE],
    requiresTenant: true,
    description: 'Doctor directory & workstation',
  },
  {
    pattern: '/dashboard/doctor-appointments',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.DOCTOR_APPOINTMENTS_READ],
    allowedRoles: ['DOCTOR'],
    requiresTenant: true,
    description: 'Doctor appointment schedule',
  },
  {
    pattern: '/dashboard/doctor-queue',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.DOCTOR_QUEUE_READ],
    requiresTenant: true,
    description: 'Doctor OPD queue',
  },
  {
    pattern: '/dashboard/telemedicine',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.TELEMEDICINE_MANAGE],
    requiresTenant: true,
    description: 'Doctor telemedicine workstation',
  },
  {
    pattern: '/dashboard/clinical',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.CLINICAL_RECORDS_READ],
    requiresTenant: true,
    description: 'Clinical workstation',
  },
  {
    pattern: '/dashboard/copilot',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.CLINICAL_COPILOT_USE],
    requiresTenant: true,
    description: 'Clinical copilot',
  },
  {
    pattern: '/dashboard/cdss',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.CLINICAL_CDSS_USE],
    requiresTenant: true,
    description: 'Clinical decision support',
  },
  {
    pattern: '/dashboard/ot',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.OT_MANAGE],
    requiresTenant: true,
    description: 'Operating theatre management',
  },
  {
    pattern: '/dashboard/icu',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ICU_MANAGE],
    requiresTenant: true,
    description: 'ICU management',
  },
  {
    pattern: '/dashboard/nursing/mar',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.NURSING_MAR_WRITE],
    requiresTenant: true,
    description: 'Medication administration record',
  },
  {
    pattern: '/dashboard/nursing',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.NURSING_DASHBOARD_READ],
    allowedRoles: ['NURSE'],
    requiresTenant: true,
    description: 'Nursing workstation',
  },
  {
    pattern: '/dashboard/emergency',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EMERGENCY_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Emergency department',
  },
  {
    pattern: '/dashboard/emergency-doctor',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EMERGENCY_CLINICAL_MANAGE],
    requiresTenant: true,
    description: 'Emergency doctor console',
  },
  {
    pattern: '/dashboard/emergency-ambulance',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EMS_READ, PERMISSIONS.EMERGENCY_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Emergency & ambulance coordination',
  },
  {
    pattern: '/dashboard/ambulance-driver',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.AMBULANCE_DRIVE],
    description: 'Ambulance driver console',
  },
  {
    pattern: '/dashboard/ambulances',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EMS_READ],
    requiresTenant: true,
    description: 'Ambulance fleet view',
  },
  {
    pattern: '/dashboard/ems',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EMS_READ],
    description: 'EMS dispatch & fleet',
  },
  {
    pattern: '/dashboard/health-score',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.HEALTH_SCORE_READ],
    requiresTenant: true,
    description: 'Staff health score view',
  },
  {
    pattern: '/dashboard/family-doctor',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.FAMILY_DOCTOR_READ],
    requiresTenant: true,
    description: 'Family doctor station',
  },
  {
    pattern: '/dashboard/patients/digital-twin',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.CLINICAL_RECORDS_READ, PERMISSIONS.NURSING_DASHBOARD_READ],
    requiresTenant: true,
    description: 'Patient digital twin',
  },
  {
    pattern: '/dashboard/patients',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.DOCTOR_PATIENTS_READ],
    requiresTenant: true,
    description: 'Hospital patient registry',
  },
  {
    pattern: '/dashboard/medical-records',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.CLINICAL_RECORDS_READ],
    requiresTenant: true,
    description: 'Hospital medical records',
  },
  {
    pattern: '/dashboard/records/import',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.EHR_IMPORT_MANAGE],
    requiresTenant: true,
    description: 'EHR bulk import',
  },
  {
    pattern: '/dashboard/appointments',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.APPOINTMENT_READ],
    requiresTenant: true,
    description: 'Hospital appointments',
  },
  {
    pattern: '/dashboard/admissions',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMISSIONS_READ],
    requiresTenant: true,
    description: 'Hospital admissions',
  },
  {
    pattern: '/dashboard/discharge',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.DISCHARGE_MANAGE],
    requiresTenant: true,
    description: 'Patient discharge workflow',
  },
  {
    pattern: '/dashboard/hospital/beds',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.BEDS_READ],
    requiresTenant: true,
    description: 'Hospital bed management',
  },
  {
    pattern: '/dashboard/hospital',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_HOSPITAL_MANAGE, PERMISSIONS.WARDS_MANAGE],
    requiresTenant: true,
    description: 'Hospital wards, rooms & facility management',
  },
  {
    pattern: '/dashboard/nearby-hospitals',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.NEARBY_HOSPITALS_READ],
    description: 'Staff nearby hospitals view',
  },
  {
    pattern: '/dashboard/network-hospitals',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.NEARBY_HOSPITALS_READ],
    description: 'Connected network hospitals',
  },
  {
    pattern: '/dashboard/bed-bookings',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.BED_BOOKINGS_MANAGE],
    requiresTenant: true,
    description: 'Hospital bed booking queue',
  },
  {
    pattern: '/dashboard/opd',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.OPD_MANAGE],
    requiresTenant: true,
    description: 'OPD management',
  },
  {
    pattern: '/dashboard/reception',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.RECEPTION_DASHBOARD_READ],
    allowedRoles: ['RECEPTIONIST'],
    requiresTenant: true,
    description: 'Reception workstation',
  },
  {
    pattern: '/dashboard/ward-manager',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.WARDS_MANAGE],
    requiresTenant: true,
    description: 'Ward manager console',
  },
  {
    pattern: '/dashboard/triage',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.TRIAGE_MANAGE],
    requiresTenant: true,
    description: 'Emergency & OPD triage',
  },
  {
    pattern: '/dashboard/abdm',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ABDM_READ],
    requiresTenant: true,
    description: 'ABDM health exchange integration',
  },
  {
    pattern: '/dashboard/ai',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.AI_ANALYTICS_READ, PERMISSIONS.AI_PREDICTIONS_READ],
    requiresTenant: true,
    description: 'Clinical & operational AI insights',
  },
  {
    pattern: '/dashboard/quality',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.QUALITY_READ],
    requiresTenant: true,
    description: 'Hospital quality & infection control',
  },
  {
    pattern: '/dashboard/referrals',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.REFERRALS_MANAGE],
    requiresTenant: true,
    description: 'Patient referrals',
  },
  {
    pattern: '/dashboard/notifications',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.NOTIFICATIONS_READ],
    description: 'User notifications',
  },
  {
    pattern: '/hospital',
    mode: 'PROTECTED',
    requiredPermissions: [PERMISSIONS.ADMIN_HOSPITAL_MANAGE, PERMISSIONS.MANAGER_OPERATIONS_READ],
    requiresTenant: true,
    description: 'Hospital root & manager portal',
  },
];

const SORTED_ROUTE_POLICIES = [...ROUTE_SECURITY_REGISTRY].sort(
  (a, b) => b.pattern.length - a.pattern.length,
);

/**
 * Resolve the most specific route policy for a pathname.
 * Returns null if unclassified (which callers MUST treat as deny-by-default).
 */
export function resolveRoutePolicy(pathname?: string | null): RoutePolicy | null {
  if (!pathname || typeof pathname !== 'string') return null;
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  for (const policy of SORTED_ROUTE_POLICIES) {
    if (policy.pattern === '/') {
      if (cleanPath === '/') return policy;
      continue;
    }
    if (cleanPath === policy.pattern || cleanPath.startsWith(`${policy.pattern}/`)) {
      return policy;
    }
  }
  return null;
}

/**
 * Check if a user with the given role/permissions is authorized for a route.
 * Strict deny-by-default: unclassified protected routes return false.
 */
export function isRouteAuthorizedForUser(
  pathname: string | null | undefined,
  user: { roleCode?: string | null; role?: { code?: string } | string | null; permissions?: readonly string[] | null } | null,
): boolean {
  const policy = resolveRoutePolicy(pathname);
  if (!policy) return false;
  if (policy.mode === 'PUBLIC' || policy.mode === 'AUTH_ONLY') return true;
  if (!user) return false;

  const rawRole =
    user.roleCode ||
    (typeof user.role === 'string' ? user.role : user.role?.code) ||
    '';
  if (!rawRole) return false;

  const normalizedRole = normalizeRoleCode(rawRole);

  if (policy.allowedRoles && policy.allowedRoles.length > 0) {
    const roleMatches = policy.allowedRoles.some((r) => normalizeRoleCode(r) === normalizedRole);
    if (!roleMatches) return false;
  }

  if (policy.requiredPermissions.length === 0) return false;
  return roleHasAnyPermission(normalizedRole, policy.requiredPermissions, user.permissions);
}
