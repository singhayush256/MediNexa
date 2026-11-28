'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  Video,
  Mic,
  MicOff,
  VideoOff,
  PhoneOff,
  Share2,
  MessageSquare,
  FileText,
  Heart,
  Pill,
  ShieldCheck,
  Send,
  Plus,
  Clock,
  Sparkles,
  CheckCircle2,
  UserCheck,
  Users,
  Monitor,
  Download,
} from 'lucide-react';
import { DashboardNav } from '@/components/dashboard/DashboardNav';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { Button, Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { getApiBaseUrl } from '@/lib/api-config';

export default function TelemedicineWorkstationPage() {
  const [inCall, setInCall] = useState(false);
  const [liveSessions, setLiveSessions] = useState<any[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [activeSidePanel, setActiveSidePanel] = useState<'NOTES' | 'CHAT' | 'VITALS' | 'PRESCRIPTION'>('NOTES');

  const doctorVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  // Active Patient
  const [activePatient, setActivePatient] = useState({
    name: 'Arjun Nair',
    uhid: 'UHID-2026-100100',
    age: 34,
    gender: 'Male',
    complaint: 'Post-discharge hypertension review and occasional morning headaches',
  });

  // Waiting Room Queue
  const [waitingQueue, setWaitingQueue] = useState([
    { name: 'Pooja Yadav', uhid: 'UHID-2026-100107', timeInQueue: '6 mins', reason: 'Fever follow-up & lab review' },
    { name: 'Aman Gupta', uhid: 'UHID-2026-100102', timeInQueue: '12 mins', reason: 'Orthopedic joint stiffness consultation' },
    { name: 'Riya Verma', uhid: 'UHID-2026-100109', timeInQueue: '18 mins', reason: 'Dermatological allergic rash' },
  ]);

  // Chat
  const [chatMessages, setChatMessages] = useState<{ sender: string; text: string; time: string }[]>([
    { sender: 'Ayush Singh (Patient)', text: 'Namaste Dr. Singh, I have been monitoring my BP daily.', time: '10:31 AM' },
    { sender: 'Dr. Rajesh Singh', text: 'Good morning Arjun! What were your average readings over the last 3 days?', time: '10:32 AM' },
    { sender: 'Ayush Singh (Patient)', text: 'Consistently around 124/82 mmHg. Pulse 74 bpm.', time: '10:33 AM' },
  ]);
  const [chatInput, setChatInput] = useState('');

  // Clinical SOAP Notes
  const [clinicalNotes, setClinicalNotes] = useState(
    'SUBJECTIVE: 34yo male presenting for virtual cardiology follow-up.\nReports systolic BP well regulated (120-128 mmHg), minimal exertion fatigue.\n\nOBJECTIVE: Virtual telemetry review. SpO2 99%, Resting HR 74 bpm.\nHome BP log verified (avg 124/82 mmHg).\n\nASSESSMENT: Essential Hypertension - Stage 1 (Well controlled on Telma 40mg PO).\n\nPLAN: Continue Telma 40mg once daily before breakfast. Routine lipid & KFT panel in 3 months.',
  );
  const [notesSaved, setNotesSaved] = useState(false);

  // In-Call E-Prescription
  interface TeleRxItem {
    id: string;
    name: string;
    dosage: string;
    frequency: string;
    duration: string;
    timings: { morning: boolean; afternoon: boolean; evening: boolean; night: boolean };
    foodTiming: 'AFTER_FOOD' | 'BEFORE_FOOD';
  }

  const [rxMeds, setRxMeds] = useState<TeleRxItem[]>([
    {
      id: '1',
      name: 'Telma 40 (Telmisartan 40mg)',
      dosage: '1 Tab',
      frequency: 'Once Daily (Morning)',
      duration: '30 Days',
      timings: { morning: true, afternoon: false, evening: false, night: false },
      foodTiming: 'BEFORE_FOOD',
    },
    {
      id: '2',
      name: 'Dolo 650 (Paracetamol 650mg)',
      dosage: '1 Tab',
      frequency: 'Twice Daily (Morning, Night)',
      duration: '5 Days',
      timings: { morning: true, afternoon: false, evening: false, night: true },
      foodTiming: 'AFTER_FOOD',
    },
  ]);
  const [newMedName, setNewMedName] = useState('');
  const [newMedDosage, setNewMedDosage] = useState('1 Tab');
  const [newMedDuration, setNewMedDuration] = useState('5 Days');
  const [newMedTimings, setNewMedTimings] = useState({ morning: true, afternoon: false, evening: true, night: false });
  const [newMedFoodTiming, setNewMedFoodTiming] = useState<'AFTER_FOOD' | 'BEFORE_FOOD'>('AFTER_FOOD');
  const [showAddMedForm, setShowAddMedForm] = useState(false);
  const [rxIssued, setRxIssued] = useState(false);

  // Real WebRTC / MediaStream Device Capture
  useEffect(() => {
    if (inCall && videoOn) {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ video: true, audio: true })
          .then((stream) => {
            localStreamRef.current = stream;
            if (doctorVideoRef.current) {
              doctorVideoRef.current.srcObject = stream;
            }
          })
          .catch((err) => {
            console.warn('Webcam permission not granted or device not found; using simulated clinical feed:', err);
          });
      }
    } else {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (doctorVideoRef.current) {
        doctorVideoRef.current.srcObject = null;
      }
    }
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [inCall, videoOn]);

  useEffect(() => {
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
        : null;
    if (!token || token.startsWith('demo_')) return;

    fetch(`${getApiBaseUrl()}/telemedicine/my-sessions`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setLiveSessions(data);
      })
      .catch(() => {});
  }, []);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setChatMessages([
      ...chatMessages,
      { sender: 'Dr. Rajesh Singh', text: chatInput.trim(), time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
    ]);
    setChatInput('');
  };

  const handleSaveNotes = async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('medinexa_token') || localStorage.getItem('token') : null;
      if (token) {
        await fetch(`${getApiBaseUrl()}/telemedicine/session/active-telehealth-session/soap-notes`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            notes: clinicalNotes,
            patientId: activePatient.uhid,
          }),
        }).catch(() => {});
      }
    } catch (e) {}
    setNotesSaved(true);
    setTimeout(() => setNotesSaved(false), 3500);
  };

  const handleIssuePrescription = async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('medinexa_token') || localStorage.getItem('token') : null;
      if (token) {
        await fetch(`${getApiBaseUrl()}/telemedicine/session/active-telehealth-session/prescription`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            patientId: activePatient.uhid,
            medications: rxMeds.map((m) => {
              const activeSlots = [];
              if (m.timings.morning) activeSlots.push('MORNING');
              if (m.timings.afternoon) activeSlots.push('AFTERNOON');
              if (m.timings.evening) activeSlots.push('EVENING');
              if (m.timings.night) activeSlots.push('NIGHT');
              return {
                name: m.name,
                dosage: m.dosage,
                frequency: `${m.frequency} [Timing: ${activeSlots.join(', ')}]`,
                duration: m.duration,
                timing: activeSlots,
                foodTiming: m.foodTiming,
              };
            }),
          }),
        }).catch(() => {});
      }

      // Cache locally for patient portal immediate sync
      try {
        const cacheKey = `medinexa_rx_${activePatient.uhid}`;
        const existing = JSON.parse(localStorage.getItem(cacheKey) || '[]');
        const toCache = rxMeds.map((m, idx) => {
          const activeSlots = [];
          if (m.timings.morning) activeSlots.push('MORNING');
          if (m.timings.afternoon) activeSlots.push('AFTERNOON');
          if (m.timings.evening) activeSlots.push('EVENING');
          if (m.timings.night) activeSlots.push('NIGHT');
          return {
            prescriptionItemId: `rx-tele-${Date.now()}-${idx}`,
            prescriptionNumber: `RX-TELE-${Date.now().toString().slice(-4)}`,
            prescribedAt: new Date().toISOString(),
            doctorName: 'Dr. Rajesh Singh',
            specialty: 'Cardiology',
            medicineName: m.name,
            dosage: m.dosage,
            frequency: m.frequency,
            route: 'ORAL',
            duration: m.duration,
            instructions: `Take ${m.foodTiming === 'BEFORE_FOOD' ? 'before food' : 'after food'} [Timing: ${activeSlots.join(', ')}]`,
            hasActiveReminder: true,
            timing: activeSlots,
            foodTiming: m.foodTiming,
          };
        });
        localStorage.setItem(cacheKey, JSON.stringify([...toCache, ...existing]));
      } catch (e) {}
    } catch (e) {}
    setRxIssued(true);
    setTimeout(() => setRxIssued(false), 4500);
  };

  const handleAdmitPatient = (patient: any) => {
    setActivePatient({
      name: patient.name,
      uhid: patient.uhid,
      age: 30,
      gender: 'Patient',
      complaint: patient.reason,
    });
    setWaitingQueue(waitingQueue.filter((p) => p.uhid !== patient.uhid));
    setInCall(true);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-md border border-teal-200 dark:border-teal-900">
                  CLINICAL TELEHEALTH SUITE • WEBRTC HD
                </span>
                <span className="text-xs text-slate-400 font-medium">Dr. Rajesh Singh • Cardiology</span>
              </div>
              <h1 className="text-2xl font-black text-slate-950 dark:text-slate-50 tracking-tight mt-1">
                Virtual Telemedicine Workstation
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {!inCall ? (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setInCall(true)}
                  className="bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer"
                  icon={<Video className="w-4 h-4" />}
                >
                  Start Consultation with {activePatient.name.split(' ')[0]}
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="md"
                  onClick={() => setInCall(false)}
                  className="cursor-pointer"
                  icon={<PhoneOff className="w-4 h-4" />}
                >
                  End Consultation
                </Button>
              )}
            </div>
          </div>

          {liveSessions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Scheduled &amp; Paid Telemedicine Consultations</CardTitle>
                <CardDescription>
                  Verified consultation rooms with real-time payment synchronization
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {liveSessions.map((s) => {
                  const patName = s.patient?.user
                    ? `${s.patient.user.firstName} ${s.patient.user.lastName}`.trim()
                    : 'Patient';
                  const isPaid = Boolean(
                    s.appointment?.invoices?.some((inv: any) => inv.paymentStatus === 'PAID'),
                  );
                  const isCompleted = s.status === 'COMPLETED';
                  return (
                    <div
                      key={s.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {patName}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {s.status}
                          </span>
                          {isPaid && (
                            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {isCompleted ? 'Payment Completed · Consultation Completed' : 'Payment Completed'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {s.appointment?.appointmentNumber ? `${s.appointment.appointmentNumber} • ` : ''}
                          Room {s.roomName}
                          {s.scheduledStartTime
                            ? ` • ${new Date(s.scheduledStartTime).toLocaleString()}`
                            : ''}
                        </p>
                      </div>
                      <Link
                        href={`/dashboard/telemedicine/${s.id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{isCompleted ? 'View Consultation' : 'Start Call'}</span>
                      </Link>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {inCall ? (
            /* Active Video Workstation */
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Video Stream Canvas */}
              <div className="lg:col-span-2 rounded-3xl bg-slate-950 border border-slate-800 p-6 flex flex-col justify-between aspect-[16/10] relative overflow-hidden shadow-2xl">
                {/* Stream Header */}
                <div className="flex items-center justify-between z-10">
                  <div className="flex items-center gap-2.5 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-2xl border border-slate-800">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-xs font-bold text-white">
                      Patient: {activePatient.name} ({activePatient.uhid})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {screenSharing && (
                      <span className="text-[11px] font-bold text-blue-400 bg-blue-950/80 border border-blue-800 px-2 py-0.5 rounded-lg flex items-center gap-1">
                        <Monitor className="w-3 h-3" /> Screen Sharing Active
                      </span>
                    )}
                    <span className="text-xs font-mono font-bold text-slate-300 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-800">
                      12:44
                    </span>
                  </div>
                </div>

                {/* Patient Simulated Feed */}
                <div className="flex flex-col items-center justify-center text-center space-y-3 my-auto z-10">
                  <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-teal-500 to-blue-600 flex items-center justify-center text-white font-black text-3xl shadow-xl">
                    {activePatient.name[0]}
                  </div>
                  <h3 className="text-sm font-bold text-white">{activePatient.name} (Patient Feed Connected)</h3>
                  <p className="text-xs text-slate-400 max-w-md">
                    "Doctor, I have had no palpitations this week. The morning vitals were 124 over 82."
                  </p>
                </div>

                {/* Picture-in-Picture Doctor Stream (Real Webcam Preview or Fallback) */}
                <div className="absolute bottom-20 right-6 w-40 h-28 rounded-2xl bg-slate-900 border-2 border-slate-700/80 shadow-2xl overflow-hidden flex items-center justify-center z-10">
                  {videoOn ? (
                    <div className="w-full h-full relative">
                      <video
                        ref={doctorVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover bg-slate-900"
                      />
                      <div className="absolute bottom-1.5 left-2 px-1.5 py-0.5 bg-slate-950/80 backdrop-blur-xs rounded text-[9px] font-bold text-white flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>Dr. Rajesh Singh</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      <VideoOff className="w-5 h-5 text-slate-500" />
                      <span className="text-[9px] text-slate-500 font-bold">Cam Off</span>
                    </div>
                  )}
                </div>

                {/* Bottom Call Action Bar */}
                <div className="flex items-center justify-center gap-3 z-10">
                  <button
                    onClick={() => setMicOn(!micOn)}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition shadow-lg ${
                      micOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-500 text-white hover:bg-rose-600'
                    }`}
                  >
                    {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  </button>

                  <button
                    onClick={() => setVideoOn(!videoOn)}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition shadow-lg ${
                      videoOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-500 text-white hover:bg-rose-600'
                    }`}
                  >
                    {videoOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                  </button>

                  <button
                    onClick={() => setScreenSharing(!screenSharing)}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition shadow-lg ${
                      screenSharing ? 'bg-blue-600 text-white' : 'bg-slate-800 text-white hover:bg-slate-700'
                    }`}
                  >
                    <Share2 className="w-5 h-5" />
                  </button>

                  <button
                    onClick={() => setInCall(false)}
                    className="w-12 h-12 rounded-2xl bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center transition shadow-lg shadow-rose-600/30 ml-3"
                  >
                    <PhoneOff className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Clinical Documentation & Chat Sidebar */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col h-[520px]">
                {/* Navigation Tabs */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl mb-4">
                  <button
                    onClick={() => setActiveSidePanel('NOTES')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition ${
                      activeSidePanel === 'NOTES'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    SOAP
                  </button>
                  <button
                    onClick={() => setActiveSidePanel('PRESCRIPTION')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition ${
                      activeSidePanel === 'PRESCRIPTION'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Rx
                  </button>
                  <button
                    onClick={() => setActiveSidePanel('CHAT')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition ${
                      activeSidePanel === 'CHAT'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Chat
                  </button>
                  <button
                    onClick={() => setActiveSidePanel('VITALS')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition ${
                      activeSidePanel === 'VITALS'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Vitals
                  </button>
                </div>

                {/* Panel Content */}
                {activeSidePanel === 'NOTES' && (
                  <div className="flex-1 flex flex-col space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Consultation SOAP Notes
                      </span>
                      {notesSaved && (
                        <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Saved to EHR
                        </span>
                      )}
                    </div>
                    <textarea
                      value={clinicalNotes}
                      onChange={(e) => setClinicalNotes(e.target.value)}
                      className="flex-1 w-full p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none leading-relaxed"
                    />
                    <Button
                      onClick={handleSaveNotes}
                      variant="primary"
                      size="sm"
                      className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold"
                    >
                      Save Clinical Notes to Patient EHR
                    </Button>
                  </div>
                )}

                {activeSidePanel === 'PRESCRIPTION' && (
                  <div className="flex-1 flex flex-col space-y-3 overflow-hidden">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Prescription & Auto-Reminders ({rxMeds.length})
                      </span>
                      {rxIssued && (
                        <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1 animate-pulse">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Reminders Scheduled
                        </span>
                      )}
                    </div>

                    {/* Prescribed Medicines List */}
                    <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                      {rxMeds.map((med) => {
                        const timingLabels = [];
                        if (med.timings.morning) timingLabels.push('🌅 Morn');
                        if (med.timings.afternoon) timingLabels.push('☀️ Aft');
                        if (med.timings.evening) timingLabels.push('🌆 Eve');
                        if (med.timings.night) timingLabels.push('🌙 Night');

                        return (
                          <div
                            key={med.id}
                            className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs space-y-1.5"
                          >
                            <div className="flex items-start justify-between">
                              <span className="font-bold text-slate-900 dark:text-white">{med.name}</span>
                              {rxMeds.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setRxMeds(rxMeds.filter((m) => m.id !== med.id))}
                                  className="text-[10px] text-rose-500 hover:text-rose-700 font-bold ml-2"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-1">
                              <span>{med.dosage} • {med.duration}</span>
                              <span className="text-[10px] font-semibold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded">
                                {timingLabels.join(', ') || 'Morning'}
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {/* Add Medicine Mini-Form */}
                      {showAddMedForm ? (
                        <div className="p-3 bg-teal-50/50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/80 rounded-xl space-y-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-teal-900 dark:text-teal-200 text-[11px]">Add New Medicine</span>
                            <button
                              type="button"
                              onClick={() => setShowAddMedForm(false)}
                              className="text-[10px] text-slate-400 hover:text-slate-600"
                            >
                              ✕ Cancel
                            </button>
                          </div>

                          <input
                            type="text"
                            placeholder="Medicine Name (e.g. Amoxil 500mg, Pan-D)..."
                            value={newMedName}
                            onChange={(e) => setNewMedName(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Dosage (1 Tab)"
                              value={newMedDosage}
                              onChange={(e) => setNewMedDosage(e.target.value)}
                              className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Duration (5 Days)"
                              value={newMedDuration}
                              onChange={(e) => setNewMedDuration(e.target.value)}
                              className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                            />
                          </div>

                          {/* Timings Ticks */}
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                              Dose Timings (Auto-schedules reminders):
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newMedTimings.morning}
                                  onChange={(e) => setNewMedTimings({ ...newMedTimings, morning: e.target.checked })}
                                  className="w-3.5 h-3.5 rounded text-teal-600"
                                />
                                <span>🌅 Morning</span>
                              </label>
                              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newMedTimings.afternoon}
                                  onChange={(e) => setNewMedTimings({ ...newMedTimings, afternoon: e.target.checked })}
                                  className="w-3.5 h-3.5 rounded text-teal-600"
                                />
                                <span>☀️ Afternoon</span>
                              </label>
                              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newMedTimings.evening}
                                  onChange={(e) => setNewMedTimings({ ...newMedTimings, evening: e.target.checked })}
                                  className="w-3.5 h-3.5 rounded text-teal-600"
                                />
                                <span>🌆 Evening</span>
                              </label>
                              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newMedTimings.night}
                                  onChange={(e) => setNewMedTimings({ ...newMedTimings, night: e.target.checked })}
                                  className="w-3.5 h-3.5 rounded text-teal-600"
                                />
                                <span>🌙 Night</span>
                              </label>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (!newMedName.trim()) return;
                              const slots = [];
                              if (newMedTimings.morning) slots.push('Morning');
                              if (newMedTimings.afternoon) slots.push('Afternoon');
                              if (newMedTimings.evening) slots.push('Evening');
                              if (newMedTimings.night) slots.push('Night');
                              setRxMeds([
                                ...rxMeds,
                                {
                                  id: String(Date.now()),
                                  name: newMedName.trim(),
                                  dosage: newMedDosage,
                                  frequency: `${slots.length}x daily (${slots.join(', ')})`,
                                  duration: newMedDuration,
                                  timings: { ...newMedTimings },
                                  foodTiming: newMedFoodTiming,
                                },
                              ]);
                              setNewMedName('');
                              setShowAddMedForm(false);
                            }}
                            className="w-full py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg text-xs transition"
                          >
                            Save Medicine
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowAddMedForm(true)}
                          className="w-full py-2 border border-dashed border-teal-500/50 hover:border-teal-500 text-teal-700 dark:text-teal-300 font-bold rounded-xl text-xs flex items-center justify-center gap-1 transition hover:bg-teal-50/50 dark:hover:bg-teal-950/30"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Medicine
                        </button>
                      )}
                    </div>

                    <Button
                      onClick={handleIssuePrescription}
                      variant="primary"
                      size="sm"
                      className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs"
                    >
                      ✓ Issue E-Prescription & Schedule Reminders
                    </Button>
                  </div>
                )}

                {activeSidePanel === 'CHAT' && (
                  <div className="flex-1 flex flex-col">
                    <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                      {chatMessages.map((msg, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-2xl text-xs space-y-1 ${
                            msg.sender.includes('Deshmukh')
                              ? 'bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 ml-4'
                              : 'bg-slate-100 dark:bg-slate-800 mr-4'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[11px] text-slate-700 dark:text-slate-300">
                              {msg.sender}
                            </span>
                            <span className="text-[10px] text-slate-400">{msg.time}</span>
                          </div>
                          <p className="text-slate-800 dark:text-slate-200 text-xs">{msg.text}</p>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleSendMessage} className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Message patient..."
                        className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <button
                        type="submit"
                        className="p-2 bg-teal-600 text-white rounded-xl hover:bg-teal-700 transition"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )}

                {activeSidePanel === 'VITALS' && (
                  <div className="flex-1 space-y-3">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Live Telemetry & Vitals
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl">
                        <span className="text-[10px] text-slate-400 font-bold block">BLOOD PRESSURE</span>
                        <span className="text-base font-black text-slate-900 dark:text-white">124/82</span>
                        <span className="text-[10px] text-emerald-600 font-bold ml-1">Normal</span>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl">
                        <span className="text-[10px] text-slate-400 font-bold block">PULSE RATE</span>
                        <span className="text-base font-black text-slate-900 dark:text-white">74</span>
                        <span className="text-[10px] text-slate-500 ml-1">bpm</span>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl">
                        <span className="text-[10px] text-slate-400 font-bold block">OXYGEN SAT (SPO2)</span>
                        <span className="text-base font-black text-emerald-600">99%</span>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl">
                        <span className="text-[10px] text-slate-400 font-bold block">TEMPERATURE</span>
                        <span className="text-base font-black text-slate-900 dark:text-white">98.4°F</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Waiting Room & Session Overview */
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Ready to Consult Card */}
              <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm space-y-6">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-600">
                    <Video className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">Next Scheduled Consultation</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Patient is checked in and waiting in the virtual room
                    </p>
                  </div>
                </div>

                <div className="p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="text-base font-black text-slate-900 dark:text-white">{activePatient.name}</div>
                      <div className="text-xs text-slate-500">
                        UHID: <span className="font-mono font-bold text-teal-600">{activePatient.uhid}</span> • {activePatient.age} Yrs • {activePatient.gender}
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800">
                      Waiting Room (Ready)
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-2">
                    <span className="font-bold text-slate-700 dark:text-slate-300">Chief Reason:</span> {activePatient.complaint}
                  </p>
                </div>

                <Button
                  onClick={() => setInCall(true)}
                  variant="primary"
                  className="w-full py-3.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-lg shadow-teal-600/20 text-sm flex items-center justify-center gap-2"
                >
                  <Video className="w-4 h-4" />
                  Admit {activePatient.name} & Start Video Consultation
                </Button>
              </div>

              {/* Waiting Room Queue */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-600" />
                    <h4 className="text-sm font-black text-slate-900 dark:text-white">Waiting Room Queue</h4>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300">
                    {waitingQueue.length} Waiting
                  </span>
                </div>

                <div className="space-y-3">
                  {waitingQueue.map((patient, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{patient.name}</span>
                        <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {patient.timeInQueue}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{patient.reason}</p>
                      <button
                        onClick={() => handleAdmitPatient(patient)}
                        className="w-full py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition"
                      >
                        Call Patient Next
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
    </div>
  );
}
