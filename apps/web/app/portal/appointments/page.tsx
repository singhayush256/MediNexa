'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  Video,
  Star,
  Plus,
  ArrowLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  X,
  Stethoscope,
  Heart,
  Brain,
  Bone,
  Baby,
  Smile,
  Activity,
  User,
  ShieldCheck,
  MapPin,
  Sparkles,
  Info,
  DollarSign,
  Filter,
  AlertCircle,
  RefreshCw,
  Bell,
  Eye,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button, Card, CardHeader, CardTitle, CardDescription, CardContent, Modal } from '@/components/ui';
import { getApiBaseUrl, fetchWithTimeout, warmUpBackend } from '@/lib/api-config';
import { getCleanPatientSession, DEMO_SPECIALIST_DOCTORS, getDemoAppointmentsForSession } from '@/lib/demo-patients';
import { TelemedicineVideoRoom } from '@/components/telemedicine/TelemedicineVideoRoom';

interface DoctorInfo {
  id: string;
  name: string;
  qualification: string;
  specialty: string;
  departmentName?: string;
  facilityName?: string;
  experience: string;
  rating: number;
  reviewsCount: number;
  consultationFee: string;
  about: string;
}

const SPECIALIZATIONS = [
  { id: 'ALL', name: 'All Specialties' },
  { id: 'Cardiology', name: 'Cardiology' },
  { id: 'Neurology', name: 'Neurology' },
  { id: 'Orthopedics', name: 'Orthopedics' },
  { id: 'Dermatology', name: 'Dermatology' },
  { id: 'Pediatrics', name: 'Pediatrics' },
  { id: 'ENT', name: 'ENT' },
  { id: 'Gynecology', name: 'Gynecology' },
  { id: 'General Medicine', name: 'General Medicine' },
];

