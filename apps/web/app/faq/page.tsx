import type { Metadata } from 'next';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';

export const metadata: Metadata = {
  title: 'FAQ & Help Center | MediNexa',
  description: 'Frequently asked questions about MediNexa hospital onboarding, security, and patient portal workflows.',
  alternates: { canonical: '/faq' },
};

const FAQS = [
  {
    q: 'Who is MediNexa built for?',
    a: 'MediNexa is built for outpatient clinics and small-to-medium hospitals seeking unified OPD, IPD, bed management, diagnostics, pharmacy, billing, and patient portal workflows.',
  },
  {
    q: 'How is patient data isolated between hospitals?',
    a: 'Every facility operates within a multi-tenant authorization boundary. Staff permissions, clinical records, and document uploads are scoped to authorized facility and care relationships.',
  },
  {
    q: 'What happens to existing patient records if a hospital subscription expires?',
    a: 'Expired subscriptions never block read access to existing patient medical records.',
  },
  {
    q: 'Does AI ever prescribe medications or finalize clinical notes automatically?',
    a: 'No. Any AI-assisted draft is explicitly marked as requiring attending physician review and sign-off before becoming part of an official medical record.',
  },
];

export default function FaqPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-14 space-y-8">
        <h1 className="text-3xl font-extrabold tracking-tight">Frequently Asked Questions</h1>
        <div className="space-y-4">
          {FAQS.map((item) => (
            <div key={item.q} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <h2 className="text-sm font-bold">{item.q}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
