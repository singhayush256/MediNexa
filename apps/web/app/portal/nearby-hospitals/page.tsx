'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Building2, Bed } from 'lucide-react';
import { HospitalFinderView } from '@/components/hospital-finder/HospitalFinderView';

export default function PortalNearbyHospitalsPage() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <Link
            href="/portal"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Patient Portal
          </Link>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-sky-600" />
            Find Hospitals Near Me (5–60 km)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Discover MediNexa network hospitals with live beds alongside external hospitals powered by LocationIQ.
          </p>
        </div>

        <Link
          href="/portal/live-beds"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs self-start sm:self-auto"
        >
          <Bed className="w-4 h-4" />
          Live Bed Matrix
        </Link>
      </div>

      <HospitalFinderView isPublic={false} />
    </div>
  );
}