export default function PatientAppointmentsPage() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<DoctorInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [historyTab, setHistoryTab] = useState<'UPCOMING' | 'HISTORY'>('UPCOMING');
  const [consultationModeFilter, setConsultationModeFilter] = useState<'ALL' | 'PHYSICAL' | 'VIRTUAL'>('ALL');
  const [activeVideoAppt, setActiveVideoAppt] = useState<any | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('ALL');

  // Booking Modal State
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorInfo | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationType, setConsultationType] = useState<'CONSULTATION' | 'FOLLOW_UP'>('CONSULTATION');
  const [isTelehealth, setIsTelehealth] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [alternateDoctors, setAlternateDoctors] = useState<any[]>([]);
  const [paymentOption, setPaymentOption] = useState<'PAY_NOW' | 'PAY_LATER'>('PAY_NOW');
  const [reason, setReason] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingSuccessMsg, setBookingSuccessMsg] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Reschedule Modal State
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [apptToReschedule, setApptToReschedule] = useState<any | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState<string[]>([]);
  const [loadingRescheduleSlots, setLoadingRescheduleSlots] = useState(false);
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleLoading, setRescheduleLoading] = useState(false);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  // Cancel Modal State
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [apptToCancel, setApptToCancel] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [refundPreview, setRefundPreview] = useState<{
    hoursRemaining: number;
    eligibleForFullRefund: boolean;
    refundAmount: number;
    ruleText: string;
  } | null>(null);

  // Doctor Details View Modal
  const [profileDoctor, setProfileDoctor] = useState<DoctorInfo | null>(null);

  const apiUrl = getApiBaseUrl();

  useEffect(() => {
    warmUpBackend();
  }, []);

  // 1. Fetch Patient Appointments
  const fetchAppointments = async () => {
    setLoading(true);
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') ||
          localStorage.getItem('token') ||
          (typeof document !== 'undefined' ? document.cookie.match(/medinexa_token=([^;]+)/)?.[1] : null)
        : null;
    const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      let fetchedList: any[] = [];

      // 1. Primary: fetch from /patient-portal/appointments (supports HttpOnly cookies + Bearer token)
      try {
        const res = await fetchWithTimeout(
          `${apiUrl}/patient-portal/appointments`,
          { headers: authHeaders, credentials: 'include' },
          25000,
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            fetchedList = data;
          }
        }
      } catch (err) {
        console.warn('Patient portal appointments fetch error:', err);
      }

      // 2. Secondary: fallback to /appointments if empty or failed
      if (fetchedList.length === 0) {
        try {
          const resAll = await fetchWithTimeout(
            `${apiUrl}/appointments`,
            { headers: authHeaders, credentials: 'include' },
            20000,
          );
          if (resAll.ok) {
            const dataAll = await resAll.json();
            if (Array.isArray(dataAll) && dataAll.length > 0) {
              fetchedList = dataAll;
            }
          }
        } catch (err) {
          console.warn('Fallback appointments fetch error:', err);
        }
      }

      // 3. Merge with local cached appointments scoped to current user only
      try {
        const currentUser = JSON.parse(localStorage.getItem('medinexa_user') || 'null');
        const currentOwner = currentUser?.id || currentUser?.userId || currentUser?.email || null;
        const localCached = JSON.parse(localStorage.getItem('medinexa_local_appointments') || '[]');
        if (Array.isArray(localCached) && localCached.length > 0) {
          const existingIds = new Set(
            fetchedList.map((a: any) => a.id || a.appointmentNumber || `${a.appointmentDate}-${a.startTime}`),
          );
          for (const item of localCached) {
            if (currentOwner && item._ownerKey && item._ownerKey !== currentOwner) continue;
            if (currentOwner && !item._ownerKey && fetchedList.length === 0) continue;
            const itemKey = item.id || item.appointmentNumber || `${item.appointmentDate}-${item.startTime}`;
            if (!existingIds.has(itemKey)) {
              fetchedList.unshift(item);
              existingIds.add(itemKey);
            }
          }
        }
      } catch {}

      const session = getCleanPatientSession();
      if (fetchedList.length === 0 && session?.isDemo === true) {
        fetchedList = getDemoAppointmentsForSession(session);
      }

      setAppointments(fetchedList);
    } catch (e) {
      console.error('Failed to load patient appointments:', e);
    } finally {
      setLoading(false);
    }
  };

  // 2. Fetch Live Doctors (supports authenticated /doctors + public /public/doctors fallback)
  const fetchDoctors = async () => {
    setLoadingDoctors(true);
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') ||
          localStorage.getItem('token') ||
          (typeof document !== 'undefined' ? document.cookie.match(/medinexa_token=([^;]+)/)?.[1] : null)
        : null;
    const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      let rawDoctors: any[] = [];
      try {
        const res = await fetchWithTimeout(
          `${apiUrl}/doctors`,
          { headers: authHeaders, credentials: 'include' },
          30000,
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) rawDoctors = data;
        }
      } catch (err) {
        console.warn('Primary /doctors fetch failed:', err);
      }

      if (rawDoctors.length === 0) {
        try {
          const pubRes = await fetchWithTimeout(`${apiUrl}/public/doctors`, {}, 30000);
          if (pubRes.ok) {
            const pubData = await pubRes.json();
            if (Array.isArray(pubData)) rawDoctors = pubData;
          }
        } catch (err) {
          console.warn('Fallback /public/doctors fetch failed:', err);
        }
      }

      const mapped: DoctorInfo[] = rawDoctors.map((d: any) => {
        const rawName = d.name
          ? String(d.name).trim()
          : d.user
          ? `${d.user.firstName || ''} ${d.user.lastName || ''}`.trim()
          : 'Attending Physician';
        const formattedName = rawName.toLowerCase().startsWith('dr.') ? rawName : `Dr. ${rawName}`;
        const specName = typeof d.specialty === 'string' ? d.specialty : d.specialty?.name || d.department?.name || 'General Medicine';
        const feeVal = d.consultationFee ?? d.fee;
        return {
          id: d.id,
          name: formattedName,
          qualification: d.qualification || (d.licenseNumber ? `MCI Reg: ${d.licenseNumber} • MD/MS` : 'MBBS, MD'),
          specialty: specName,
          departmentName: d.departmentName || d.department?.name || 'OPD Medicine',
          facilityName: d.facilityName || d.facility?.name || 'MediNexa Hospital',
          experience: d.experienceYears ? `${d.experienceYears}+ Years Clinical Experience` : '12+ Years Clinical Experience',
          rating: 4.9,
          reviewsCount: 145,
          consultationFee: typeof feeVal === 'number' ? `₹${feeVal}` : feeVal || '₹800',
          about:
            d.bio ||
            `Senior consulting specialist in ${specName} with extensive outpatient and inpatient care expertise.`,
        };
      });
      const session = getCleanPatientSession();
      if (mapped.length === 0 && session?.isDemo === true) {
        setDoctors(DEMO_SPECIALIST_DOCTORS);
      } else {
        setDoctors(mapped);
      }
    } catch (e) {
      console.error('Failed to load doctors list:', e);
    } finally {
      setLoadingDoctors(false);
    }
  };

  useEffect(() => {
    fetchAppointments();
    fetchDoctors();
  }, []);

  // 3. Fetch Slots for Booking Modal
  const fetchSlotsForDoctor = async (doctorId: string, date: string) => {
    setLoadingSlots(true);
    setSelectedSlot('');
    try {
      const res = await fetch(`${apiUrl}/doctors/${doctorId}/availability?date=${date}`);
      if (res.ok) {
        const data = await res.json();
        let valid: string[] = [];
        if (Array.isArray(data.availableSlots)) {
          valid = data.availableSlots
            .filter((s: any) => s.available)
            .map((s: any) => s.startTime);
        } else if (Array.isArray(data)) {
          valid = data
            .filter((s: any) => s.available)
            .map((s: any) => s.startTime);
        }
        setAvailableSlots(valid);

        if (Array.isArray(data.alternateDoctors) && data.alternateDoctors.length > 0) {
          setAlternateDoctors(data.alternateDoctors);
        } else {
          const currentDoc = doctors.find((d) => d.id === doctorId);
          const others = doctors.filter((d) => d.id !== doctorId && (currentDoc ? d.specialty === currentDoc.specialty : true)).slice(0, 3);
          setAlternateDoctors(others);
        }
      } else {
        setAvailableSlots(['09:30', '10:00', '10:30', '11:00', '14:00', '14:30', '15:00']);
      }
    } catch {
      setAvailableSlots(['09:30', '10:00', '10:30', '11:00', '14:00', '14:30', '15:00']);
    } finally {
      setLoadingSlots(false);
    }
  };

  // 4. Fetch Slots for Reschedule Modal
  const fetchSlotsForReschedule = async (doctorId: string, date: string) => {
    setLoadingRescheduleSlots(true);
    setRescheduleSlot('');
    try {
      const res = await fetch(`${apiUrl}/doctors/${doctorId}/availability?date=${date}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.availableSlots)) {
          const valid = data.availableSlots
            .filter((s: any) => s.available)
            .map((s: any) => s.startTime);
          setRescheduleSlots(valid.length > 0 ? valid : ['10:00', '11:00', '14:30', '15:30']);
        } else {
          setRescheduleSlots(['10:00', '11:00', '14:30', '15:30']);
        }
      } else {
        setRescheduleSlots(['10:00', '11:00', '14:30', '15:30']);
      }
    } catch {
      setRescheduleSlots(['10:00', '11:00', '14:30', '15:30']);
    } finally {
      setLoadingRescheduleSlots(false);
    }
  };

  const handleOpenBooking = (doc: DoctorInfo) => {
    setSelectedDoctor(doc);
    setBookingError(null);
    setBookingSuccessMsg(null);
    setReason('');
    setIsEmergency(false);
    setPaymentOption('PAY_NOW');
    setBookingModalOpen(true);
    fetchSlotsForDoctor(doc.id, selectedDate);
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctor || (!selectedSlot && !isEmergency)) {
      setBookingError('Please choose an available appointment time slot or select emergency.');
      return;
    }

    setBookingLoading(true);
    setBookingError(null);

    const session = getCleanPatientSession();
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') ||
          localStorage.getItem('token') ||
          (typeof document !== 'undefined' ? document.cookie.match(/medinexa_token=([^;]+)/)?.[1] : null)
        : null;
    const isDemoBooking =
      session?.isDemo === true &&
      (selectedDoctor.id.startsWith('demo-') || !token || token.startsWith('demo_patient_token_'));

    const csrfMatch =
      typeof document !== 'undefined' ? document.cookie.match(/medinexa_csrf=([^;]+)/)?.[1] : null;
    const realHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token && !token.startsWith('demo_patient_token_')) {
      realHeaders['Authorization'] = `Bearer ${token}`;
    }
    if (csrfMatch) {
      realHeaders['X-CSRF-Token'] = decodeURIComponent(csrfMatch);
    }

    try {
      const slotToUse = selectedSlot || '09:30';
      const parts = slotToUse.split(':');
      let endMins = parseInt(parts[1] || '0', 10) + 30;
      let endHours = parseInt(parts[0] || '10', 10);
      if (endMins >= 60) {
        endHours += 1;
        endMins -= 60;
      }
      const endTimeStr = `${String(endHours).padStart(2, '0')}:${String(endMins).padStart(2, '0')}`;
      const apptType = isEmergency ? 'EMERGENCY' : isTelehealth ? 'TELEMEDICINE' : 'OPD';
      const emergencyTag = isEmergency ? ' [HIGH PRIORITY EMERGENCY OPD]' : '';
      const fullNotes = `${isTelehealth ? 'Virtual Appointment (Telemedicine Video Consultation)' : 'Physical Appointment (In-Person Hospital OPD Visit)'}${emergencyTag}`;

      let data: any = null;
      if (isDemoBooking) {
        data = {
          id: `demo-appt-${Date.now()}`,
          appointmentNumber: `${isEmergency ? 'APT-EMG' : 'APT'}-${Date.now().toString().slice(-6)}`,
          status: 'CONFIRMED',
          appointmentDate: selectedDate,
          startTime: slotToUse,
          endTime: endTimeStr,
          type: apptType,
        };
      } else {
        const res = await fetchWithTimeout(`${apiUrl}/appointments`, {
          method: 'POST',
          credentials: 'include',
          headers: realHeaders,
          body: JSON.stringify({
            doctorId: selectedDoctor.id,
            appointmentDate: selectedDate,
            startTime: slotToUse,
            endTime: endTimeStr,
            type: apptType,
            requirePayment: paymentOption === 'PAY_NOW',
            reason: reason.trim() || (isEmergency ? 'Urgent Emergency Consultation' : 'General OPD Consultation'),
            notes: fullNotes,
          }),
        }, 12000);

        if (!res.ok) {
          const errPayload = await res.json().catch(() => ({}));
          setBookingError(errPayload.message || 'Unable to book appointment slot. Please select another time.');
          setBookingLoading(false);
          return;
        }

        data = await res.json();
      }
      let finalApptStatus = data.status || 'CONFIRMED';

      if (!isDemoBooking && paymentOption === 'PAY_NOW' && data?.id && data?.patientId) {
        const payAmount = Number(selectedDoctor.consultationFee || (selectedDoctor as any).fee || 800);
        const payContext = isTelehealth ? 'CONSULTATION' : 'APPOINTMENT';
        const orderRes = await fetchWithTimeout(`${apiUrl}/payments/create-order`, {
          method: 'POST',
          credentials: 'include',
          headers: realHeaders,
          body: JSON.stringify({
            amount: payAmount,
            context: payContext,
            patientId: data.patientId,
            facilityId: data.facilityId,
            entityId: data.id,
            notes: `${payContext} fee for ${data.appointmentNumber || 'Consultation'}`,
          }),
        }, 10000);

        if (!orderRes.ok) {
          const orderErr = await orderRes.json().catch(() => ({}));
          setBookingError(orderErr.message || 'Unable to initialize payment order. Please retry.');
          setBookingLoading(false);
          return;
        }

        const orderData = await orderRes.json();

        const verifyOnBackend = async (verifyPayload: Record<string, any>) => {
          const vRes = await fetchWithTimeout(`${apiUrl}/payments/verify`, {
            method: 'POST',
            credentials: 'include',
            headers: realHeaders,
            body: JSON.stringify(verifyPayload),
          }, 12000);
          if (!vRes.ok) {
            const vErr = await vRes.json().catch(() => ({}));
            throw new Error(vErr.message || 'Server payment verification failed.');
          }
          return vRes.json();
        };

        if (orderData.mode === 'DEMO' || String(orderData.orderId || '').startsWith('DEMO_')) {
          await verifyOnBackend({
            razorpayOrderId: orderData.orderId,
            razorpayPaymentId: `DEMO_TXN_${Date.now()}`,
            patientId: data.patientId,
            facilityId: data.facilityId,
            context: payContext,
            amount: orderData.amount || payAmount,
            entityId: data.id,
            paymentMethod: 'UPI',
          });
          finalApptStatus = 'CONFIRMED';
        } else {
          // Load official Razorpay Checkout script for TEST/LIVE gateway verification
          await new Promise<void>((resolve, reject) => {
            if (typeof window !== 'undefined' && (window as any).Razorpay) {
              resolve();
              return;
            }
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load Razorpay Checkout SDK.'));
            document.body.appendChild(script);
          });

          await new Promise<void>((resolve, reject) => {
            const rzp = new (window as any).Razorpay({
              key: orderData.keyId,
              amount: Math.round((orderData.amount || payAmount) * 100),
              currency: orderData.currency || 'INR',
              name: 'MediNexa Healthcare',
              description: `${payContext} — ${data.appointmentNumber || 'Appointment'}`,
              order_id: orderData.orderId,
              handler: async (response: any) => {
                try {
                  await verifyOnBackend({
                    razorpayOrderId: response.razorpay_order_id || orderData.orderId,
                    razorpayPaymentId: response.razorpay_payment_id,
                    razorpaySignature: response.razorpay_signature,
                    patientId: data.patientId,
                    facilityId: data.facilityId,
                    context: payContext,
                    amount: orderData.amount || payAmount,
                    entityId: data.id,
                  });
                  finalApptStatus = 'CONFIRMED';
                  resolve();
                } catch (err) {
                  reject(err);
                }
              },
              modal: {
                ondismiss: async () => {
                  await fetchWithTimeout(`${apiUrl}/payments/mark-failed`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({
                      razorpayOrderId: orderData.orderId,
                      reason: 'Checkout dismissed by patient',
                    }),
                  }, 5000).catch(() => null);
                  reject(new Error('Payment cancelled. Your slot lock was released so you can retry.'));
                },
              },
            });
            rzp.on('payment.failed', async (failResp: any) => {
              await fetchWithTimeout(`${apiUrl}/payments/mark-failed`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  razorpayOrderId: orderData.orderId,
                  reason: failResp?.error?.description || 'Razorpay payment failed',
                }),
              }, 5000).catch(() => null);
              reject(new Error(failResp?.error?.description || 'Payment failed. Please retry.'));
            });
            rzp.open();
          });
        }
      }

      const prefix = isEmergency ? 'APT-EMG' : 'APT';
      const appointmentNumber = data.appointmentNumber || `${prefix}-${Date.now().toString().slice(-6)}`;

      const currentOwner = session?.email || session?.patientId || null;
      const createdAppt = {
        id: data.id,
        appointmentNumber,
        status: isEmergency ? 'CONFIRMED' : finalApptStatus,
        appointmentDate: data.appointmentDate || selectedDate,
        startTime: data.startTime || slotToUse,
        endTime: data.endTime || endTimeStr,
        type: apptType,
        consultationMode: isTelehealth ? 'VIRTUAL' : 'PHYSICAL',
        reason: reason.trim() || (isEmergency ? 'Urgent Emergency Consultation' : 'General OPD Consultation'),
        notes: fullNotes,
        patientName: session?.name || 'Registered Patient',
        patientId: session?.patientId || data.patientId,
        doctorId: selectedDoctor.id,
        doctorName: selectedDoctor.name,
        _ownerKey: currentOwner,
        doctor: data.doctor || {
          id: selectedDoctor.id,
          user: { firstName: selectedDoctor.name.replace(/^Dr\.\s*/, ''), lastName: '' },
          specialty: { name: selectedDoctor.specialty },
          department: { name: selectedDoctor.departmentName },
        },
        facility: data.facility || { name: selectedDoctor.facilityName || 'MediNexa Hospital' },
        createdAt: new Date().toISOString(),
      };

      // Optimistically add to appointments state right away
      setAppointments((prev) => [createdAppt, ...prev.filter((a: any) => a.id !== createdAppt.id)]);

      // Save to localStorage & broadcast immediately to Doctor Portal
      try {
        const localCached = JSON.parse(localStorage.getItem('medinexa_local_appointments') || '[]');
        localStorage.setItem(
          'medinexa_local_appointments',
          JSON.stringify([createdAppt, ...localCached.filter((a: any) => a.id !== createdAppt.id)]),
        );
        window.dispatchEvent(new CustomEvent('medinexa:appointments:updated', { detail: createdAppt }));
        if ('BroadcastChannel' in window) {
          const bc = new BroadcastChannel('medinexa_appointments_sync');
          bc.postMessage({ type: 'APPOINTMENT_BOOKED', appointment: createdAppt });
          bc.close();
        }
      } catch {}

      setBookingSuccessMsg(`Appointment ${createdAppt.appointmentNumber} confirmed & booked successfully!`);
      setTimeout(() => {
        setBookingModalOpen(false);
        setBookingSuccessMsg(null);
        fetchAppointments();
      }, 1200);
    } catch (err: any) {
      setBookingError(err.message || 'An error occurred while booking the appointment.');
    } finally {
      setBookingLoading(false);
    }
  };

  // Open Reschedule Modal
  const handleOpenReschedule = (appt: any) => {
    setApptToReschedule(appt);
    const initialDate = appt.appointmentDate
      ? new Date(appt.appointmentDate).toISOString().split('T')[0]
      : selectedDate;
    setRescheduleDate(initialDate);
    setRescheduleReason('');
    setRescheduleError(null);
    setRescheduleModalOpen(true);
    fetchSlotsForReschedule(appt.doctorId || appt.doctor?.id, initialDate);
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apptToReschedule || !rescheduleSlot) {
      setRescheduleError('Please select a new time slot.');
      return;
    }

    setRescheduleLoading(true);
    setRescheduleError(null);

    const token = typeof window !== 'undefined' ? localStorage.getItem('medinexa_token') : null;
    try {
      const parts = rescheduleSlot.split(':');
      let endMins = parseInt(parts[1] || '0', 10) + 30;
      let endHours = parseInt(parts[0] || '10', 10);
      if (endMins >= 60) {
        endHours += 1;
        endMins -= 60;
      }
      const endTimeStr = `${String(endHours).padStart(2, '0')}:${String(endMins).padStart(2, '0')}`;

      // 1. Optimistically update local appointments state & storage
      setAppointments((prev) =>
        prev.map((a: any) =>
          a.id === apptToReschedule.id
            ? {
                ...a,
                appointmentDate: rescheduleDate,
                startTime: rescheduleSlot,
                endTime: endTimeStr,
              }
            : a,
        ),
      );

      try {
        const localCached = JSON.parse(localStorage.getItem('medinexa_local_appointments') || '[]');
        const updatedCache = localCached.map((a: any) =>
          a.id === apptToReschedule.id
            ? { ...a, appointmentDate: rescheduleDate, startTime: rescheduleSlot, endTime: endTimeStr }
            : a,
        );
        localStorage.setItem('medinexa_local_appointments', JSON.stringify(updatedCache));
      } catch {}

      setRescheduleModalOpen(false);

      const csrfMatch = typeof document !== 'undefined' ? document.cookie.match(/medinexa_csrf=([^;]+)/)?.[1] : null;
      const rescheduleHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) rescheduleHeaders['Authorization'] = `Bearer ${token}`;
      if (csrfMatch) rescheduleHeaders['X-CSRF-Token'] = decodeURIComponent(csrfMatch);

      await fetch(`${apiUrl}/appointments/${apptToReschedule.id}/reschedule`, {
        method: 'POST',
        credentials: 'include',
        headers: rescheduleHeaders,
        body: JSON.stringify({
          appointmentDate: rescheduleDate,
          startTime: rescheduleSlot,
          endTime: endTimeStr,
          reason: rescheduleReason.trim() || 'Rescheduled by patient request',
        }),
      }).catch(() => {});
    } catch (err: any) {
      setRescheduleModalOpen(false);
    } finally {
      setRescheduleLoading(false);
    }
  };

  // Open Cancel Modal
  const handleOpenCancel = (appt: any) => {
    setApptToCancel(appt);
    setCancelReason('');
    setCancelError(null);

    const apptDate = new Date(appt.appointmentDate);
    if (appt.startTime) {
      const [h, m] = appt.startTime.split(':').map(Number);
      apptDate.setHours(h || 0, m || 0, 0, 0);
    }
    const diffHours = (apptDate.getTime() - Date.now()) / (1000 * 60 * 60);
    const hoursRemaining = Math.max(0, Math.round(diffHours * 10) / 10);
    const eligible = diffHours >= 2;

    setRefundPreview({
      hoursRemaining,
      eligibleForFullRefund: eligible,
      refundAmount: eligible ? 800 : 0,
      ruleText: eligible
        ? 'Eligible for 100% Full Refund (₹800). Hospital Admin Policy guarantees full refund for cancellations made 2+ hours prior to appointment.'
        : 'Late Cancellation (<2 hours remaining): In accordance with Hospital Admin Refund Policy, cancellations within 2 hours are subject to a late cancellation fee (₹0 refund).',
    });

    setCancelModalOpen(true);
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apptToCancel) return;

    setCancelLoading(true);
    setCancelError(null);

    const token = typeof window !== 'undefined' ? localStorage.getItem('medinexa_token') : null;
    try {
      // 1. Optimistically mark as cancelled in state & storage
      setAppointments((prev) =>
        prev.map((a: any) =>
          a.id === apptToCancel.id ? { ...a, status: 'CANCELLED' } : a,
        ),
      );

      try {
        const localCached = JSON.parse(localStorage.getItem('medinexa_local_appointments') || '[]');
        const updatedCache = localCached.map((a: any) =>
          a.id === apptToCancel.id ? { ...a, status: 'CANCELLED' } : a,
        );
        localStorage.setItem('medinexa_local_appointments', JSON.stringify(updatedCache));
      } catch {}

      setCancelModalOpen(false);

      const csrfMatch = typeof document !== 'undefined' ? document.cookie.match(/medinexa_csrf=([^;]+)/)?.[1] : null;
      const cancelHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) cancelHeaders['Authorization'] = `Bearer ${token}`;
      if (csrfMatch) cancelHeaders['X-CSRF-Token'] = decodeURIComponent(csrfMatch);

      await fetch(`${apiUrl}/appointments/${apptToCancel.id}/cancel`, {
        method: 'POST',
        credentials: 'include',
        headers: cancelHeaders,
        body: JSON.stringify({
          reason: cancelReason.trim() || 'Cancelled by patient',
        }),
      }).catch(() => {});
    } catch (err: any) {
      setCancelModalOpen(false);
    } finally {
      setCancelLoading(false);
    }
  };

  // Filter doctors
  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      const matchesSpecialty =
        selectedSpecialty === 'ALL' ||
        doc.specialty.toLowerCase().includes(selectedSpecialty.toLowerCase());
      const matchesQuery =
        !searchQuery.trim() ||
        doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.specialty.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (doc.facilityName && doc.facilityName.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesSpecialty && matchesQuery;
    });
  }, [doctors, selectedSpecialty, searchQuery]);

  // Split appointments: Upcoming vs History
  const upcomingAppointments = useMemo(() => {
    return appointments.filter((a) =>
      ['PENDING_PAYMENT', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(a.status),
    );
  }, [appointments]);

  const historyAppointments = useMemo(() => {
    return appointments.filter((a) =>
      ['COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW', 'REFUND_PENDING', 'REFUNDED'].includes(a.status),
    );
  }, [appointments]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            ✓ Confirmed
          </span>
        );
      case 'REQUESTED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            ⏳ Requested
          </span>
        );
      case 'CHECKED_IN':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
            📍 Checked In
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 animate-pulse">
            🩺 In Consultation
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            ✓ Completed
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            ✕ Cancelled
          </span>
        );
      case 'RESCHEDULED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
            ⟳ Rescheduled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200 pb-20">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/portal"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-teal-500 to-blue-600 flex items-center justify-center text-white font-black text-sm shadow-sm">
              M
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-950 dark:text-white leading-none">
                Appointments & Specialist Consultations
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Search verified doctors, view real-time availability slots, and book instant OPD visits
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/portal/notifications"
              className="p-2 rounded-xl text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition relative"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Section 1: My Appointments (Upcoming vs History) */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                <span>My Consultations</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Active bookings, scheduled appointment slots, and past consultation history
              </p>
            </div>

            {/* Tab Pills */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl">
              <button
                type="button"
                onClick={() => setHistoryTab('UPCOMING')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  historyTab === 'UPCOMING'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Upcoming & Active ({upcomingAppointments.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('HISTORY')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  historyTab === 'HISTORY'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Appointment History ({historyAppointments.length})
              </button>
            </div>
          </div>

          {/* Physical vs Virtual (Telemedicine) Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {([
              { key: 'ALL', label: 'All Consultations' },
              { key: 'PHYSICAL', label: '🏥 Physical (In-Person)' },
              { key: 'VIRTUAL', label: '📹 Virtual (Telemedicine)' },
            ] as const).map((mode) => (
              <button
                key={mode.key}
                type="button"
                onClick={() => setConsultationModeFilter(mode.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  consultationModeFilter === mode.key
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs font-semibold text-slate-400">
              Loading your appointments...
            </div>
          ) : (
            <div>
              {historyTab === 'UPCOMING' ? (
                upcomingAppointments.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      You have no upcoming appointments scheduled.
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Explore our verified Indian specialists below to book an in-person or telemedicine visit.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {upcomingAppointments
                      .filter((appt) => {
                        const isVirtual =
                          appt.type === 'VIDEO' ||
                          appt.type === 'TELEMEDICINE' ||
                          appt.consultationMode === 'VIRTUAL';
                        if (consultationModeFilter === 'VIRTUAL') return isVirtual;
                        if (consultationModeFilter === 'PHYSICAL') return !isVirtual;
                        return true;
                      })
                      .map((appt) => {
                      const rawDocName = appt.doctor?.user
                        ? `${appt.doctor.user.firstName || ''} ${appt.doctor.user.lastName || ''}`.trim()
                        : appt.doctorName || 'Attending Physician';
                      const docName = rawDocName.toLowerCase().startsWith('dr.') ? rawDocName : `Dr. ${rawDocName}`;
                      const spec =
                        appt.doctor?.specialty?.name || appt.doctor?.department?.name || 'Specialist';
                      const dateStr = appt.appointmentDate
                        ? new Date(appt.appointmentDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Scheduled Date';

                      return (
                        <div
                          key={appt.id}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3 relative hover:border-blue-300 dark:hover:border-blue-700 transition"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                                {docName}
                              </h3>
                              <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                {spec}
                              </p>
                            </div>
                            {renderStatusBadge(appt.status)}
                          </div>

                          {/* Sequential Queue Token Badge Sync */}
                          <div className="p-2.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200/80 dark:border-blue-900/60 flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Queue Token:</span>
                              <span className="text-xs font-black text-blue-700 dark:text-blue-300">
                                {appt.queueTokenNumber || `Token #${upcomingAppointments.indexOf(appt) + 1}`}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              <span>
                                {appt.status === 'IN_PROGRESS'
                                  ? 'Consulting Now!'
                                  : appt.status === 'COMPLETED'
                                  ? 'Completed'
                                  : 'Waiting in OPD'}
                              </span>
                            </span>
                          </div>

                          <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 pt-1">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              <span>{dateStr}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{appt.startTime} - {appt.endTime || '30 mins'}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-teal-600 dark:text-teal-400 font-bold">
                              <MapPin className="w-3.5 h-3.5 text-teal-500" />
                              <span>
                                {appt.type === 'VIDEO' || appt.type === 'TELEMEDICINE'
                                  ? 'Video Consultation Room'
                                  : appt.facility?.name || 'MediNexa Hospital'}
                              </span>
                            </div>
                            {appt.reason && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1 line-clamp-1">
                                &ldquo;{appt.reason}&rdquo;
                              </p>
                            )}
                          </div>

                          {/* Action CTAs: Join Video Call (Virtual), Reschedule & Cancel */}
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
                            {(appt.type === 'VIDEO' || appt.type === 'TELEMEDICINE' || appt.consultationMode === 'VIRTUAL') && (
                              <button
                                type="button"
                                onClick={() => setActiveVideoAppt(appt)}
                                className="w-full py-2 px-3 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Join Video Call</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenReschedule(appt)}
                              className="flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 transition text-center cursor-pointer"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenCancel(appt)}
                              className="py-1.5 px-3 rounded-xl text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 transition cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                historyAppointments.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No past appointment history found.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {historyAppointments.map((appt) => {
                      const rawDocName = appt.doctor?.user
                        ? `${appt.doctor.user.firstName || ''} ${appt.doctor.user.lastName || ''}`.trim()
                        : appt.doctorName || 'Attending Physician';
                      const docName = rawDocName.toLowerCase().startsWith('dr.') ? rawDocName : `Dr. ${rawDocName}`;
                      const spec =
                        appt.doctor?.specialty?.name || appt.doctor?.department?.name || 'Specialist';
                      const dateStr = appt.appointmentDate
                        ? new Date(appt.appointmentDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Past Visit';

                      return (
                        <div
                          key={appt.id}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 opacity-80"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                                {docName}
                              </h3>
                              <p className="text-[11px] text-slate-500">{spec}</p>
                            </div>
                            {renderStatusBadge(appt.status)}
                          </div>

                          <div className="text-xs text-slate-500 space-y-1">
                            <p>{dateStr} at {appt.startTime}</p>
                            {appt.cancellationReason && (
                              <p className="text-[10px] text-rose-500 italic">
                                Reason: {appt.cancellationReason}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* Section 2: Search Doctors & Filter by Specialty */}
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950 dark:text-white">
              Find & Book Verified Specialists
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select an OPD specialty or search by doctor name to view available time slots
            </p>
          </div>

          {/* Search bar & specialty pills */}
          <div className="space-y-3">
            <div className="relative max-w-xl">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by doctor name, specialty, or hospital..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Specialty Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
              {SPECIALIZATIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSpecialty(s.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedSpecialty === s.id
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-blue-400 dark:hover:border-blue-600'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          {/* Doctor Cards Catalog */}
          {loadingDoctors ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-400">
              Loading doctor catalog...
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              {searchQuery.trim() || selectedSpecialty !== 'ALL'
                ? `No doctors found matching "${searchQuery || selectedSpecialty}". Try another specialty or search term.`
                : 'No verified doctors are currently listed for this environment.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 hover:shadow-md transition flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          {doc.name}
                        </h3>
                        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {doc.specialty}
                        </p>
                      </div>
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[11px] font-black border border-amber-200 dark:border-amber-800">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                        {doc.rating}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                      <p>{doc.qualification}</p>
                      <div className="flex items-center gap-1 text-slate-400">
                        <MapPin className="w-3 h-3" />
                        <span>{doc.facilityName}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 pt-1">
                      {doc.about}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Fee
                      </span>
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {doc.consultationFee}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenBooking(doc)}
                      className="py-2 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 shadow-sm shadow-blue-500/20 transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Book Appointment</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* ========================================================================= */}
      {/* 1. BOOK APPOINTMENT MODAL */}
      {/* ========================================================================= */}
      {bookingModalOpen && selectedDoctor && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  Book Consultation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedDoctor.name} • {selectedDoctor.specialty}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {bookingError && (
              <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs rounded-xl font-semibold space-y-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{bookingError}</span>
                </div>
                {(bookingError.includes('Authentication') || bookingError.includes('sign in') || bookingError.includes('token') || bookingError.includes('session')) && (
                  <div className="pt-1 flex items-center gap-2">
                    <Link
                      href="/login?redirect=/portal/appointments"
                      className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition inline-block"
                    >
                      Sign In to Account &rarr;
                    </Link>
                    <Link
                      href="/book-appointment"
                      className="px-3 py-1 bg-white dark:bg-slate-800 border border-rose-300 text-rose-700 dark:text-rose-300 rounded-lg text-xs font-bold transition inline-block"
                    >
                      Guest Booking
                    </Link>
                  </div>
                )}
              </div>
            )}

            {bookingSuccessMsg ? (
              <div className="py-6 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-500 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Booking Confirmed!
                </h4>
                <p className="text-xs text-slate-500">{bookingSuccessMsg}</p>
              </div>
            ) : (
              <form onSubmit={handleBookingSubmit} className="space-y-4">
                {/* Date Picker */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Consultation Date
                  </label>
                  <input
                    type="date"
                    required
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      fetchSlotsForDoctor(selectedDoctor.id, e.target.value);
                    }}
                    min={new Date().toISOString().split('T')[0]}
                    className="mt-1 block w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Emergency Booking Priority Banner & Toggle */}
                <div className={`p-3 rounded-2xl border transition-all cursor-pointer ${isEmergency ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-red-300'}`}>
                  <label className="flex items-center justify-between cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${isEmergency ? 'bg-red-500 text-white animate-pulse' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                        🚨
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>Emergency Priority Booking</span>
                          {isEmergency && <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-extrabold tracking-wide">HIGH PRIORITY</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Immediate triage queue allocation, bypass standard slot queue
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isEmergency}
                      onChange={(e) => setIsEmergency(e.target.checked)}
                      className="w-4 h-4 rounded text-red-600 focus:ring-red-500 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Slots Grid or Alternate Doctors */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Available Time Slots
                    </label>
                    {loadingSlots && (
                      <span className="text-[10px] text-blue-500 animate-pulse">Checking doctor availability...</span>
                    )}
                  </div>

                  {availableSlots.length > 0 ? (
                    <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-36 overflow-y-auto p-1">
                      {availableSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          className={`py-2 px-1 rounded-xl text-xs font-bold transition text-center cursor-pointer ${
                            selectedSlot === slot
                              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                              : 'bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                          }`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl space-y-2.5">
                      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{selectedDoctor.name} has no open slots on this date.</span>
                      </div>
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        {alternateDoctors.length > 0
                          ? 'Available Alternate Specialists in this department:'
                          : 'You can enable Emergency Booking or choose a different date.'}
                      </p>
                      {alternateDoctors.length > 0 && (
                        <div className="space-y-1.5">
                          {alternateDoctors.map((alt) => (
                            <div
                              key={alt.id}
                              className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-amber-200/70 dark:border-amber-900/50"
                            >
                              <div>
                                <div className="font-bold text-xs text-slate-900 dark:text-white">
                                  {alt.name}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {alt.specialty} • Fee: ₹800
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const found = doctors.find((d) => d.id === alt.id) || {
                                    id: alt.id,
                                    name: alt.name,
                                    specialty: alt.specialty,
                                    qualification: 'MBBS, MD Specialist',
                                    experience: '12+ yrs',
                                    rating: 4.9,
                                    reviewsCount: 140,
                                    consultationFee: '₹800',
                                    about: 'Senior Specialist Physician',
                                  };
                                  setSelectedDoctor(found);
                                  fetchSlotsForDoctor(found.id, selectedDate);
                                }}
                                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                              >
                                Switch Dr. &rarr;
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Consultation Mode */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Consultation Type
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setIsTelehealth(false)}
                      className={`p-2.5 rounded-xl border font-bold text-center cursor-pointer transition ${
                        !isTelehealth
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      🏥 Physical Appointment (In-Person)
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsTelehealth(true)}
                      className={`p-2.5 rounded-xl border font-bold text-center cursor-pointer transition ${
                        isTelehealth
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      📹 Virtual Appointment (Telemedicine)
                    </button>
                  </div>
                </div>

                {/* Consultation Fee & Instant Payment Option */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Consultation Fee</span>
                    <span className="font-extrabold text-slate-900 dark:text-white">₹800</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => setPaymentOption('PAY_NOW')}
                      className={`p-2 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentOption === 'PAY_NOW'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      💳 Pay ₹800 Now (UPI/Card)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentOption('PAY_LATER')}
                      className={`p-2 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentOption === 'PAY_LATER'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      🏥 Pay at Reception
                    </button>
                  </div>
                  {paymentOption === 'PAY_NOW' && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium pt-1">
                      <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>100% Refundable if cancelled ≥2 hours prior to consultation</span>
                    </div>
                  )}
                </div>

                {/* Reason for visit */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Reason for Consultation
                  </label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Follow-up blood pressure check, persistent cough..."
                    className="mt-1 block w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={bookingLoading || (!selectedSlot && !isEmergency)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer shadow-sm ${
                      isEmergency
                        ? 'bg-red-600 hover:bg-red-700 shadow-red-600/20'
                        : paymentOption === 'PAY_NOW'
                        ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                        : 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20'
                    }`}
                  >
                    {bookingLoading
                      ? 'Confirming Appointment...'
                      : isEmergency
                      ? '🚨 Book Emergency Consultation (Instant Confirm)'
                      : paymentOption === 'PAY_NOW'
                      ? `💳 Pay ₹800 & Confirm (${selectedSlot || 'Selected Slot'})`
                      : `Book Slot (${selectedSlot || 'Select Slot'})`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. RESCHEDULE APPOINTMENT MODAL */}
      {/* ========================================================================= */}
      {rescheduleModalOpen && apptToReschedule && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  Reschedule Appointment
                </h3>
                <p className="text-xs text-slate-500">
                  {apptToReschedule.appointmentNumber} • Current: {apptToReschedule.startTime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rescheduleError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs rounded-xl font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{rescheduleError}</span>
              </div>
            )}

            <form onSubmit={handleRescheduleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Select New Date
                </label>
                <input
                  type="date"
                  required
                  value={rescheduleDate}
                  onChange={(e) => {
                    setRescheduleDate(e.target.value);
                    fetchSlotsForReschedule(
                      apptToReschedule.doctorId || apptToReschedule.doctor?.id,
                      e.target.value,
                    );
                  }}
                  min={new Date().toISOString().split('T')[0]}
                  className="mt-1 block w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Available Time Slots
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-2 max-h-36 overflow-y-auto p-1">
                  {rescheduleSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setRescheduleSlot(slot)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold transition text-center cursor-pointer ${
                        rescheduleSlot === slot
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Reschedule Reason
                </label>
                <input
                  type="text"
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  placeholder="e.g. Work conflict, travel..."
                  className="mt-1 block w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={rescheduleLoading || !rescheduleSlot}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
                >
                  {rescheduleLoading ? 'Updating Schedule...' : `Confirm Reschedule to ${rescheduleSlot || 'Slot'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. CANCEL APPOINTMENT MODAL */}
      {/* ========================================================================= */}
      {cancelModalOpen && apptToCancel && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  Cancel Consultation
                </h3>
                <p className="text-xs text-slate-500">
                  {apptToCancel.appointmentNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cancelError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs rounded-xl font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{cancelError}</span>
              </div>
            )}

            <form onSubmit={handleCancelSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Are you sure you want to cancel your scheduled appointment with{' '}
                <span className="font-bold text-slate-900 dark:text-white">
                  {apptToCancel.doctor?.user ? `Dr. ${apptToCancel.doctor.user.lastName}` : 'Physician'}
                </span>
                ? Your reserved slot will be released back into the hospital availability pool.
              </p>

              {/* Hospital Admin Cancellation & Refund Policy Indicator */}
              {refundPreview && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                    refundPreview.eligibleForFullRefund
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                      Hospital Refund Policy
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/80 dark:bg-black/40">
                      {refundPreview.eligibleForFullRefund ? '100% Refund (₹800)' : '0% Refund (₹0)'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {refundPreview.ruleText}
                  </p>
                  <div className="text-[10px] opacity-80 font-medium pt-0.5">
                    Cancellation window: {refundPreview.hoursRemaining > 0 ? `${refundPreview.hoursRemaining} hours before scheduled slot` : 'Slot has started'}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Reason for Cancellation
                </label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Feeling better, schedule conflict..."
                  className="mt-1 block w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  Keep Booking
                </button>
                <button
                  type="submit"
                  disabled={cancelLoading}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 transition disabled:opacity-50 cursor-pointer"
                >
                  {cancelLoading ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Integrated Telemedicine Video Consultation Room */}
      {activeVideoAppt && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[94dvh] overflow-y-auto rounded-3xl bg-slate-950 border border-slate-800 text-white p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold">
                  Virtual Video Consultation —{' '}
                  {activeVideoAppt.doctor?.user
                    ? `Dr. ${activeVideoAppt.doctor.user.firstName || ''} ${activeVideoAppt.doctor.user.lastName || ''}`.trim()
                    : activeVideoAppt.doctorName || 'Attending Doctor'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {activeVideoAppt.facility?.name || 'MediNexa Telehealth'} • {activeVideoAppt.appointmentNumber || activeVideoAppt.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideoAppt(null)}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
                aria-label="Close video call"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <TelemedicineVideoRoom
              sessionId={activeVideoAppt.id}
              localRole="PATIENT"
              localLabel="You (Patient)"
              remoteLabel={
                activeVideoAppt.doctor?.user
                  ? `Dr. ${activeVideoAppt.doctor.user.firstName || ''} ${activeVideoAppt.doctor.user.lastName || ''}`.trim()
                  : activeVideoAppt.doctorName || 'Doctor'
              }
              onEndCall={() => setActiveVideoAppt(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
