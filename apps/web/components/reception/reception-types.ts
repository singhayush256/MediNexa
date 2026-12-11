export type ReceptionPrimaryTab =
  | 'dashboard'
  | 'patients'
  | 'appointments'
  | 'queue'
  | 'emergency'
  | 'doctors'
  | 'admissions'
  | 'billing'
  | 'insurance'
  | 'documents'
  | 'notifications'
  | 'reports';

export type PatientSubTab = 'all' | 'register' | 'search' | 'visits';
export type AppointmentSubTab = 'today' | 'book' | 'walkins' | 'upcoming' | 'cancelled';
export type AdmissionsSubTab =
  | 'overview'
  | 'admit'
  | 'register'
  | 'transfer'
  | 'discharge'
  | 'history'
  | 'pending'
  | 'active';

export interface ReceptionAppointment {
  id: string;
  tokenNo?: string;
  apptNo: string;
  time: string;
  date: string;
  patientName: string;
  patientId: string;
  phone: string;
  doctorName: string;
  doctorId: string;
  department: string;
  type: 'OPD' | 'WALK_IN' | 'EMERGENCY' | 'TELEMEDICINE' | 'FOLLOW_UP';
  paymentStatus: 'PAID' | 'PENDING';
  fee: number;
  arrivalStatus: 'ARRIVED' | 'NOT_ARRIVED';
  status: 'REQUESTED' | 'CONFIRMED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  reason: string;
  cancellationReason?: string;
  isWalkIn?: boolean;
}

export interface ReceptionDoctorStatus {
  id: string;
  name: string;
  specialty: string;
  department: string;
  roomNo: string;
  status: 'AVAILABLE' | 'IN_CONSULTATION' | 'UNAVAILABLE';
  currentToken: string;
  waitingCount: number;
  nextAvailableTime: string;
  availableSlots: string[];
}

export interface AdmissionRequest {
  id: string;
  requestNo: string;
  patientName: string;
  patientId: string;
  doctorName: string;
  department: string;
  wardType: 'General Ward' | 'Semi-Private' | 'Private Room' | 'ICU';
  priority: 'NORMAL' | 'URGENT' | 'EMERGENCY';
  status: 'PENDING_BED' | 'BED_ASSIGNED' | 'ADMITTED';
  allocatedBed?: string;
  requestedAt: string;
  diagnosis: string;
}

export interface DischargeWorkflow {
  id: string;
  admissionNo: string;
  patientName: string;
  patientId: string;
  doctorName: string;
  bedCode: string;
  ward: string;
  medicalCleared: boolean;
  billingCleared: boolean;
  pharmacyCleared: boolean;
  summaryReady: boolean;
  status: 'IN_CLEARANCE' | 'READY_FOR_DISCHARGE' | 'DISCHARGED';
  dischargePlannedAt: string;
}

export interface ReceptionBillItem {
  id: string;
  billNo: string;
  patientName: string;
  patientId: string;
  service: string;
  amount: number;
  paidAmount: number;
  status: 'PAID' | 'PENDING';
  method?: 'CASH' | 'UPI' | 'CARD';
  date: string;
  transactionRef?: string;
}

export interface ReceptionInsuranceRecord {
  id: string;
  patientName: string;
  patientId: string;
  provider: string;
  policyNo: string;
  tpa: string;
  preAuthStatus: 'PENDING' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  approvedAmount: number;
  claimAmount: number;
  lastUpdated: string;
}

export interface AdministrativeDocument {
  id: string;
  patientName: string;
  patientId: string;
  docType: 'REGISTRATION_SLIP' | 'IDENTITY_PROOF' | 'INSURANCE_PREAUTH' | 'CONSENT_FORM' | 'DISCHARGE_CLEARANCE';
  fileName: string;
  uploadedAt: string;
  fileSize: string;
}

export interface ReceptionNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'URGENT' | 'INFO' | 'SUCCESS' | 'WARNING';
  read: boolean;
}
