'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, Video, ShieldCheck, Calendar, RefreshCw, AlertCircle } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button, Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { TelemedicineVideoRoom } from '@/components/telemedicine/TelemedicineVideoRoom';
import { getApiBaseUrl } from '@/lib/api-config';
import { getCleanPatientSession, getDemoAppointmentsForSession } from '@/lib/demo-patients';

interface TelemedSession {
  id: string;
  roomName: string;
  status: string;
  scheduledStartTime?: string;
  doctor?: {
    specialty?: { name?: string };
    user?: { firstName: string; lastName: string };
  };
  facility?: { name: string };
  appointment?: {
    id: string;
    appointmentNumber?: string;
    status?: string;
    invoices?: Array<{ paymentStatus: string; totalAmount?: number }>;
  };
}

export default function PatientTelemedicinePage() {
  const [sessions, setSessions] = useState<TelemedSession[]>([]);
  const [activeSession, setActiveSession] = useState<TelemedSession | null>(null);
  const [activeJoinCreds, setActiveJoinCreds] = useState<{ livekitUrl?: string | null; token?: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const apiUrl = getApiBaseUrl();

  const fetchMySessions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const session = getCleanPatientSession();
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
        : null;
    const headers: Record<string, string> = {};
    if (token && !token.startsWith('demo_patient_token_')) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const loadDemoSessions = () => {
      let localAppts: any[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem('medinexa_local_appointments') || '[]');
        if (Array.isArray(parsed)) localAppts = parsed;
      } catch {}
      const fallbackAppts = getDemoAppointmentsForSession(session);
      const combined = [...localAppts, ...fallbackAppts].filter(
        (a: any) =>
          a.type === 'TELEMEDICINE' ||
          a.type === 'VIDEO' ||
          a.consultationMode === 'VIRTUAL' ||
          a.notes?.toLowerCase().includes('telemedicine') ||
          a.notes?.toLowerCase().includes('virtual'),
      );
      const seen = new Set<string>();
      const mapped: TelemedSession[] = [];
      for (const a of combined) {
        if (!a.id || seen.has(a.id)) continue;
        seen.add(a.id);
        mapped.push({
          id: a.id,
          roomName: `ROOM-${String(a.appointmentNumber || a.id).slice(-6)}`,
          status: a.status || 'CONFIRMED',
          doctor: a.doctor || { user: { firstName: 'Rajesh', lastName: 'Singh' }, department: { name: 'Cardiology' } },
          facility: a.facility || { name: 'MediNexa Telehealth' },
          appointment: {
            id: a.id,
            appointmentNumber: a.appointmentNumber,
            status: a.status || 'CONFIRMED',
            invoices: [{ paymentStatus: 'PAID' }],
          },
        });
      }
      setSessions(mapped);
    };

    try {
      const res = await fetch(`${apiUrl}/telemedicine/my-sessions`, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        if (session?.isDemo === true) {
          loadDemoSessions();
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to load telemedicine sessions.');
      }
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setSessions(data);
      } else if (session?.isDemo === true) {
        loadDemoSessions();
      } else {
        setSessions([]);
      }
    } catch (err: any) {
      if (session?.isDemo === true) {
        loadDemoSessions();
      } else {
        setErrorMsg(err?.message || 'Unable to fetch telemedicine consultations.');
      }
    } finally {
      setLoading(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    fetchMySessions();
  }, [fetchMySessions]);

  const handleJoinSession = async (sessionObj: TelemedSession) => {
    const cleanSession = getCleanPatientSession();
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
        : null;

    if (
      cleanSession?.isDemo === true &&
      (sessionObj.id.startsWith('demo-') || !token || token.startsWith('demo_patient_token_'))
    ) {
      setActiveJoinCreds({ livekitUrl: null, token: null });
      setActiveSession(sessionObj);
      return;
    }

    const csrfMatch = typeof document !== 'undefined' ? document.cookie.match(/medinexa_csrf=([^;]+)/)?.[1] : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token && !token.startsWith('demo_patient_token_')) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (csrfMatch) headers['X-CSRF-Token'] = decodeURIComponent(csrfMatch);

    setJoining(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiUrl}/telemedicine/session/${sessionObj.id}/join`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : 'Web Client' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Not authorized to join this consultation.');
      }
      const joinData = await res.json().catch(() => ({}));
      setActiveJoinCreds({ livekitUrl: joinData.livekitUrl || null, token: joinData.token || null });
      setActiveSession(sessionObj);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to join consultation room.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/portal" className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition">
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Portal</span>
            </Link>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Virtual Telehealth Suite
            </span>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-950 dark:text-slate-50 tracking-tight">
              Telemedicine Consultation Room
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Authenticated peer-to-peer WebRTC video consultation with your attending physician.
            </p>
          </div>
          {!activeSession && (
            <button
              type="button"
              onClick={fetchMySessions}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {activeSession ? (
          <div className="rounded-3xl bg-slate-950 text-white overflow-hidden shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-sm font-bold">
                  Consultation with{' '}
                  {activeSession.doctor?.user
                    ? `Dr. ${activeSession.doctor.user.firstName} ${activeSession.doctor.user.lastName}`
                    : 'Attending Doctor'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {activeSession.facility?.name || 'MediNexa Telehealth'} • Room {activeSession.roomName}
                </p>
              </div>
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {activeSession.status}
              </span>
            </div>

            <TelemedicineVideoRoom
              sessionId={activeSession.id}
              localRole="PATIENT"
              localLabel="You (Patient)"
              remoteLabel={
                activeSession.doctor?.user
                  ? `Dr. ${activeSession.doctor.user.firstName} ${activeSession.doctor.user.lastName}`
                  : 'Doctor'
              }
              livekitUrl={activeJoinCreds?.livekitUrl}
              livekitToken={activeJoinCreds?.token}
              onEndCall={() => {
                setActiveSession(null);
                setActiveJoinCreds(null);
              }}
            />
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Your Scheduled Video Consultations</CardTitle>
              <CardDescription>
                Select an authorized consultation session to connect your live camera and microphone
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loading ? (
                <p className="text-xs text-slate-500">Loading your telemedicine sessions...</p>
              ) : sessions.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <Video className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    No telemedicine consultations scheduled yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Book a video consultation with a verified doctor to start a two-way call.
                  </p>
                  <Link
                    href="/portal/appointments"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    <Calendar className="w-4 h-4" />
                    Book Consultation
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {sessions.map((s) => {
                    const docName = s.doctor?.user
                      ? `Dr. ${s.doctor.user.firstName} ${s.doctor.user.lastName}`
                      : 'Attending Physician';
                    const isClosed = s.status === 'COMPLETED' || s.status === 'CANCELLED';
                    const isPaid = Boolean(s.appointment?.invoices?.some((inv) => inv.paymentStatus === 'PAID'));
                    return (
                      <div
                        key={s.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold">{docName}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
                              {s.status}
                            </span>
                            {isPaid && (
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                {s.status === 'COMPLETED' ? 'Payment Completed · Consultation Completed' : 'Payment Completed'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {s.facility?.name || 'MediNexa Hospital'} • Room {s.roomName}
                            {s.scheduledStartTime
                              ? ` • ${new Date(s.scheduledStartTime).toLocaleString()}`
                              : ''}
                          </p>
                        </div>

                        <Button
                          variant="primary"
                          size="sm"
                          disabled={joining || isClosed}
                          onClick={() => handleJoinSession(s)}
                          icon={<Video className="w-4 h-4" />}
                        >
                          {isClosed ? s.status : joining ? 'Joining...' : 'Join Consultation'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>End-to-end WebRTC DTLS-SRTP media encryption with session-level authorization</span>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
