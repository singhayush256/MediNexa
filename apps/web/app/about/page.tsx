import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';

export const metadata: Metadata = {
  title: 'About MediNexa | Connected Hospital Operating System',
  description: 'Learn about MediNexa and our mission to connect clinics, hospitals, clinicians, and patients.',
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-14 space-y-6">
        <h1 className="text-3xl font-extrabold tracking-tight">About MediNexa</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          MediNexa is a Connected Hospital Operating System designed for clinics and small-to-medium hospitals. Instead of stitching together disconnected tools for reception, doctor workstations, inpatient beds, diagnostics, pharmacy, billing, and patient portals, MediNexa unifies these workflows on a single multi-tenant platform.
        </p>
        <div className="pt-2 flex gap-3">
          <Link href="/platform" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Explore Platform</Link>
          <Link href="/request-demo" className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">Book a Demo</Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
