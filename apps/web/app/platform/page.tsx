import type { Metadata } from 'next';
import Link from 'next/link';
import { Building2, Stethoscope, Users, Bed, ArrowRight } from 'lucide-react';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';

export const metadata: Metadata = {
  title: 'Platform Overview | MediNexa Connected Hospital OS',
  description:
    'Explore MediNexa solutions for clinics, small-to-medium hospitals, doctor workstations, and mobile-first patient portals.',
  alternates: { canonical: '/platform' },
};

const SOLUTIONS = [
  {
    icon: Building2,
    title: 'Hospital Solutions',
    desc: 'Multi-department OPD/IPD operations, live ward & bed inventory, discharge clearance gates, pharmacy batch dispensing, and billing reconciliation.',
  },
  {
    icon: Users,
    title: 'Clinic Solutions',
    desc: 'Fast front-desk check-in, token queues, appointment scheduling, digital prescriptions, and Razorpay consultation checkout for outpatient clinics.',
  },
  {
    icon: Stethoscope,
    title: 'Doctor Workstation',
    desc: 'Encounter timelines, structured vitals & allergies, clinician-signed SOAP notes, lab result review, and authenticated WebRTC telemedicine.',
  },
  {
    icon: Bed,
    title: 'Patient Portal',
    desc: 'Mobile-first access to upcoming appointments, verified diagnostic reports, active prescriptions, invoices, and explicit consent controls.',
  },
];

export default function PlatformPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        <div className="max-w-3xl space-y-4">
          <span className="inline-block px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 text-xs font-semibold">
            Platform Overview
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            One platform. Better connected healthcare.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            MediNexa connects front-desk reception, clinicians, nursing wards, laboratory, pharmacy, billing, and patients on a single tenant-isolated architecture.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SOLUTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-bold">{item.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="p-6 rounded-2xl bg-blue-600 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Ready to walk through MediNexa for your facility?</h2>
            <p className="text-xs text-blue-100 mt-1">Schedule a guided product demonstration with synthetic clinical workflows.</p>
          </div>
          <Link href="/request-demo" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 transition shrink-0">
            Book a Demo <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
