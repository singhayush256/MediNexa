/**
 * MediNexa Centralized Permission Constants
 * Single source of truth shared across frontend (Next.js) and backend (NestJS).
 */

export const PERMISSIONS = {
  // Patient Portal & Self-Service
  PATIENT_PORTAL_READ: 'patient.portal.read',
  PATIENT_PROFILE_READ: 'patient.profile.read',
  PATIENT_PROFILE_UPDATE: 'patient.profile.update',
  PATIENT_RECORDS_READ: 'patient.records.read',
  PATIENT_RECORDS_CREATE: 'patient.records.create',
  PATIENT_APPOINTMENTS_READ: 'patient.appointments.read',
  PATIENT_APPOINTMENTS_CREATE: 'patient.appointments.create',
  PATIENT_APPOINTMENTS_CANCEL: 'patient.appointments.cancel',
  PATIENT_PRESCRIPTIONS_READ: 'patient.prescriptions.read',
  PATIENT_LAB_READ: 'patient.lab.read',
  PATIENT_BILLING_READ: 'patient.billing.read',
  PATIENT_INSURANCE_MANAGE: 'patient.insurance.manage',
  PATIENT_FAMILY_MANAGE: 'patient.family.manage',
  PATIENT_CONSENT_MANAGE: 'patient.consent.manage',
  PATIENT_HEALTH_GOALS_MANAGE: 'patient.health_goals.manage',
  PATIENT_BED_BOOKINGS_CREATE: 'patient.bed_bookings.create',

  // Doctor & Clinical Workstation
  DOCTOR_DASHBOARD_READ: 'doctor.dashboard.read',
  DOCTOR_APPOINTMENTS_READ: 'doctor.appointments.read',
  DOCTOR_APPOINTMENTS_MANAGE: 'doctor.appointments.manage',
  DOCTOR_QUEUE_READ: 'doctor.queue.read',
  DOCTOR_PATIENTS_READ: 'doctor.patients.read',
  CLINICAL_RECORDS_READ: 'clinical.records.read',
  CLINICAL_RECORDS_WRITE: 'clinical.records.write',
  CLINICAL_PRESCRIPTION_CREATE: 'clinical.prescription.create',
  CLINICAL_COPILOT_USE: 'clinical.copilot.use',
  CLINICAL_CDSS_USE: 'clinical.cdss.use',
  TELEMEDICINE_MANAGE: 'telemedicine.manage',
  FAMILY_DOCTOR_READ: 'doctor.family_doctor.read',

  // Nursing & Inpatient Care
  NURSING_DASHBOARD_READ: 'nursing.dashboard.read',
  NURSING_VITALS_WRITE: 'nursing.vitals.write',
  NURSING_MAR_WRITE: 'nursing.mar.write',
  NURSING_HANDOVER_MANAGE: 'nursing.handover.manage',

  // Reception & Front Desk
  RECEPTION_DASHBOARD_READ: 'reception.dashboard.read',
  APPOINTMENT_READ: 'appointment.read',
  APPOINTMENT_MANAGE: 'appointment.manage',
  OPD_MANAGE: 'opd.manage',
  QUEUE_MANAGE: 'queue.manage',
  TRIAGE_MANAGE: 'triage.manage',

  // Admissions, Beds, Wards & Discharge
  ADMISSIONS_READ: 'admissions.read',
  ADMISSIONS_MANAGE: 'admissions.manage',
  DISCHARGE_MANAGE: 'discharge.manage',
  BEDS_READ: 'beds.read',
  BEDS_MANAGE: 'beds.manage',
  WARDS_MANAGE: 'wards.manage',
  BED_BOOKINGS_MANAGE: 'bed_bookings.manage',

  // Pharmacy & Medications
  PHARMACY_DASHBOARD_READ: 'pharmacy.dashboard.read',
  PHARMACY_PRESCRIPTIONS_READ: 'pharmacy.prescriptions.read',
  PHARMACY_DISPENSE: 'pharmacy.dispense',
  PHARMACY_INVENTORY_MANAGE: 'pharmacy.inventory.manage',
  PHARMACY_FORECASTING_READ: 'pharmacy.forecasting.read',
  PHARMACY_AUDITS_READ: 'pharmacy.audits.read',
  MEDICATION_REMINDERS_MANAGE: 'medication.reminders.manage',

  // Laboratory, Blood Bank & Radiology
  LAB_DASHBOARD_READ: 'lab.dashboard.read',
  LAB_ORDER_READ: 'lab.order.read',
  LAB_REPORT_CREATE: 'lab.report.create',
  LAB_REPORT_VERIFY: 'lab.report.verify',
  BLOOD_BANK_MANAGE: 'blood_bank.manage',
  RADIOLOGY_DASHBOARD_READ: 'radiology.dashboard.read',
  RADIOLOGY_REPORT_MANAGE: 'radiology.report.manage',

  // Emergency, ICU, OT & EMS / Ambulance
  EMERGENCY_DASHBOARD_READ: 'emergency.dashboard.read',
  EMERGENCY_CLINICAL_MANAGE: 'emergency.clinical.manage',
  ICU_MANAGE: 'icu.manage',
  OT_MANAGE: 'ot.manage',
  EMS_READ: 'ems.read',
  EMS_DISPATCH: 'ems.dispatch',
  AMBULANCE_DRIVE: 'ambulance.drive',

  // Billing, Revenue, Insurance & Finance
  BILLING_DASHBOARD_READ: 'billing.dashboard.read',
  BILLING_INVOICE_READ: 'billing.invoice.read',
  BILLING_INVOICE_MANAGE: 'billing.invoice.manage',
  BILLING_PAYMENT_MANAGE: 'billing.payment.manage',
  INSURANCE_CLAIMS_MANAGE: 'insurance.claims.manage',
  FINANCE_READ: 'finance.read',
  REVENUE_READ: 'revenue.read',

  // Inventory & Procurement
  INVENTORY_READ: 'inventory.read',
  INVENTORY_MANAGE: 'inventory.manage',
  PROCUREMENT_MANAGE: 'procurement.manage',

  // HRMS & Operations Manager
  HRMS_READ: 'hrms.read',
  HRMS_MANAGE: 'hrms.manage',
  MANAGER_OPERATIONS_READ: 'manager.operations.read',
  MANAGER_OPERATIONS_MANAGE: 'manager.operations.manage',

  // Quality, Monitoring, ABDM & AI
  QUALITY_READ: 'quality.read',
  QUALITY_MANAGE: 'quality.manage',
  MONITORING_READ: 'monitoring.read',
  ABDM_READ: 'abdm.read',
  ABDM_MANAGE: 'abdm.manage',
  AI_ANALYTICS_READ: 'ai.analytics.read',
  AI_PREDICTIONS_READ: 'ai.predictions.read',
  HEALTH_SCORE_READ: 'health_score.read',

  // Hospital Administration & Platform Operations
  ADMIN_DASHBOARD_READ: 'admin.dashboard.read',
  ADMIN_STAFF_MANAGE: 'admin.staff.manage',
  ADMIN_ROLES_MANAGE: 'admin.roles.manage',
  ADMIN_HOSPITAL_MANAGE: 'admin.hospital.manage',
  ADMIN_AUDIT_READ: 'admin.audit.read',
  ADMIN_BACKUP_MANAGE: 'admin.backup.manage',
  ADMIN_SECURITY_READ: 'admin.security.read',
  ADMIN_SUBSCRIPTION_MANAGE: 'admin.subscription.manage',
  ADMIN_ANALYTICS_READ: 'admin.analytics.read',
  ADMIN_COMMAND_CENTER_READ: 'admin.command_center.read',
  ADMIN_DEMO_MANAGE: 'admin.demo.manage',
  REFERRALS_MANAGE: 'referrals.manage',
  EHR_IMPORT_MANAGE: 'ehr.import.manage',
  NOTIFICATIONS_READ: 'notifications.read',
  NEARBY_HOSPITALS_READ: 'nearby_hospitals.read',

  // Super Admin (Platform-Wide)
  SUPER_ADMIN_DASHBOARD_READ: 'super_admin.dashboard.read',
  SUPER_ADMIN_HOSPITALS_MANAGE: 'super_admin.hospitals.manage',
  SUPER_ADMIN_SYSTEM_MANAGE: 'super_admin.system.manage',
  SUPPORT_MANAGE: 'support.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export function isKnownPermission(permission: string): permission is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(permission);
}
