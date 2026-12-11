import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';

export const metadata: Metadata = {
  title: 'Contact & Support | MediNexa',
  description: 'Reach MediNexa onboarding, product support, and security teams.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-14 space-y-8">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Contact &amp; Customer Support</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
            Connect with our team for hospital onboarding, technical support, or demo scheduling.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <h2 className="text-base font-bold">Hospital &amp; Clinic Onboarding</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">Request a guided walkthrough and deployment checklist for your facility.</p>
            <Link href="/request-demo" className="inline-block mt-2 text-xs font-bold text-blue-600 hover:underline">Go to Demo Enquiry Form →</Link>
          </div>
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <h2 className="text-base font-bold">Existing Facility Support</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">Signed-in administrators can open facility-scoped support tickets directly from the Hospital Portal.</p>
            <Link href="/login" className="inline-block mt-2 text-xs font-bold text-blue-600 hover:underline">Log In to Portal →</Link>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
